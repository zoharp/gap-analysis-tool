// ─────────────────────────────────────────────────────────────────────────────
// The report PDF, drawn rather than printed.
//
// pdf-lib is a pure-JS writer: no headless Chromium, no WASM, nothing that only
// resolves inside a particular runtime. That matters here for the same reason
// the social card is a static PNG (see the @vercel/og gotcha in CLAUDE.md) — a
// renderer that cannot start on a cold lambda produces no file at all, and this
// one runs inside the same invocation that just spent 37s on the memo.
//
// The cost of that choice is that there is no CSS: everything below is measured
// and placed by hand — including everything the results screen draws, which is
// redrawn here as vectors rather than captured as an image, so the file stays
// ~50KB, prints at any size, and its text remains selectable and searchable.
// Keep it that way. Measured at ~60ms a report, and it cannot fail for
// environmental reasons.
//
// Fonts are the three standard ones, which carry WinAnsi and nothing else — so
// every string goes through winAnsi() before it is drawn. An unmapped character
// makes pdf-lib throw mid-document, which would lose the whole file.
// ─────────────────────────────────────────────────────────────────────────────

import {
  LineCapStyle,
  PDFDocument,
  PDFName,
  PDFString,
  StandardFonts,
  appendBezierCurve,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setLineCap,
  setLineWidth,
  setStrokingColor,
  stroke,
} from "pdf-lib";
import { riskTone } from "../src/lib/tokens.js";

const PAGE = { w: 595.28, h: 841.89 }; // A4 portrait, points
const M = { top: 54, bottom: 58, left: 54, right: 54 };
const CONTENT_W = PAGE.w - M.left - M.right;

// Straight from the :root token block in styles.css — the print values, not the
// dark-theme ones. There is no way to read a CSS variable from here, so this is
// the one permitted second copy; if the palette moves, move it.
const BRAND = rgb(0x65 / 255, 0x2a / 255, 0xa5 / 255);
const INK = rgb(0x1b / 255, 0x10 / 255, 0x30 / 255);
const INK_2 = rgb(0x3d / 255, 0x34 / 255, 0x54 / 255);
const MUTED = rgb(0x6b / 255, 0x63 / 255, 0x82 / 255);
const RULE = rgb(0xde / 255, 0xd5 / 255, 0xea / 255);
const TINT = rgb(0xf4 / 255, 0xee / 255, 0xfb / 255);
const TINT_2 = rgb(0xf9 / 255, 0xf6 / 255, 0xfc / 255);

// The four severity tones, in print-safe form.
//
// src/lib/tokens.js is the screen's source of truth and reads the live CSS
// variables, but those are tuned for a dark background — `--red` #fb7d8e on
// white is a highlighter, not a finding. So the *thresholds* are imported from
// there (riskTone) and only the ink is restated here, which keeps the one thing
// that could actually drift — where amber becomes red — in a single place.
const TONE = {
  red: rgb(0.78, 0.16, 0.23),
  amber: rgb(0.85, 0.62, 0.05),
  blue: rgb(0.36, 0.22, 0.62),
  green: rgb(0.05, 0.47, 0.35),
};
const TONE_WASH = {
  red: rgb(0.98, 0.93, 0.94),
  amber: rgb(0.99, 0.96, 0.9),
  blue: rgb(0.95, 0.93, 0.99),
  green: rgb(0.91, 0.97, 0.95),
};

const toneOf = (pct) => riskTone(pct);
const colorOf = (pct) => TONE[toneOf(pct)];

/** Same wording as `severity()` on the results screen. */
function severityLabel(pct) {
  if (pct < 40) return "Critical";
  if (pct < 60) return "High";
  if (pct < 80) return "Medium";
  return "Low";
}

// The memo's status column. Drawn as filled circles, because the model emits
// emoji and no standard PDF font has them.
const DOT = {
  "\u{1F534}": TONE.red,
  "\u{1F7E1}": TONE.amber,
  "\u{1F7E2}": TONE.green,
  "\u{1F535}": TONE.blue, // in case the wording ever changes
};

// ── Text sanitising ─────────────────────────────────────────────────────────

const SUBST = {
  "‘": "'", "’": "'", "‚": "'", "“": '"', "”": '"',
  "–": "-", "—": "-", "−": "-", "…": "...", "•": "-",
  " ": " ", " ": " ", " ": " ", "​": "",
  "≈": "~", "≥": ">=", "≤": "<=", "×": "x",
  "→": "->", "←": "<-", "™": "(TM)",
};

/**
 * Everything drawable, nothing else. WinAnsi technically covers most of Latin-1
 * and a handful of the 0x80-0x9F specials, but relying on that means a single
 * stray glyph throws inside pdf-lib and the whole PDF is lost — so anything
 * outside plain ASCII is either substituted above or dropped.
 */
export function winAnsi(input) {
  let out = "";
  for (const ch of String(input == null ? "" : input)) {
    if (Object.prototype.hasOwnProperty.call(SUBST, ch)) {
      out += SUBST[ch];
      continue;
    }
    const code = ch.codePointAt(0);
    if (code === 9) out += "  ";
    else if (code >= 32 && code <= 126) out += ch;
    else if (code >= 0xa1 && code <= 0xff) out += ch; // Latin-1, incl. § © ° · £
    // everything else — emoji, CJK, box drawing, control codes — is dropped
  }
  return out;
}

