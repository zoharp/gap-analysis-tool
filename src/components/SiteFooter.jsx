import OrcanosLogo from "./OrcanosLogo.jsx";
import { LEGAL_LINKS } from "../data/legal.js";

/**
 * Site-wide footer, mirroring orcanos.com. The disclaimer sentence is load-
 * bearing — it is what makes the tool's confident findings defensible — so it
 * stays on every screen. orcanos.com has no standalone cookie-policy page; its
 * footer "Cookies Settings" entry opens the consent widget, so we point at the
 * cookies section of the privacy policy instead.
 *
 * The link list lives in src/data/legal.js because the consent checkbox on the
 * details step links to the same two documents.
 */
export default function SiteFooter() {
  return (
    <footer className="site-foot">
      <div className="wrap">
        <div className="site-foot-top">
          <a
            className="site-foot-logo"
            href="https://www.orcanos.com"
            target="_blank"
            rel="noreferrer"
          >
            <OrcanosLogo height={18} title="Orcanos" />
          </a>
          <p className="tiny site-foot-note">
            The Gap Scanner is a self-reported maturity indicator, not a
            regulatory audit, certification, or legal advice. Findings reflect
            the answers given and should be verified against your actual
            records.
          </p>
        </div>

        <div className="site-foot-bar">
          <span className="site-foot-copy">
            &copy; 2026 Orcanos Ltd.
            {/* Injected by vite from package.json, so it cannot drift from the
                released version. Worth having on screen: it is the fastest way
                to tell which build a prospect (or a bug report) is looking at. */}
            <span className="site-foot-ver num">v{__APP_VERSION__}</span>
          </span>
          <nav className="site-foot-links" aria-label="Legal">
            {LEGAL_LINKS.map((l) => (
              <a key={l.label} href={l.href} target="_blank" rel="noreferrer">
                {l.label}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  );
}
