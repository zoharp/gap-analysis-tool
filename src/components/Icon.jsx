// ─────────────────────────────────────────────────────────────────────────────
// ICONS — hand-drawn, thin-contour line set. Replaces the emoji the app used to
// render for questions, profile choices and features.
//
// Why not emoji: every OS draws them differently (and the current-gen set reads
// as machine-picked filler), they cannot take the brand palette, and they print
// as fat colour blobs. These are 24x24, 1.25px stroke, round caps.
//
// TWO-TONE ON PURPOSE. Each icon draws its structure in `currentColor` — the
// calling context sets that, so an icon dims with its card — and one meaningful
// detail in `var(--ic)`, the per-icon tone below. That single coloured detail is
// what keeps a grid of twenty of them from reading as one grey wash, without
// turning the page into a fruit salad: the tones are the palette tokens, so a
// retone of styles.css retones the icons too.
//
// Sizing is `1em`, so the existing font-size rules on .assess-icon,
// .choice-icon, .feature-icon and .dom-top control the size. Do not hardcode a
// hex in here (see CLAUDE.md, "Branding and theme").
// ─────────────────────────────────────────────────────────────────────────────

const TONE = {
  violet: "var(--accent-2)",
  orange: "var(--orange)",
  amber: "var(--amber)",
  green: "var(--green)",
  cyan: "var(--cyan)",
  red: "var(--red)",
};

// Structure strokes inherit; accent strokes take the tone. Two prop bags so the
// distinction stays visible in the geometry below rather than in a class name.
const L = { fill: "none", stroke: "currentColor", strokeWidth: 1.25 };
const A = { fill: "none", stroke: "var(--ic)", strokeWidth: 1.35 };
const AF = { fill: "var(--ic)", stroke: "none" };

// A shield outline, shared by the two "your records are protected" icons.
const SHIELD = "M12 2.6 19.2 5.4v6.2c0 4.4-2.9 7.5-7.2 9.2-4.3-1.7-7.2-4.8-7.2-9.2V5.4z";

// Ring plus core, in the tone alone: the red/amber/green cells of the report
// table. Same geometry three times, so the column stays optically even.
function StatusDot() {
  return (
    <>
      <circle {...A} cx="12" cy="12" r="6.4" />
      <circle {...AF} cx="12" cy="12" r="3.1" />
    </>
  );
}

