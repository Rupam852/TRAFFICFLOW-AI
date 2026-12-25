import { useState, useEffect, useRef } from 'react';
import { generateAiRouteAnalysis } from '../utils/ai';
import { incrementApiUsage } from '../utils/usage';
import { Send, BrainCircuit, Loader2, Bot, Zap } from 'lucide-react';

export default function AiPanel({ settings, startLocation, destination, routeOptions, selectedRouteIndex }) {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [hoveredPromptIdx, setHoveredPromptIdx] = useState(null);
  const chatEndRef = useRef(null);

  // Helper to parse double asterisks (**) and render them as JSX bold tags
  const renderMessageText = (text) => {
    if (!text) return '';
    const parts = text.split(/\*\*([\s\S]*?)\*\*/g);
    return parts.map((part, index) => {
      if (index % 2 === 1) {
        return (
          <strong 
            key={index} 
            style={{ 
              fontWeight: '800', 
              color: settings.theme === 'light' ? '#4f46e5' : '#818cf8',
              background: 'rgba(99, 102, 241, 0.05)',
              padding: '1px 4px',
              borderRadius: '4px'
            }}
          >
            {part}
          </strong>
        );
      }
      return part;
    });
  };

  const lastAnalyzedKeyRef = useRef('');

  // Trigger AI route summary analysis only when route identity changes (not on 60s traffic poller updates)
  useEffect(() => {
    if (!startLocation || !destination || !routeOptions || routeOptions.length === 0) {
      lastAnalyzedKeyRef.current = '';
      setMessages([
        {
          id: 'welcome',
          sender: 'ai',
          text: '👋 Hello! I am **TrafficFlow AI Copilot**.\n\nAsk me anything about **TrafficFlow Maps**, **traffic & road tips**, **places & landmarks**, or set a route in **Directions** for live route analysis.',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      return;
    }

    const analysisKey = `${startLocation?.coordinates?.join(',')}_${destination?.coordinates?.join(',')}_${selectedRouteIndex}_${settings.aiProvider}_${Boolean(settings.aiKey)}`;
    if (analysisKey === lastAnalyzedKeyRef.current) return;
    lastAnalyzedKeyRef.current = analysisKey;

    let cancelled = false;
    const triggerInitialAnalysis = async () => {
      setGeneratingSummary(true);
      setLoading(true);
      try {
        const summary = await generateAiRouteAnalysis({
          provider: settings.aiProvider,
          apiKey: settings.aiKey,
          startLocation,
          destination,
          routeOptions,
          selectedRouteIndex,
          weatherCondition: localStorage.getItem('tf_weather') || 'clear'
        });

        if (cancelled) return;
        setMessages([
          {
            id: 'welcome',
            sender: 'ai',
            text: '👋 Hello! Here is my real-time cognitive analysis of your calculated routes:',
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
          {
            id: 'summary',
            sender: 'ai',
            text: summary,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          }
        ]);
      } catch (err) {
        console.error(err);
      } finally {
        if (!cancelled) {
          setGeneratingSummary(false);
          setLoading(false);
        }
      }
    };

    triggerInitialAnalysis();
    return () => {
      cancelled = true;
    };
  }, [startLocation, destination, routeOptions, selectedRouteIndex, settings.aiProvider, settings.aiKey]);

  // Scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!inputText.trim() || loading) return;

    const userMessageText = inputText;
    setInputText('');

    const userMsg = {
      id: Date.now().toString(),
      sender: 'user',
      text: userMessageText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const hasRoute = Boolean(startLocation && destination && routeOptions?.length > 0);
      const selectedRoute = hasRoute ? routeOptions[selectedRouteIndex] : null;
      const routeContext = hasRoute
        ? `Active Route Context:
- Start: ${startLocation?.name}
- Destination: ${destination?.name}
- Selected Route: "${selectedRoute?.name}" (${selectedRoute?.distance}, ${selectedRoute?.duration}, traffic: ${selectedRoute?.trafficStatus || 'smooth'})`
        : `Active Route Context: No route is currently selected. Current start/location: ${startLocation?.name || 'Not set'}.`;

      const prompt = `You are TrafficFlow AI Copilot, a specialized assistant ONLY for:
1. The TrafficFlow Maps web app (features like Directions, Travel Modes, Nearby Category Chips with auto-expanding radius 3-100 km, Turn-by-turn steps, Light/Dark mode, and Settings API keys).
2. Traffic conditions, navigation, driving/walking/cycling safety, ETAs, and routing.
3. Information about geographic places, cities, towns, highways, landmarks, fuel stations, hospitals, restaurants, and hotels.

STRICT RULE: If the user asks about anything OUTSIDE these 3 topics (e.g., coding, math homework, movies, politics, general trivia, recipes), politely refuse in 1-2 sentences and say you only assist with maps, places, traffic, navigation, and TrafficFlow Maps.

${routeContext}

User Question: "${userMessageText}"

Provide a concise, helpful answer (max 140 words).`;

      let aiReplyText = '';
      if (!settings.aiKey) {
        aiReplyText = await generateMockChatReply(userMessageText, selectedRoute, hasRoute);
      } else {
        aiReplyText = await queryCustomAI(settings.aiProvider, settings.aiKey, prompt);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString() + '-reply',
          sender: 'ai',
          text: aiReplyText,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now().toString() + '-error',
          sender: 'ai',
          text: `⚠️ Error reaching AI cognitive engine: ${err.message}`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const queryCustomAI = async (provider, apiKey, prompt) => {
    incrementApiUsage('ai');
    if (provider === 'gemini') {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      const data = await res.json();
      if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
        return data.candidates[0].content.parts[0].text;
      }
      throw new Error(data.error?.message || 'Failed to parse Gemini response.');
    } else if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'gpt-3.5-turbo',
          messages: [{ role: 'user', content: prompt }]
        })
      });
      const data = await res.json();
      if (!res.ok || !data.choices?.[0]?.message?.content) {
        throw new Error(data.error?.message || 'OpenAI request failed.');
      }
      return data.choices[0].message.content;
    } else {
      throw new Error("Claude direct calls restricted by browser CORS. Using fallback simulation.");
    }
  };

  const generateMockChatReply = (question, selectedRoute, hasRoute) => {
    return new Promise((resolve) => {
      setTimeout(() => {
        const q = question.toLowerCase();
        const domainKeywords = [
          'map', 'route', 'traffic', 'road', 'highway', 'drive', 'walk', 'cycle', 'bike', 'eta',
          'distance', 'time', 'location', 'place', 'city', 'town', 'village', 'fuel', 'petrol',
          'gas', 'hospital', 'restaurant', 'food', 'cafe', 'coffee', 'hotel', 'parking', 'near',
          'search', 'radius', 'km', 'app', 'trafficflow', 'setting', 'key', 'mapbox', 'gemini',
          'tomtom', 'theme', 'dark', 'light', 'cancel', 'direction', 'gps', 'recenter', 'weather',
          'rain', 'fog', 'speed', 'camera', 'police', 'turn', 'copilot', 'help', 'kaise', 'kaha',
          'jagah', 'rasta', 'kya', 'hai', 'work', 'how', 'where', 'best', 'fastest', 'shortest',
        ];
        const isInScope = domainKeywords.some((kw) => q.includes(kw));

        let reply;
        if (!isInScope) {
          reply = '🧭 I am **TrafficFlow AI Copilot** — I only answer questions about **maps, places, traffic, navigation**, and **TrafficFlow Maps** app features. Please ask something related to travel, routes, or nearby places!';
        } else if (q.includes('app') || q.includes('trafficflow') || q.includes('how') || q.includes('kaise') || q.includes('help') || q.includes('radius') || q.includes('setting') || q.includes('key') || q.includes('cancel')) {
          reply = '🗺️ **TrafficFlow Maps Guide**:\n• **Directions:** Enter Start & Destination (or tap the GPS icon) and click **Find Best Route**.\n• **Nearby Chips:** Tap *Restaurants, Gas & Fuel, Hospitals,* etc. Use **Within 3–50 km** to set range (auto-expands if nothing is nearby).\n• **Cancel / Clear:** Tap **✕ Cancel** next to routes or **✕** inside any input.\n• **Settings:** Add your Mapbox, TomTom, or Gemini keys via the top-right **Settings** pill.';
        } else if (q.includes('rain') || q.includes('weather') || q.includes('fog')) {
          reply = hasRoute
            ? `🌧️ **Weather & Safety Tip**: On "${selectedRoute?.name}", wet or foggy roads increase braking distance. Keep extra following distance and avoid sudden lane changes.`
            : '🌧️ **Weather Navigation Tip**: In rain or fog, prefer main highways over narrow local roads, keep low-beam headlights on, and allow ~20–30% extra travel time.';
        } else if (q.includes('camera') || q.includes('speed') || q.includes('police')) {
          reply = hasRoute
            ? `📸 **Speed & Safety**: Follow posted speed limits along "${selectedRoute?.name}"—especially near highway interchanges, schools, and toll plazas.`
            : '📸 **Speed & Highway Safety**: Stay within posted limits (typically 40–60 km/h in towns and 80–100 km/h on expressways) and watch for speed-camera zones near flyovers.';
        } else if (q.includes('restaurant') || q.includes('food') || q.includes('fuel') || q.includes('petrol') || q.includes('gas') || q.includes('hospital') || q.includes('hotel') || q.includes('cafe') || q.includes('parking')) {
          reply = '📍 **Nearby Places**: Tap the floating category chips at the top of the map (**Gas & Fuel, Hospitals, Restaurants, Coffee, Parking, Hotels**). You can adjust the **Within X km** range, and click any pin on the map to see its distance and get **Directions**!';
        } else if (!hasRoute) {
          reply = `🧭 **Navigation & Place Assistant**: Your current reference location is **${startLocation?.name || 'your map view'}**. You can search any city, landmark, or road in **Directions** for multi-algorithm routing, or tap a top category chip to discover nearby places. *(Tip: Add a Google Gemini API key in Settings for detailed live place descriptions!)*`;
        } else {
          reply = `🤖 **Route Assistant**: Along "${selectedRoute?.name}" (${selectedRoute?.distance}, ${selectedRoute?.duration}), traffic is currently **${selectedRoute?.trafficStatus || 'smooth'}**. Stay on this route for the best balance of ETA and road reliability.`;
        }

        resolve(reply);
      }, 650);
    });
  };

  const quickPrompts = startLocation && destination && routeOptions?.length > 0
    ? [
        { icon: '🌧️', label: 'Weather safety?' },
        { icon: '📸', label: 'Speed limits?' },
        { icon: '⛽', label: 'Nearby fuel stops?' },
        { icon: '🚦', label: 'Traffic update?' },
      ]
    : [
        { icon: '🗺️', label: 'How does nearby search work?' },
        { icon: '🚦', label: 'Tips for heavy traffic?' },
        { icon: '⛽', label: 'How to find fuel & hospitals?' },
        { icon: '⚙️', label: 'How to use Settings?' },
      ];

  return (
    <div style={styles.container}>

      {/* Premium AI Header */}
      <div style={styles.aiHeader}>
        <div style={styles.aiHeaderLeft}>
          <div style={styles.aiAvatarLarge}>
            <BrainCircuit size={18} style={{ color: '#fff' }} />
          </div>
          <div>
            <div style={styles.aiTitle}>Cognitive Advisor</div>
            <div style={styles.aiSubtitle}>
              <span style={styles.providerDot} />
              {settings.aiProvider.toUpperCase()} Engine · {settings.aiKey ? 'Live Mode' : 'Simulation'}
            </div>
          </div>
        </div>
        {!settings.aiKey && (
          <span style={styles.simBadge}>
            <Zap size={10} />
            DEMO
          </span>
        )}
        {settings.aiKey && (
          <span style={styles.livePillBadge}>
            <span className="pulse-dot" style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981', display: 'inline-block' }} />
            LIVE AI
          </span>
        )}
      </div>

      {/* Quick Prompts */}
      {messages.length <= 2 && (
        <div style={styles.quickPromptsWrap}>
          <span style={styles.quickPromptsLabel}>Quick Ask</span>
          <div style={styles.quickPrompts}>
            {quickPrompts.map((q, i) => {
              const isHovered = hoveredPromptIdx === i;
              return (
                <button
                  key={i}
                  onClick={() => setInputText(q.label.replace('?', ''))}
                  onMouseEnter={() => setHoveredPromptIdx(i)}
                  onMouseLeave={() => setHoveredPromptIdx(null)}
                  style={{
                    ...styles.quickPromptBtn,
                    borderColor: isHovered ? 'var(--primary)' : 'var(--border-color)',
                    color: isHovered ? 'var(--primary)' : 'var(--text-secondary)',
                    transform: isHovered ? 'translateY(-1px) scale(1.02)' : 'translateY(0) scale(1)',
                    boxShadow: isHovered ? '0 4px 12px var(--border-glow)' : 'var(--shadow-sm)',
                  }}
                  disabled={loading}
                >
                  {q.icon} {q.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Messages Window */}
      <div style={styles.chatArea} className="panel-content-scroll">
        {messages.map((msg) => {
          const isAi = msg.sender === 'ai';
          return (
            <div
              key={msg.id}
              style={{
                ...styles.messageWrapper,
                justifyContent: isAi ? 'flex-start' : 'flex-end',
                alignSelf: isAi ? 'flex-start' : 'flex-end',
              }}
            >
              {isAi && (
                <div style={styles.botAvatar}>
                  <Bot size={12} />
                </div>
              )}
              <div
                style={{
                  ...styles.bubble,
                  background: isAi
                    ? 'var(--bg-secondary)'
                    : 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
                  color: isAi ? 'var(--text-primary)' : '#ffffff',
                  borderTopLeftRadius: isAi ? '4px' : '16px',
                  borderTopRightRadius: isAi ? '16px' : '4px',
                  border: isAi ? '1px solid var(--border-color)' : 'none',
                  boxShadow: isAi ? 'var(--shadow-sm)' : '0 4px 16px rgba(99,102,241,0.25)',
                }}
              >
                <div style={{ whiteSpace: 'pre-line', lineHeight: '1.6' }}>
                  {isAi ? renderMessageText(msg.text) : msg.text}
                </div>
                <span style={styles.msgTime}>{msg.time}</span>
              </div>
            </div>
          );
        })}

        {loading && (
          <div style={{ ...styles.messageWrapper, justifyContent: 'flex-start', alignSelf: 'flex-start' }}>
            <div style={styles.botAvatar}>
              <Bot size={12} />
            </div>
            <div style={styles.bubbleLoading}>
              <div style={styles.typingDots}>
                <span style={{ ...styles.dot, animationDelay: '0ms' }} />
                <span style={{ ...styles.dot, animationDelay: '160ms' }} />
                <span style={{ ...styles.dot, animationDelay: '320ms' }} />
              </div>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                {generatingSummary ? 'Synthesizing route telemetry...' : 'Advisor is analyzing...'}
              </span>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Premium Chat Input */}
      <form onSubmit={handleSendMessage} style={styles.chatForm}>
        <div style={styles.chatInputWrap}>
          <input
            type="text"
            placeholder={
              loading
                ? 'AI is thinking...'
                : !startLocation || !destination
                  ? 'Ask about maps, traffic, places, or app...'
                  : 'Ask about traffic, weather, cameras...'
            }
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            disabled={loading}
            style={styles.chatInput}
          />
          <button
            type="submit"
            disabled={loading || !inputText.trim()}
            style={{
              ...styles.sendBtn,
              background: inputText.trim() && !loading
                ? 'linear-gradient(135deg, #6366f1, #a855f7)'
                : 'var(--bg-tertiary)',
              color: inputText.trim() && !loading ? '#fff' : 'var(--text-muted)',
              boxShadow: inputText.trim() && !loading ? '0 4px 12px rgba(99,102,241,0.35)' : 'none',
              cursor: inputText.trim() && !loading ? 'pointer' : 'not-allowed',
            }}
          >
            {loading ? <Loader2 size={14} className="spin" /> : <Send size={14} />}
          </button>
        </div>
      </form>
    </div>
  );
}

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    height: '100%',
    flex: 1,
    minHeight: 0,
    backgroundColor: 'var(--gm-surface)',
    overflow: 'hidden',
  },

  // ── AI Header ──
  aiHeader: {
    padding: '8px 14px',
    borderBottom: '1px solid var(--gm-border)',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    background: 'var(--gm-surface-alt)',
    flexShrink: 0,
  },
  aiHeaderLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  aiAvatarLarge: {
    width: '30px',
    height: '30px',
    borderRadius: '9px',
    background: 'var(--gm-blue)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  aiTitle: {
    fontSize: '0.88rem',
    fontWeight: '800',
    color: 'var(--text-primary)',
    letterSpacing: '-0.01em',
  },
  aiSubtitle: {
    fontSize: '0.68rem',
    color: 'var(--text-muted)',
    fontWeight: '500',
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    marginTop: '1px',
  },
  providerDot: {
    display: 'inline-block',
    width: '6px',
    height: '6px',
    borderRadius: '50%',
    backgroundColor: '#10b981',
    boxShadow: '0 0 6px rgba(16,185,129,0.5)',
  },
  simBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    fontSize: '0.62rem',
    fontWeight: '800',
    color: 'var(--accent)',
    backgroundColor: 'var(--accent-glow)',
    border: '1px solid rgba(34,211,238,0.2)',
    padding: '3px 8px',
    borderRadius: '20px',
    letterSpacing: '0.05em',
    flexShrink: 0,
  },
  livePillBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    fontSize: '0.62rem',
    fontWeight: '800',
    color: '#10b981',
    backgroundColor: 'rgba(16,185,129,0.1)',
    border: '1px solid rgba(16,185,129,0.25)',
    padding: '3px 8px',
    borderRadius: '20px',
    letterSpacing: '0.04em',
    flexShrink: 0,
  },

  // ── Quick Prompts (compact single-row scrollable strip) ──
  quickPromptsWrap: {
    padding: '8px 14px',
    borderBottom: '1px solid var(--gm-border)',
    background: 'var(--gm-surface)',
    flexShrink: 0,
  },
  quickPromptsLabel: {
    display: 'none',
  },
  quickPrompts: {
    display: 'flex',
    gap: '6px',
    flexWrap: 'nowrap',
    overflowX: 'auto',
    scrollbarWidth: 'none',
  },
  quickPromptBtn: {
    padding: '6px 12px',
    borderRadius: '20px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-secondary)',
    fontSize: '0.72rem',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
    whiteSpace: 'nowrap',
  },

  // ── Chat Area ──
  chatArea: {
    flex: 1,
    overflowY: 'auto',
    padding: '16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
  },
  messageWrapper: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '8px',
    maxWidth: '88%',
    animation: 'fadeIn 0.25s ease',
  },
  botAvatar: {
    width: '26px',
    height: '26px',
    borderRadius: '8px',
    background: 'linear-gradient(135deg, #6366f1 0%, #a855f7 100%)',
    color: '#fff',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: '4px',
    boxShadow: '0 2px 8px rgba(99,102,241,0.3)',
  },
  bubble: {
    padding: '12px 14px',
    borderRadius: '16px',
    fontSize: '0.84rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  bubbleLoading: {
    padding: '12px 14px',
    borderRadius: '16px',
    border: '1px solid var(--border-color)',
    backgroundColor: 'var(--bg-secondary)',
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  typingDots: {
    display: 'flex',
    gap: '4px',
    alignItems: 'center',
  },
  dot: {
    width: '7px',
    height: '7px',
    borderRadius: '50%',
    backgroundColor: 'var(--primary)',
    animation: 'bounce 1.2s infinite ease-in-out',
    display: 'inline-block',
  },
  msgTime: {
    fontSize: '0.62rem',
    color: 'var(--text-muted)',
    alignSelf: 'flex-end',
    marginTop: '4px',
    opacity: 0.7,
  },

  // ── Chat Input ──
  chatForm: {
    padding: '12px 14px',
    borderTop: '1px solid var(--border-color)',
    background: 'var(--bg-secondary)',
  },
  chatInputWrap: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
    padding: '6px 6px 6px 14px',
    borderRadius: '12px',
    border: '1px solid var(--border-color)',
    background: 'var(--bg-tertiary)',
    transition: 'var(--transition-smooth)',
  },
  chatInput: {
    flex: 1,
    background: 'none',
    border: 'none',
    outline: 'none',
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-sans)',
    fontSize: '0.84rem',
    minWidth: 0,
  },
  sendBtn: {
    width: '34px',
    height: '34px',
    borderRadius: '8px',
    border: 'none',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.2s cubic-bezier(0.4,0,0.2,1)',
    flexShrink: 0,
  },
};
