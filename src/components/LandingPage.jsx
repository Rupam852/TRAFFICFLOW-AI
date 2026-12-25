import { useState, useEffect, useRef } from 'react';
import {
  ArrowRight, ChevronDown, ChevronUp, GitMerge,
  Sun, Moon, Compass, Sparkles, Layers, MapPin, Fuel, Utensils, Cross
} from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function LandingPage({ onNavigate, theme = 'dark', onToggleTheme }) {
  const [activeFaq, setActiveFaq] = useState(null);
  const [previewCat, setPreviewCat] = useState('fuel');
  const [previewRadius, setPreviewRadius] = useState(10);
  const [previewRouteIdx, setPreviewRouteIdx] = useState(0);
  const pageRef = useRef(null);

  useEffect(() => {
    const root = pageRef.current;
    if (!root) return;
    const targets = root.querySelectorAll('.reveal-on-scroll');
    if (!('IntersectionObserver' in window)) {
      targets.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -36px 0px' }
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const toggleFaq = (index) => {
    setActiveFaq(activeFaq === index ? null : index);
  };

  const features = [
    {
      icon: <GitMerge size={22} style={{ color: 'var(--gm-blue)' }} />,
      title: 'Multi-Algorithm Consensus',
      desc: 'Combines A* Time-Optimal Search, Dijkstra Shortest Distance, and Traffic-Aware Penalty K-Path internally to pick the single best route.',
      tag: 'Ensemble AI',
    },
    {
      icon: <Compass size={22} style={{ color: 'var(--gm-green)' }} />,
      title: 'Smart Global POI Discovery',
      desc: 'Queries Mapbox Search Box, TomTom, Overpass, Nominatim, and Photon in parallel—auto-expanding from 3 km up to 100 km in rural areas.',
      tag: '5-Source Geo',
    },
    {
      icon: <Sparkles size={22} style={{ color: '#a855f7' }} />,
      title: 'TrafficFlow AI Copilot',
      desc: 'Powered by Google Gemini 2.5 Flash. Analyzes your active route or answers questions about places, traffic safety, and map tools anytime.',
      tag: 'Gemini 2.5',
    },
    {
      icon: <Layers size={22} style={{ color: 'var(--gm-amber)' }} />,
      title: 'Google Maps UI Kit',
      desc: 'Floating navigation drawer, crisp vector SVG pins, click-to-inspect place cards, turn-by-turn steps, and eye-comfort Light & Dark modes.',
      tag: 'WebGL 3D',
    },
  ];

  const stats = [
    { label: 'Routing Consensus', value: '3 Algos', desc: 'A* · Dijkstra · Eco' },
    { label: 'Live POI Sources', value: '5 APIs', desc: 'Mapbox · TomTom · OSM' },
    { label: 'Smart Radius', value: '3–100 km', desc: 'Auto-expands nearby' },
    { label: 'Authentication', value: 'OAuth', desc: 'Google & GitHub Sign-In' },
  ];

  const steps = [
    {
      num: '01',
      title: 'Quick OAuth Sign-In',
      desc: 'One-click Google or GitHub Sign-In syncs your theme, search history, and personal API keys securely with Supabase RLS.',
    },
    {
      num: '02',
      title: 'Configure Your Keys',
      desc: 'Add your Mapbox token (and optional TomTom / Gemini keys) in Settings. Keys stay private in your own account.',
    },
    {
      num: '03',
      title: 'Navigate & Discover',
      desc: 'Get multi-algorithm optimal routes, turn-by-turn directions, nearby fuel/hospitals, and live AI Copilot insights.',
    },
  ];

  const faqs = [
    {
      q: 'Do I need my own API keys to use TrafficFlow Maps?',
      a: 'Yes. Add your own Mapbox Access Token or Google Maps API Key (plus optional TomTom or Google Gemini keys) inside Settings, and switch providers anytime.',
    },
    {
      q: 'How does the Multi-Algorithm Pathfinding work?',
      a: 'Instead of making you pick an algorithm, TrafficFlow runs A*, Dijkstra, and Traffic-Aware K-Path in the background, then scores ETA, congestion, and distance to highlight the Best Route.',
    },
    {
      q: 'Why does nearby search auto-expand its radius?',
      a: 'In dense cities, places appear within 3 km. In smaller towns or highways, if 0 results exist nearby, the engine automatically expands to 10 km, 25 km, 50 km, or 100 km until real places are found.',
    },
    {
      q: 'Can I use AI Copilot without selecting a route?',
      a: 'Yes! AI Copilot works both with an active route (for live ETA/traffic analysis) and without a route (for questions about places, road safety, or TrafficFlow Maps features).',
    },
  ];

  return (
    <div ref={pageRef} className="landing-page-root" style={styles.page}>
      {/* Floating Pill Navigation Bar */}
      <div style={styles.navOuter}>
        <header style={styles.floatingNav}>
          <div style={styles.logoBadge} onClick={() => onNavigate('landing')}>
            <BrandLogo size={32} />
            <span style={styles.logoText}>
              TrafficFlow <span style={{ color: 'var(--gm-blue)' }}>Maps</span>
            </span>
          </div>

          <nav className="landing-desktop-nav" aria-label="Primary">
            <a href="#features" style={styles.navLink}>Features</a>
            <a href="#how-it-works" style={styles.navLink}>How it Works</a>
            <a href="#faqs" style={styles.navLink}>FAQs</a>
          </nav>

          <div style={styles.navActions}>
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
            <button
              type="button"
              onClick={() => onNavigate('login')}
              style={styles.navCta}
              id="landing-signin-btn"
            >
              Sign In
            </button>
          </div>
        </header>
      </div>

      {/* Hero Section */}
      <section style={styles.heroSection}>
        <h1 className="landing-hero-title" style={styles.heroTitle}>
          Navigate Smarter with{' '}
          <span style={{ color: 'var(--gm-blue)' }}>AI-Powered</span>{' '}
          Maps &amp; Consensus Routing
        </h1>

        <p className="landing-hero-desc" style={styles.heroDesc}>
          TrafficFlow Maps combines A*, Dijkstra, and Traffic-Aware pathfinding with 5-source nearby place discovery and an intelligent AI Copilot—all inside a clean, eye-comfort Google Maps UI.
        </p>

        <div className="landing-cta-group" style={styles.ctaRow}>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            style={styles.ctaPrimary}
          >
            <span>Sign In to Get Started</span>
            <ArrowRight size={17} />
          </button>
          <a href="#features" style={styles.ctaSecondary}>
            Explore Features
          </a>
        </div>

        {/* Interactive Product Preview Card */}
        <div className="reveal-on-scroll" style={styles.previewCard}>
          <div style={styles.previewTopBar}>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              {[
                { id: 'fuel', label: 'Gas & Fuel', icon: <Fuel size={13} /> },
                { id: 'restaurant', label: 'Restaurants', icon: <Utensils size={13} /> },
                { id: 'hospital', label: 'Hospitals', icon: <Cross size={13} /> },
              ].map((c) => {
                const active = previewCat === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPreviewCat(c.id)}
                    style={{
                      ...(active ? styles.previewChipActive : styles.previewChip),
                      cursor: 'pointer',
                    }}
                  >
                    {c.icon} {c.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setPreviewRadius((r) => (r === 3 ? 10 : r === 10 ? 25 : 3))}
                style={{ ...styles.previewChip, cursor: 'pointer', fontWeight: 600 }}
                title="Click to cycle preview range"
              >
                Within {previewRadius} km
              </button>
            </div>
            <span style={styles.previewTag}>
              {previewCat === 'fuel' ? '6 Fuel Stations' : previewCat === 'restaurant' ? '9 Restaurants' : '4 Hospitals'} · Interactive
            </span>
          </div>

          <div style={styles.previewGrid}>
            {[
              {
                dur: previewCat === 'fuel' ? '18 min' : previewCat === 'restaurant' ? '24 min' : '14 min',
                color: 'var(--gm-green)',
                badge: 'Fastest & Best Route',
                isBest: true,
                meta: `${previewRadius === 3 ? '6.4' : previewRadius === 10 ? '14.2' : '21.8'} km · A* + Traffic-Aware Consensus · Clear`,
              },
              {
                dur: previewCat === 'fuel' ? '25 min' : previewCat === 'restaurant' ? '31 min' : '21 min',
                color: 'var(--gm-amber)',
                badge: 'Moderate',
                isBest: false,
                meta: `${previewRadius === 3 ? '6.1' : previewRadius === 10 ? '13.8' : '20.9'} km · Shortest Distance (Dijkstra) · City Roads`,
              },
            ].map((card, idx) => {
              const selected = previewRouteIdx === idx;
              return (
                <div
                  key={idx}
                  role="button"
                  tabIndex={0}
                  onClick={() => setPreviewRouteIdx(idx)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setPreviewRouteIdx(idx); }}
                  style={{
                    ...(selected ? styles.previewRouteCardActive : styles.previewRouteCard),
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '1.15rem', fontWeight: 700, color: card.color }}>{card.dur}</span>
                    <span style={card.isBest ? styles.previewBestBadge : styles.previewAltBadge}>{card.badge}</span>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--gm-text-secondary)', marginTop: '4px' }}>
                    {card.meta}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Metrics Bar */}
      <section style={styles.statsSection}>
        <div className="landing-stats-grid" style={styles.statsGrid}>
          {stats.map((s, idx) => (
            <div
              key={idx}
              className="reveal-on-scroll"
              style={{ ...styles.statCard, transitionDelay: `${idx * 70}ms` }}
            >
              <div style={styles.statValue}>{s.value}</div>
              <div style={styles.statLabel}>{s.label}</div>
              <div style={styles.statDesc}>{s.desc}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>Built for Real-World Navigation</h2>
          <p style={styles.sectionDesc}>
            Every component is engineered for accuracy, speed, and zero-clutter usability across desktop and mobile.
          </p>
        </div>

        <div className="landing-features-grid" style={styles.featuresGrid}>
          {features.map((f, idx) => (
            <div
              key={idx}
              className="reveal-on-scroll"
              style={{ ...styles.card, transitionDelay: `${idx * 80}ms` }}
            >
              <div style={styles.cardTop}>
                <div style={styles.iconBox}>{f.icon}</div>
                <span style={styles.pillTag}>{f.tag}</span>
              </div>
              <h3 style={styles.cardTitle}>{f.title}</h3>
              <p style={styles.cardDesc}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>Getting Started in 3 Steps</h2>
          <p style={styles.sectionDesc}>From quick OAuth Sign-In to live multi-algorithm routing in under a minute.</p>
        </div>

        <div className="landing-steps-grid" style={styles.stepsGrid}>
          {steps.map((st, idx) => (
            <div
              key={idx}
              className="reveal-on-scroll"
              style={{ ...styles.card, transitionDelay: `${idx * 90}ms` }}
            >
              <div style={styles.stepNum}>{st.num}</div>
              <h3 style={styles.cardTitle}>{st.title}</h3>
              <p style={styles.cardDesc}>{st.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQs */}
      <section id="faqs" style={styles.section}>
        <div style={styles.sectionHeader}>
          <h2 style={styles.sectionTitle}>Frequently Asked Questions</h2>
        </div>

        <div style={styles.faqList}>
          {faqs.map((item, idx) => {
            const isOpen = activeFaq === idx;
            return (
              <div
                key={idx}
                className="reveal-on-scroll"
                style={{ ...styles.faqItem, transitionDelay: `${idx * 60}ms` }}
              >
                <button
                  type="button"
                  onClick={() => toggleFaq(idx)}
                  style={styles.faqBtn}
                  aria-expanded={isOpen}
                >
                  <span>{item.q}</span>
                  {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                </button>
                {isOpen && <div style={styles.faqAnswer}>{item.a}</div>}
              </div>
            );
          })}
        </div>
      </section>

      {/* Final CTA */}
      <section style={styles.finalCtaWrap}>
        <div className="reveal-on-scroll" style={styles.finalCtaCard}>
          <MapPin size={28} style={{ color: 'var(--gm-blue)' }} />
          <h2 style={styles.sectionTitle}>Ready to Navigate Smarter?</h2>
          <p style={styles.sectionDesc}>
            Sign in with Google or GitHub and start exploring real-time routes and nearby places.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            style={styles.ctaPrimary}
          >
            <span>Sign In</span>
            <ArrowRight size={17} />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer style={styles.footer}>
        <div style={styles.footerInner}>
          <div style={styles.footerBrand}>
            <div style={styles.logoBadge}>
              <BrandLogo size={30} />
              <span style={styles.logoText}>
                TrafficFlow <span style={{ color: 'var(--gm-blue)' }}>Maps</span>
              </span>
            </div>
            <p style={styles.footerTagline}>
              Multi-algorithm spatial routing, 5-source POI discovery, and AI navigation assistance.
            </p>
          </div>

          <div style={styles.footerCols}>
            <div style={styles.footerCol}>
              <div style={styles.footerColTitle}>Navigation</div>
              <a href="#features" style={styles.footerLink}>Features</a>
              <a href="#how-it-works" style={styles.footerLink}>How it Works</a>
              <a href="#faqs" style={styles.footerLink}>FAQs</a>
            </div>
            <div style={styles.footerCol}>
              <div style={styles.footerColTitle}>Access</div>
              <button type="button" onClick={() => onNavigate('login')} style={styles.footerLinkBtn}>
                Sign In
              </button>
            </div>
            <div style={styles.footerCol}>
              <div style={styles.footerColTitle}>Legal</div>
              <button type="button" onClick={() => onNavigate('privacy')} style={styles.footerLinkBtn}>
                Privacy Policy
              </button>
              <button type="button" onClick={() => onNavigate('terms')} style={styles.footerLinkBtn}>
                Terms of Service
              </button>
            </div>
          </div>
        </div>
        <div style={styles.footerBottom}>
          © {new Date().getFullYear()} TrafficFlow Maps. All rights reserved.
        </div>
      </footer>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    backgroundColor: 'var(--bg-primary)',
    color: 'var(--gm-text)',
    fontFamily: 'var(--font-sans)',
    overflowX: 'hidden',
  },
  navOuter: {
    position: 'relative',
    padding: '14px 16px 0',
  },
  floatingNav: {
    pointerEvents: 'auto',
    maxWidth: '1120px',
    margin: '0 auto',
    padding: '10px 18px',
    borderRadius: '999px',
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    boxShadow: 'var(--gm-shadow-panel)',
    backdropFilter: 'blur(14px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '16px',
  },
  logoBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    cursor: 'pointer',
  },
  logoText: {
    fontSize: '1.08rem',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    color: 'var(--gm-text)',
  },
  navLink: {
    color: 'var(--gm-text-secondary)',
    textDecoration: 'none',
    fontSize: '0.88rem',
    fontWeight: 600,
  },
  navActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  navCta: {
    height: '38px',
    padding: '0 18px',
    borderRadius: '999px',
    border: 'none',
    background: 'var(--gm-blue)',
    color: '#ffffff',
    fontSize: '0.84rem',
    fontWeight: 600,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
  },
  heroSection: {
    maxWidth: '1040px',
    margin: '0 auto',
    padding: '48px 20px',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  heroBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '7px',
    padding: '6px 14px',
    borderRadius: '999px',
    background: 'var(--gm-blue-soft)',
    border: '1px solid var(--gm-border)',
    color: 'var(--gm-blue)',
    fontSize: '0.78rem',
    fontWeight: 600,
    marginBottom: '20px',
  },
  heroTitle: {
    fontSize: 'clamp(2rem, 4.5vw, 3.35rem)',
    fontWeight: 800,
    lineHeight: 1.12,
    letterSpacing: '-0.03em',
    maxWidth: '820px',
    color: 'var(--gm-text)',
    margin: 0,
  },
  heroDesc: {
    marginTop: '18px',
    maxWidth: '680px',
    fontSize: '1.05rem',
    lineHeight: 1.6,
    color: 'var(--gm-text-secondary)',
  },
  ctaRow: {
    marginTop: '28px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '12px',
    flexWrap: 'wrap',
  },
  ctaPrimary: {
    height: '46px',
    padding: '0 24px',
    borderRadius: '999px',
    border: 'none',
    background: 'var(--gm-blue)',
    color: '#ffffff',
    fontSize: '0.94rem',
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
  },
  ctaSecondary: {
    height: '46px',
    padding: '0 22px',
    borderRadius: '999px',
    border: '1px solid var(--gm-border)',
    background: 'var(--gm-surface)',
    color: 'var(--gm-text)',
    fontSize: '0.94rem',
    fontWeight: 600,
    textDecoration: 'none',
    display: 'inline-flex',
    alignItems: 'center',
  },
  previewCard: {
    marginTop: '42px',
    width: '100%',
    maxWidth: '780px',
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    borderRadius: '20px',
    padding: '18px',
    boxShadow: 'var(--gm-shadow-panel)',
    textAlign: 'left',
  },
  previewTopBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    flexWrap: 'wrap',
    marginBottom: '14px',
  },
  previewChipActive: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    padding: '5px 12px',
    borderRadius: '999px',
    background: 'var(--gm-blue-soft)',
    color: 'var(--gm-blue)',
    border: '1px solid var(--gm-blue)',
    fontSize: '0.76rem',
    fontWeight: 600,
  },
  previewChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    padding: '5px 12px',
    borderRadius: '999px',
    background: 'var(--gm-surface-alt)',
    color: 'var(--gm-text-secondary)',
    border: '1px solid var(--gm-border)',
    fontSize: '0.76rem',
    fontWeight: 500,
  },
  previewTag: {
    fontSize: '0.7rem',
    fontWeight: 700,
    color: 'var(--gm-green)',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  previewGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '12px',
  },
  previewRouteCardActive: {
    padding: '14px',
    borderRadius: '14px',
    background: 'var(--gm-blue-soft)',
    border: '1.5px solid var(--gm-blue)',
  },
  previewRouteCard: {
    padding: '14px',
    borderRadius: '14px',
    background: 'var(--gm-surface-alt)',
    border: '1px solid var(--gm-border)',
  },
  previewBestBadge: {
    fontSize: '0.7rem',
    fontWeight: 700,
    padding: '3px 8px',
    borderRadius: '999px',
    background: 'var(--gm-surface)',
    color: 'var(--gm-blue)',
    border: '1px solid var(--gm-border)',
  },
  previewAltBadge: {
    fontSize: '0.7rem',
    fontWeight: 700,
    padding: '3px 8px',
    borderRadius: '999px',
    background: 'rgba(217, 119, 6, 0.14)',
    color: 'var(--gm-amber)',
  },
  statsSection: {
    borderTop: '1px solid var(--gm-border)',
    borderBottom: '1px solid var(--gm-border)',
    background: 'var(--gm-surface)',
    padding: '32px 20px',
  },
  statsGrid: {
    maxWidth: '1120px',
    margin: '0 auto',
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: '20px',
  },
  statCard: {
    textAlign: 'center',
  },
  statValue: {
    fontSize: '1.85rem',
    fontWeight: 800,
    color: 'var(--gm-text)',
    letterSpacing: '-0.02em',
  },
  statLabel: {
    fontSize: '0.78rem',
    fontWeight: 700,
    color: 'var(--gm-blue)',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    marginTop: '2px',
  },
  statDesc: {
    fontSize: '0.78rem',
    color: 'var(--gm-text-secondary)',
    marginTop: '2px',
  },
  section: {
    maxWidth: '1120px',
    margin: '0 auto',
    padding: '64px 20px',
    scrollMarginTop: '24px',
  },
  sectionHeader: {
    textAlign: 'center',
    maxWidth: '620px',
    margin: '0 auto 40px',
  },
  sectionTitle: {
    fontSize: 'clamp(1.6rem, 3vw, 2.2rem)',
    fontWeight: 800,
    letterSpacing: '-0.02em',
    color: 'var(--gm-text)',
    margin: 0,
  },
  sectionDesc: {
    marginTop: '10px',
    fontSize: '0.96rem',
    color: 'var(--gm-text-secondary)',
    lineHeight: 1.55,
  },
  featuresGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
    gap: '20px',
  },
  stepsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: '20px',
  },
  card: {
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    borderRadius: '18px',
    padding: '24px',
    boxShadow: 'var(--gm-shadow-pill)',
  },
  cardTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: '16px',
  },
  iconBox: {
    width: '44px',
    height: '44px',
    borderRadius: '12px',
    background: 'var(--gm-surface-alt)',
    border: '1px solid var(--gm-border)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillTag: {
    fontSize: '0.7rem',
    fontWeight: 700,
    padding: '4px 10px',
    borderRadius: '999px',
    background: 'var(--gm-blue-soft)',
    color: 'var(--gm-blue)',
  },
  stepNum: {
    fontSize: '0.78rem',
    fontWeight: 800,
    color: 'var(--gm-blue)',
    marginBottom: '10px',
    letterSpacing: '0.06em',
  },
  cardTitle: {
    fontSize: '1.08rem',
    fontWeight: 700,
    color: 'var(--gm-text)',
    margin: '0 0 8px',
  },
  cardDesc: {
    fontSize: '0.88rem',
    color: 'var(--gm-text-secondary)',
    lineHeight: 1.55,
    margin: 0,
  },
  faqList: {
    maxWidth: '760px',
    margin: '0 auto',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  faqItem: {
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    borderRadius: '14px',
    overflow: 'hidden',
  },
  faqBtn: {
    width: '100%',
    padding: '16px 20px',
    border: 'none',
    background: 'transparent',
    color: 'var(--gm-text)',
    fontSize: '0.94rem',
    fontWeight: 600,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    textAlign: 'left',
    cursor: 'pointer',
  },
  faqAnswer: {
    padding: '0 20px 16px',
    fontSize: '0.88rem',
    color: 'var(--gm-text-secondary)',
    lineHeight: 1.55,
  },
  finalCtaWrap: {
    maxWidth: '1120px',
    margin: '0 auto',
    padding: '20px 20px 72px',
  },
  finalCtaCard: {
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    borderRadius: '24px',
    padding: '44px 24px',
    textAlign: 'center',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '14px',
    boxShadow: 'var(--gm-shadow-panel)',
  },
  footer: {
    borderTop: '1px solid var(--gm-border)',
    background: 'var(--gm-surface)',
    padding: '40px 20px 24px',
  },
  footerInner: {
    maxWidth: '1120px',
    margin: '0 auto',
    display: 'flex',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '32px',
  },
  footerBrand: {
    maxWidth: '300px',
  },
  footerTagline: {
    marginTop: '10px',
    fontSize: '0.84rem',
    color: 'var(--gm-text-secondary)',
    lineHeight: 1.5,
  },
  footerCols: {
    display: 'flex',
    gap: '48px',
    flexWrap: 'wrap',
  },
  footerCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  footerColTitle: {
    fontSize: '0.75rem',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: 'var(--gm-text-secondary)',
    marginBottom: '4px',
  },
  footerLink: {
    fontSize: '0.86rem',
    color: 'var(--gm-text)',
    textDecoration: 'none',
  },
  footerLinkBtn: {
    border: 'none',
    background: 'transparent',
    padding: 0,
    fontSize: '0.86rem',
    color: 'var(--gm-text)',
    cursor: 'pointer',
    textAlign: 'left',
  },
  footerBottom: {
    maxWidth: '1120px',
    margin: '28px auto 0',
    paddingTop: '18px',
    borderTop: '1px solid var(--gm-border)',
    textAlign: 'center',
    fontSize: '0.8rem',
    color: 'var(--gm-text-secondary)',
  },
};