// ── Markdown → blocks ───────────────────────────────────────────────────────
//
// Only what src/lib/prompt.js asks the model for: headings, bold, italics,
// bullet lists and pipe tables. Anything unrecognised falls through as a
// paragraph, which is the right failure — an unstyled line beats a missing
// section.

function inlineRuns(text) {
  const runs = [];
  // Bold wins over italic, and `code` is drawn as plain text — a monospace face
  // would be a fourth font embed for the two or three spans that ever use it.
  const re = /(\*\*[^*]+\*\*|`[^`]+`|(?:^|(?<=[\s(]))_[^_]+_(?=[\s).,;:!?]|$))/g;
  let last = 0;
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) runs.push({ text: text.slice(last, m.index), bold: false, italic: false });
    const tok = m[0];
    if (tok.startsWith("**")) runs.push({ text: tok.slice(2, -2), bold: true, italic: false });
    else if (tok.startsWith("`")) runs.push({ text: tok.slice(1, -1), bold: false, italic: false });
    else runs.push({ text: tok.slice(1, -1), bold: false, italic: true });
    last = m.index + tok.length;
  }
  if (last < text.length) runs.push({ text: text.slice(last), bold: false, italic: false });
  return runs.filter((r) => r.text !== "").map((r) => ({ ...r, text: winAnsi(r.text) }));
}

function splitCells(line) {
  return line.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());
}

export function parseMarkdown(md) {
  const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }

    // A pipe row only starts a table if a |---| separator follows it.
    if (/^\s*\|/.test(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|?\s*$/.test(lines[i + 1])) {
      const head = splitCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        rows.push(splitCells(lines[i]));
        i++;
      }
      blocks.push({ type: "table", head, rows });
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: Math.min(Math.max(heading[1].length, 2), 4), runs: inlineRuns(heading[2]) });
      i++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(inlineRuns(lines[i].replace(/^\s*[-*]\s+/, "")));
        i++;
      }
      blocks.push({ type: "list", items });
      continue;
    }

    const para = [];
    while (
      i < lines.length &&
      !/^\s*$/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) &&
      !/^#{1,6}\s/.test(lines[i]) &&
      !/^\s*\|/.test(lines[i])
    ) {
      para.push(lines[i].trim());
      i++;
    }

    // A pipe row with no separator under it matches none of the branches above
    // AND is excluded from the paragraph loop, so nothing consumes it and `i`
    // never moves. Take it as-is rather than spinning forever.
    if (!para.length) {
      para.push(lines[i].trim());
      i++;
    }

    blocks.push({ type: "para", runs: inlineRuns(para.join(" ")) });
  }

  return blocks;
}

// ── Layout ──────────────────────────────────────────────────────────────────

class Doc {
  constructor(pdf, fonts) {
    this.pdf = pdf;
    this.fonts = fonts;
    this.pages = [];
    this.newPage();
  }

  newPage() {
    this.page = this.pdf.addPage([PAGE.w, PAGE.h]);
    this.pages.push(this.page);
    this.y = PAGE.h - M.top;
    return this.page;
  }

  /** Reserve vertical space, breaking the page if it will not fit. */
  need(height) {
    if (this.y - height < M.bottom) this.newPage();
  }

  font(bold, italic) {
    if (bold) return this.fonts.bold;
    if (italic) return this.fonts.italic;
    return this.fonts.regular;
  }

  widthOf(runs, size) {
    return runs.reduce((w, r) => w + this.font(r.bold, r.italic).widthOfTextAtSize(r.text, size), 0);
  }

  /**
   * Greedy word wrap that carries style across the break. Runs are split into
   * words rather than measured whole, so a bold span in the middle of a
   * sentence wraps at the same places the surrounding text does.
   */
  wrap(runs, size, maxWidth) {
    const lines = [];
    let line = [];
    let width = 0;

    for (const run of runs) {
      const parts = run.text.split(/(\s+)/).filter((p) => p !== "");
      for (const part of parts) {
        const font = this.font(run.bold, run.italic);
        const w = font.widthOfTextAtSize(part, size);
        const blank = /^\s+$/.test(part);

        // A single token wider than the whole line has no whitespace to break
        // at, so word wrapping cannot help it and it runs off the page. That is
        // not hypothetical: the share link is one 200-character token and it
        // overflowed the right margin of every report. Break it by character.
        if (!blank && w > maxWidth) {
          let chunk = "";
          for (const ch of part) {
            const next = chunk + ch;
            if (width + font.widthOfTextAtSize(next, size) > maxWidth && (chunk || line.length)) {
              if (chunk) {
                line.push({ text: chunk, bold: run.bold, italic: run.italic, w: font.widthOfTextAtSize(chunk, size) });
              }
              lines.push(line);
              line = [];
              width = 0;
              chunk = ch;
            } else {
              chunk = next;
            }
          }
          if (chunk) {
            const cw = font.widthOfTextAtSize(chunk, size);
            line.push({ text: chunk, bold: run.bold, italic: run.italic, w: cw });
            width += cw;
          }
          continue;
        }

        if (width + w > maxWidth && line.length && !blank) {
          lines.push(line);
          line = [];
          width = 0;
        }
        if (blank && !line.length) continue; // no leading space on a wrapped line
        line.push({ text: part, bold: run.bold, italic: run.italic, w });
        width += w;
      }
    }
    if (line.length) lines.push(line);
    return lines.length ? lines : [[]];
  }

