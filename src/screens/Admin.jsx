import { useCallback, useEffect, useRef, useState } from "react";
import { adminCall } from "../lib/api.js";

/**
 * The internal view of the leads table, at #admin.
 *
 * Not linked from anywhere — it is reachable by typing the hash, and by nothing
 * else. That is not the security control (the password on /api/admin is), it
 * just keeps it off the marketing asset a prospect is looking at.
 *
 * The token lives in sessionStorage rather than localStorage on purpose: it
 * dies with the tab. It is signed with ADMIN_PASSWORD server-side, so changing
 * the password invalidates every one already issued.
 */
const TOKEN_KEY = "gap_admin_token";

function readToken() {
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved?.token || saved.expiresAt < Date.now()) {
      sessionStorage.removeItem(TOKEN_KEY);
      return null;
    }
    return saved.token;
  } catch {
    return null;
  }
}

const fmtDate = (v) =>
  v ? new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "";
const fmtMoney = (v) => (Number.isFinite(v) ? "$" + v.toLocaleString() : "");
const fmtSize = (v) => (Number.isFinite(v) ? Math.round(v / 1024) + " KB" : "");

/** Same thresholds as the score bands, so a row cannot disagree with a report. */
function scoreTone(score) {
  if (!Number.isFinite(score)) return "";
  if (score < 40) return "tone-red";
  if (score < 60) return "tone-amber";
  if (score < 80) return "tone-blue";
  return "tone-green";
}

