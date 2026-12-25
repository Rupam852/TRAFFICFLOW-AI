import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { ShieldAlert, Loader2, ArrowLeft } from 'lucide-react';
import BrandLogo from './BrandLogo';

export default function Auth({ onBackToLanding }) {
  const [loadingProvider, setLoadingProvider] = useState(null);
  const [message, setMessage] = useState({ type: '', text: '' });

  const handleOAuthSignIn = async (provider) => {
    setLoadingProvider(provider);
    setMessage({ type: '', text: '' });
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: window.location.origin,
        },
      });
      if (error) throw error;
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
      setLoadingProvider(null);
    }
  };

  return (
    <div className="auth-container">
      <div className="auth-form-section">
        <div className="auth-card">
          <div style={styles.topBar}>
            {onBackToLanding ? (
              <button
                type="button"
                onClick={onBackToLanding}
                className="auth-back-btn"
                style={{ marginBottom: 0 }}
                title="Back to Landing Page"
              >
                <ArrowLeft size={14} />
                <span>Back to Home</span>
              </button>
            ) : <span />}

            <div style={styles.brandBadge}>
              <BrandLogo size={28} />
              <span style={styles.brandText}>
                TrafficFlow <span style={{ color: 'var(--gm-blue)' }}>Maps</span>
              </span>
            </div>
          </div>

          <h2 style={styles.title}>Sign In to TrafficFlow Maps</h2>
          <p style={styles.subtitle}>
            Sign in with Google or GitHub to access maps, AI Copilot, and saved places.
          </p>

          <div className="auth-warning-banner">
            <ShieldAlert size={16} style={{ color: '#f59e0b', flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong className="auth-warning-title">API Keys Required:</strong> Configure your own <strong>Mapbox</strong> or <strong>Google Maps</strong> key (plus optional TomTom/Gemini) in Settings.
            </div>
          </div>

          {message.text && (
            <div style={{
              ...styles.messageBanner,
              backgroundColor: message.type === 'error' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
              borderColor: message.type === 'error' ? '#ef4444' : '#10b981',
              color: message.type === 'error' ? '#ef4444' : '#10b981',
            }}>
              <ShieldAlert size={18} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: '0.875rem' }}>{message.text}</span>
            </div>
          )}

          <div style={styles.oauthStack}>
            <button
              type="button"
              onClick={() => handleOAuthSignIn('google')}
              disabled={Boolean(loadingProvider)}
              className="auth-google-btn"
              style={{ marginBottom: 0 }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05" />
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335" />
              </svg>
              <span>Continue with Google</span>
              {loadingProvider === 'google' && <Loader2 size={16} className="spin" style={styles.spinner} />}
            </button>

            <button
              type="button"
              onClick={() => handleOAuthSignIn('github')}
              disabled={Boolean(loadingProvider)}
              className="auth-google-btn"
              style={{
                marginBottom: 0,
                background: '#24292f',
                color: '#ffffff',
                borderColor: 'rgba(255,255,255,0.14)',
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
              </svg>
              <span>Continue with GitHub</span>
              {loadingProvider === 'github' && <Loader2 size={16} className="spin" style={styles.spinner} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles = {
  topBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '12px',
    marginBottom: '26px',
    flexWrap: 'wrap',
  },
  brandBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '8px',
  },
  brandText: {
    fontSize: '0.95rem',
    fontWeight: '700',
    letterSpacing: '-0.02em',
    color: 'var(--gm-text)',
  },
  title: {
    fontSize: '1.65rem',
    fontWeight: '700',
    color: 'var(--gm-text)',
    letterSpacing: '-0.02em',
    marginBottom: '8px',
  },
  subtitle: {
    fontSize: '0.88rem',
    color: 'var(--gm-text-secondary)',
    lineHeight: '1.5',
    marginBottom: '22px',
  },
  messageBanner: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '12px 16px',
    borderRadius: '10px',
    border: '1px solid',
    marginBottom: '18px',
    lineHeight: '1.4',
  },
  oauthStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  spinner: {
    marginLeft: '8px',
  },
};