  drawLine(line, x, y, size, color) {
    let cursor = x;
    for (const piece of line) {
      this.page.drawText(piece.text, {
        x: cursor,
        y,
        size,
        font: this.font(piece.bold, piece.italic),
        color,
      });
      cursor += piece.w;
    }
  }

  /** Wrapped, page-breaking paragraph. Returns the y it finished at. */
  text(runs, { size = 10, leading = 14, color = INK, x = M.left, width = CONTENT_W, gap = 6 } = {}) {
    for (const line of this.wrap(runs, size, width)) {
      this.need(leading);
      this.y -= leading;
      this.drawLine(line, x, this.y, size, color);
    }
    this.y -= gap;
  }
}

function heading(doc, block) {
  // 12 for a section, matching sectionTitle() — the memo's headings and the
  // document's own sections are the same level of thing, and having the memo's
  // set larger made it read as a document inside the document.
  const size = block.level === 2 ? 12 : 10.5;
  const runs = block.runs.map((r) => ({ ...r, bold: true }));

  // A heading at the foot of a page with its first line of body text on the
  // next one reads as a mistake. Reserve enough for both.
  doc.need(size + 10 + 14 * 2);
  doc.y -= 16;
  for (const line of doc.wrap(runs, size, CONTENT_W)) {
    doc.y -= size + 3;
    doc.drawLine(line, M.left, doc.y, size, BRAND);
  }
  if (block.level === 2) {
    doc.y -= 5;
    doc.page.drawLine({
      start: { x: M.left, y: doc.y },
      end: { x: PAGE.w - M.right, y: doc.y },
      thickness: 0.75,
      color: RULE,
    });
  }
  doc.y -= 6;
}

function bulletList(doc, items) {
  const indent = 14;
  for (const item of items) {
    const lines = doc.wrap(item, 10, CONTENT_W - indent);
    lines.forEach((line, n) => {
      doc.need(14);
      doc.y -= 14;
      if (n === 0) {
        doc.page.drawCircle({ x: M.left + 4, y: doc.y + 3, size: 1.6, color: INK_2 });
      }
      doc.drawLine(line, M.left + indent, doc.y, 10, INK);
    });
    doc.y -= 4;
  }
  doc.y -= 3;
}

/**
 * Column widths from the content rather than a fixed ratio, so the same code
 * lays out both of the memo's tables — "Area | Status | conclusion" wants a
 * narrow middle column, "Gap | Capability | What it removes" wants three even
 * ones. Clamped so one long cell cannot starve the others.
 */
function columnWidths(doc, head, rows) {
  const cols = head.length;
  const demand = new Array(cols).fill(0);

  for (let c = 0; c < cols; c++) {
    demand[c] = doc.fonts.bold.widthOfTextAtSize(winAnsi(head[c]), 9) + 12;
    for (const row of rows) {
      const cell = stripDot(row[c] ?? "").text;
      demand[c] = Math.max(demand[c], Math.min(doc.fonts.regular.widthOfTextAtSize(cell, 9), CONTENT_W * 0.62));
    }
  }

  const total = demand.reduce((a, b) => a + b, 0) || 1;
  const min = 46;
  let widths = demand.map((d) => Math.max(min, (d / total) * CONTENT_W));
  const over = widths.reduce((a, b) => a + b, 0) / CONTENT_W;
  if (over > 1) widths = widths.map((w) => w / over);
  return widths;
}

function stripDot(cell) {
  let color = null;
  let text = String(cell ?? "");
  for (const [glyph, c] of Object.entries(DOT)) {
    if (text.includes(glyph)) {
      color = c;
      text = text.split(glyph).join("");
    }
  }
  return { text: winAnsi(text).trim(), color };
}

