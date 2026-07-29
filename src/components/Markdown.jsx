// Minimal markdown renderer tuned for the report format we ask Claude for:
// ## headings, bullets, **bold**, and pipe tables with 🔴🟡🟢 status cells.
// Renders progressively — half a table streams in without breaking layout.

function inline(text) {
  const parts = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  let m;
  let k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<strong key={`b${k++}`}>{m[1]}</strong>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length ? parts : text;
}

function isSeparator(line) {
  return /^\|[\s:|-]+\|?\s*$/.test(line.trim());
}

function parseRow(line) {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());
}

function Table({ lines }) {
  const rows = lines.filter((l) => !isSeparator(l)).map(parseRow);
  if (!rows.length) return null;
  const [head, ...body] = rows;
  return (
    <div className="md-table-wrap">
      <table>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, ri) => (
            <tr key={ri}>
              {row.map((cell, ci) => {
                const status = /^[🔴🟡🟢]$/u.test(cell);
                return (
                  <td key={ci} className={status ? "status" : undefined}>
                    {inline(cell)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Markdown({ text, streaming }) {
  if (!text) return null;
  const lines = text.split("\n");
  const out = [];
  let i = 0;
  let bullets = null;

  const flushBullets = () => {
    if (bullets?.length) {
      out.push(
        <ul key={`ul${out.length}`}>
          {bullets.map((b, n) => (
            <li key={n}>{inline(b)}</li>
          ))}
        </ul>,
      );
    }
    bullets = null;
  };

  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();

    if (t.startsWith("|")) {
      flushBullets();
      const block = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        block.push(lines[i]);
        i++;
      }
      out.push(<Table key={`t${out.length}`} lines={block} />);
      continue;
    }

    if (t.startsWith("### ")) {
      flushBullets();
      out.push(<h3 key={out.length}>{inline(t.slice(4))}</h3>);
    } else if (t.startsWith("## ")) {
      flushBullets();
      out.push(<h2 key={out.length}>{inline(t.slice(3))}</h2>);
    } else if (t.startsWith("# ")) {
      flushBullets();
      out.push(<h2 key={out.length}>{inline(t.slice(2))}</h2>);
    } else if (/^[-*•]\s+/.test(t)) {
      bullets = bullets ?? [];
      bullets.push(t.replace(/^[-*•]\s+/, ""));
    } else if (t === "") {
      flushBullets();
    } else {
      flushBullets();
      out.push(<p key={out.length}>{inline(t)}</p>);
    }
    i++;
  }
  flushBullets();

  return (
    <div className="md">
      {out}
      {streaming && <span className="cursor" aria-hidden="true" />}
    </div>
  );
}
