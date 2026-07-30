// Resume-in-place persistence. Replaces the old access-code system: nobody has
// to write down "ALPHA1234" to come back to a 90-second assessment.

// Bumped to v3 with the consent checkbox: a session saved before it existed has
// no acceptance recorded, and the server now rejects a lead without one. Better
// to drop those half-finished sessions than to resume one that can never be
// delivered.
const KEY = "orcanos_gap_scanner_v3";

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    // Anything older than a week is stale — start clean.
    if (!data?.savedAt || Date.now() - data.savedAt > 7 * 24 * 60 * 60 * 1000) {
      localStorage.removeItem(KEY);
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...state, savedAt: Date.now() }));
  } catch {
    /* private browsing / quota — persistence is a nicety, not a requirement */
  }
}

export function clear() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* no-op */
  }
}