function table(doc, block) {
  const widths = columnWidths(doc, block.head, block.rows);
  const pad = 5;
  const size = 9;
  const leading = 12;

  const drawHeader = () => {
    const h = leading + pad * 2;
    doc.need(h + leading);
    doc.y -= h;
    doc.page.drawRectangle({
      x: M.left, y: doc.y, width: CONTENT_W, height: h,
      color: TINT, borderColor: RULE, borderWidth: 0.75,
    });
    let x = M.left;
    block.head.forEach((cell, c) => {
      doc.drawLine(
        [{ text: winAnsi(cell), bold: true, italic: false, w: 0 }].map((p) => ({
          ...p, w: doc.fonts.bold.widthOfTextAtSize(p.text, size),
        })),
        x + pad, doc.y + pad + 2, size, INK_2,
      );
      x += widths[c];
    });
  };

  drawHeader();

  block.rows.forEach((row, index) => {
    const cells = row.map((cell) => stripDot(cell));
    const wrapped = cells.map((cell, c) =>
      doc.wrap(inlineRuns(cell.text), size, widths[c] - pad * 2 - (cell.color ? 12 : 0)),
    );
    const height = Math.max(...wrapped.map((w) => w.length)) * leading + pad * 2;

    // A row that would straddle the break moves whole, and the header repeats
    // above it — a headerless continuation of a three-column table is unreadable.
    if (doc.y - height < M.bottom) {
      doc.newPage();
      drawHeader();
    }

    doc.y -= height;
    doc.page.drawRectangle({
      x: M.left, y: doc.y, width: CONTENT_W, height,
      color: index % 2 ? TINT_2 : rgb(1, 1, 1),
      borderColor: RULE, borderWidth: 0.75,
    });

    let x = M.left;
    wrapped.forEach((lines, c) => {
      let textX = x + pad;
      if (cells[c].color) {
        doc.page.drawCircle({ x: x + pad + 4, y: doc.y + height - pad - 6, size: 4, color: cells[c].color });
        textX += 12;
      }
      lines.forEach((line, n) => {
        doc.drawLine(line, textX, doc.y + height - pad - leading + 3 - n * leading, size, INK);
      });
      x += widths[c];
    });
  });

  doc.y -= 10;
}

// ── Graphics ────────────────────────────────────────────────────────────────
//
// Everything the results screen draws in SVG and CSS, redrawn as vectors. Not
// screenshots: the PDF stays a few tens of KB, prints at any size, and the text
// inside it stays selectable and searchable.
//
// These use raw content-stream operators rather than the drawRectangle-style
// helpers wherever a stroked arc is involved, because pdf-lib has no arc
// primitive and its SVG path support would mean flipping into SVG coordinates
// for one shape. Operators are in PDF user space (y up), same as everything
// else here.

/**
 * A stroked arc, built from cubic Béziers — the standard circular
 * approximation, one segment per 90 degrees or less, which is accurate to
 * within a fraction of a point at these radii.
 */
function arc(page, cx, cy, radius, from, to, color, width) {
  const segments = Math.max(1, Math.ceil(Math.abs(to - from) / (Math.PI / 2)));
  const step = (to - from) / segments;
  const k = (4 / 3) * Math.tan(step / 4);
  const ops = [
    pushGraphicsState(),
    setStrokingColor(color),
    setLineWidth(width),
    setLineCap(LineCapStyle.Round),
    moveTo(cx + radius * Math.cos(from), cy + radius * Math.sin(from)),
  ];

  for (let i = 0; i < segments; i++) {
    const a = from + step * i;
    const b = a + step;
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    ops.push(
      appendBezierCurve(
        cx + radius * (ca - k * sa), cy + radius * (sa + k * ca),
        cx + radius * (cb + k * sb), cy + radius * (sb - k * cb),
        cx + radius * cb, cy + radius * sb,
      ),
    );
  }

  ops.push(stroke(), popGraphicsState());
  page.pushOperators(...ops);
}

/** The score ring, matching ScoreRing.jsx: track, progress arc, number, caption. */
function scoreRing(doc, cx, cy, radius, score, tone) {
  const width = 11;
  const color = TONE[tone] ?? TONE.blue;
  arc(doc.page, cx, cy, radius, 0, Math.PI * 2, RULE, width);
  if (score > 0) {
    // Clockwise from twelve o'clock, like the SVG version.
    const start = Math.PI / 2;
    arc(doc.page, cx, cy, radius, start, start - (Math.PI * 2 * score) / 100, color, width);
  }

  const big = String(score);
  doc.page.drawText(big, {
    x: cx - doc.fonts.bold.widthOfTextAtSize(big, 30) / 2,
    y: cy - 4,
    size: 30,
    font: doc.fonts.bold,
    color: INK,
  });
  const cap = "out of 100";
  doc.page.drawText(cap, {
    x: cx - doc.fonts.regular.widthOfTextAtSize(cap, 8) / 2,
    y: cy - 19,
    size: 8,
    font: doc.fonts.regular,
    color: MUTED,
  });
}

/** A tinted capsule: severity labels, band names, regulation chips. */
function pill(doc, x, y, text, tone, { size = 8, bold = true } = {}) {
  const font = bold ? doc.fonts.bold : doc.fonts.regular;
  const label = winAnsi(text);
  const w = font.widthOfTextAtSize(label, size) + 12;
  const h = size + 7;
  doc.page.drawRectangle({
    x, y, width: w, height: h,
    color: TONE_WASH[tone] ?? TINT,
    borderColor: TONE[tone] ?? RULE,
    borderWidth: 0.6,
  });
  doc.page.drawText(label, { x: x + 6, y: y + 5, size, font, color: TONE[tone] ?? INK_2 });
  return w;
}

