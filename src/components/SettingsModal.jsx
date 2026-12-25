import { useState, useEffect, useRef, useId } from 'react';
import { X, ShieldAlert, Key, Globe, Eye, EyeOff, Check, Moon, Sun, HelpCircle, ExternalLink } from 'lucide-react';

export default function SettingsModal({ isOpen, onClose, settings, onSaveSettings }) {
  const dialogRef = useRef(null);
  const titleId = useId();

  const [theme, setTheme] = useState(settings.theme || 'dark');
  const [mapProvider, setMapProvider] = useState(settings.mapProvider || 'mapbox');
  const [googleMapsKey, setGoogleMapsKey] = useState(settings.googleMapsKey || '');
  const [mapboxKey, setMapboxKey] = useState(settings.mapboxKey || '');
  const [tomtomKey, setTomtomKey] = useState(settings.tomtomKey || '');
  const [openWeatherKey, setOpenWeatherKey] = useState(settings.openWeatherKey || '');
  const [aiProvider, setAiProvider] = useState(settings.aiProvider || 'gemini');
  const [aiKey, setAiKey] = useState(settings.aiKey || '');

  const [showGoogleKey, setShowGoogleKey] = useState(false);
  const [showGoogleHelp, setShowGoogleHelp] = useState(false);
  const [showMapboxKey, setShowMapboxKey] = useState(false);
  const [showTomKey, setShowTomKey] = useState(false);
  const [showWeatherKey, setShowWeatherKey] = useState(false);
  const [showAiKey, setShowAiKey] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    setTimeout(() => {
      setTheme(settings.theme || 'dark');
      setMapProvider(settings.mapProvider || 'mapbox');
      setGoogleMapsKey(settings.googleMapsKey || '');
      setMapboxKey(settings.mapboxKey || '');
      setTomtomKey(settings.tomtomKey || '');
      setOpenWeatherKey(settings.openWeatherKey || '');
      setAiProvider(settings.aiProvider || 'gemini');
      setAiKey(settings.aiKey || '');
    }, 0);
  }, [settings, isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  // Fallback light-dismiss for browsers without <dialog closedby="any">
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e) => { pressedOutside = outside(e); };
    const onUp = (e) => {
      if (pressedOutside && outside(e)) onClose();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, [onClose]);

  const handleSave = (e) => {
    e.preventDefault();
    onSaveSettings({
      theme,
      mapProvider,
      googleMapsKey,
      mapboxKey,
      tomtomKey,
      openWeatherKey,
      aiProvider,
      aiKey,
    });
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
    }, 800);
  };

  return (
    <dialog
      ref={dialogRef}
      className="gm-dialog"
      closedby="any"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <div style={styles.header}>
        <div style={styles.headerTitleGroup}>
          <Globe size={20} style={{ color: 'var(--gm-blue)' }} />
          <h1 id={titleId} style={styles.title}>Application Settings</h1>
        </div>
        <button type="button" onClick={onClose} style={styles.closeBtn} aria-label="Close settings">
          <X size={18} />
        </button>
      </div>

      <div style={styles.warningBanner}>
        <ShieldAlert size={22} style={{ color: 'var(--gm-red)', flexShrink: 0 }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
          <span style={styles.warningTitle}>API Keys Security Notice</span>
          <span style={styles.warningText}>
            Your API keys are stored in your personal Supabase account with Row Level Security and queried directly from your browser.
          </span>
        </div>
      </div>

      <form onSubmit={handleSave} style={styles.form} autoComplete="off">
        <div style={styles.scrollArea} className="gm-scroll">
          <div style={styles.section}>
            <h2 style={styles.sectionTitle}>Appearance</h2>
            <div style={styles.themeRow}>
              <button
                type="button"
                style={{
                  ...styles.themeBtn,
                  backgroundColor: theme === 'light' ? 'var(--gm-blue)' : 'var(--gm-surface-alt)',
                  color: theme === 'light' ? '#ffffff' : 'var(--gm-text-secondary)',
                  borderColor: theme === 'light' ? 'var(--gm-blue)' : 'var(--gm-border)',
                }}
                onClick={() => setTheme('light')}
              >
                <Sun size={16} />
                <span>Light Mode</span>
              </button>
              <button
                type="button"
                style={{
                  ...styles.themeBtn,
                  backgroundColor: theme === 'dark' ? 'var(--gm-blue)' : 'var(--gm-surface-alt)',
                  color: theme === 'dark' ? '#ffffff' : 'var(--gm-text-secondary)',
                  borderColor: theme === 'dark' ? 'var(--gm-blue)' : 'var(--gm-border)',
                }}
                onClick={() => setTheme('dark')}
              >
                <Moon size={16} />
                <span>Dark Mode</span>
              </button>
            </div>
          </div>

          <div style={styles.section}>
            <h2 style={styles.sectionTitle}>Mapping & Traffic Keys</h2>

            <div className="input-group">
              <label>Active Map Provider</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                {[
                  { id: 'mapbox', label: 'Mapbox GL' },
                  { id: 'tomtom', label: 'TomTom' },
                  { id: 'google', label: 'Google Maps' },
                ].map((opt) => {
                  const active = mapProvider === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMapProvider(opt.id)}
                      style={{
                        ...styles.themeBtn,
                        padding: '10px 6px',
                        fontSize: '0.78rem',
                        backgroundColor: active ? 'var(--gm-blue)' : 'var(--gm-surface-alt)',
                        color: active ? '#ffffff' : 'var(--gm-text-secondary)',
                        borderColor: active ? 'var(--gm-blue)' : 'var(--gm-border)',
                      }}
                      aria-pressed={active}
                    >
                      <Globe size={14} />
                      <span>{opt.label}</span>
                      {active && <Check size={13} />}
                    </button>
                  );
                })}
              </div>
              <span style={styles.helperText}>Select primary map. If it fails or has no key, it automatically falls back across your other saved keys.</span>
            </div>

            <div className="input-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <label style={{ marginBottom: 0 }}>Google Maps API Key</label>
                <button
                  type="button"
                  onClick={() => setShowGoogleHelp((v) => !v)}
                  style={styles.helpBtn}
                  title="How to get Google Maps API Key"
                  aria-label="How to get Google Maps API Key"
                  aria-expanded={showGoogleHelp}
                >
                  <HelpCircle size={14} />
                  <span>How to get</span>
                </button>
              </div>
              <div style={styles.inputWrapper}>
                <Key size={15} style={styles.inputIcon} />
                <input
                  type={showGoogleKey ? 'text' : 'password'}
                  className="input-field"
                  placeholder="AIzaSy..."
                  value={googleMapsKey}
                  onChange={(e) => setGoogleMapsKey(e.target.value)}
                  style={styles.fieldPadding}
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShowGoogleKey(!showGoogleKey)} style={styles.eyeBtn} aria-label="Toggle Google Maps key visibility">
                  {showGoogleKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <span style={styles.helperText}>Enables Google Maps, Places &amp; Directions when Google Maps is selected.</span>

              {showGoogleHelp && (
                <div style={styles.helpBox}>
                  <div style={styles.helpTitle}>How to get your Google Maps API Key:</div>
                  <ol style={styles.helpList}>
                    <li>Open <strong>Google Cloud Console</strong> and create/select a project.</li>
                    <li>Enable <strong>Billing</strong> (includes free monthly credit; set a daily quota cap to avoid charges).</li>
                    <li>Go to <strong>APIs &amp; Services → Library</strong> and enable: <strong>Maps JavaScript API</strong>, <strong>Places API</strong>, and <strong>Directions API</strong>.</li>
                    <li>Go to <strong>Credentials → Create Credentials → API Key</strong>, restrict it to your site URL (HTTP referrer), and paste it above.</li>
                  </ol>
                  <a
                    href="https://console.cloud.google.com/google/maps-apis/credentials"
                    target="_blank"
                    rel="noopener noreferrer"
                    style={styles.helpLink}
                  >
                    <span>Open Google Cloud Credentials</span>
                    <ExternalLink size={12} />
                  </a>
                </div>
              )}
            </div>

            <div className="input-group">
              <label>Mapbox GL Access Token</label>
              <div style={styles.inputWrapper}>
                <Key size={15} style={styles.inputIcon} />
                <input
                  type={showMapboxKey ? 'text' : 'password'}
                  className="input-field"
                  placeholder="pk.eyJ1Ijo..."
                  value={mapboxKey}
                  onChange={(e) => setMapboxKey(e.target.value)}
                  style={styles.fieldPadding}
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShowMapboxKey(!showMapboxKey)} style={styles.eyeBtn} aria-label="Toggle Mapbox key visibility">
                  {showMapboxKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              <span style={styles.helperText}>Powers 3D vector Mapbox tiles, Search Box, and Mapbox Directions.</span>
            </div>

            <div className="input-group">
              <label>TomTom Traffic API Key (Optional)</label>
              <div style={styles.inputWrapper}>
                <Key size={15} style={styles.inputIcon} />
                <input
                  type={showTomKey ? 'text' : 'password'}
                  className="input-field"
                  placeholder="TomTom API key..."
                  value={tomtomKey}
                  onChange={(e) => setTomtomKey(e.target.value)}
                  style={styles.fieldPadding}
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShowTomKey(!showTomKey)} style={styles.eyeBtn} aria-label="Toggle TomTom key visibility">
                  {showTomKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="input-group">
              <label>OpenWeatherMap API Key (Optional)</label>
              <div style={styles.inputWrapper}>
                <Key size={15} style={styles.inputIcon} />
                <input
                  type={showWeatherKey ? 'text' : 'password'}
                  className="input-field"
                  placeholder="OpenWeatherMap appid..."
                  value={openWeatherKey}
                  onChange={(e) => setOpenWeatherKey(e.target.value)}
                  style={styles.fieldPadding}
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShowWeatherKey(!showWeatherKey)} style={styles.eyeBtn} aria-label="Toggle OpenWeather key visibility">
                  {showWeatherKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          </div>

          <div style={styles.section}>
            <h2 style={styles.sectionTitle}>AI Cognitive Routing</h2>
            <div className="input-group">
              <label>Google Gemini API Key (Optional)</label>
              <div style={styles.inputWrapper}>
                <Key size={15} style={styles.inputIcon} />
                <input
                  type={showAiKey ? 'text' : 'password'}
                  className="input-field"
                  placeholder="Insert your Google Gemini API key..."
                  value={aiKey}
                  onChange={(e) => {
                    setAiKey(e.target.value);
                    setAiProvider('gemini');
                  }}
                  style={styles.fieldPadding}
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShowAiKey(!showAiKey)} style={styles.eyeBtn} aria-label="Toggle Gemini key visibility">
                  {showAiKey ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div style={styles.footer}>
          <button
            type="submit"
            style={{
              ...styles.saveBtn,
              backgroundColor: isSaved ? 'var(--gm-green)' : 'var(--gm-blue)',
            }}
          >
            {isSaved ? (
              <>
                <Check size={17} />
                <span>Saved</span>
              </>
            ) : (
              <span>Save Configuration</span>
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}

const styles = {
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 20px',
    borderBottom: '1px solid var(--gm-border)',
  },
  headerTitleGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  title: {
    fontSize: '1.08rem',
    fontWeight: 700,
    margin: 0,
  },
  closeBtn: {
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    border: 'none',
    background: 'transparent',
    color: 'var(--gm-text-secondary)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningBanner: {
    margin: '12px 20px 0',
    padding: '10px 12px',
    borderRadius: '12px',
    background: 'rgba(217, 48, 37, 0.08)',
    border: '1px solid rgba(217, 48, 37, 0.22)',
    display: 'flex',
    gap: '10px',
    alignItems: 'flex-start',
  },
  warningTitle: {
    fontSize: '0.78rem',
    fontWeight: 700,
    color: 'var(--gm-red)',
  },
  warningText: {
    fontSize: '0.72rem',
    color: 'var(--gm-text-secondary)',
    lineHeight: 1.4,
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    flex: 1,
    overflow: 'hidden',
  },
  scrollArea: {
    flex: 1,
    overflowY: 'auto',
    padding: '16px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '18px',
  },
  section: {
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  sectionTitle: {
    fontSize: '0.76rem',
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--gm-text-secondary)',
    margin: 0,
  },
  themeRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '10px',
  },
  themeBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    padding: '10px',
    borderRadius: '12px',
    border: '1px solid var(--gm-border)',
    fontWeight: 600,
    fontSize: '0.84rem',
    cursor: 'pointer',
  },
  inputWrapper: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
  },
  inputIcon: {
    position: 'absolute',
    left: '12px',
    color: 'var(--gm-text-secondary)',
    pointerEvents: 'none',
  },
  fieldPadding: {
    paddingLeft: '36px',
    paddingRight: '38px',
  },
  eyeBtn: {
    position: 'absolute',
    right: '10px',
    background: 'none',
    border: 'none',
    color: 'var(--gm-text-secondary)',
    cursor: 'pointer',
    display: 'flex',
    padding: '4px',
  },
  helperText: {
    fontSize: '0.72rem',
    color: 'var(--gm-text-secondary)',
  },
  helpBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '3px 9px',
    borderRadius: '999px',
    border: '1px solid var(--gm-border)',
    background: 'var(--gm-surface-alt)',
    color: 'var(--gm-blue)',
    fontSize: '0.72rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  helpBox: {
    marginTop: '8px',
    padding: '12px 14px',
    borderRadius: '12px',
    background: 'var(--gm-blue-soft)',
    border: '1px solid var(--gm-border)',
    fontSize: '0.76rem',
    color: 'var(--gm-text)',
    lineHeight: 1.5,
  },
  helpTitle: {
    fontWeight: 700,
    marginBottom: '6px',
    color: 'var(--gm-text)',
  },
  helpList: {
    margin: '0 0 8px',
    paddingLeft: '18px',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  helpLink: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '5px',
    color: 'var(--gm-blue)',
    fontWeight: 600,
    textDecoration: 'none',
    fontSize: '0.76rem',
  },
  footer: {
    padding: '14px 20px',
    borderTop: '1px solid var(--gm-border)',
    display: 'flex',
    justifyContent: 'flex-end',
  },
  saveBtn: {
    height: '40px',
    padding: '0 22px',
    borderRadius: '20px',
    border: 'none',
    color: '#fff',
    fontSize: '0.86rem',
    fontWeight: 600,
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
  },
};