/* eslint-disable react/jsx-key -- static geometry, never reordered */
export const ICONS = {
  // ── Assessment domains ───────────────────────────────────────────────────
  document: {
    tone: "cyan",
    art: (
      <>
        <rect {...L} x="5" y="2.6" width="13" height="18.8" rx="2.4" />
        <path {...L} d="M8.6 7.6h5.8M8.6 11.2h5.8" />
        <path {...A} d="m8.6 15.6 2.2 2.2 4-4.4" />
      </>
    ),
  },
  records: {
    tone: "green",
    art: (
      <>
        <path {...L} d={SHIELD} />
        <circle {...A} cx="12" cy="10.2" r="1.9" />
        <path {...A} d="M12 12.1v3.2" />
      </>
    ),
  },
  cycle: {
    tone: "orange",
    art: (
      <>
        <path {...L} d="M4.8 12A7.2 7.2 0 0 1 16.6 6.5" />
        <path {...L} d="M17 3.3v3.4h-3.4" />
        <path {...A} d="M19.2 12A7.2 7.2 0 0 1 7.4 17.5" />
        <path {...A} d="M7 20.7v-3.4h3.4" />
      </>
    ),
  },
  // A plaster, not a wrench: CAPA is the correction, not the tooling.
  correct: {
    tone: "amber",
    art: (
      <>
        <rect
          {...L}
          x="2.6"
          y="9.3"
          width="18.8"
          height="5.4"
          rx="2.7"
          transform="rotate(-45 12 12)"
        />
        <rect
          {...A}
          x="9.2"
          y="9.2"
          width="5.6"
          height="5.6"
          rx="1.2"
          transform="rotate(-45 12 12)"
        />
      </>
    ),
  },
  training: {
    tone: "green",
    art: (
      <>
        <path {...L} d="M2.6 9.4 12 5.5l9.4 3.9L12 13.3z" />
        <path {...L} d="M6.6 11.1v4.6c0 1.5 2.4 2.6 5.4 2.6s5.4-1.1 5.4-2.6v-4.6" />
        <path {...A} d="M19.6 10.5v4.4" />
        <circle {...AF} cx="19.6" cy="16.2" r="1.1" />
      </>
    ),
  },
  audit: {
    tone: "cyan",
    art: (
      <>
        <circle {...L} cx="10.4" cy="10.4" r="6.6" />
        <path {...L} d="m15.3 15.3 5.1 5.1" />
        <path {...A} d="m7.6 10.5 2.1 2.1 3.6-4.2" />
      </>
    ),
  },
  risk: {
    tone: "amber",
    art: (
      <>
        <path {...L} strokeLinejoin="round" d="M12 4.1 21.2 19.6H2.8z" />
        <path {...A} d="M12 10v3.9" />
        <circle {...AF} cx="12" cy="16.7" r="0.95" />
      </>
    ),
  },
  trace: {
    tone: "violet",
    art: (
      <>
        <rect {...L} x="2.8" y="3.6" width="6.6" height="5" rx="1.5" />
        <rect {...L} x="2.8" y="15.4" width="6.6" height="5" rx="1.5" />
        <rect {...L} x="14.6" y="3.6" width="6.6" height="5" rx="1.5" />
        <rect {...L} x="14.6" y="15.4" width="6.6" height="5" rx="1.5" />
        <path {...A} d="M9.4 6.1h5.2M9.4 17.9h5.2M9.4 8.3l5.2 8.6" />
      </>
    ),
  },
  flask: {
    tone: "cyan",
    art: (
      <>
        <path {...L} d="M9.2 2.9h5.6" />
        <path
          {...L}
          d="M10 2.9v5.9L5.9 17.2a2.2 2.2 0 0 0 2 3.2h8.2a2.2 2.2 0 0 0 2-3.2L14 8.8V2.9"
        />
        <path {...A} d="M7.4 15.2h9.2" />
        <circle {...AF} cx="10.6" cy="17.9" r="0.9" />
        <circle {...AF} cx="13.6" cy="19.2" r="0.7" />
      </>
    ),
  },
  folder: {
    tone: "orange",
    art: (
      <>
        <path
          {...L}
          d="M3.4 9.6V6.5c0-.9.7-1.6 1.6-1.6h3.6l1.8 2.3h7.5c.9 0 1.6.7 1.6 1.6v1"
        />
        <path {...L} d="M3.4 9.6h17.2v8.6c0 .9-.7 1.6-1.6 1.6H5c-.9 0-1.6-.7-1.6-1.6z" />
        <path {...A} d="M7.8 13.2h8.4M7.8 16.1h5.2" />
      </>
    ),
  },
  code: {
    tone: "cyan",
    art: (
      <>
        <rect {...L} x="2.6" y="4" width="18.8" height="15.6" rx="2.4" />
        <path {...L} d="M2.6 8.2h18.8" />
        <circle {...L} cx="5.6" cy="6.1" r="0.55" />
        <circle {...L} cx="7.7" cy="6.1" r="0.55" />
        <path {...A} d="m9.4 11.8-2.3 2.5 2.3 2.5M14.6 11.8l2.3 2.5-2.3 2.5" />
      </>
    ),
  },
  complaint: {
    tone: "orange",
    art: (
      <>
        <path
          {...L}
          d="M20.4 6.9v7.4c0 1.3-1.1 2.4-2.4 2.4h-5.1l-4.4 3.6v-3.6H6c-1.3 0-2.4-1.1-2.4-2.4V6.9c0-1.3 1.1-2.4 2.4-2.4h12c1.3 0 2.4 1.1 2.4 2.4z"
        />
        <path {...A} d="M12 7.6v3.4" />
        <circle {...AF} cx="12" cy="13.3" r="0.9" />
      </>
    ),
  },
  signal: {
    tone: "green",
    art: (
      <>
        <path {...L} d="M4.6 11.3a10.4 10.4 0 0 1 14.8 0" />
        <path {...L} d="M7.7 14.7a6 6 0 0 1 8.6 0" />
        <path {...A} d="M10.4 18a2.3 2.3 0 0 1 3.2 0" />
        <circle {...AF} cx="12" cy="20.4" r="1.4" />
      </>
    ),
  },
  supplier: {
    tone: "violet",
    art: (
      <>
        <path {...L} d="M9.6 8.4a4 4 0 0 1 5.7 0l3.1 3.1a4 4 0 0 1-5.7 5.7l-1-1" />
        <path {...A} d="M14.4 15.6a4 4 0 0 1-5.7 0l-3.1-3.1a4 4 0 0 1 5.7-5.7l1 1" />
      </>
    ),
  },

  // ── Profile: product ─────────────────────────────────────────────────────
  chip: {
    tone: "cyan",
    art: (
      <>
        <rect {...L} x="6.4" y="6.4" width="11.2" height="11.2" rx="2" />
        <rect {...A} x="10" y="10" width="4" height="4" rx="1" />
        <path
          {...L}
          d="M9.6 2.8v3.6M14.4 2.8v3.6M9.6 17.6v3.6M14.4 17.6v3.6M2.8 9.6h3.6M2.8 14.4h3.6M17.6 9.6h3.6M17.6 14.4h3.6"
        />
      </>
    ),
  },
  app: {
    tone: "violet",
    art: (
      <>
        <rect {...L} x="2.8" y="4.2" width="18.4" height="12.8" rx="2.4" />
        <path {...L} d="M9 20.6h6M12 17v3.6" />
        <path {...A} d="M6.4 11h2.7l1.7-3.3 2.2 5.6 1.6-2.3h2.9" />
      </>
    ),
  },
  chipApp: {
    tone: "orange",
    art: (
      <>
        <rect {...L} x="3.2" y="3.2" width="11.8" height="11.8" rx="2.4" />
        <rect {...A} x="9" y="9" width="11.8" height="11.8" rx="2.4" />
      </>
    ),
  },

  // ── Profile: lifecycle stage ─────────────────────────────────────────────
  sprout: {
    tone: "green",
    art: (
      <>
        <path {...L} d="M12 20.8v-7" />
        <path {...L} d="M12 14.2c-3.7 0-5.6-2.1-5.6-5.2 3.7 0 5.6 2.1 5.6 5.2z" />
        <path {...A} d="M12 12.6c0-3.1 1.9-5.2 5.6-5.2 0 3.1-1.9 5.2-5.6 5.2z" />
      </>
    ),
  },
  // The teeth have to touch the circle or it reads as a sun, not a gear.
  gear: {
    tone: "amber",
    art: (
      <>
        <circle {...L} cx="12" cy="12" r="5.9" />
        <path
          {...L}
          d="M12 3.4v2.7M12 17.9v2.7M3.4 12h2.7M17.9 12h2.7M5.9 5.9l1.9 1.9M16.2 16.2l1.9 1.9M18.1 5.9l-1.9 1.9M7.8 16.2l-1.9 1.9"
        />
        <circle {...A} cx="12" cy="12" r="2.2" />
      </>
    ),
  },
  clipboard: {
    tone: "cyan",
    art: (
      <>
        <path
          {...L}
          d="M9.4 4H6.6c-1.1 0-2 .9-2 2v13c0 1.1.9 2 2 2h10.8c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2h-2.8"
        />
        <rect {...L} x="9" y="2.2" width="6" height="3.6" rx="1.2" />
        <path {...A} d="m8.6 13.2 2.4 2.4 4.6-5.2" />
      </>
    ),
  },
  box: {
    tone: "orange",
    art: (
      <>
        <path {...L} d="M12 2.9 20.6 7.5v9L12 21.1 3.4 16.5v-9z" />
        <path {...L} d="M3.4 7.5 12 12.1l8.6-4.6M12 12.1v9" />
        <path {...A} d="m7.7 5.2 8.6 4.6" />
      </>
    ),
  },
  // "Several product families": stacked layers, not a factory — a 24px factory
  // outline reads as a bar chart at this stroke weight.
  layers: {
    tone: "violet",
    art: (
      <>
        <path {...A} d="M12 3.4 20.6 7.6 12 11.8 3.4 7.6z" />
        <path {...L} d="m3.4 12 8.6 4.2 8.6-4.2" />
        <path {...L} d="m3.4 16.4 8.6 4.2 8.6-4.2" />
      </>
    ),
  },

  // ── Profile: company size ────────────────────────────────────────────────
  person: {
    tone: "cyan",
    art: (
      <>
        <circle {...L} cx="12" cy="8" r="3.7" />
        <path {...A} d="M5.2 20.4c0-3.7 3-6.2 6.8-6.2s6.8 2.5 6.8 6.2" />
      </>
    ),
  },
  people: {
    tone: "green",
    art: (
      <>
        <circle {...L} cx="9.4" cy="8.6" r="3.4" />
        <path {...L} d="M3.2 20c0-3.4 2.8-5.7 6.2-5.7s6.2 2.3 6.2 5.7" />
        <circle {...A} cx="17.2" cy="7.4" r="2.6" />
        <path {...A} d="M16.2 13.6c2.6.3 4.6 2.5 4.6 5.4" />
      </>
    ),
  },
  building: {
    tone: "violet",
    art: (
      <>
        <rect {...L} x="5" y="3.2" width="14" height="17.6" rx="2" />
        <path {...L} d="M8.4 7.4h2.4M13.2 7.4h2.4M8.4 11h2.4M13.2 11h2.4" />
        <path {...A} d="M10.2 20.8v-5.4h3.6v5.4" />
      </>
    ),
  },
  buildings: {
    tone: "violet",
    art: (
      <>
        <rect {...L} x="2.8" y="8.4" width="8" height="12.4" rx="1.8" />
        <path {...L} d="M5.4 12h2.8M5.4 15.4h2.8" />
        <rect {...A} x="12.4" y="3.4" width="8.4" height="17.4" rx="1.8" />
        <path {...L} d="M15 7.4h3.2M15 11h3.2M15 14.6h3.2" />
      </>
    ),
  },
  globe: {
    tone: "cyan",
    art: (
      <>
        <circle {...L} cx="12" cy="12" r="8.6" />
        <path {...L} d="M3.4 12h17.2" />
        <path {...A} d="M12 3.4c2.4 2.4 3.7 5.4 3.7 8.6s-1.3 6.2-3.7 8.6c-2.4-2.4-3.7-5.4-3.7-8.6S9.6 5.8 12 3.4z" />
      </>
    ),
  },

  // ── Profile: what runs the QMS ───────────────────────────────────────────
  binder: {
    tone: "orange",
    art: (
      <>
        <rect {...L} x="4.4" y="2.8" width="15.2" height="18.4" rx="2" />
        <path {...L} d="M9 2.8v18.4" />
        {/* Open rings straddling the spine: filled dots read as bullet points. */}
        <circle {...A} cx="9" cy="7.2" r="1.35" />
        <circle {...A} cx="9" cy="12" r="1.35" />
        <circle {...A} cx="9" cy="16.8" r="1.35" />
      </>
    ),
  },
  envelope: {
    tone: "amber",
    art: (
      <>
        <rect {...L} x="2.8" y="5.4" width="18.4" height="13.2" rx="2.4" />
        <path {...A} d="m3.6 6.9 8.4 6.2 8.4-6.2" />
      </>
    ),
  },
  cloud: {
    tone: "cyan",
    art: (
      <>
        <path
          {...L}
          d="M7.4 19h9.9a3.7 3.7 0 0 0 .4-7.4 5.5 5.5 0 0 0-10.5-1.3A3.9 3.9 0 0 0 7.4 19z"
        />
        <path {...A} d="M12 16.4v-4.6M9.9 13.7 12 11.5l2.1 2.2" />
      </>
    ),
  },
  blocks: {
    tone: "violet",
    art: (
      <>
        <rect {...L} x="3.2" y="3.2" width="7.6" height="7.6" rx="1.9" />
        <rect {...L} x="13.2" y="3.2" width="7.6" height="7.6" rx="1.9" />
        <rect {...L} x="3.2" y="13.2" width="7.6" height="7.6" rx="1.9" />
        <rect {...A} x="13.2" y="13.2" width="7.6" height="7.6" rx="1.9" />
      </>
    ),
  },
  signature: {
    tone: "orange",
    art: (
      <>
        <path
          {...L}
          d="M19.4 3.4a1.9 1.9 0 0 1 0 2.7l-8.3 8.3-3.4.7.7-3.4 8.3-8.3a1.9 1.9 0 0 1 2.7 0z"
        />
        <path {...A} d="M3.8 18.6c2-1.7 3.4 1.4 5.4.2s2.5-2.1 4.8-1.2" />
        <path {...L} d="M3.4 21.2h17.2" />
      </>
    ),
  },
  shieldCheck: {
    tone: "green",
    art: (
      <>
        <path {...L} d={SHIELD} />
        <path {...A} d="m8.3 11.4 2.7 2.7 4.9-5.4" />
      </>
    ),
  },

  // ── Profile: next audit ──────────────────────────────────────────────────
  alarm: {
    tone: "red",
    art: (
      <>
        <circle {...L} cx="12" cy="13.4" r="7.1" />
        <path {...L} d="M6.2 5.2 4 3.2M17.8 5.2 20 3.2" />
        <path {...A} d="M12 9.6v3.8l2.7 1.6" />
      </>
    ),
  },
  hourglass: {
    tone: "amber",
    art: (
      <>
        <path {...L} d="M7 3.2h10M7 20.8h10" />
        <path {...L} d="M8.2 3.2v3.2c0 2 3.8 3.6 3.8 5.6s-3.8 3.6-3.8 5.6v3.2" />
        <path {...L} d="M15.8 3.2v3.2c0 2-3.8 3.6-3.8 5.6s3.8 3.6 3.8 5.6v3.2" />
        <path {...AF} d="M9.5 18.6c.6-1.5 1.7-2.4 2.5-2.4s1.9.9 2.5 2.4z" />
      </>
    ),
  },
  calendar: {
    tone: "cyan",
    art: (
      <>
        <rect {...L} x="3.4" y="5" width="17.2" height="15.6" rx="2.4" />
        <path {...L} d="M3.4 9.4h17.2M8 2.8v3.4M16 2.8v3.4" />
        <circle {...AF} cx="8.4" cy="13.2" r="0.85" />
        <circle {...AF} cx="12" cy="13.2" r="0.85" />
        <circle {...AF} cx="15.6" cy="13.2" r="0.85" />
        <circle {...AF} cx="8.4" cy="16.8" r="0.85" />
      </>
    ),
  },
  calendarBlank: {
    tone: "violet",
    art: (
      <>
        <rect {...L} x="3.4" y="5" width="17.2" height="15.6" rx="2.4" />
        <path {...L} d="M3.4 9.4h17.2M8 2.8v3.4M16 2.8v3.4" />
        <path {...A} d="M8.8 15h6.4" />
      </>
    ),
  },
  question: {
    tone: "violet",
    art: (
      <>
        <circle {...L} cx="12" cy="12" r="8.8" />
        <path {...A} d="M9.5 9.4a2.6 2.6 0 0 1 5.1.7c0 1.7-2.6 2.1-2.6 3.6" />
        <circle {...AF} cx="12" cy="16.4" r="0.95" />
      </>
    ),
  },

  // ── Landing features and chrome ──────────────────────────────────────────
  target: {
    tone: "orange",
    art: (
      <>
        <circle {...L} cx="12" cy="12" r="8.6" />
        <circle {...L} cx="12" cy="12" r="4.9" />
        <circle {...AF} cx="12" cy="12" r="1.9" />
      </>
    ),
  },
  docSearch: {
    tone: "cyan",
    art: (
      <>
        <path {...L} d="M17.4 10.6V4.8c0-1.1-.9-2-2-2H6.2c-1.1 0-2 .9-2 2v13.4c0 1.1.9 2 2 2h3.4" />
        <path {...L} d="M7.6 7.4h6.2M7.6 10.8h4.2" />
        <circle {...A} cx="15" cy="15.6" r="4.2" />
        <path {...A} d="m18 18.6 2.6 2.6" />
      </>
    ),
  },
  stopwatch: {
    tone: "green",
    art: (
      <>
        <circle {...L} cx="12" cy="13.6" r="7.2" />
        <path {...L} d="M9.8 2.8h4.4M12 2.8v3.6M18.4 8 20 6.4" />
        <path {...A} d="M12 13.6V9.8" />
      </>
    ),
  },
  memo: {
    tone: "violet",
    art: (
      <>
        <rect {...L} x="3.2" y="2.6" width="12.4" height="18.8" rx="2.4" />
        <path {...L} d="M6.6 7.4h5.6M6.6 11h5.6M6.6 14.6h3.6" />
        <path {...A} d="M14.8 17.6h6M18.4 15l2.4 2.6-2.4 2.6" />
      </>
    ),
  },
  bolt: {
    tone: "orange",
    art: (
      <path
        {...A}
        strokeLinejoin="round"
        d="M13.6 2.8 5.6 13.9h5.2l-.8 7.3 8.4-11.6h-5.4z"
      />
    ),
  },
  bulb: {
    tone: "amber",
    art: (
      <>
        <path {...L} d="M8.4 14.4a5.6 5.6 0 1 1 7.2 0c-.8.7-1.2 1.5-1.2 2.4H9.6c0-.9-.4-1.7-1.2-2.4z" />
        <path {...L} d="M9.8 19.2h4.4M10.6 21.4h2.8" />
        <path {...A} d="M12 12.6V9.4" />
      </>
    ),
  },
  // Marks an answer the website read suggested. A drawn spark, not a sparkle
  // emoji — the point is that it looks deliberate rather than decorative.
  spark: {
    tone: "orange",
    art: (
      <>
        <path {...A} d="M11 3.4 12.4 8l4.6 1.4-4.6 1.4L11 15.4 9.6 10.8 5 9.4 9.6 8z" />
        <path {...L} d="M17.4 14.6l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7z" />
      </>
    ),
  },

  // ── Report table status cells ────────────────────────────────────────────
  dotRed: { tone: "red", art: <StatusDot /> },
  dotAmber: { tone: "amber", art: <StatusDot /> },
  dotGreen: { tone: "green", art: <StatusDot /> },
};
/* eslint-enable react/jsx-key */

/**
 * `<Icon name="risk" />`. Unknown names render nothing rather than throwing —
 * a data file with a stale id must not blank the screen mid-assessment.
 * `tone` overrides the icon's own tone where a context needs it.
 */
export default function Icon({ name, tone, className = "", style, ...rest }) {
  const icon = ICONS[name];
  if (!icon) return null;
  const t = tone || icon.tone;
  return (
    <svg
      className={`ic ic-${name}${className ? ` ${className}` : ""}`}
      // The print stylesheet retones by tone rather than by icon, so it needs a
      // hook that is not the colour itself.
      data-tone={t}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ "--ic": TONE[t], ...style }}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {icon.art}
    </svg>
  );
}