/** The headline block: ring, band, verdict, applicable regulations. */
function scorePanel(doc, r) {
  const h = 118;
  doc.need(h);
  doc.y -= h;
  const top = doc.y + h;

  doc.page.drawRectangle({
    x: M.left, y: doc.y, width: CONTENT_W, height: h,
    color: TINT_2, borderColor: RULE, borderWidth: 0.75,
  });

  scoreRing(doc, M.left + 62, doc.y + h / 2, 38, r.overall, r.band.tone);

  const textX = M.left + 128;
  const textW = CONTENT_W - (textX - M.left) - 16;
  let ty = top - 22;

  pill(doc, textX, ty - 4, r.band.label, r.band.tone, { size: 9 });
  ty -= 22;

  for (const line of doc.wrap(inlineRuns(r.band.verdict), 9, textW)) {
    doc.drawLine(line, textX, ty, 9, INK_2);
    ty -= 12;
  }

  ty -= 4;
  let chipX = textX;
  for (const reg of r.regulations ?? []) {
    const label = winAnsi(reg.label ?? "");
    if (!label) continue;
    const w = doc.fonts.regular.widthOfTextAtSize(label, 7.5) + 10;
    if (chipX + w > M.left + CONTENT_W - 10) break;
    doc.page.drawRectangle({
      x: chipX, y: ty - 3, width: w, height: 13,
      color: TINT, borderColor: RULE, borderWidth: 0.5,
    });
    doc.page.drawText(label, { x: chipX + 5, y: ty + 1, size: 7.5, font: doc.fonts.regular, color: INK_2 });
    chipX += w + 5;
  }

  doc.y -= 12;
}

/** The four-segment band scale, with the one you landed in filled. */
function bandScale(doc, bands, activeId) {
  const h = 30;
  const gap = 6;
  const w = (CONTENT_W - gap * (bands.length - 1)) / bands.length;
  doc.need(h + 8);
  doc.y -= h;

  bands.forEach((b, i) => {
    const x = M.left + i * (w + gap);
    const on = b.id === activeId;
    doc.page.drawRectangle({
      x, y: doc.y, width: w, height: h,
      color: on ? TONE_WASH[b.tone] : rgb(1, 1, 1),
      borderColor: on ? TONE[b.tone] : RULE,
      borderWidth: on ? 1.1 : 0.6,
    });
    const name = winAnsi(b.label);
    const range = `${b.min}-${b.max}`;
    doc.page.drawText(name, {
      x: x + 7, y: doc.y + h - 13, size: 7.5,
      font: on ? doc.fonts.bold : doc.fonts.regular,
      color: on ? TONE[b.tone] : MUTED,
    });
    doc.page.drawText(range, {
      x: x + 7, y: doc.y + 6, size: 7.5, font: doc.fonts.regular,
      color: on ? TONE[b.tone] : MUTED,
    });
  });

  doc.y -= 14;
}

/** The four summary tiles from the results screen. */
function tiles(doc, cells) {
  const h = 54;
  const gap = 8;
  const w = (CONTENT_W - gap * (cells.length - 1)) / cells.length;
  doc.need(h + 10);
  doc.y -= h;

  cells.forEach((c, i) => {
    const x = M.left + i * (w + gap);
    doc.page.drawRectangle({
      x, y: doc.y, width: w, height: h,
      color: rgb(1, 1, 1), borderColor: RULE, borderWidth: 0.75,
    });
    doc.page.drawText(winAnsi(c.label.toUpperCase()), {
      x: x + 7, y: doc.y + h - 13, size: 6.5, font: doc.fonts.bold, color: MUTED,
    });

    // The value shrinks rather than overflowing: "Supplier Management" is a
    // legitimate value for the weakest-area tile and it is not a short word.
    let size = c.small ? 10 : 16;
    while (size > 6.5 && doc.fonts.bold.widthOfTextAtSize(winAnsi(c.value), size) > w - 14) size -= 0.5;
    doc.page.drawText(winAnsi(c.value), {
      x: x + 7, y: doc.y + h - 32, size, font: doc.fonts.bold, color: c.color ?? INK,
    });

    const note = doc.wrap(inlineRuns(c.note ?? ""), 6.5, w - 14).slice(0, 2);
    note.forEach((line, n) => doc.drawLine(line, x + 7, doc.y + 12 - n * 8, 6.5, MUTED));
  });

  doc.y -= 14;
}

