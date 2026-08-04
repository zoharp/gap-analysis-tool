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
// and placed by hand. Keep it that way. It is ~1s per report and it cannot fail
// for environmental reasons.
//
// Fonts are the three standard ones, which carry WinAnsi and nothing else — so
// every string goes through winAnsi() before it is drawn. An unmapped character
// makes pdf-lib throw mid-document, which would lose the whole file.
// ─────────────────────────────────────────────────────────────────────────────

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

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

// The memo's status column. Drawn as filled circles, because the model emits
// emoji and no standard PDF font has them.
const DOT = {
  "\u{1F534}": rgb(0.78, 0.16, 0.23), // red
  "\u{1F7E1}": rgb(0.85, 0.62, 0.05), // amber
  "\u{1F7E2}": rgb(0.05, 0.47, 0.35), // green
  "\u{1F535}": rgb(0.2, 0.35, 0.7), // blue, in case the wording ever changes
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
  const size = block.level === 2 ? 13 : 11;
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
  const facts = [];
  if (Number.isFinite(lead.score)) {
    facts.push(["Readiness score", `${lead.score} / 100${lead.band ? ` (${lead.band})` : ""}`]);
  }
  if (Number.isFinite(lead.auditRisk)) facts.push(["Audit risk", `${lead.auditRisk} / 10`]);
  if (Number.isFinite(lead.annualCost)) facts.push(["Modelled manual quality admin", `${money(lead.annualCost)} / year`]);
  if (lead.weakest) facts.push(["Weakest areas", String(lead.weakest)]);
  if (lead.name || lead.email) facts.push(["Assessed by", [lead.name, lead.email].filter(Boolean).join(", ")]);
  facts.push(["Completed", String(lead.completedAt || new Date().toISOString()).slice(0, 10)]);
  factsTable(doc, facts);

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
    doc.text(inlineRuns("Full interactive result: " + lead.shareUrl), { size: 7.5, leading: 10, color: MUTED, gap: 2 });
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
