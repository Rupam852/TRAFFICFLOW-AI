import { useState, useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import {
  MapPin, History, Trash2, LogOut,
  Clock, Route, ArrowUpDown, Car, Bike, Footprints,
  Share2, Settings, Compass, Sparkles, X, LocateFixed
} from 'lucide-react';
import AiPanel from './AiPanel';
import BrandLogo from './BrandLogo';
import { incrementApiUsage } from '../utils/usage';
import { autocompleteGooglePlaces, resolveGooglePlaceById } from '../utils/googleMaps';

const TRAVEL_MODES = [
  { id: 'car', label: 'Drive', icon: Car },
  { id: 'motorbike', label: '2-Wheeler', icon: ZapIcon },
  { id: 'bicycle', label: 'Cycle', icon: Bike },
  { id: 'walk', label: 'Walk', icon: Footprints },
];

function ZapIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

const Sidebar = forwardRef(function Sidebar({
  settings,
  isSidebarOpen,
  onCollapse,
  startLocation,
  setStartLocation,
  destination,
  setDestination,
  routeOptions,
  selectedRouteIndex,
  onRouteSelected,
  searchHistory,
  onSelectHistory,
  onRemoveHistory,
  onOpenSettings,
  onLogout,
  user,
  onUseCurrentLocation,
  onShareEta,
  travelMode,
  onTravelModeChange,
  isSimulationMode,
  routingError,
  isRoutesLoading,
  isRouteSwitching,
  activeTab,
  setActiveTab
}, ref) {
  const [startInput, setStartInput] = useState(startLocation?.name || '');
  const [destInput, setDestInput] = useState(destination?.name || '');
  const [startSuggestions, setStartSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [focusedField, setFocusedField] = useState(null);

  useImperativeHandle(ref, () => ({
    closePopups() {
      let closedSomething = false;
      if (startSuggestions.length > 0 || destSuggestions.length > 0 || focusedField !== null) {
        setStartSuggestions([]);
        setDestSuggestions([]);
        setFocusedField(null);
        closedSomething = true;
      }
      return closedSomething;
    }
  }));

  const startInputRef = useRef(null);
  const destInputRef = useRef(null);

  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= 768);
  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    setTimeout(() => { setStartInput(startLocation?.name || ''); }, 0);
  }, [startLocation]);

  useEffect(() => {
    setTimeout(() => { setDestInput(destination?.name || ''); }, 0);
  }, [destination]);

  const autocompleteReqIdRef = useRef(0);
  const autocompleteAbortRef = useRef(null);

  const queryAutocomplete = useCallback(async (query, field) => {
    const trimmed = (query || '').trim();
    if (trimmed.length < 3) {
      if (autocompleteAbortRef.current) autocompleteAbortRef.current.abort();
      if (field === 'start') setStartSuggestions([]);
      if (field === 'dest') setDestSuggestions([]);
      return;
    }

    if (autocompleteAbortRef.current) {
      autocompleteAbortRef.current.abort();
    }
    const controller = new AbortController();
    autocompleteAbortRef.current = controller;
    const { signal } = controller;

    const reqId = ++autocompleteReqIdRef.current;
    const biasCoords = startLocation?.coordinates || destination?.coordinates || [88.3639, 22.5726];

    const fetchMapboxSearchBox = async () => {
      if (!settings.mapboxKey) return [];
      try {
        const url = `https://api.mapbox.com/search/searchbox/v1/forward?q=${encodeURIComponent(trimmed)}&proximity=${biasCoords[0]},${biasCoords[1]}&limit=6&access_token=${settings.mapboxKey}`;
        const res = await fetch(url, { signal });
        if (!res.ok) return [];
        const data = await res.json();
        return (data.features || []).map((f) => {
          const props = f.properties || {};
          const label = [props.name, props.place_formatted].filter(Boolean).join(', ');
          return {
            name: label || props.full_address || trimmed,
            coordinates: f.geometry?.coordinates,
          };
        }).filter((r) => r.coordinates?.length === 2);
      } catch {
        return [];
      }
    };

    const fetchMapboxPlaces = async () => {
      if (!settings.mapboxKey) return [];
      try {
        const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(trimmed)}.json?access_token=${settings.mapboxKey}&proximity=${biasCoords[0]},${biasCoords[1]}&types=poi,address,place,locality,neighborhood,region&limit=5`;
        const res = await fetch(url, { signal });
        if (!res.ok) return [];
        const data = await res.json();
        return (data.features || []).map((f) => ({
          name: f.place_name,
          coordinates: f.geometry?.coordinates,
        })).filter((r) => r.coordinates?.length === 2);
      } catch {
        return [];
      }
    };

    const fetchTomTomSearch = async () => {
      if (!settings.tomtomKey) return [];
      try {
        const url = `https://api.tomtom.com/search/2/search/${encodeURIComponent(trimmed)}.json?key=${encodeURIComponent(settings.tomtomKey)}&lat=${biasCoords[1]}&lon=${biasCoords[0]}&fuzzyLevel=2&limit=6`;
        const res = await fetch(url, { signal });
        if (!res.ok) return [];
        const data = await res.json();
        return (data.results || []).map((item) => {
          const name = [item.poi?.name, item.address?.freeformAddress].filter(Boolean).join(', ');
          return {
            name: name || item.address?.freeformAddress || '',
            coordinates: item.position ? [item.position.lon, item.position.lat] : null,
          };
        }).filter((r) => r.name && r.coordinates?.length === 2);
      } catch {
        return [];
      }
    };

    const fetchPhoton = async () => {
      try {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&lat=${biasCoords[1]}&lon=${biasCoords[0]}&limit=6`;
        const res = await fetch(url, { signal });
        if (!res.ok) return [];
        const data = await res.json();
        return (data.features || []).map((f) => {
          const props = f.properties || {};
          const parts = [];
          if (props.name) parts.push(props.name);
          if (props.city && props.city !== props.name) parts.push(props.city);
          if (props.state && props.state !== props.name && props.state !== props.city) parts.push(props.state);
          if (props.country) parts.push(props.country);
          return { name: parts.join(', '), coordinates: f.geometry?.coordinates };
        }).filter((r) => r.name && r.coordinates?.length === 2);
      } catch {
        return [];
      }
    };

    const fetchNominatim = async () => {
      try {
        const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(trimmed)}&limit=6`;
        const res = await fetch(url, { signal });
        if (!res.ok) return [];
        const data = await res.json();
        return (Array.isArray(data) ? data : []).map((item) => ({
          name: item.display_name,
          coordinates: [parseFloat(item.lon), parseFloat(item.lat)],
        })).filter((r) => r.name && !Number.isNaN(r.coordinates[0]) && !Number.isNaN(r.coordinates[1]));
      } catch {
        return [];
      }
    };

    const fetchGoogleAc = async () => {
      if (!settings.googleMapsKey) return [];
      try {
        return await autocompleteGooglePlaces({
          apiKey: settings.googleMapsKey,
          query: trimmed,
          biasLngLat: biasCoords,
        });
      } catch {
        return [];
      }
    };

    const qLower = trimmed.toLowerCase();
    const genericTokens = new Set([
      'railway', 'station', 'junction', 'jn', 'road', 'rd', 'street', 'st',
      'area', 'bus', 'stand', 'stop', 'near', 'india', 'west', 'bengal', 'the',
    ]);
    const qTokens = qLower.split(/\s+/).filter((t) => t.length >= 2);

    const isFuzzyTokenMatch = (text, token) => {
      if (text.includes(token)) return 'exact';
      if (token.length >= 5) {
        const prefix = token.slice(0, 5);
        const words = text.split(/[^a-z0-9]+/).filter(Boolean);
        if (words.some((w) => w.startsWith(prefix))) return 'prefix';
      }
      return null;
    };

    const scoreItem = (item) => {
      const n = (item.name || '').toLowerCase();
      let score = 0;
      if (n.startsWith(qLower)) score += 100;
      else if (n.includes(qLower)) score += 60;

      for (const t of qTokens) {
        const match = isFuzzyTokenMatch(n, t);
        const isGeneric = genericTokens.has(t);
        if (match === 'exact') score += isGeneric ? 4 : 30;
        else if (match === 'prefix') score += isGeneric ? 2 : 20;
      }
      return score;
    };

    const allResults = [];
    const publishMerged = () => {
      if (reqId !== autocompleteReqIdRef.current || signal.aborted) return;
      const sorted = [...allResults]
        .map((item) => ({ item, score: scoreItem(item) }))
        .sort((a, b) => b.score - a.score)
        .map((x) => x.item);

      const seen = new Set();
      const unique = [];
      for (const item of sorted) {
        const primaryTitle = (item.name || '').split(',')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
        const key = item.coordinates
          ? `${primaryTitle}_${Math.round(item.coordinates[0] * 10)}_${Math.round(item.coordinates[1] * 10)}`
          : `g_${item.placeId || item.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        unique.push(item);
        if (unique.length >= 7) break;
      }

      if (field === 'start') setStartSuggestions(unique);
      if (field === 'dest') setDestSuggestions(unique);
    };

    const withFastTimeout = (promise, ms = 1800) =>
      Promise.race([
        promise,
        new Promise((resolve) => setTimeout(() => resolve([]), ms)),
      ]);

    const streamSource = (promise) =>
      withFastTimeout(promise).then((items) => {
        if (Array.isArray(items) && items.length > 0 && reqId === autocompleteReqIdRef.current && !signal.aborted) {
          allResults.push(...items);
          publishMerged();
        }
      });

    await Promise.all([
      streamSource(fetchGoogleAc()),
      streamSource(fetchMapboxPlaces()),
      streamSource(fetchMapboxSearchBox()),
      streamSource(fetchTomTomSearch()),
      streamSource(fetchPhoton()),
      streamSource(fetchNominatim()),
    ]);
  }, [startLocation, destination, settings.googleMapsKey, settings.mapboxKey, settings.tomtomKey]);

  useEffect(() => {
    if (focusedField === 'start' && startInput.trim().length >= 3) {
      const t = setTimeout(() => queryAutocomplete(startInput, 'start'), 160);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      if (focusedField === 'start') setStartSuggestions([]);
    }, 0);
    return () => clearTimeout(t);
  }, [startInput, focusedField, queryAutocomplete]);

  useEffect(() => {
    if (focusedField === 'dest' && destInput.trim().length >= 3) {
      const t = setTimeout(() => queryAutocomplete(destInput, 'dest'), 160);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      if (focusedField === 'dest') setDestSuggestions([]);
    }, 0);
    return () => clearTimeout(t);
  }, [destInput, focusedField, queryAutocomplete]);

  const handleSelectSuggestion = useCallback(async (suggestion, field) => {
    let coords = suggestion.coordinates;
    let resolvedName = suggestion.name;
    if (!coords && suggestion.placeId && settings.googleMapsKey) {
      try {
        const res = await resolveGooglePlaceById(settings.googleMapsKey, suggestion.placeId);
        coords = res.coordinates;
        if (res.name) resolvedName = res.name;
      } catch { /* ignore */ }
    }

    if (field === 'start') {
      setStartInput(resolvedName);
      setStartSuggestions([]);
      if (coords) {
        setStartLocation({ name: resolvedName, coordinates: coords });
      }
    } else {
      setDestInput(resolvedName);
      setDestSuggestions([]);
      if (coords) {
        setDestination({ name: resolvedName, coordinates: coords });
      }
    }
  }, [setStartLocation, setDestination, settings.googleMapsKey]);

  const handleSwapLocations = () => {
    const prevStart = startLocation;
    const prevDest = destination;
    const prevStartText = startInput;
    const prevDestText = destInput;
    setStartLocation(prevDest || null);
    setDestination(prevStart || null);
    setStartInput(prevDestText);
    setDestInput(prevStartText);
  };

  const handleSearchSubmit = async (e) => {
    e.preventDefault();
    incrementApiUsage('routing');

    const geocodeQuery = async (query) => {
      if (settings.mapboxKey) {
        try {
          const biasCoords = startLocation?.coordinates || [77.2090, 28.6139];
          const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${settings.mapboxKey}&proximity=${biasCoords[0]},${biasCoords[1]}&limit=1`;
          const res = await fetch(url);
          if (res.ok) {
            const data = await res.json();
            const f = data.features?.[0];
            if (f) return { name: f.place_name, coordinates: f.geometry.coordinates };
          }
        } catch (err) {
          console.warn('Mapbox Geocoder failed, falling back to Photon:', err);
        }
      }

      try {
        const biasCoords = startLocation?.coordinates || [77.2090, 28.6139];
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${biasCoords[1]}&lon=${biasCoords[0]}&limit=1`;
        const res = await fetch(url);
        const data = await res.json();
        const f = data.features?.[0];
        if (f) {
          const props = f.properties;
          const parts = [];
          if (props.name) parts.push(props.name);
          if (props.city && props.city !== props.name) parts.push(props.city);
          if (props.state && props.state !== props.name && props.state !== props.city) parts.push(props.state);
          if (props.country) parts.push(props.country);
          return { name: parts.join(', '), coordinates: f.geometry.coordinates };
        }
      } catch (err) {
        console.error('All geocoding options failed:', err);
      }
      return null;
    };

    if (startInput && (!startLocation || startInput.toLowerCase() !== startLocation.name.toLowerCase())) {
      const startResult = await geocodeQuery(startInput);
      if (startResult) setStartLocation(startResult);
    }

    if (destInput && (!destination || destInput.toLowerCase() !== destination.name.toLowerCase())) {
      const destResult = await geocodeQuery(destInput);
      if (destResult) setDestination(destResult);
    } else if (destination) {
      setDestination({ ...destination });
    }

    if (isMobile && onCollapse) onCollapse();
  };

  const getTrafficConfig = (status) => {
    const configs = {
      smooth: { color: 'var(--gm-green)', bg: 'rgba(24, 128, 56, 0.14)', label: 'Clear' },
      moderate: { color: 'var(--gm-amber)', bg: 'rgba(227, 116, 0, 0.15)', label: 'Moderate' },
      heavy: { color: 'var(--gm-red)', bg: 'rgba(217, 48, 37, 0.15)', label: 'Heavy' },
      blocked: { color: '#991b1b', bg: 'rgba(153, 27, 27, 0.18)', label: 'Blocked' },
    };
    return configs[status] || configs.smooth;
  };

  const userDisplayName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split('@')[0] || 'Guest';
  const userInitial = userDisplayName[0]?.toUpperCase() || 'U';
  const avatarUrl = user?.user_metadata?.avatar_url || user?.user_metadata?.picture || '';
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    setTimeout(() => setAvatarFailed(false), 0);
  }, [avatarUrl]);

  return (
    <>
      {isMobile && isSidebarOpen && (
        <div className="mobile-sidebar-backdrop" onClick={onCollapse} style={{ display: 'block' }} />
      )}

      <aside
        aria-label="Directions and Navigation Drawer"
        className={[
          'sidebar-responsive',
          isMobile ? (isSidebarOpen ? 'sidebar-open-mobile' : 'sidebar-closed-mobile') : ''
        ].join(' ')}
        style={{
          ...styles.sidebar,
          left: !isMobile ? (isSidebarOpen ? '16px' : '-420px') : undefined,
          transition: isMobile
            ? 'transform 0.28s cubic-bezier(0.2,0,0,1)'
            : 'left 0.28s cubic-bezier(0.2,0,0,1)',
        }}
      >
        {/* Google Maps Top Drawer Bar */}
        <div style={styles.header}>
          <div style={styles.brandRow}>
            <BrandLogo size={34} />
            <div>
              <div style={styles.brandTitle}>TrafficFlow Maps</div>
              <div style={styles.brandSub}>Multi-Algorithm Navigation</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button type="button" onClick={onOpenSettings} style={styles.iconBtn} title="Settings & API Keys" aria-label="Open Settings">
              <Settings size={16} />
            </button>
            <button type="button" onClick={onCollapse} style={styles.iconBtn} title="Collapse panel" aria-label="Collapse panel">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Google Maps Travel Mode Strip (shown only in Directions tab) */}
        {activeTab === 'nav' && (
          <div style={styles.modeStrip} role="tablist" aria-label="Travel modes">
            {TRAVEL_MODES.map((m) => {
              const Icon = m.icon;
              const active = travelMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onTravelModeChange(m.id)}
                  style={{
                    ...styles.modeBtn,
                    background: active ? 'var(--gm-blue-soft)' : 'transparent',
                    color: active ? 'var(--gm-blue)' : 'var(--gm-text-secondary)',
                    borderColor: active ? 'var(--gm-blue)' : 'transparent',
                  }}
                >
                  <Icon size={16} />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Primary View Switcher: Directions vs AI Copilot */}
        <div style={styles.tabRow}>
          <button
            type="button"
            onClick={() => setActiveTab('nav')}
            style={{
              ...styles.tabBtn,
              color: activeTab === 'nav' ? 'var(--gm-blue)' : 'var(--gm-text-secondary)',
              borderBottomColor: activeTab === 'nav' ? 'var(--gm-blue)' : 'transparent',
            }}
          >
            <Route size={14} />
            <span>Directions</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            style={{
              ...styles.tabBtn,
              color: activeTab === 'ai' ? 'var(--gm-blue)' : 'var(--gm-text-secondary)',
              borderBottomColor: activeTab === 'ai' ? 'var(--gm-blue)' : 'transparent',
            }}
          >
            <Sparkles size={14} />
            <span>AI Copilot</span>
          </button>
        </div>

        {/* Scrollable Drawer Body */}
        <div
          style={{
            ...styles.panelBody,
            ...(activeTab === 'ai'
              ? { padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }
              : {}),
          }}
          className="gm-scroll"
        >
          {activeTab === 'nav' ? (
            <div style={styles.navStack}>
              {routingError && (
                <div style={styles.statusBanner}>
                  <span style={{ fontSize: '0.95rem' }}>{isSimulationMode ? '🧭' : '⚠️'}</span>
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {isSimulationMode ? 'Spatial Graph Engine Active' : 'Routing Notice'}
                    </div>
                    <div style={{ opacity: 0.85, marginTop: '2px' }}>{routingError}</div>
                  </div>
                </div>
              )}

              {/* Google Maps Origin / Destination Input Stack */}
              <form onSubmit={handleSearchSubmit} style={styles.directionsForm}>
                <div style={styles.inputsRow}>
                  <div style={styles.routeDotsCol} aria-hidden="true">
                    <span style={styles.startDot} />
                    <span style={styles.dotsLine} />
                    <MapPin size={15} style={{ color: 'var(--gm-red)' }} />
                  </div>

                  <div style={styles.fieldsCol}>
                    {/* Start Input */}
                    <div style={{ position: 'relative' }}>
                      <div style={{
                        ...styles.inputWrap,
                        borderColor: focusedField === 'start' ? 'var(--gm-blue)' : 'var(--gm-border)',
                      }}>
                        <input
                          ref={startInputRef}
                          type="text"
                          placeholder="Choose starting point..."
                          aria-label="Starting location"
                          value={startInput}
                          onChange={(e) => { setStartInput(e.target.value); setFocusedField('start'); }}
                          onFocus={() => setFocusedField('start')}
                          onBlur={() => setTimeout(() => setFocusedField(null), 180)}
                          style={styles.textInput}
                          required
                        />
                        {startInput ? (
                          <button
                            type="button"
                            onClick={() => { setStartInput(''); setStartSuggestions([]); setStartLocation(null); }}
                            style={styles.clearInputBtn}
                            aria-label="Clear starting point"
                          >
                            <X size={13} />
                          </button>
                        ) : (
                          onUseCurrentLocation && (
                            <button
                              type="button"
                              onClick={onUseCurrentLocation}
                              style={{ ...styles.clearInputBtn, color: 'var(--gm-blue)' }}
                              title="Use My Current Location"
                              aria-label="Use My Current Location"
                            >
                              <LocateFixed size={14} />
                            </button>
                          )
                        )}
                      </div>
                      {focusedField === 'start' && startSuggestions.length > 0 && (
                        <div className="suggestions-dropdown gm-scroll" style={styles.dropdown}>
                          {startSuggestions.map((s, idx) => {
                            const parts = s.name.split(',');
                            const primary = parts[0];
                            const secondary = parts.slice(1).join(',').trim();
                            return (
                              <div key={idx} onMouseDown={() => handleSelectSuggestion(s, 'start')} className="suggestion-item">
                                <span className="suggestion-icon-badge">
                                  <MapPin size={14} style={{ color: 'var(--gm-blue)' }} />
                                </span>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="suggestion-text" style={{ fontWeight: 600 }}>{primary}</div>
                                  {secondary && (
                                    <div className="suggestion-text" style={{ fontSize: '0.72rem', color: 'var(--gm-text-secondary)' }}>
                                      {secondary}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Destination Input */}
                    <div style={{ position: 'relative' }}>
                      <div style={{
                        ...styles.inputWrap,
                        borderColor: focusedField === 'dest' ? 'var(--gm-blue)' : 'var(--gm-border)',
                      }}>
                        <input
                          ref={destInputRef}
                          type="text"
                          placeholder="Choose destination..."
                          aria-label="Destination"
                          value={destInput}
                          onChange={(e) => { setDestInput(e.target.value); setFocusedField('dest'); }}
                          onFocus={() => setFocusedField('dest')}
                          onBlur={() => setTimeout(() => setFocusedField(null), 180)}
                          style={styles.textInput}
                          required
                        />
                        {destInput && (
                          <button
                            type="button"
                            onClick={() => { setDestInput(''); setDestSuggestions([]); setDestination(null); }}
                            style={styles.clearInputBtn}
                            aria-label="Clear destination"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                      {focusedField === 'dest' && destSuggestions.length > 0 && (
                        <div className="suggestions-dropdown gm-scroll" style={styles.dropdown}>
                          {destSuggestions.map((s, idx) => {
                            const parts = s.name.split(',');
                            const primary = parts[0];
                            const secondary = parts.slice(1).join(',').trim();
                            return (
                              <div key={idx} onMouseDown={() => handleSelectSuggestion(s, 'dest')} className="suggestion-item">
                                <span className="suggestion-icon-badge">
                                  <MapPin size={14} style={{ color: 'var(--gm-red)' }} />
                                </span>
                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <div className="suggestion-text" style={{ fontWeight: 600 }}>{primary}</div>
                                  {secondary && (
                                    <div className="suggestion-text" style={{ fontSize: '0.72rem', color: 'var(--gm-text-secondary)' }}>
                                      {secondary}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSwapLocations}
                    style={styles.swapBtn}
                    title="Swap origin and destination"
                    aria-label="Swap origin and destination"
                  >
                    <ArrowUpDown size={15} />
                  </button>
                </div>

                <button type="submit" style={styles.primaryCta}>
                  <Compass size={16} />
                  <span>Find Best Route</span>
                </button>
              </form>

              {/* Route Results & Turn-by-Turn Steps */}
              {((routeOptions && routeOptions.length > 0) || isRoutesLoading) && (
                <div style={styles.sectionBlock}>
                  <div style={styles.sectionTop}>
                    <span style={styles.sectionLabel}>
                      {isRoutesLoading ? 'Running pathfinding algorithms...' : `${routeOptions.length} Route${routeOptions.length > 1 ? 's' : ''} Found`}
                    </span>
                    {routeOptions?.length > 0 && (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button type="button" onClick={onShareEta} style={styles.shareBtn}>
                          <Share2 size={12} /> Share
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDestInput('');
                            setDestSuggestions([]);
                            setDestination(null);
                          }}
                          style={styles.cancelRouteBtn}
                          title="Cancel & clear active route"
                        >
                          <X size={12} /> Cancel
                        </button>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', position: 'relative' }}>
                    {isRoutesLoading ? (
                      [1, 2, 3].map((n) => (
                        <div key={n} className="skeleton-card skeleton-pulse">
                          <div className="skeleton-header">
                            <div className="skeleton-title" />
                            <div className="skeleton-badge" />
                          </div>
                          <div className="skeleton-stats" style={{ marginTop: '8px' }} />
                        </div>
                      ))
                    ) : (
                      routeOptions.map((route, idx) => {
                        const isSelected = idx === selectedRouteIndex;
                        const tc = getTrafficConfig(route.trafficStatus);

                        return (
                          <div
                            key={idx}
                            onClick={() => onRouteSelected(idx)}
                            style={{
                              ...styles.routeCard,
                              borderColor: isSelected ? 'var(--gm-blue)' : 'var(--gm-border)',
                              background: isSelected ? 'var(--gm-blue-soft)' : 'var(--gm-surface-alt)',
                            }}
                          >
                            <div style={styles.routeTopRow}>
                              <div>
                                <div style={{ ...styles.routeDuration, color: tc.color }}>
                                  {route.duration}
                                </div>
                                <div style={styles.routeSubTitle}>{route.name}</div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={styles.routeDistance}>{route.distance}</div>
                                <span style={{ ...styles.trafficPill, color: tc.color, background: tc.bg }}>
                                  {tc.label}
                                </span>
                              </div>
                            </div>

                            <div style={styles.telemetryRow}>
                              {route.isRecommended && (
                                <span style={styles.algoTag}>Fastest &amp; Best Route</span>
                              )}
                              {route.algorithm && (
                                <span style={styles.algoBadge}>{route.algorithm}</span>
                              )}
                              {route.aiVerified && (
                                <span style={{ ...styles.algoBadge, background: 'rgba(16, 185, 129, 0.14)', color: 'var(--gm-green)' }}>
                                  {route.usedAiModel ? 'AI Verified ✓' : 'Route Verified ✓'}
                                </span>
                              )}
                            </div>

                            {route.aiReason && (
                              <div style={{ marginTop: '6px', fontSize: '0.73rem', color: 'var(--gm-text-secondary)', lineHeight: 1.35 }}>
                                ✨ {route.aiReason}
                              </div>
                            )}

                            {route.aiWarning && (
                              <div style={{ ...styles.delayText, color: 'var(--gm-amber)' }}>
                                ⚠️ {route.aiWarning}
                              </div>
                            )}

                            {route.delayInfo && (
                              <div style={styles.delayText}>{route.delayInfo}</div>
                            )}
                          </div>
                        );
                      })
                    )}

                    {isRouteSwitching && (
                      <div className="route-switch-overlay">
                        <div className="route-switch-spinner" />
                        <span className="route-switch-text">Recalculating...</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Recent Searches */}
              {searchHistory.length > 0 && (
                <div style={styles.sectionBlock}>
                  <div style={styles.sectionTop}>
                    <span style={styles.sectionLabel}>
                      <Clock size={12} style={{ marginRight: '5px', verticalAlign: '-1px' }} />
                      Recent Places
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {searchHistory.map((item, index) => (
                      <div
                        key={index}
                        onClick={() => { setDestInput(item.name); onSelectHistory(item); }}
                        className="sidebar-history-item"
                        style={styles.historyItem}
                      >
                        <History size={14} style={{ color: 'var(--gm-text-secondary)', flexShrink: 0 }} />
                        <span style={styles.historyName}>{item.name}</span>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); onRemoveHistory(index); }}
                          className="delete-bookmark-btn"
                          aria-label="Remove recent search"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <AiPanel
              settings={settings}
              startLocation={startLocation}
              destination={destination}
              routeOptions={routeOptions}
              selectedRouteIndex={selectedRouteIndex}
            />
          )}
        </div>

        {/* Compact Google Maps Account Footer */}
        <div style={styles.footer}>
          <div style={styles.userChip}>
            {avatarUrl && !avatarFailed ? (
              <img
                src={avatarUrl}
                alt={userDisplayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                style={styles.avatarImg}
              />
            ) : (
              <div style={styles.avatarCircle}>{userInitial}</div>
            )}
            <div style={{ overflow: 'hidden' }}>
              <div style={styles.userName}>{userDisplayName}</div>
              <div style={styles.userEmail}>{user?.email || 'Local Session'}</div>
            </div>
          </div>
          <button type="button" onClick={onLogout} style={styles.logoutBtn} title="Sign Out" aria-label="Sign Out">
            <LogOut size={15} />
          </button>
        </div>
      </aside>
    </>
  );
});

const styles = {
  sidebar: {
    position: 'fixed',
    top: '16px',
    bottom: '16px',
    left: '16px',
    width: '392px',
    borderRadius: 'var(--gm-radius-card)',
    background: 'var(--gm-surface)',
    color: 'var(--gm-text)',
    border: '1px solid var(--gm-border)',
    boxShadow: 'var(--gm-shadow-panel)',
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    zIndex: 200,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '14px 16px 10px',
    borderBottom: '1px solid var(--gm-border)',
  },
  brandRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  brandTitle: {
    fontSize: '1rem',
    fontWeight: 700,
    color: 'var(--gm-text)',
    lineHeight: 1.15,
  },
  brandSub: {
    fontSize: '0.7rem',
    color: 'var(--gm-text-secondary)',
  },
  iconBtn: {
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
  modeStrip: {
    display: 'grid',
    gridTemplateColumns: 'repeat(4, 1fr)',
    gap: '6px',
    padding: '10px 14px',
    borderBottom: '1px solid var(--gm-border)',
  },
  modeBtn: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '3px',
    padding: '7px 4px',
    borderRadius: '12px',
    border: '1px solid transparent',
    fontSize: '0.7rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  tabRow: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    borderBottom: '1px solid var(--gm-border)',
  },
  tabBtn: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    padding: '10px 8px',
    border: 'none',
    borderBottom: '2px solid transparent',
    background: 'transparent',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  panelBody: {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    padding: '14px 16px',
  },
  navStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  statusBanner: {
    display: 'flex',
    gap: '10px',
    padding: '10px 12px',
    borderRadius: '12px',
    background: 'var(--gm-blue-soft)',
    color: 'var(--gm-text)',
    fontSize: '0.76rem',
    lineHeight: 1.4,
  },
  directionsForm: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  inputsRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  routeDotsCol: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '4px',
    padding: '6px 2px',
  },
  startDot: {
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    border: '2px solid var(--gm-blue)',
    background: 'var(--gm-surface)',
  },
  dotsLine: {
    width: '2px',
    height: '22px',
    borderLeft: '2px dotted var(--gm-text-secondary)',
  },
  fieldsCol: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  inputWrap: {
    display: 'flex',
    alignItems: 'center',
    height: '40px',
    padding: '0 10px',
    borderRadius: '10px',
    border: '1px solid var(--gm-border)',
    background: 'var(--gm-surface-alt)',
  },
  textInput: {
    flex: 1,
    border: 'none',
    outline: 'none',
    background: 'transparent',
    color: 'var(--gm-text)',
    fontSize: '0.84rem',
    fontFamily: 'var(--font-sans)',
  },
  clearInputBtn: {
    border: 'none',
    background: 'transparent',
    color: 'var(--gm-text-secondary)',
    cursor: 'pointer',
    display: 'flex',
    padding: '4px',
  },
  swapBtn: {
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    border: '1px solid var(--gm-border)',
    background: 'var(--gm-surface-alt)',
    color: 'var(--gm-text-secondary)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dropdown: {
    position: 'absolute',
    top: '44px',
    left: 0,
    right: 0,
    zIndex: 50,
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    borderRadius: '12px',
    boxShadow: 'var(--gm-shadow-panel)',
    maxHeight: '260px',
    overflowY: 'auto',
  },
  algoBox: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  algoHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '0.73rem',
    fontWeight: 600,
    color: 'var(--gm-text-secondary)',
  },
  algoPills: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '6px',
  },
  algoPill: {
    padding: '6px 8px',
    borderRadius: '8px',
    border: '1px solid var(--gm-border)',
    fontSize: '0.74rem',
    fontWeight: 600,
    cursor: 'pointer',
    textAlign: 'center',
    transition: 'all 0.15s ease',
  },
  primaryCta: {
    height: '40px',
    borderRadius: '20px',
    border: 'none',
    background: 'var(--gm-blue)',
    color: '#fff',
    fontSize: '0.85rem',
    fontWeight: 600,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    cursor: 'pointer',
  },
  sectionBlock: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  sectionTop: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionLabel: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '0.75rem',
    fontWeight: 700,
    color: 'var(--gm-text-secondary)',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  startSimBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 10px',
    borderRadius: '14px',
    border: 'none',
    background: 'var(--gm-blue)',
    color: '#fff',
    fontSize: '0.72rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  stopSimBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 10px',
    borderRadius: '14px',
    border: 'none',
    background: 'var(--gm-red)',
    color: '#fff',
    fontSize: '0.72rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  shareBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    padding: '4px 10px',
    borderRadius: '14px',
    border: '1px solid var(--gm-border)',
    background: 'var(--gm-surface-alt)',
    color: 'var(--gm-text)',
    fontSize: '0.72rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  cancelRouteBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '3px',
    padding: '4px 10px',
    borderRadius: '14px',
    border: '1px solid rgba(217, 48, 37, 0.3)',
    background: 'rgba(217, 48, 37, 0.1)',
    color: 'var(--gm-red)',
    fontSize: '0.72rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  routeCard: {
    padding: '12px',
    borderRadius: '14px',
    border: '1.5px solid var(--gm-border)',
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  routeTopRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '8px',
  },
  routeDuration: {
    fontSize: '1.1rem',
    fontWeight: 700,
    lineHeight: 1.2,
  },
  routeSubTitle: {
    fontSize: '0.78rem',
    color: 'var(--gm-text-secondary)',
    marginTop: '2px',
  },
  routeDistance: {
    fontSize: '0.84rem',
    fontWeight: 600,
    color: 'var(--gm-text)',
  },
  trafficPill: {
    display: 'inline-block',
    marginTop: '3px',
    padding: '2px 8px',
    borderRadius: '999px',
    fontSize: '0.68rem',
    fontWeight: 700,
  },
  telemetryRow: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: '8px',
    gap: '6px',
  },
  algoTag: {
    fontSize: '0.68rem',
    fontWeight: 600,
    padding: '2px 7px',
    borderRadius: '6px',
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    color: 'var(--gm-text)',
  },
  algoBadge: {
    fontSize: '0.68rem',
    fontWeight: 600,
    padding: '2px 7px',
    borderRadius: '6px',
    background: 'var(--gm-blue-soft)',
    color: 'var(--gm-blue)',
  },
  telemetryText: {
    fontSize: '0.68rem',
    color: 'var(--gm-text-secondary)',
    fontFamily: 'monospace',
  },
  delayText: {
    marginTop: '6px',
    fontSize: '0.72rem',
    color: 'var(--gm-amber)',
  },
  historyItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '8px 10px',
    borderRadius: '10px',
    cursor: 'pointer',
    border: '1px solid transparent',
  },
  historyName: {
    flex: 1,
    fontSize: '0.8rem',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  footer: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 14px',
    borderTop: '1px solid var(--gm-border)',
    background: 'var(--gm-surface-alt)',
  },
  userChip: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    overflow: 'hidden',
  },
  avatarCircle: {
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    background: 'var(--gm-blue)',
    color: '#fff',
    fontSize: '0.82rem',
    fontWeight: 700,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarImg: {
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    objectFit: 'cover',
    border: '1.5px solid var(--gm-blue)',
    flexShrink: 0,
  },
  userName: {
    fontSize: '0.78rem',
    fontWeight: 600,
    color: 'var(--gm-text)',
  },
  userEmail: {
    fontSize: '0.68rem',
    color: 'var(--gm-text-secondary)',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  logoutBtn: {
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
};

export default Sidebar;