/** One domain: name, severity, percentage, bar, the answer given, the exposure. */
function domainRow(doc, d) {
  const tone = toneOf(d.pct);
  const color = TONE[tone];
  const answer = doc.wrap(inlineRuns(`You said: **${d.answer}**`), 8, CONTENT_W - 8);
  const pain = doc.wrap(inlineRuns(d.pain ?? ""), 8, CONTENT_W - 8);
  const height = 15 + 7 + 4 + (answer.length + pain.length) * 10 + 11;

  doc.need(height + 4);
  doc.y -= height;
  const top = doc.y + height;

  doc.page.drawText(winAnsi(d.domain), {
    x: M.left, y: top - 10, size: 9.5, font: doc.fonts.bold, color: INK,
  });
  const pctLabel = `${d.pct}%`;
  doc.page.drawText(pctLabel, {
    x: M.left + CONTENT_W - doc.fonts.bold.widthOfTextAtSize(pctLabel, 9.5),
    y: top - 10, size: 9.5, font: doc.fonts.bold, color,
  });
  const sevW = doc.fonts.bold.widthOfTextAtSize(severityLabel(d.pct), 7) + 12;
  pill(doc, M.left + CONTENT_W - doc.fonts.bold.widthOfTextAtSize(pctLabel, 9.5) - sevW - 8,
    top - 12, severityLabel(d.pct), tone, { size: 7 });

  // The bar. A 0% domain still shows a sliver, exactly as the screen does —
  // an empty track reads as "not assessed" rather than "assessed as absent".
  const barY = top - 22;
  doc.page.drawRectangle({ x: M.left, y: barY, width: CONTENT_W, height: 5, color: TINT });
  doc.page.drawRectangle({
    x: M.left, y: barY, width: Math.max((CONTENT_W * d.pct) / 100, 3), height: 5, color,
  });

  let ty = barY - 11;
  for (const line of answer) {
    doc.drawLine(line, M.left, ty, 8, INK_2);
    ty -= 10;
  }
  for (const line of pain) {
    doc.drawLine(line, M.left, ty, 8, MUTED);
    ty -= 10;
  }
  if (d.clause) {
    doc.page.drawText(winAnsi(`Clause exposure · ${d.clause}`), {
      x: M.left, y: ty, size: 7, font: doc.fonts.regular, color: MUTED,
    });
  }
  doc.y -= 6;
}

/** You against the segment median, as a track with two markers. */
function benchmark(doc, r) {
  const h = 42;
  doc.need(h + 10);
  doc.y -= h;
  const trackY = doc.y + 18;

  const delta = `${r.vsBenchmark >= 0 ? "+" : ""}${r.vsBenchmark} pts`;
  doc.page.drawText("Against comparable companies", {
    x: M.left, y: doc.y + h - 8, size: 9, font: doc.fonts.bold, color: INK,
  });
  doc.page.drawText(delta, {
    x: M.left + CONTENT_W - doc.fonts.bold.widthOfTextAtSize(delta, 9),
    y: doc.y + h - 8, size: 9, font: doc.fonts.bold,
    color: r.vsBenchmark >= 0 ? TONE.green : TONE.amber,
  });

  doc.page.drawRectangle({ x: M.left, y: trackY, width: CONTENT_W, height: 5, color: TINT });

  const at = (pct) => M.left + (CONTENT_W * Math.min(100, Math.max(0, pct))) / 100;
  // Peer marker: a thin neutral tick. You: a filled brand dot, drawn second so
  // it wins when the two land on the same point.
  doc.page.drawRectangle({ x: at(r.benchmark) - 1, y: trackY - 3, width: 2, height: 11, color: MUTED });
  doc.page.drawCircle({ x: at(r.overall), y: trackY + 2.5, size: 5, color: BRAND });

  doc.page.drawText(winAnsi(`You · ${r.overall}`), {
    x: M.left, y: trackY - 15, size: 7.5, font: doc.fonts.bold, color: INK_2,
  });
  const peer = winAnsi(`Typical · ${r.benchmark}`);
  doc.page.drawText(peer, {
    x: M.left + CONTENT_W - doc.fonts.regular.widthOfTextAtSize(peer, 7.5),
    y: trackY - 15, size: 7.5, font: doc.fonts.regular, color: MUTED,
  });

  doc.y -= 10;
}

/**
 * A clickable label rather than a printed URL.
 *
 * The share link is a ~250-character base64 payload. Printed, it wrapped across
 * five lines of noise that nobody could ever retype, so it was taking up the
 * end of the report to no purpose. As an annotation the address lives in the
 * PDF's link table and the page shows a sentence.
 */
function linkLine(doc, pdf, label, url, size = 8) {
  const text = winAnsi(label);
  const width = doc.fonts.bold.widthOfTextAtSize(text, size);
  doc.need(size + 6);
  doc.y -= size + 4;

  doc.page.drawText(text, { x: M.left, y: doc.y, size, font: doc.fonts.bold, color: BRAND });
  doc.page.drawLine({
    start: { x: M.left, y: doc.y - 1.5 },
    end: { x: M.left + width, y: doc.y - 1.5 },
    thickness: 0.5,
    color: BRAND,
  });

  const annot = pdf.context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [M.left, doc.y - 3, M.left + width, doc.y + size],
    Border: [0, 0, 0],
    A: { Type: "Action", S: "URI", URI: PDFString.of(url) },
  });
  const annots = doc.page.node.lookup(PDFName.of("Annots"));
  if (annots) annots.push(pdf.context.register(annot));
  else doc.page.node.set(PDFName.of("Annots"), pdf.context.obj([pdf.context.register(annot)]));
}