export default function Admin() {
  const [token, setToken] = useState(readToken);
  const [password, setPassword] = useState("");
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState("idle"); // idle|loading|ready|error
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [completedOnly, setCompletedOnly] = useState(false);
  const [withReport, setWithReport] = useState(false);

  // The open PDF, as an object URL. Revoked on close and on unmount — a blob
  // URL holds the whole file in memory until it is.
  const [viewing, setViewing] = useState(null);
  const [pdfError, setPdfError] = useState("");
  const [busyRow, setBusyRow] = useState("");
  const urlRef = useRef("");

  const releasePdf = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = "";
    setViewing(null);
  }, []);

  useEffect(() => releasePdf, [releasePdf]);

  function signOut() {
    sessionStorage.removeItem(TOKEN_KEY);
    releasePdf();
    setToken(null);
    setRows([]);
    setTotal(0);
    setState("idle");
  }

  const load = useCallback(
    async (activeToken, filters) => {
      setState("loading");
      setError("");
      try {
        const data = await adminCall({ action: "list", token: activeToken, ...filters });
        setRows(data.rows ?? []);
        setTotal(data.total ?? 0);
        setState("ready");
      } catch (err) {
        if (err.status === 401) {
          signOut();
          setError("Session expired. Sign in again.");
          return;
        }
        setError(err.message);
        setState("error");
      }
    },
    // signOut is stable enough for this screen; re-creating load on every render
    // would restart the fetch on each keystroke in the search box.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (token) load(token, { q, completedOnly, withReport });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function signIn(e) {
    e.preventDefault();
    setState("loading");
    setError("");
    try {
      const data = await adminCall({ action: "login", password });
      sessionStorage.setItem(TOKEN_KEY, JSON.stringify(data));
      setPassword("");
      setToken(data.token);
    } catch (err) {
      setError(err.message);
      setState("error");
    }
  }

  function search(e) {
    e.preventDefault();
    load(token, { q, completedOnly, withReport });
  }

  /**
   * Fetch the PDF as base64 and turn it into a blob URL. The bytes never touch
   * a third party and the URL is scoped to this document, so closing the tab
   * takes the file with it.
   */
  async function openPdf(row, mode) {
    setBusyRow(row.session_id);
    setPdfError("");
    try {
      const data = await adminCall({ action: "pdf", token, sessionId: row.session_id });
      const bytes = Uint8Array.from(atob(data.pdf), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));

      if (mode === "download") {
        const a = document.createElement("a");
        a.href = url;
        a.download = data.filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        // Not revoked immediately: Safari cancels an in-flight download if the
        // URL goes away too soon.
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }

      releasePdf();
      urlRef.current = url;
      setViewing({ url, filename: data.filename, row });
    } catch (err) {
      if (err.status === 401) {
        signOut();
        setError("Session expired. Sign in again.");
        return;
      }
      setPdfError(err.message);
    } finally {
      setBusyRow("");
    }
  }

  // ── Sign in ───────────────────────────────────────────────────────────────
  if (!token) {
    return (
      <div className="wrap-narrow sec">
        <div className="eyebrow">Internal</div>
        <h2 style={{ marginBottom: 6 }}>Gap Scanner records</h2>
        <p className="muted" style={{ marginBottom: 22 }}>
          Leads, scores and the generated reports. Orcanos staff only.
        </p>

        <form className="card" onSubmit={signIn}>
          <label className="field">
            <span className="field-label">Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              autoComplete="current-password"
            />
          </label>
          {error && <p className="err" style={{ marginTop: 10 }}>{error}</p>}
          <button
            className="btn btn-primary"
            style={{ marginTop: 14 }}
            disabled={state === "loading" || !password}
          >
            {state === "loading" ? "Checking…" : "Sign in"}
          </button>
        </form>
      </div>
    );
  }

  // ── The table ─────────────────────────────────────────────────────────────
  return (
    <div className="wrap sec admin">
      <div className="admin-head">
        <div>
          <div className="eyebrow">Internal</div>
          <h2 style={{ marginBottom: 4 }}>Gap Scanner records</h2>
          <p className="muted" style={{ margin: 0 }}>
            {state === "loading"
              ? "Loading…"
              : `${rows.length} shown${total > rows.length ? ` of ${total}` : ""}`}
          </p>
        </div>
        <button className="btn btn-ghost" onClick={signOut}>
          Sign out
        </button>
      </div>

      <form className="admin-filters" onSubmit={search}>
        <input
          type="text"
          placeholder="Search email, company or name"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <label className="admin-check">
          <input
            type="checkbox"
            checked={completedOnly}
            onChange={(e) => setCompletedOnly(e.target.checked)}
          />
          <span>Completed only</span>
        </label>
        <label className="admin-check">
          <input
            type="checkbox"
            checked={withReport}
            onChange={(e) => setWithReport(e.target.checked)}
          />
          <span>Has a report</span>
        </label>
        <button className="btn btn-primary" disabled={state === "loading"}>
          Apply
        </button>
      </form>

      {error && <p className="err">{error}</p>}
      {pdfError && <p className="err">{pdfError}</p>}

      <div className="admin-scroll">
        <table className="admin-table">
          <thead>
            <tr>
              <th>When</th>
              <th>Company</th>
              <th>Contact</th>
              <th className="num">Score</th>
              <th className="num">Risk</th>
              <th className="num">Cost/yr</th>
              <th>Stage</th>
              <th>Report</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.session_id}>
                <td className="nowrap">{fmtDate(row.created_at)}</td>
                <td>
                  <span className="strong">{row.company || "—"}</span>
                  {row.demo_clicked && <span className="chip chip-hot">demo</span>}
                </td>
                <td>
                  {row.name && <div>{row.name}</div>}
                  <a href={`mailto:${row.email}`} className="muted-link">
                    {row.email}
                  </a>
                </td>
                <td className="num">
                  {Number.isFinite(row.score) ? (
                    <span className={`band-dot ${scoreTone(row.score)}`}>{row.score}</span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="num">{Number.isFinite(row.audit_risk) ? `${row.audit_risk}/10` : "—"}</td>
                <td className="num">{fmtMoney(row.annual_cost) || "—"}</td>
                <td>
                  <span className={`pill ${row.stage === "completed" ? "pill-done" : ""}`}>
                    {row.stage || "started"}
                  </span>
                </td>
                <td className="nowrap">
                  {row.report_pdf_name ? (
                    <>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => openPdf(row, "view")}
                        disabled={busyRow === row.session_id}
                      >
                        View
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => openPdf(row, "download")}
                        disabled={busyRow === row.session_id}
                      >
                        Download
                      </button>
                      <span className="tiny muted"> {fmtSize(row.report_pdf_bytes)}</span>
                    </>
                  ) : (
                    <span className="muted tiny">none</span>
                  )}
                </td>
              </tr>
            ))}
            {state === "ready" && !rows.length && (
              <tr>
                <td colSpan={8} className="muted" style={{ textAlign: "center", padding: 30 }}>
                  Nothing matches that.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {viewing && (
        <div
          className="modal-back"
          onClick={releasePdf}
          role="presentation"
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <span className="strong">{viewing.row.company || viewing.row.email}</span>
                <span className="tiny muted"> · {viewing.filename}</span>
              </div>
              <div className="row">
                {/* The pane below is the browser's own PDF viewer, and whether
                    it paints inline is the browser's decision, not ours — some
                    configurations refuse to render a PDF in a frame at all. A
                    plain tab always works, so the escape hatch is always here
                    rather than something to discover the need for. */}
                <a
                  className="btn btn-ghost btn-sm"
                  href={viewing.url}
                  target="_blank"
                  rel="noopener"
                >
                  Open in a tab
                </a>
                <button className="btn btn-ghost btn-sm" onClick={() => openPdf(viewing.row, "download")}>
                  Download
                </button>
                <button className="btn btn-ghost btn-sm" onClick={releasePdf}>
                  Close
                </button>
              </div>
            </div>
            {/* An <iframe> renders the browser's own PDF viewer, so there is no
                third-party script involved and no upload anywhere. */}
            <iframe className="modal-pdf" src={viewing.url} title={viewing.filename} />
          </div>
        </div>
      )}
    </div>
  );
}
