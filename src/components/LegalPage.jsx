import { ArrowLeft, ShieldCheck, FileText, Sun, Moon } from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function LegalPage({
  page = 'privacy',
  onBack,
  onSwitchPage,
  theme = 'dark',
  onToggleTheme,
}) {
  const isPrivacy = page === 'privacy';

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <div style={styles.headerInner}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <button type="button" onClick={onBack} style={styles.backBtn}>
              <ArrowLeft size={16} />
              <span>Back to Home</span>
            </button>
            <div style={styles.brand}>
              <BrandLogo size={28} />
              <span style={styles.brandText}>
                TrafficFlow <span style={{ color: 'var(--gm-blue)' }}>Maps</span>
              </span>
            </div>
          </div>

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="landing-theme-btn"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle color theme"
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          )}
        </div>
      </header>

      <main style={styles.main}>
        {/* Page Switcher */}
        <div style={styles.tabs}>
          <button
            type="button"
            onClick={() => onSwitchPage('privacy')}
            style={{
              ...styles.tab,
              background: isPrivacy ? 'var(--gm-blue-soft)' : 'var(--gm-surface)',
              color: isPrivacy ? 'var(--gm-blue)' : 'var(--gm-text-secondary)',
              borderColor: isPrivacy ? 'var(--gm-blue)' : 'var(--gm-border)',
            }}
          >
            <ShieldCheck size={15} />
            <span>Privacy Policy</span>
          </button>
          <button
            type="button"
            onClick={() => onSwitchPage('terms')}
            style={{
              ...styles.tab,
              background: !isPrivacy ? 'var(--gm-blue-soft)' : 'var(--gm-surface)',
              color: !isPrivacy ? 'var(--gm-blue)' : 'var(--gm-text-secondary)',
              borderColor: !isPrivacy ? 'var(--gm-blue)' : 'var(--gm-border)',
            }}
          >
            <FileText size={15} />
            <span>Terms of Service</span>
          </button>
        </div>

        <article style={styles.card}>
          {isPrivacy ? (
            <>
              <div style={styles.docBadge}>Privacy Policy</div>
              <h1 style={styles.title}>Your Privacy &amp; Data Protection</h1>
              <p style={styles.updated}>Last updated: December 2026</p>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>1. Google Sign-In &amp; Account Information</h2>
                <p style={styles.secText}>
                  TrafficFlow Maps uses Google OAuth via Supabase Authentication. When you sign in, we receive your basic profile information (name, email address, and profile picture) solely to identify your session and sync your saved preferences.
                </p>
              </section>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>2. Location &amp; GPS Data</h2>
                <p style={styles.secText}>
                  Your live GPS coordinates are processed locally in your browser to center the map, compute routes, and discover nearby places. We do not sell or broadcast your real-time location history to third parties.
                </p>
              </section>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>3. Personal API Keys (BYOK)</h2>
                <p style={styles.secText}>
                  API keys you enter in Settings (Mapbox, TomTom, Google Gemini) are stored in your private Supabase <code>user_settings</code> record protected by Row Level Security (RLS) and in your browser&apos;s local storage. Requests are sent directly from your browser to those providers.
                </p>
              </section>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>4. Third-Party Services</h2>
                <p style={styles.secText}>
                  Map tiles, routing, geocoding, and nearby place searches may query Mapbox, TomTom, OpenStreetMap (Overpass, Nominatim, Photon), OSRM, and Google Gemini APIs subject to their respective privacy policies.
                </p>
              </section>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>5. Data Control &amp; Deletion</h2>
                <p style={styles.secText}>
                  You can clear your recent search history at any time inside the Directions drawer or remove your API keys from Settings.
                </p>
              </section>
            </>
          ) : (
            <>
              <div style={styles.docBadge}>Terms of Service</div>
              <h1 style={styles.title}>Terms &amp; Conditions of Use</h1>
              <p style={styles.updated}>Last updated: December 2026</p>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>1. Acceptance of Terms</h2>
                <p style={styles.secText}>
                  By accessing or signing in to TrafficFlow Maps, you agree to these Terms of Service and our Privacy Policy.
                </p>
              </section>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>2. Navigation &amp; Road Safety Disclaimer</h2>
                <p style={styles.secText}>
                  Routes, ETAs, traffic estimates, and AI Copilot suggestions are provided for informational purposes only. Always follow official road signs, speed limits, traffic signals, and local laws—real-world road conditions take priority over any map instruction.
                </p>
              </section>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>3. API Keys &amp; Usage Quotas</h2>
                <p style={styles.secText}>
                  When you configure your own Mapbox, TomTom, or Google Gemini API keys, you are responsible for managing your provider billing, usage limits, and key restrictions.
                </p>
              </section>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>4. Acceptable Use</h2>
                <p style={styles.secText}>
                  You agree not to abuse, scrape, overload, or bypass rate limits of the application or its connected mapping and AI providers.
                </p>
              </section>

              <section style={styles.sec}>
                <h2 style={styles.secTitle}>5. Limitation of Liability</h2>
                <p style={styles.secText}>
                  TrafficFlow Maps is provided &quot;as is&quot; without warranties of any kind. We are not liable for travel delays, missed turns, or third-party API downtime.
                </p>
              </section>
            </>
          )}
        </article>
      </main>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    backgroundColor: 'var(--bg-primary)',
    color: 'var(--gm-text)',
    fontFamily: 'var(--font-sans)',
    overflowY: 'auto',
  },
  header: {
    position: 'sticky',
    top: 0,
    zIndex: 50,
    background: 'var(--gm-surface)',
    borderBottom: '1px solid var(--gm-border)',
  },
  headerInner: {
    maxWidth: '920px',
    margin: '0 auto',
    padding: '12px 20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
  },
  backBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    padding: '7px 12px',
    borderRadius: '999px',
    border: '1px solid var(--gm-border)',
    background: 'var(--gm-surface-alt)',
    color: 'var(--gm-text)',
    fontSize: '0.82rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  brandText: {
    fontSize: '1rem',
    fontWeight: 800,
    letterSpacing: '-0.02em',
  },
  main: {
    maxWidth: '840px',
    margin: '0 auto',
    padding: '28px 20px 64px',
  },
  tabs: {
    display: 'flex',
    gap: '10px',
    marginBottom: '20px',
    flexWrap: 'wrap',
  },
  tab: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '7px',
    padding: '9px 16px',
    borderRadius: '999px',
    border: '1px solid var(--gm-border)',
    fontSize: '0.84rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  card: {
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    borderRadius: '20px',
    padding: '32px',
    boxShadow: 'var(--gm-shadow-panel)',
  },
  docBadge: {
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: '999px',
    background: 'var(--gm-blue-soft)',
    color: 'var(--gm-blue)',
    fontSize: '0.72rem',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    marginBottom: '10px',
  },
  title: {
    fontSize: 'clamp(1.5rem, 3vw, 2rem)',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    margin: 0,
  },
  updated: {
    fontSize: '0.8rem',
    color: 'var(--gm-text-secondary)',
    marginTop: '6px',
    marginBottom: '24px',
  },
  sec: {
    marginBottom: '20px',
  },
  secTitle: {
    fontSize: '1rem',
    fontWeight: 700,
    margin: '0 0 6px',
    color: 'var(--gm-text)',
  },
  secText: {
    fontSize: '0.9rem',
    color: 'var(--gm-text-secondary)',
    lineHeight: 1.65,
    margin: 0,
  },
};