function sectionTitle(doc, text) {
  doc.need(24 + 14);
  doc.y -= 20;
  doc.page.drawText(winAnsi(text), {
    x: M.left, y: doc.y, size: 12, font: doc.fonts.bold, color: BRAND,
  });
  doc.y -= 5;
  doc.page.drawLine({
    start: { x: M.left, y: doc.y }, end: { x: PAGE.w - M.right, y: doc.y },
    thickness: 0.75, color: RULE,
  });
  doc.y -= 8;
}

function factsTable(doc, facts) {
  const labelW = CONTENT_W * 0.36;
  const pad = 5;
  const size = 9.5;
  const leading = 12;

  for (const [label, value] of facts) {
    const lines = doc.wrap(inlineRuns(value), size, CONTENT_W - labelW - pad * 2);
    const height = lines.length * leading + pad * 2;
    doc.need(height);
    doc.y -= height;

    doc.page.drawRectangle({ x: M.left, y: doc.y, width: labelW, height, color: TINT_2, borderColor: RULE, borderWidth: 0.75 });
    doc.page.drawRectangle({ x: M.left + labelW, y: doc.y, width: CONTENT_W - labelW, height, borderColor: RULE, borderWidth: 0.75 });

    doc.page.drawText(winAnsi(label), {
      x: M.left + pad, y: doc.y + height - pad - leading + 3, size, font: doc.fonts.regular, color: INK_2,
    });
    lines.forEach((line, n) => {
      doc.drawLine(line, M.left + labelW + pad, doc.y + height - pad - leading + 3 - n * leading, size, INK);
    });
  }
  doc.y -= 12;
}

// ── The document ────────────────────────────────────────────────────────────

/**
 * @returns {Promise<Uint8Array>} the PDF bytes.
 */
