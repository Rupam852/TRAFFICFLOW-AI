import { useState, useEffect, useRef, useId } from 'react';
import { X, Copy, Check, Share2, MessageCircle } from 'lucide-react';

export default function ShareEtaModal({ isOpen, onClose, destination, selectedRoute }) {
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && selectedRoute && !dialog.open) {
      dialog.showModal();
    } else if ((!isOpen || !selectedRoute) && dialog.open) {
      dialog.close();
    }
  }, [isOpen, selectedRoute]);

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

  if (!selectedRoute) return null;

  const calculateEta = (durationStr) => {
    const daysMatch = durationStr.match(/(\d+)\s*day/);
    const hrsMatch = durationStr.match(/(\d+)\s*hr/);
    const minsMatch = durationStr.match(/(\d+)\s*min/);
    let totalMins = 0;
    if (daysMatch) totalMins += parseInt(daysMatch[1], 10) * 1440;
    if (hrsMatch) totalMins += parseInt(hrsMatch[1], 10) * 60;
    if (minsMatch) totalMins += parseInt(minsMatch[1], 10);
    if (totalMins === 0) totalMins = 30;

    const etaDate = new Date();
    etaDate.setMinutes(etaDate.getMinutes() + totalMins);
    return etaDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const etaTime = calculateEta(selectedRoute.duration);
  const shareMessage = `Navigation update via TrafficFlow Maps:\nDestination: "${destination?.name || 'my destination'}"\nRoute: "${selectedRoute.name}" (${selectedRoute.algorithm || 'A* Optimal'})\nDistance: ${selectedRoute.distance} | Duration: ${selectedRoute.duration}\nExpected ETA: ${etaTime}`;

  const handleCopy = () => {
    navigator.clipboard.writeText(shareMessage);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleWhatsapp = () => {
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(shareMessage)}`, '_blank');
  };

  return (
    <dialog
      ref={dialogRef}
      className="gm-dialog"
      closedby="any"
      aria-labelledby={titleId}
      onClose={onClose}
      style={{ maxWidth: '460px' }}
    >
      <div style={styles.header}>
        <div style={styles.headerTitleGroup}>
          <Share2 size={19} style={{ color: 'var(--gm-blue)' }} />
          <h1 id={titleId} style={styles.title}>Share Journey ETA</h1>
        </div>
        <button type="button" onClick={onClose} style={styles.closeBtn} aria-label="Close modal">
          <X size={18} />
        </button>
      </div>

      <div style={styles.body}>
        <div style={styles.statsGrid}>
          <div style={styles.statCard}>
            <span style={styles.statLabel}>ETA</span>
            <span style={styles.statValue}>{etaTime}</span>
          </div>
          <div style={styles.statCard}>
            <span style={styles.statLabel}>Duration</span>
            <span style={styles.statValue}>{selectedRoute.duration}</span>
          </div>
          <div style={styles.statCard}>
            <span style={styles.statLabel}>Distance</span>
            <span style={styles.statValue}>{selectedRoute.distance}</span>
          </div>
        </div>

        <div style={styles.messagePreview}>{shareMessage}</div>

        <div style={styles.actionRow}>
          <button
            type="button"
            onClick={handleCopy}
            style={{
              ...styles.primaryBtn,
              backgroundColor: copied ? 'var(--gm-green)' : 'var(--gm-blue)',
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            <span>{copied ? 'Copied!' : 'Copy Details'}</span>
          </button>
          <button type="button" onClick={handleWhatsapp} style={styles.whatsappBtn}>
            <MessageCircle size={16} />
            <span>WhatsApp</span>
          </button>
        </div>
      </div>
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
    fontSize: '1.05rem',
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
  body: {
    padding: '18px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
  },
  statsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '8px',
  },
  statCard: {
    padding: '10px',
    borderRadius: '12px',
    background: 'var(--gm-surface-alt)',
    border: '1px solid var(--gm-border)',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '2px',
  },
  statLabel: {
    fontSize: '0.7rem',
    color: 'var(--gm-text-secondary)',
  },
  statValue: {
    fontSize: '0.92rem',
    fontWeight: 700,
    color: 'var(--gm-text)',
  },
  messagePreview: {
    padding: '12px',
    borderRadius: '12px',
    background: 'var(--gm-surface-alt)',
    border: '1px solid var(--gm-border)',
    fontSize: '0.78rem',
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
    color: 'var(--gm-text)',
  },
  actionRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '10px',
  },
  primaryBtn: {
    height: '40px',
    borderRadius: '20px',
    border: 'none',
    color: '#fff',
    fontSize: '0.84rem',
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
  },
  whatsappBtn: {
    height: '40px',
    borderRadius: '20px',
    border: '1px solid var(--gm-border)',
    background: '#16a34a',
    color: '#fff',
    fontSize: '0.84rem',
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
  },
};