export async function renderReportPdf(lead) {
  const pdf = await PDFDocument.create();
  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    italic: await pdf.embedFont(StandardFonts.HelveticaOblique),
  };

  const company = String(lead.company || "").trim();
  pdf.setTitle(`Orcanos Gap Scanner${company ? " - " + company : ""}`);
  pdf.setAuthor("Orcanos Ltd.");
  pdf.setSubject("Compliance readiness assessment");
  pdf.setProducer("Orcanos Gap Scanner");

  const doc = new Doc(pdf, fonts);

  // Title
  doc.y -= 22;
  doc.page.drawText(winAnsi("Orcanos Gap Scanner"), {
    x: M.left, y: doc.y, size: 20, font: fonts.bold, color: BRAND,
  });
  doc.y -= 15;
  doc.page.drawText(
    winAnsi("Compliance readiness assessment" + (company ? "  ·  " + company : "")),
    { x: M.left, y: doc.y, size: 10, font: fonts.regular, color: MUTED },
  );
  doc.y -= 16;

  const money = (n) => "$" + Number(n).toLocaleString("en-US");
  const r = lead.results;

  // Who and when. Short, because everything the reader wants is below it.
  const facts = [];
  if (lead.name || lead.email) facts.push(["Assessed by", [lead.name, lead.email].filter(Boolean).join(", ")]);
  if (r?.summary) {
    facts.push(["Product", [r.summary.product, r.summary.stage, r.summary.size].filter(Boolean).join(" · ")]);
    if (r.summary.deadline) facts.push(["Next audit or submission", r.summary.deadline]);
  }
  facts.push(["Completed", String(lead.completedAt || new Date().toISOString()).slice(0, 10)]);
  factsTable(doc, facts);

  // ── The graphics ──────────────────────────────────────────────────────────
  // Everything on the results screen, in the order the screen shows it, so the
  // PDF and the page tell the same story in the same sequence. Guarded as a
  // whole: with no `results` (an older row being re-rendered, say) the memo
  // still produces a complete document on its own.
  if (r) {
    scorePanel(doc, r);
    if (Array.isArray(lead.bands) && lead.bands.length) bandScale(doc, lead.bands, r.band.id);

    tiles(doc, [
      {
        label: "Audit risk",
        value: `${r.auditRisk}/10`,
        note: r.summary?.deadline ?? "",
        color: r.auditRisk >= 7 ? TONE.red : r.auditRisk >= 4 ? TONE.amber : TONE.green,
      },
      { label: "Manual effort", value: String(r.effort.hoursPerWeek), note: "hours per week on quality admin" },
      { label: "Weakest area", value: r.weakest[0]?.domain ?? "-", small: true, note: `${r.weakest[0]?.pct ?? 0}% maturity` },
      {
        label: "Systems in use",
        value: String(r.fragmentation?.count ?? 0),
        note:
          r.fragmentation?.verdict === "fragmented"
            ? "evidence split across tools"
            : r.fragmentation?.verdict === "single-system"
              ? "one dedicated platform"
              : "for the whole quality system",
      },
    ]);

    if (r.weakest.some((d) => d.remediation)) {
      sectionTitle(doc, "Quick wins you can start today");
      r.weakest.forEach((d, i) => {
        if (!d.remediation) return;
        const body = doc.wrap(inlineRuns(d.remediation), 9, CONTENT_W - 26);
        doc.need(14 + body.length * 11 + 8);
        doc.y -= 12;
        doc.page.drawCircle({ x: M.left + 7, y: doc.y + 3, size: 8, color: TINT });
        doc.page.drawText(String(i + 1), {
          x: M.left + 4.6, y: doc.y, size: 8, font: doc.fonts.bold, color: BRAND,
        });
        doc.page.drawText(winAnsi(d.domain), {
          x: M.left + 26, y: doc.y, size: 9.5, font: doc.fonts.bold, color: INK,
        });
        doc.y -= 12;
        for (const line of body) {
          doc.drawLine(line, M.left + 26, doc.y, 9, INK_2);
          doc.y -= 11;
        }
        doc.y -= 4;
      });
    }

    sectionTitle(doc, "Highest risk areas");
    // All of them, not the six the screen collapses to — a printed report that
    // silently drops half its findings is worse than a long one.
    for (const d of r.sortedDomains) domainRow(doc, d);

    sectionTitle(doc, "Estimated cost of manual quality work");
    doc.need(30);
    doc.y -= 22;
    doc.page.drawText(money(r.effort.annualCost), {
      x: M.left, y: doc.y, size: 22, font: doc.fonts.bold, color: BRAND,
    });
    doc.page.drawText("per year in quality administration", {
      x: M.left + doc.fonts.bold.widthOfTextAtSize(money(r.effort.annualCost), 22) + 8,
      y: doc.y + 4, size: 9, font: doc.fonts.regular, color: MUTED,
    });
    doc.y -= 8;
    doc.text(
      inlineRuns(
        `**${r.effort.hoursPerWeek} hrs/week** x 46 working weeks x $${r.effort.rate}/hr blended. ` +
          "The hours come from your answers - only the gaps generate effort.",
      ),
      { size: 8, leading: 10, color: MUTED, gap: 6 },
    );

    if (r.effort.lines.length) {
      doc.need(20);
      doc.y -= 14;
      let chipX = M.left;
      for (const line of r.effort.lines.slice(0, 6)) {
        const label = winAnsi(`${line.domain} · ${line.hours}h`);
        const w = doc.fonts.regular.widthOfTextAtSize(label, 7.5) + 12;
        if (chipX + w > M.left + CONTENT_W) break;
        doc.page.drawRectangle({
          x: chipX, y: doc.y - 4, width: w, height: 14, color: TINT, borderColor: RULE, borderWidth: 0.5,
        });
        doc.page.drawText(label, { x: chipX + 6, y: doc.y, size: 7.5, font: doc.fonts.regular, color: INK_2 });
        chipX += w + 5;
      }
      doc.y -= 10;
    }

    benchmark(doc, r);
    if (lead.benchmarkSource) {
      doc.text(inlineRuns(lead.benchmarkSource), { size: 7, leading: 9, color: MUTED, gap: 6 });
    }

    sectionTitle(doc, "Auditor's memo");
  }

  for (const block of parseMarkdown(lead.markdown)) {
    if (block.type === "heading") heading(doc, block);
    else if (block.type === "list") bulletList(doc, block.items);
    else if (block.type === "table") table(doc, block);
    else doc.text(block.runs);
  }

  // The disclaimer is not optional (rule 8 in CLAUDE.md). A PDF gets forwarded
  // inside the prospect's company, so it travels further than the page it came
  // from and needs the qualification more, not less.
  doc.y -= 10;
  doc.need(52);
  doc.page.drawLine({
    start: { x: M.left, y: doc.y }, end: { x: PAGE.w - M.right, y: doc.y },
    thickness: 0.75, color: RULE,
  });
  doc.y -= 4;
  if (lead.shareUrl) {
    linkLine(doc, pdf, "Open the full interactive result", lead.shareUrl, 8);
    doc.y -= 4;
  }
  doc.text(
    inlineRuns(
      "This assessment is a self-reported maturity indicator, not a regulatory audit, certification, or legal advice. " +
        "Scores and cost estimates are derived from the answers given and should be verified against your actual records " +
        "before any decision is taken on them.",
    ),
    { size: 7.5, leading: 10, color: MUTED, gap: 4 },
  );
  doc.text(inlineRuns("© 2026 Orcanos Ltd."), { size: 7.5, leading: 10, color: MUTED, gap: 0 });

  // Page numbers last, once the total is known.
  doc.pages.forEach((page, n) => {
    const label = winAnsi(`${n + 1} of ${doc.pages.length}`);
    page.drawText(label, {
      x: PAGE.w - M.right - fonts.regular.widthOfTextAtSize(label, 7.5),
      y: M.bottom - 26,
      size: 7.5,
      font: fonts.regular,
      color: MUTED,
    });
  });

  return pdf.save();
}

/** `Gap Scanner - Acme Cardio - 2026-08-04.pdf`, safe on every filesystem. */
export function pdfFilename(lead) {
  const who = String(lead.company || lead.email || "report").trim() || "report";
  const when = String(lead.completedAt || new Date().toISOString()).slice(0, 10);
  // Only what Windows and Content-Disposition actually reject. Spaces and
  // hyphens are fine, and the name reads better keeping them.
  return `Gap Scanner - ${who} - ${when}.pdf`.replace(/[\\/:*?"<>|\x00-\x1f]/g, "-");
}
