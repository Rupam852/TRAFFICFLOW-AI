import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from './lib/supabase';
import { useMapStore } from './store/useMapStore';
import { Menu, X, Map, Utensils, Fuel, Coffee, Cross, ParkingCircle, BedDouble, Sun, Moon, Settings as SettingsIcon, ChevronDown, Check, SlidersHorizontal } from 'lucide-react';
import { incrementApiUsage } from './utils/usage';
import { evaluateRouteSelectionWithAI, checkRoutePossibilityWithAI, verifyRoutesWithAI } from './utils/ai';
import { computeMultiAlgorithmRoutes, enrichExternalRoutes } from './utils/pathfinding';
import { searchNearbyPoisSmart, RADIUS_STEPS_KM } from './utils/poiSearch';
import { fetchGoogleDirections, searchGoogleNearbyPlaces } from './utils/googleMaps';

const lazyWithRetry = (importer) =>
  lazy(() =>
    importer().then((mod) => {
      try {
        sessionStorage.removeItem('tf_chunk_reloaded');
      } catch { /* ignore */ }
      return mod;
    }).catch((err) => {
      const msg = err?.message || '';
      const isChunkError =
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('Importing a module script failed') ||
        err?.name === 'ChunkLoadError';
      if (isChunkError) {
        try {
          if (!sessionStorage.getItem('tf_chunk_reloaded')) {
            sessionStorage.setItem('tf_chunk_reloaded', '1');
            window.location.reload();
            return new Promise(() => { });
          }
        } catch { /* ignore */ }
      }
      throw err;
    })
  );

const Auth = lazyWithRetry(() => import('./components/Auth'));
const LandingPage = lazyWithRetry(() => import('./components/LandingPage'));
const LegalPage = lazyWithRetry(() => import('./components/LegalPage'));
const MapView = lazyWithRetry(() => import('./components/MapView'));
const GoogleMapView = lazyWithRetry(() => import('./components/GoogleMapView'));
const Sidebar = lazyWithRetry(() => import('./components/Sidebar'));
const SettingsModal = lazyWithRetry(() => import('./components/SettingsModal'));
const ShareEtaModal = lazyWithRetry(() => import('./components/ShareEtaModal'));

// Speed (km/h) per travel mode — used for mock route duration estimation
const modeSpeed = { car: 50, motorbike: 65, bicycle: 18, walk: 5 };

// Fetch helper with timeout to prevent hanging promises
const fetchWithTimeout = async (resource, options = {}) => {
  const { timeout = 5000 } = options;
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(resource, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(id);
    return response;
  } catch (error) {
    clearTimeout(id);
    throw error;
  }
};

// Format total minutes → Google Maps style: "X days Y hr Z min", "X hr Y min" or "Z min"
const fmtDur = (totalMinutes) => {
  const mins = Math.max(1, Math.round(totalMinutes));
  const days = Math.floor(mins / 1440);
  const remainingMinsAfterDays = mins % 1440;
  const hours = Math.floor(remainingMinsAfterDays / 60);
  const remainingMins = remainingMinsAfterDays % 60;

  if (days > 0) {
    return hours > 0 ? `${days} day${days > 1 ? 's' : ''} ${hours} hr` : `${days} day${days > 1 ? 's' : ''}`;
  }
  if (hours > 0) {
    return remainingMins > 0 ? `${hours} hr ${remainingMins} min` : `${hours} hr`;
  }
  return `${remainingMins} min`;
};

// Generate dynamic interpolated mock routes as fallback with realistic winding curves
const generateDynamicMockRoutes = (start, end, travelMode) => {
  const dLng = end[0] - start[0];
  const dLat = end[1] - start[1];
  const distDegrees = Math.sqrt(dLng * dLng + dLat * dLat);

  // Approximate distance in km (1 degree ≈ 111 km)
  const distKm = parseFloat((distDegrees * 111 * 1.25).toFixed(1));

  // Speed per mode; alternate routes are slower
  const baseSpeed = modeSpeed[travelMode] || 50;
  const dur1 = Math.max(1, (distKm / baseSpeed) * 60);                  // express
  const dur2 = Math.max(1, (distKm * 1.2) / (baseSpeed * 0.85) * 60);  // bypass
  const dur3 = Math.max(1, (distKm * 1.15) / (baseSpeed * 0.80) * 60); // city streets (Bug 9 fix: was 0.95/0.65 — shorter dist but impossible slow speed)

  // Helper to generate a realistic winding curve between start and end
  const generateCurvedPath = (p0, p2, offsetDirection = 0) => {
    const points = [];
    const distDegrees = Math.sqrt(dLng * dLng + dLat * dLat);

    // Scale steps and frequency for longer distances to maintain resolution
    const steps = distDegrees > 0.5 ? 60 : 30;
    const frequency = distDegrees > 0.5 ? 12 : 6;

    const perpLng = -dLat;
    const perpLat = dLng;

    const offsetFactor = 0.18 * offsetDirection;
    const p1 = [
      p0[0] + dLng * 0.5 + perpLng * offsetFactor,
      p0[1] + dLat * 0.5 + perpLat * offsetFactor
    ];

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const tt = t * t;
      const uu = u * u;

      const lng = uu * p0[0] + 2 * u * t * p1[0] + tt * p2[0];
      const lat = uu * p0[1] + 2 * u * t * p1[1] + tt * p2[1];

      // Scale amplitude proportionally to distance so short trips never draw giant loops
      const baseAmplitude = distDegrees * 0.035;
      const currentAmplitude = baseAmplitude * Math.sin(t * Math.PI); // zero offset at exactly start & end
      const waveLng = currentAmplitude * Math.sin(t * Math.PI * frequency);
      const waveLat = currentAmplitude * Math.cos(t * Math.PI * frequency);

      points.push([lng + waveLng, lat + waveLat]);
    }
    return points;
  };

  const route1Geom = generateCurvedPath(start, end, 0.05);  // slightly curved
  const route2Geom = generateCurvedPath(start, end, 0.35);  // curved outer route
  const route3Geom = generateCurvedPath(start, end, -0.25); // curved inner route

  return [
    {
      name: 'Fastest Route (Best Recommended)',
      distance: distKm.toFixed(1) + ' km',
      duration: fmtDur(dur1),
      geometry: route1Geom,
      trafficStatus: 'smooth',
      delayInfo: null,
      isRecommended: true
    },
    {
      name: 'Alternative Route',
      distance: (distKm * 1.2).toFixed(1) + ' km',
      duration: fmtDur(dur2),
      geometry: route2Geom,
      trafficStatus: 'moderate',
      delayInfo: 'Moderate traffic expected',
      isRecommended: false
    },
    {
      name: 'Via City Roads',
      distance: (distKm * 1.15).toFixed(1) + ' km',  // Bug 9 fix: longer distance makes sense for city detour
      duration: fmtDur(dur3),
      geometry: route3Geom,
      trafficStatus: 'heavy',
      delayInfo: 'Heavy urban traffic',
      isRecommended: false
    }
  ];
};

// Helper to split a route geometry into N overlapping continuous segments
const splitGeometry = (geom, numSegments) => {
  const segments = [];
  const pointsPerSegment = Math.ceil(geom.length / numSegments);
  for (let i = 0; i < numSegments; i++) {
    const startIdx = i * pointsPerSegment;
    // Overlap by 1 point to ensure the segments connect continuously on the map
    const endIdx = Math.min(geom.length, (i + 1) * pointsPerSegment + 1);
    if (startIdx < geom.length) {
      const segmentGeom = geom.slice(startIdx, endIdx);
      if (segmentGeom.length >= 2) {
        segments.push({
          geometry: segmentGeom,
          trafficStatus: 'smooth',
          delayInfo: null
        });
      }
    }
  }
  return segments;
};

// Apply TomTom live traffic data to calculated routes immediately
const applyTomTomTrafficToRoutes = async (routes, tomtomKey, travelMode) => {
  if (!routes || routes.length === 0) return routes;

  const hasTomTom = tomtomKey && travelMode !== 'walk' && travelMode !== 'bicycle';

  try {
    const updatedRoutes = [];
    for (let rIdx = 0; rIdx < routes.length; rIdx++) {
      const route = routes[rIdx];
      const geom = route.geometry;
      if (!geom || geom.length < 2) {
        updatedRoutes.push(route);
        continue;
      }

      // Determine number of segments based on route length
      const numSegments = Math.min(4, Math.max(1, Math.floor(geom.length / 8)));
      const segments = splitGeometry(geom, numSegments);

      let totalDelaySec = 0;
      let worstStatus = 'smooth';

      // Fetch traffic for each segment
      for (let sIdx = 0; sIdx < segments.length; sIdx++) {
        const segment = segments[sIdx];
        const midIdx = Math.floor(segment.geometry.length * 0.5);
        const pt = segment.geometry[midIdx];

        let success = false;

        if (hasTomTom && pt) {
          try {
            // Introduce a short delay to prevent QPS limit breach (5 QPS limit)
            await new Promise(resolve => setTimeout(resolve, 150));

            const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/18/json?key=${tomtomKey}&point=${pt[1]},${pt[0]}`;
            console.log(`[TomTom API] Fetching traffic for segment ${sIdx + 1}/${segments.length} at coordinate ${pt[1]},${pt[0]}...`);
            const res = await fetchWithTimeout(url, { timeout: 3000 });
            if (res.ok) {
              const data = await res.json();
              if (data.flowSegmentData) {
                success = true;
                const current = data.flowSegmentData.currentSpeed;
                const freeFlow = data.flowSegmentData.freeFlowSpeed;
                const travelTime = data.flowSegmentData.currentTravelTime;
                const freeFlowTime = data.flowSegmentData.freeFlowTravelTime;
                const delaySec = Math.max(0, (travelTime || 0) - (freeFlowTime || 0));

                let status = 'smooth';
                if (freeFlow > 0) {
                  const ratio = current / freeFlow;
                  if (ratio < 0.25) status = 'blocked';
                  else if (ratio < 0.55) status = 'heavy';
                  else if (ratio < 0.85) status = 'moderate';
                }

                segment.trafficStatus = status;
                if (delaySec > 0) {
                  segment.delayInfo = `${Math.round(delaySec / 60)} min traffic delay`;
                  totalDelaySec += delaySec;
                }

                const statusPriority = { smooth: 0, moderate: 1, heavy: 2, blocked: 3 };
                if (statusPriority[status] > statusPriority[worstStatus]) {
                  worstStatus = status;
                }
                console.log(`[TomTom API] Segment ${sIdx + 1} status: ${status} (ratio: ${(current / freeFlow).toFixed(2)}, delay: ${Math.round(delaySec)}s)`);
              } else {
                console.warn(`[TomTom API] Segment ${sIdx + 1} returned empty flowSegmentData:`, data);
              }
            } else {
              console.warn(`[TomTom API] Segment ${sIdx + 1} request failed with HTTP status ${res.status}`);
            }
          } catch (err) {
            console.warn(`[TomTom API] Segment ${sIdx + 1} request error:`, err);
          }
        }

        if (!success) {
          // Only apply simulated traffic profiles to motorized modes (car/motorbike), never walk/bicycle
          const isMotorized = travelMode === 'car' || travelMode === 'motorbike';
          let mockStatus = 'smooth';
          if (isMotorized) {
            if (rIdx === 0 && sIdx === 1) mockStatus = 'moderate';
            else if (rIdx === 1 && sIdx === 1) mockStatus = 'moderate';
            else if (rIdx === 2 && sIdx === 2) mockStatus = 'heavy';
          }

          segment.trafficStatus = mockStatus;

          const statusPriority = { smooth: 0, moderate: 1, heavy: 2, blocked: 3 };
          if (statusPriority[mockStatus] > statusPriority[worstStatus]) {
            worstStatus = mockStatus;
          }
          if (hasTomTom && isMotorized) {
            console.log(`[Traffic Fallback] Applied mock traffic status '${mockStatus}' to segment ${sIdx + 1} due to TomTom API failure/empty response.`);
          }
        }
      }

      // Calculate new duration based on worstStatus/delay.
      let trafficFactor = 1.0;
      if (travelMode === 'car' || travelMode === 'motorbike') {
        if (worstStatus === 'moderate') trafficFactor = 1.2;
        else if (worstStatus === 'heavy') trafficFactor = 1.5;
        else if (worstStatus === 'blocked') trafficFactor = 2.2;
      }

      const distKm = route.distanceKm || parseFloat(route.distance.replace(/[^\d.]/g, ''));
      let newDuration = route.duration;
      let baseMins = route.durationMinutes && !isNaN(route.durationMinutes)
        ? route.durationMinutes
        : (!isNaN(distKm) ? (distKm / (modeSpeed[travelMode] || 50)) * 60 : null);

      // Sanity-check speed for non-motorized modes (OSRM public server sometimes returns car speeds for foot/bike)
      if (baseMins !== null && distKm > 0) {
        const impliedKmh = distKm / (baseMins / 60);
        if (travelMode === 'walk' && impliedKmh > 7.5) {
          baseMins = (distKm / modeSpeed.walk) * 60;
        } else if (travelMode === 'bicycle' && impliedKmh > 26) {
          baseMins = (distKm / modeSpeed.bicycle) * 60;
        }
      }

      let finalMins = baseMins;
      if (baseMins !== null) {
        finalMins = baseMins * trafficFactor + (totalDelaySec / 60);
        newDuration = fmtDur(finalMins);
      }

      let routeDelayText = null;
      if (travelMode === 'car' || travelMode === 'motorbike') {
        if (worstStatus === 'moderate') routeDelayText = 'Moderate traffic expected';
        else if (worstStatus === 'heavy') routeDelayText = 'Heavy traffic congestion';
        else if (worstStatus === 'blocked') routeDelayText = 'Road highly congested or blocked';
      }

      updatedRoutes.push({
        ...route,
        trafficStatus: worstStatus,
        delayInfo: routeDelayText,
        duration: newDuration,
        durationMinutes: finalMins ?? route.durationMinutes,
        trafficSegments: segments
      });
    }
    return updatedRoutes;
  } catch (globalErr) {
    console.warn('Global error applying TomTom traffic to routes:', globalErr);
    return routes;
  }
};

export default function App() {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isSyncingSettings, setIsSyncingSettings] = useState(false);
  const [authMode, setAuthMode] = useState(() => {
    const searchParams = new URLSearchParams(window.location.search);
    return searchParams.get('page') || 'landing';
  });
  // Ref to track authMode inside event listeners without stale closure issues
  const authModeRef = useRef(authMode);
  const [dismissedKeySetup, setDismissedKeySetup] = useState(false);

  // Settings State
  const [settings, setSettings] = useState({
    theme: localStorage.getItem('tf_theme') || 'dark',
    mapProvider: 'mapbox',
    googleMapsKey: '',
    mapboxKey: '',
    tomtomKey: '',
    openWeatherKey: '',
    aiProvider: 'gemini',
    aiKey: '',
  });

  const [failedMapProviders, setFailedMapProviders] = useState([]);
  const [mapLayer, setMapLayer] = useState('default'); // 'default' | 'satellite'
  const [pickedMapLocation, setPickedMapLocation] = useState(null);
  const pickSeqRef = useRef(0);

  const providerChains = {
    mapbox: ['mapbox', 'tomtom', 'google'],
    tomtom: ['tomtom', 'mapbox', 'google'],
    google: ['google', 'mapbox', 'tomtom'],
  };

  const hasProviderKey = (p) => {
    if (p === 'mapbox') return Boolean(settings.mapboxKey);
    if (p === 'tomtom') return Boolean(settings.tomtomKey);
    if (p === 'google') return Boolean(settings.googleMapsKey);
    return false;
  };

  const activeChain = providerChains[settings.mapProvider] || providerChains.mapbox;
  const activeMapProvider =
    activeChain.find((p) => hasProviderKey(p) && !failedMapProviders.includes(p)) || null;

  const handleMapProviderError = (failedProvider) => {
    setFailedMapProviders((prev) => (prev.includes(failedProvider) ? prev : [...prev, failedProvider]));
  };

  const handleToggleMapLayer = () => {
    setMapLayer((prev) => (prev === 'satellite' ? 'default' : 'satellite'));
  };

  const handleMapPickLocation = async ([lng, lat]) => {
    const seq = ++pickSeqRef.current;
    const fallbackLabel = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    setPickedMapLocation({ coordinates: [lng, lat], name: fallbackLabel, loading: true });

    let resolvedName = '';
    try {
      if (activeMapProvider === 'google' && window.google?.maps?.Geocoder) {
        resolvedName = await new Promise((resolve) => {
          const geocoder = new window.google.maps.Geocoder();
          geocoder.geocode({ location: { lat, lng } }, (results, status) => {
            if (status === 'OK' && results?.[0]?.formatted_address) {
              resolve(results[0].formatted_address);
            } else {
              resolve('');
            }
          });
        });
      } else if (settings.mapboxKey) {
        const res = await fetch(
          `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?limit=1&access_token=${settings.mapboxKey}`
        );
        if (res.ok) {
          const data = await res.json();
          resolvedName = data?.features?.[0]?.place_name || '';
        }
      }

      if (!resolvedName) {
        const nomRes = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`
        );
        if (nomRes.ok) {
          const nomData = await nomRes.json();
          resolvedName = nomData?.display_name || '';
        }
      }
    } catch {
      /* keep coordinate fallback */
    }

    if (seq !== pickSeqRef.current) return;
    setPickedMapLocation((prev) =>
      prev ? { ...prev, name: resolvedName || fallbackLabel, loading: false } : null
    );
  };

  // Centralized Zustand Map & Navigation Store
  const {
    isSidebarOpen, setIsSidebarOpen,
    startLocation, setStartLocation,
    destination, setDestination,
    routeOptions, setRouteOptions,
    selectedRouteIndex, setSelectedRouteIndex,
    pois, setPois,
    mapCenter, setMapCenter,
    activeAmenitySearch, setActiveAmenitySearch,
    isSimulationMode, setIsSimulationMode,
    routingError, setRoutingError,
    activeRoutingEngine, setActiveRoutingEngine,
    isRoutesLoading, setIsRoutesLoading,
    isRouteSwitching, setIsRouteSwitching,
    weather, setWeather,
    timeOfDay, setTimeOfDay,
    travelMode, setTravelMode,
    isMapReady, setIsMapReady,
  } = useMapStore();

  // Live GPS tracking states (marker position & orientation)
  const [navMarkerPos, setNavMarkerPos] = useState(null); // [lng, lat] of moving navigator dot
  const [navMarkerBearing, setNavMarkerBearing] = useState(null); // heading angle in degrees (0-360)

  const [showArrivalToast, setShowArrivalToast] = useState(false); // controls arrival toast visibility
  const [poiRadiusKm, setPoiRadiusKm] = useState(3);
  const [isRangeMenuOpen, setIsRangeMenuOpen] = useState(false);
  const [rangeMenuPos, setRangeMenuPos] = useState({ top: 60, left: 20 });
  const rangeBtnRef = useRef(null);
  const [poiStatus, setPoiStatus] = useState(null); // { loading, radiusUsed, expanded, count }
  const [isLocationReady, setIsLocationReady] = useState(false);
  const poiPopupTimerRef = useRef(null);
  const lastPoiCenterRef = useRef(null);
  const lastSearchedDestNameRef = useRef(null);
  const fetchRoutesSeqRef = useRef(0);
  const poiSearchSeqRef = useRef(0);

  useEffect(() => {
    if (navMarkerPos || startLocation?.coordinates) {
      setTimeout(() => setIsLocationReady(true), 0);
      return;
    }
    const t = setTimeout(() => setIsLocationReady(true), 3000);
    return () => clearTimeout(t);
  }, [navMarkerPos, startLocation]);

  // Refs and states for route navigation simulation
  const [isRouteSimulationActive, setIsRouteSimulationActive] = useState(false);
  const isRouteSimulationActiveRef = useRef(false);
  const navMarkerPosRef = useRef(null);
  const routeOptionsRef = useRef([]);
  const simulationIntervalRef = useRef(null);

  useEffect(() => {
    routeOptionsRef.current = routeOptions;
  }, [routeOptions]);

  // Keep refs synchronized to prevent stale closures in watchPosition and fetchEffects
  useEffect(() => {
    isRouteSimulationActiveRef.current = isRouteSimulationActive;
  }, [isRouteSimulationActive]);

  useEffect(() => {
    navMarkerPosRef.current = navMarkerPos;
  }, [navMarkerPos]);



  const [searchHistory, setSearchHistory] = useState([]);

  // Modal Toggles
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isShareEtaOpen, setIsShareEtaOpen] = useState(false);
  const [showWarningOnLogin, setShowWarningOnLogin] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  // Lifted UI overlay states
  const [isWeatherPanelOpen, setIsWeatherPanelOpen] = useState(false);
  const [sidebarActiveTab, setSidebarActiveTab] = useState('nav');

  const sidebarRef = useRef(null);

  // Ref to track dashboard state in the popstate listener without stale closure issues
  const dashboardStateRef = useRef({});
  useEffect(() => {
    dashboardStateRef.current = {
      isSettingsOpen,
      isShareEtaOpen,
      showLogoutConfirm,
      showWarningOnLogin,
      dismissedKeySetup,
      isSyncingSettings,
      settings,
      isWeatherPanelOpen,
      isSidebarOpen,
      sidebarActiveTab,
      isRouteSimulationActive,
      activeAmenitySearch,
      pois,
      destination,
      showExitConfirm,
    };
  }, [
    isSettingsOpen,
    isShareEtaOpen,
    showLogoutConfirm,
    showWarningOnLogin,
    dismissedKeySetup,
    isSyncingSettings,
    settings,
    isWeatherPanelOpen,
    isSidebarOpen,
    sidebarActiveTab,
    isRouteSimulationActive,
    activeAmenitySearch,
    pois,
    destination,
    showExitConfirm,
  ]);

  // Synchronize authMode view with URL query parameters for browser navigation support
  useEffect(() => {
    const handlePopState = () => {
      const searchParams = new URLSearchParams(window.location.search);
      const page = searchParams.get('page') || 'landing';
      setAuthMode(page);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Sync Supabase Auth session
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const sessionUser = session?.user ?? null;
      setUser(prev => (prev?.id === sessionUser?.id ? prev : sessionUser));
      setAuthLoading(false);

      // Clean up trailing # or oauth tokens from URL hash once session is parsed
      if (window.location.href.includes('#')) {
        setTimeout(() => {
          const cleanUrl = window.location.href.split('#')[0];
          window.history.replaceState(null, '', cleanUrl);
        }, 100);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const sessionUser = session?.user ?? null;
      setUser(prev => (prev?.id === sessionUser?.id ? prev : sessionUser));
      setAuthLoading(false);
      if (!session) {
        const searchParams = new URLSearchParams(window.location.search);
        const page = searchParams.get('page');
        if (page === 'login' || page === 'signup') {
          setAuthMode(page);
        } else {
          setAuthMode('landing');
        }
      } else {
        const searchParams = new URLSearchParams(window.location.search);
        if (searchParams.has('page')) {
          const cleanUrl = window.location.pathname;
          window.history.replaceState(null, '', cleanUrl);
        }
      }

      // Clean up URL hash after successful sign in / redirect state change
      if (window.location.href.includes('#')) {
        setTimeout(() => {
          const cleanUrl = window.location.href.split('#')[0];
          window.history.replaceState(null, '', cleanUrl);
        }, 100);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Sync user database state on auth state changes
  useEffect(() => {
    setTimeout(() => setDismissedKeySetup(false), 0);
    if (!user) {
      setTimeout(() => {
        setSearchHistory([]);
        setSettings({
          theme: localStorage.getItem('tf_theme') || 'dark',
          mapProvider: 'mapbox',
          googleMapsKey: '',
          mapboxKey: '',
          tomtomKey: '',
          openWeatherKey: '',
          aiProvider: 'gemini',
          aiKey: '',
        });
      }, 0);
      return;
    }

    const fetchUserData = async () => {
      setIsSyncingSettings(true);

      // Load fallback from localStorage first so settings load instantly
      const localSettingsRaw = localStorage.getItem('tf_settings');
      let localSettings = null;
      if (localSettingsRaw) {
        try {
          localSettings = JSON.parse(localSettingsRaw);
          if (localSettings) {
            setSettings(prev => ({ ...prev, ...localSettings }));
          }
        } catch (e) {
          console.warn('Failed to parse local settings:', e);
        }
      }

      try {
        // 1. Fetch user settings from Supabase
        const { data: settingsData, error: settingsError } = await supabase
          .from('user_settings')
          .select('*')
          .eq('user_id', user.id)
          .single();

        if (settingsError && settingsError.code !== 'PGRST116') {
          console.error('Error fetching settings:', settingsError);
        } else if (settingsData) {
          const loadedSettings = {
            theme: settingsData.theme || 'dark',
            googleMapsKey: (settingsData.google_maps_key || '').trim(),
            mapboxKey: (settingsData.mapbox_key || '').trim(),
            tomtomKey: (settingsData.tomtom_key || '').trim(),
            openWeatherKey: (settingsData.open_weather_key || '').trim(),
            aiProvider: settingsData.ai_provider || 'gemini',
            aiKey: (settingsData.ai_key || '').trim(),
          };

          // Merge Supabase settings, falling back to local storage if DB fields are empty
          const finalSettings = {
            theme: loadedSettings.theme,
            mapProvider: localSettings?.mapProvider || 'mapbox',
            googleMapsKey: loadedSettings.googleMapsKey || localSettings?.googleMapsKey || '',
            mapboxKey: loadedSettings.mapboxKey || localSettings?.mapboxKey || '',
            tomtomKey: loadedSettings.tomtomKey || localSettings?.tomtomKey || '',
            openWeatherKey: loadedSettings.openWeatherKey || localSettings?.openWeatherKey || '',
            aiProvider: loadedSettings.aiProvider || localSettings?.aiProvider || 'gemini',
            aiKey: loadedSettings.aiKey || localSettings?.aiKey || '',
          };

          setSettings(finalSettings);
          localStorage.setItem('tf_theme', finalSettings.theme);
          localStorage.setItem('tf_settings', JSON.stringify(finalSettings));
        } else {
          // No settings found, create new default settings row in Supabase
          const defaultSettings = {
            user_id: user.id,
            theme: localStorage.getItem('tf_theme') || 'dark',
            google_maps_key: localSettings?.googleMapsKey || '',
            mapbox_key: localSettings?.mapboxKey || '',
            tomtom_key: localSettings?.tomtomKey || '',
            open_weather_key: localSettings?.openWeatherKey || '',
            ai_provider: localSettings?.aiProvider || 'gemini',
            ai_key: localSettings?.aiKey || '',
          };
          await supabase.from('user_settings').insert([defaultSettings]);

          const finalSettings = {
            theme: defaultSettings.theme,
            googleMapsKey: defaultSettings.google_maps_key,
            mapboxKey: defaultSettings.mapbox_key,
            tomtomKey: defaultSettings.tomtom_key,
            openWeatherKey: defaultSettings.open_weather_key,
            aiProvider: defaultSettings.ai_provider,
            aiKey: defaultSettings.ai_key,
          };
          setSettings(finalSettings);
          localStorage.setItem('tf_settings', JSON.stringify(finalSettings));
        }

        // 2. Fetch search history
        const { data: historyData, error: historyError } = await supabase
          .from('search_history')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(5);

        if (historyError) {
          console.error('Error fetching search history:', historyError);
        } else if (historyData && historyData.length > 0) {
          const parsedHistory = historyData.map(h => ({
            id: h.id,
            name: h.name,
            coordinates: Array.isArray(h.coordinates) ? h.coordinates : JSON.parse(h.coordinates)
          }));
          setSearchHistory(parsedHistory);
        } else {
          setSearchHistory([]);
        }
      } catch (err) {
        console.error('Failed to sync data with Supabase:', err);
      } finally {
        setIsSyncingSettings(false);
      }
    };

    fetchUserData();
  }, [user]);

  // Sync theme HTML attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    localStorage.setItem('tf_theme', settings.theme);

    // Ensure proper mobile viewport scaling
    let vp = document.querySelector('meta[name="viewport"]');
    if (!vp) {
      vp = document.createElement('meta');
      vp.name = 'viewport';
      document.head.appendChild(vp);
    }
    vp.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no';
  }, [settings.theme]);

  // Keep authModeRef in sync (used by popstate listener to avoid stale closures)
  useEffect(() => {
    authModeRef.current = authMode;
  }, [authMode]);

  // Intercept browser back button on the main dashboard (when user is logged in)
  // and close open components in a layered, priority-based order instead of navigating away
  useEffect(() => {
    if (!user) return; // Only active when logged in

    // Push a sentinel state so there's something to pop back to
    window.history.pushState({ dashboard: true }, '');

    const handleDashboardPopState = () => {
      const {
        isSettingsOpen,
        isShareEtaOpen,
        showLogoutConfirm,
        showWarningOnLogin,
        isWeatherPanelOpen,
        isSidebarOpen,
        sidebarActiveTab,
        isRouteSimulationActive,
        activeAmenitySearch,
        pois,
        destination,
        showExitConfirm,
      } = dashboardStateRef.current;

      // 1. Settings Modal
      if (isSettingsOpen) {
        setIsSettingsOpen(false);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 2. Share ETA Modal
      if (isShareEtaOpen) {
        setIsShareEtaOpen(false);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 3. Logout Confirmation Modal
      if (showLogoutConfirm) {
        setShowLogoutConfirm(false);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 3. First-Login Warning
      if (showWarningOnLogin) {
        setShowWarningOnLogin(false);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 4. Climate Engine / Weather Panel
      if (isWeatherPanelOpen) {
        setIsWeatherPanelOpen(false);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 6. Sidebar suggestions or focused field
      if (sidebarRef.current && sidebarRef.current.closePopups()) {
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 7. Sidebar drawer on mobile
      if (window.innerWidth <= 640 && isSidebarOpen) {
        setIsSidebarOpen(false);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 8. Sidebar active tab (if 'ai', switch back to 'nav')
      if (sidebarActiveTab === 'ai') {
        setSidebarActiveTab('nav');
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 9. Active Route Simulation
      if (isRouteSimulationActive) {
        stopRouteSimulation();
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 10. Active Amenity / POIs on Map
      if (activeAmenitySearch || (pois && pois.length > 0)) {
        setActiveAmenitySearch(null);
        setPois([]);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 11. Destination selected (Viewing route details)
      if (destination) {
        setDestination(null);
        setStartLocation(null);
        setRouteOptions([]);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 12. If exit confirm is already open, back button should close it
      if (showExitConfirm) {
        setShowExitConfirm(false);
        window.history.pushState({ dashboard: true }, '');
        return;
      }

      // 13. Otherwise, show the Exit confirmation modal
      window.history.pushState({ dashboard: true }, '');
      setShowExitConfirm(true);
    };

    window.addEventListener('popstate', handleDashboardPopState);
    return () => window.removeEventListener('popstate', handleDashboardPopState);
  }, [user]);

  // Sync weather storage
  useEffect(() => {
    localStorage.setItem('tf_weather', weather);
  }, [weather]);

  // Dynamic scrollbar visibility during scroll
  useEffect(() => {
    const scrollTimeouts = new WeakMap();

    const handleScroll = (e) => {
      let target = e.target;
      if (target === document) {
        target = document.documentElement;
      }
      if (!(target instanceof HTMLElement)) return;

      target.classList.add('is-scrolling');

      const existingTimeout = scrollTimeouts.get(target);
      if (existingTimeout) {
        clearTimeout(existingTimeout);
      }

      const timeoutId = setTimeout(() => {
        target.classList.remove('is-scrolling');
        scrollTimeouts.delete(target);
      }, 800); // Hide smoothly after 800ms of no scrolling

      scrollTimeouts.set(target, timeoutId);
    };

    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, []);

  // Dynamically control body overflow (scrollability) based on route/session
  useEffect(() => {
    if (!user && authMode === 'landing') {
      document.body.style.overflow = 'auto';
    } else {
      document.body.style.overflow = 'hidden';
      window.scrollTo(0, 0);
    }
    return () => {
      document.body.style.overflow = 'hidden';
    };
  }, [user, authMode]);

  // Retrieve user's current location via HTML5 Geolocation API on mount
  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { longitude, latitude } = position.coords;
          const coords = [longitude, latitude];
          setNavMarkerPos(coords);
          setStartLocation({
            name: 'My Current Location',
            coordinates: coords
          });
        },
        (error) => {
          console.warn('Geolocation failed, defaulting to CP, New Delhi:', error);
          setStartLocation({
            name: 'My Current Location (Delhi CP)',
            coordinates: [77.2090, 28.6139]
          });
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
      );
    } else {
      setTimeout(() => {
        setStartLocation({
          name: 'My Current Location (Delhi CP)',
          coordinates: [77.2090, 28.6139]
        });
      }, 0);
    }
  }, []);

  // Haversine distance in metres between two [lng, lat] points
  const haversineMetres = (a, b) => {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b[1] - a[1]);
    const dLng = toRad(b[0] - a[0]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };

  // Live GPS tracking watcher with accuracy & jitter stabilization
  const bestGpsAccuracyRef = useRef(Infinity);
  const lastGpsCoordsRef = useRef(null);

  useEffect(() => {
    if (!navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (isRouteSimulationActiveRef.current) return;

        const { longitude, latitude, heading, accuracy } = pos.coords;
        const nextCoords = [longitude, latitude];
        const prevCoords = lastGpsCoordsRef.current;

        if (prevCoords) {
          const movedMetres = haversineMetres(prevCoords, nextCoords);
          const acc = typeof accuracy === 'number' ? accuracy : 9999;
          // Reject coarse fallback jumps if we already have a much more accurate fix
          if (acc > bestGpsAccuracyRef.current * 2.5 && acc > 200) {
            return;
          }
          // Ignore stationary micro-jitter (< 12m) unless accuracy improved significantly
          if (movedMetres < 12 && acc >= bestGpsAccuracyRef.current * 0.7) {
            return;
          }
        }

        if (typeof accuracy === 'number' && accuracy < bestGpsAccuracyRef.current) {
          bestGpsAccuracyRef.current = accuracy;
        }
        lastGpsCoordsRef.current = nextCoords;
        setNavMarkerPos(nextCoords);
        if (heading !== null && heading !== undefined) {
          setNavMarkerBearing(heading);
        }
      },
      (err) => console.warn('GPS watch error:', err),
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // Arrival detection effect: runs whenever navMarkerPos or destination changes
  // Bug 6 Fix: Only trigger if NOT in simulation (simulation has its own completion handler)
  useEffect(() => {
    if (navMarkerPos && destination?.coordinates && !isRouteSimulationActiveRef.current) {
      const dist = haversineMetres(navMarkerPos, destination.coordinates);
      if (dist <= 300) {
        setTimeout(() => {
          setShowArrivalToast(true);
        }, 0);
        const hideTimer = setTimeout(() => setShowArrivalToast(false), 7000);
        return () => clearTimeout(hideTimer);
      }
    }
  }, [navMarkerPos, destination]);

  const handleAuthSuccess = (authUser) => {
    setUser(authUser);
    // Show disclaimer warning banner on first login
    const hasSeenWarning = localStorage.getItem('tf_seen_warning');
    if (!hasSeenWarning) {
      setShowWarningOnLogin(true);
      localStorage.setItem('tf_seen_warning', 'true');
    }
  };

  const handleNavigate = (mode, replace = false) => {
    setAuthMode(mode);
    const searchParams = new URLSearchParams(window.location.search);
    if (mode === 'landing') {
      searchParams.delete('page');
    } else {
      searchParams.set('page', mode);
    }
    const newSearch = searchParams.toString();
    const newUrl = `${window.location.pathname}${newSearch ? `?${newSearch}` : ''}`;

    const currentPage = new URLSearchParams(window.location.search).get('page') || 'landing';
    if (currentPage !== mode) {
      if (replace) {
        window.history.replaceState({ authMode: mode }, '', newUrl);
      } else {
        window.history.pushState({ authMode: mode }, '', newUrl);
      }
    }
  };

  const handleBackToLanding = () => {
    if (window.history.state && window.history.state.authMode) {
      window.history.back();
    } else {
      handleNavigate('landing', true);
    }
  };

  const handleLogout = () => {
    setShowLogoutConfirm(true);
  };

  const confirmLogout = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 650));
      await supabase.auth.signOut();
    } finally {
      setIsSigningOut(false);
      setShowLogoutConfirm(false);
    }
  };

  const handleSaveSettings = async (newSettings) => {
    const trimmedSettings = {
      theme: newSettings.theme,
      mapProvider: newSettings.mapProvider || settings.mapProvider || 'mapbox',
      googleMapsKey: (newSettings.googleMapsKey || '').trim(),
      mapboxKey: (newSettings.mapboxKey || '').trim(),
      tomtomKey: (newSettings.tomtomKey || '').trim(),
      openWeatherKey: (newSettings.openWeatherKey || '').trim(),
      aiProvider: newSettings.aiProvider,
      aiKey: (newSettings.aiKey || '').trim(),
    };

    setFailedMapProviders([]);
    setSettings(trimmedSettings);
    localStorage.setItem('tf_theme', trimmedSettings.theme);
    localStorage.setItem('tf_settings', JSON.stringify(trimmedSettings)); // Save locally immediately

    if (user) {
      try {
        const { error } = await supabase
          .from('user_settings')
          .upsert({
            user_id: user.id,
            theme: trimmedSettings.theme,
            google_maps_key: trimmedSettings.googleMapsKey,
            mapbox_key: trimmedSettings.mapboxKey,
            tomtom_key: trimmedSettings.tomtomKey,
            open_weather_key: trimmedSettings.openWeatherKey,
            ai_provider: trimmedSettings.aiProvider,
            ai_key: trimmedSettings.aiKey,
            updated_at: new Date().toISOString(),
          });
        if (error) console.error('Error saving settings to Supabase:', error);
      } catch (err) {
        console.error('Failed to save settings to Supabase:', err);
      }
    }
  };

  // Fetch live weather dynamically if OpenWeatherMap API key is present
  useEffect(() => {
    if (!settings.openWeatherKey) return;

    // We fetch weather at the starting location coordinates
    const coords = startLocation?.coordinates || [77.2090, 28.6139]; // Default Delhi CP
    const [lng, lat] = coords;

    const fetchLiveWeather = async () => {
      try {
        const url = `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${settings.openWeatherKey}&units=metric`;
        const res = await fetch(url);
        if (!res.ok) throw new Error('Weather API request failed');

        incrementApiUsage('openWeather');

        const data = await res.json();

        if (data.weather && data.weather[0]) {
          const main = data.weather[0].main.toLowerCase();
          const desc = data.weather[0].description.toLowerCase();

          // Map to app weather states: 'clear' | 'rain' | 'fog'
          if (main.includes('rain') || main.includes('drizzle') || main.includes('thunderstorm') || desc.includes('rain')) {
            setWeather('rain');
          } else if (main.includes('fog') || main.includes('mist') || main.includes('haze') || main.includes('smoke') || desc.includes('fog') || desc.includes('haze')) {
            setWeather('fog');
          } else {
            setWeather('clear');
          }

          // Map to Day-Night Cycle using data.dt, data.sys.sunrise, data.sys.sunset
          const dt = data.dt;
          const sunrise = data.sys.sunrise;
          const sunset = data.sys.sunset;

          if (dt && sunrise && sunset) {
            const sunriseDiff = Math.abs(dt - sunrise);
            const sunsetDiff = Math.abs(dt - sunset);

            if (sunriseDiff < 3600) { // Within 1 hour of sunrise
              setTimeOfDay('sunrise');
            } else if (sunsetDiff < 3600) { // Within 1 hour of sunset
              setTimeOfDay('sunset');
            } else if (dt > sunrise && dt < sunset) {
              setTimeOfDay('day');
            } else {
              setTimeOfDay('night');
            }
          }
        }
      } catch (err) {
        console.error('Failed to fetch live weather data:', err);
      }
    };

    fetchLiveWeather();

    // Refresh weather every 10 minutes
    const interval = setInterval(fetchLiveWeather, 600000);
    return () => clearInterval(interval);
  }, [startLocation, settings.openWeatherKey]);



  // Generate routes using Mapbox, or dynamic fallback
  useEffect(() => {
    if (!destination || !startLocation?.coordinates) {
      setTimeout(() => setRouteOptions([]), 0);
      return;
    }

    const seq = ++fetchRoutesSeqRef.current;

    const fetchRoutes = async () => {
      setIsRoutesLoading(true);
      try {
        let start = startLocation.coordinates;
        let mapboxErrorMsg = null;
        let isNoRouteError = false;

        // Resolve "My Current Location" to actual GPS coordinates first
        if (startLocation?.name === 'My Current Location' || startLocation?.name?.startsWith('My Current Location')) {
          if (navMarkerPosRef.current) {
            start = navMarkerPosRef.current;
          } else {
            try {
              const freshPos = await new Promise((resolve, reject) => {
                navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000, enableHighAccuracy: true });
              });
              start = [freshPos.coords.longitude, freshPos.coords.latitude];
            } catch (err) {
              console.warn('Could not fetch fresh GPS coordinates for routing:', err);
            }
          }
        }

        const end = destination.coordinates;

        // 🧠 AI PRE-ROUTE VALIDATION: Ask AI if this route is geographically possible before drawing paths
        if (settings.aiKey) {
          try {
            const aiValidation = await checkRoutePossibilityWithAI({
              provider: settings.aiProvider,
              apiKey: settings.aiKey,
              startName: startLocation?.name || 'My Location',
              destinationName: destination.name,
              startCoords: start,
              destCoords: end,
              travelMode
            });

            if (!aiValidation.possible) {
              setRouteOptions([]);
              setRoutingError(`AI Routing Guard: ${aiValidation.reason}`);
              setIsRoutesLoading(false);
              return;
            }
          } catch (aiErr) {
            console.warn("AI pre-route validation failed/timed out. Falling back to standard distance and routing engines:", aiErr);
            // Fallback: Proceed with standard routing checks if the AI does not respond or errors
          }


        }



        /**
         * Snap route ends to `start` / `end` only when the road snap gap is small (< ~150m).
         * Never draw a fake straight line across rivers or unbridged gaps.
         */
        const pinRoute = (coords) => {
          if (!coords || coords.length === 0) return [start, end];
          const result = [...coords];
          const firstPt = result[0];
          const dFirst = Math.abs(firstPt[0] - start[0]) + Math.abs(firstPt[1] - start[1]);
          if (dFirst > 0.00009 && dFirst < 0.0015) result.unshift([start[0], start[1]]);
          const lastPt = result[result.length - 1];
          const dLast = Math.abs(lastPt[0] - end[0]) + Math.abs(lastPt[1] - end[1]);
          if (dLast > 0.00009 && dLast < 0.0015) result.push([end[0], end[1]]);
          return result;
        };

        const processAndSetRoutes = async (rawRoutes, isSim, errorMsg, engineName) => {
          if (seq !== fetchRoutesSeqRef.current) return;
          // Fetch live TomTom traffic for the routes immediately
          let finalRoutes = await applyTomTomTrafficToRoutes(rawRoutes, settings.tomtomKey, travelMode);
          if (seq !== fetchRoutesSeqRef.current) return;

          // Enrich with multi-algorithm ensemble scoring, weather adjustment, and turn-by-turn steps
          finalRoutes = enrichExternalRoutes(finalRoutes, {
            preferredAlgorithm: 'hybrid',
            weather: weather || 'clear',
          });

          // Verify route geometry & accuracy with AI before showing to user
          let verificationWarning = errorMsg;
          try {
            const verification = await verifyRoutesWithAI({
              provider: settings.aiProvider,
              apiKey: settings.aiKey,
              startLocation,
              destination,
              routeOptions: finalRoutes,
              travelMode,
            });
            if (seq !== fetchRoutesSeqRef.current) return;

            finalRoutes = finalRoutes.map((route, idx) => {
              const v = verification.results?.[idx];
              return {
                ...route,
                aiVerified: v ? v.isValid : true,
                usedAiModel: Boolean(verification.usedAiModel),
                aiWarning: v?.warning || null,
              };
            });

            const validOnly = finalRoutes.filter((r) => r.aiVerified);
            if (validOnly.length > 0 && validOnly.length < finalRoutes.length) {
              finalRoutes = validOnly;
            }
            if (verification.globalWarning && !verificationWarning) {
              verificationWarning = `Route Check: ${verification.globalWarning}`;
            }
          } catch (verErr) {
            console.warn('Route verification failed:', verErr);
          }

          // Let AI decide the final route recommendation!
          try {
            const aiDecision = await evaluateRouteSelectionWithAI({
              provider: settings.aiProvider,
              apiKey: settings.aiKey,
              startLocation,
              destination,
              routeOptions: finalRoutes,
              weatherCondition: weather || 'clear',
              travelMode
            });

            // Apply AI selection to routes
            finalRoutes = finalRoutes.map((route, index) => ({
              ...route,
              isAiRecommended: index === aiDecision.recommendedIndex,
              aiReason: index === aiDecision.recommendedIndex ? aiDecision.reason : null,
              isRecommended: index === aiDecision.recommendedIndex
            }));
          } catch (aiErr) {
            console.warn("AI route evaluation failed:", aiErr);
          }

          if (seq !== fetchRoutesSeqRef.current) return;
          setIsSimulationMode(isSim);
          setRoutingError(verificationWarning);
          setActiveRoutingEngine(engineName);
          setRouteOptions(finalRoutes);

          // Default select the AI recommended route index
          const recIdx = finalRoutes.findIndex(r => r.isRecommended);
          setSelectedRouteIndex(recIdx !== -1 ? recIdx : 0);
        };

        // Helper to fetch a real road route geometry from OSRM (with retry/fallback and timeout)
        const fetchOSRMRouteGeometry = async (offsetDirection = 0, trafficMultiplier = 1) => {
          let osrmProfile = 'driving';
          if (travelMode === 'bicycle') osrmProfile = 'bicycle';
          if (travelMode === 'walk') osrmProfile = 'foot';

          // Prepare waypoints
          let coordsPath = `${start[0]},${start[1]}`;
          if (offsetDirection !== 0) {
            const dLng = end[0] - start[0];
            const dLat = end[1] - start[1];
            const distance = Math.sqrt(dLng * dLng + dLat * dLat);
            if (distance < 0.005) return null;

            const offsetFactor = 0.15 * offsetDirection;
            const midLng = start[0] + dLng * 0.5 - dLat * offsetFactor;
            const midLat = start[1] + dLat * 0.5 + dLng * offsetFactor;
            coordsPath += `;${midLng},${midLat}`;
          }
          coordsPath += `;${end[0]},${end[1]}`;

          // Attempt primary, then fallback
          const servers = [
            `https://router.project-osrm.org/route/v1/${osrmProfile}/${coordsPath}?geometries=geojson&overview=full`,
            `https://routing.openstreetmap.de/${travelMode === 'bicycle' ? 'routed-bike' : travelMode === 'walk' ? 'routed-foot' : 'routed-car'}/route/v1/${osrmProfile}/${coordsPath}?geometries=geojson&overview=full`
          ];

          for (const url of servers) {
            try {
              const res = await fetchWithTimeout(url, { timeout: 5000 });
              if (!res.ok) continue;
              const data = await res.json();
              if (data.code === 'Ok' && data.routes && data.routes[0]) {
                const distKmNum = data.routes[0].distance / 1000;
                // Use OSRM's actual duration (seconds → minutes), scaled by trafficMultiplier for alternate routes
                const rawDurationMin = (data.routes[0].duration / 60);
                const adjustedMin = travelMode === 'motorbike' ? rawDurationMin * 0.8 : rawDurationMin;
                const durationMinutes = adjustedMin * trafficMultiplier;
                return {
                  geometry: pinRoute(data.routes[0].geometry.coordinates),
                  distance: distKmNum.toFixed(1) + ' km',
                  distanceKm: distKmNum,
                  duration: fmtDur(durationMinutes),
                  durationMinutes,
                };
              }
            } catch (e) {
              console.warn(`OSRM call failed on ${url}:`, e);
            }
          }
          return null;
        };

        // Helper to fill missing alternative routes with real roads from OSRM
        // Falls back to guaranteed-distinct mock geometry if OSRM returns null
        const supplementWithRealRoads = async (routesList) => {
          let finalRoutes = [...routesList];
          // Pre-generate mock routes as geometry fallbacks (always distinct curves)
          const directKm = haversineMetres(start, end) / 1000;

          if (finalRoutes.length === 0) {
            return generateDynamicMockRoutes(start, end, travelMode);
          }

          // For short local trips (< 2.5 km), keep only genuine Mapbox/OSRM routes without forced detours
          if (directKm < 2.5) {
            return finalRoutes;
          }

          if (finalRoutes.length === 1) {
            const geom1 = await fetchOSRMRouteGeometry(1, 1.2);
            if (geom1) {
              finalRoutes.push({
                name: 'Alternative Route',
                distance: geom1.distance,
                duration: geom1.duration,
                durationMinutes: geom1.durationMinutes,
                geometry: geom1.geometry,
                trafficStatus: 'moderate',
                delayInfo: 'Moderate traffic expected',
                isRecommended: false
              });
            }

            const geom2 = await fetchOSRMRouteGeometry(-1, 1.4);
            if (geom2) {
              finalRoutes.push({
                name: 'Via City Roads',
                distance: geom2.distance,
                duration: geom2.duration,
                durationMinutes: geom2.durationMinutes,
                geometry: geom2.geometry,
                trafficStatus: 'heavy',
                delayInfo: 'Heavy urban traffic',
                isRecommended: false
              });
            }
          } else if (finalRoutes.length === 2) {
            const geom1 = await fetchOSRMRouteGeometry(1, 1.4);
            if (geom1) {
              finalRoutes.push({
                name: 'Via City Roads',
                distance: geom1.distance,
                duration: geom1.duration,
                durationMinutes: geom1.durationMinutes,
                geometry: geom1.geometry,
                trafficStatus: 'heavy',
                delayInfo: 'Heavy urban traffic',
                isRecommended: false
              });
            }
          }

          return finalRoutes;
        };

        // 0. Try Google Directions API when Google Maps is the active provider
        if (activeMapProvider === 'google' && settings.googleMapsKey) {
          try {
            const gRoutes = await fetchGoogleDirections({
              apiKey: settings.googleMapsKey,
              startLngLat: start,
              endLngLat: end,
              travelMode,
            });
            if (gRoutes && gRoutes.length > 0) {
              const parsedG = gRoutes.map((r) => ({
                ...r,
                distance: `${r.distanceKm.toFixed(1)} km`,
                duration: r.durationMinutes >= 60
                  ? `${Math.floor(r.durationMinutes / 60)} hr ${r.durationMinutes % 60} min`
                  : `${r.durationMinutes} min`,
              }));
              await processAndSetRoutes(parsedG, false, null, 'google');
              return;
            }
          } catch (gErr) {
            console.warn('Google Directions failed, falling back:', gErr?.message || gErr);
          }
        }

        // 1. Try Mapbox Directions API if Mapbox key is present (Primary routing engine)
        if (settings.mapboxKey) {
          try {
            let mapboxProfile = 'mapbox/driving';
            if (travelMode === 'bicycle') mapboxProfile = 'mapbox/cycling';
            if (travelMode === 'walk') mapboxProfile = 'mapbox/walking';

            const response = await fetch(
              `https://api.mapbox.com/directions/v5/${mapboxProfile}/${start[0]},${start[1]};${end[0]},${end[1]}?geometries=geojson&overview=full&alternatives=true&access_token=${settings.mapboxKey}`
            );
            const data = await response.json();
            if (!response.ok) {
              if (data.code === 'NoRoute' || data.code === 'NoSegment') {
                isNoRouteError = true;
              }
              throw new Error(data.message || `HTTP error ${response.status}`);
            }
            if (data.routes && data.routes.length > 0) {
              incrementApiUsage('mapbox');
              const routesParsed = data.routes.map((r, index) => {
                const distKmNum = r.distance / 1000;
                const distanceKm = distKmNum.toFixed(1) + ' km';


                // Mapbox returns duration in seconds — convert to minutes
                const rawDuration = r.duration;
                const adjustedDuration = travelMode === 'motorbike' ? rawDuration * 0.8 : rawDuration;
                const durationMinutes = adjustedDuration / 60;  // store raw minutes for accurate traffic adjustment
                const durationMin = fmtDur(durationMinutes);

                let traffic = 'smooth';
                let delay = '';
                if (index === 1) {
                  traffic = 'moderate';
                  delay = '4 min congestion expected';
                } else if (index === 2) {
                  traffic = 'heavy';
                  delay = 'Heavy urban traffic';
                }

                const routeLabels = ['Fastest Route (Best Recommended)', 'Alternative Route', 'Via City Roads'];
                const routeName = routeLabels[index] || `Route ${index + 1}`;

                // Validate route geometry has enough points if it covers more than 500m
                const dLng = end[0] - start[0];
                const dLat = end[1] - start[1];
                const distDegrees = Math.sqrt(dLng * dLng + dLat * dLat);
                if (distDegrees > 0.005 && (!r.geometry || !r.geometry.coordinates || r.geometry.coordinates.length < 5)) {
                  throw new Error('Incomplete straight line route segment returned by Mapbox');
                }

                return {
                  name: routeName,
                  distance: distanceKm,
                  distanceKm: distKmNum,          // raw km number for reference
                  duration: durationMin,
                  durationMinutes,                  // raw minutes — preserved for accurate traffic-adjusted time
                  geometry: pinRoute(r.geometry.coordinates),
                  trafficStatus: traffic,
                  delayInfo: delay,
                  isRecommended: index === 0
                };
              });

              // Supplement routes using real roads if less than 3
              const finalRoutes = await supplementWithRealRoads(routesParsed);
              await processAndSetRoutes(finalRoutes, false, null, 'mapbox');
              return;
            }
          } catch (error) {
            console.warn('Mapbox directions API failed, using fallback OSRM:', error);
            mapboxErrorMsg = error.message || 'Unknown Mapbox error';
          }
        } else {
          mapboxErrorMsg = 'Mapbox access token is not configured in settings.';
        }

        // 2. Try free OSRM (Open Source Routing Machine) API as a high-quality fallback (with retry & timeout)
        try {
          let osrmProfile = 'driving';
          if (travelMode === 'bicycle') osrmProfile = 'bicycle';
          if (travelMode === 'walk') osrmProfile = 'foot';

          const coordsPath = `${start[0]},${start[1]};${end[0]},${end[1]}`;
          const servers = [
            `https://router.project-osrm.org/route/v1/${osrmProfile}/${coordsPath}?geometries=geojson&overview=full&alternatives=true`,
            `https://routing.openstreetmap.de/${travelMode === 'bicycle' ? 'routed-bike' : travelMode === 'walk' ? 'routed-foot' : 'routed-car'}/route/v1/${osrmProfile}/${coordsPath}?geometries=geojson&overview=full&alternatives=true`
          ];

          let data = null;
          for (const url of servers) {
            try {
              const response = await fetchWithTimeout(url, { timeout: 5000 });
              if (response.ok) {
                data = await response.json();
                if (data && (data.code === 'NoRoute' || data.code === 'NoSegment')) {
                  isNoRouteError = true;
                }
                if (data.code === 'Ok' && data.routes && data.routes.length > 0) {
                  break;
                }
              }
            } catch (e) {
              console.warn(`Main OSRM call failed on ${url}:`, e);
            }
          }

          if (data && data.code === 'Ok' && data.routes && data.routes.length > 0) {
            const routesParsed = data.routes.map((r, index) => {
              const distKmNum = r.distance / 1000;
              const distanceKm = distKmNum.toFixed(1) + ' km';

              // OSRM returns duration in seconds — convert to minutes
              const rawDuration = r.duration;
              const adjustedDuration = travelMode === 'motorbike' ? rawDuration * 0.8 : rawDuration;
              const durationMinutes = adjustedDuration / 60;  // store raw minutes for accurate traffic adjustment
              const durationMin = fmtDur(durationMinutes);

              console.log(`[OSRM Route ${index}] Raw: distance=${r.distance}m (${distKmNum.toFixed(2)}km), duration=${r.duration}s (${durationMinutes.toFixed(1)}min) → Display: "${distanceKm}", "${durationMin}"`);

              let traffic = 'smooth';
              let delay = null;
              if (index === 1) {
                traffic = 'moderate';
                delay = 'Moderate traffic expected';
              } else if (index === 2) {
                traffic = 'heavy';
                delay = 'Heavy urban traffic';
              }

              const routeLabels = ['Fastest Route (Best Recommended)', 'Alternative Route', 'Via City Roads'];
              const routeName = routeLabels[index] || `Route ${index + 1}`;

              // Validate route geometry has enough points if it covers more than 500m
              const dLng = end[0] - start[0];
              const dLat = end[1] - start[1];
              const distDegrees = Math.sqrt(dLng * dLng + dLat * dLat);
              if (distDegrees > 0.005 && (!r.geometry || !r.geometry.coordinates || r.geometry.coordinates.length < 5)) {
                throw new Error('Incomplete straight line route segment returned by OSRM');
              }

              return {
                name: routeName,
                distance: distanceKm,
                distanceKm: distKmNum,          // raw km number for reference
                duration: durationMin,
                durationMinutes,                  // raw minutes — preserved for accurate traffic-adjusted time
                geometry: pinRoute(r.geometry.coordinates),
                trafficStatus: traffic,
                delayInfo: delay,
                isRecommended: index === 0
              };
            });

            // Supplement routes using real roads if less than 3
            const finalRoutes = await supplementWithRealRoads(routesParsed);
            await processAndSetRoutes(
              finalRoutes,
              false,
              mapboxErrorMsg
                ? `Mapbox API failed (${mapboxErrorMsg}). Falling back to OpenStreetMap (OSRM) backup. Local street routing may be limited in rural areas.`
                : 'Using OpenStreetMap (OSRM) backup. Local street routing may be limited in rural areas.',
              'osrm'
            );
            return;
          }
        } catch (error) {
          console.warn('OSRM directions API failed, using fallback simulation:', error);
        }

        // Calculate direct straight-line distance in km
        const directDistKm = haversineMetres(start, end) / 1000;

        // If it is verified that no land route exists (e.g. cross-continent or separated by oceans),
        // or the distance is physically impossible/unrealistic (>3000 km straight line and APIs failed),
        // or Mapbox explicitly rejects it due to distance limitations, do not show simulated mock routes.
        const isDistanceImpossible = directDistKm > 3000;
        const isApiDistanceLimit = mapboxErrorMsg?.toLowerCase().includes('exceeds') || mapboxErrorMsg?.toLowerCase().includes('distance') || mapboxErrorMsg?.toLowerCase().includes('too long');

        if (isNoRouteError || isDistanceImpossible || isApiDistanceLimit) {
          setRouteOptions([]);
          setRoutingError(`Impossible Route: Start and destination are separated by oceans or have no connecting land roads (Direct distance: ${directDistKm.toFixed(0)} km). Please select locations connected by land.`);
          return;
        }

        // 3. Spatial Graph Multi-Algorithm Consensus Engine (A* + Dijkstra + Eco K-Path)
        const mockRoutes = computeMultiAlgorithmRoutes(start, end, {
          travelMode,
          weather: weather || 'clear',
        });
        await processAndSetRoutes(
          mockRoutes,
          true,
          mapboxErrorMsg
            ? `Mapbox API failed (${mapboxErrorMsg}). Spatial Graph Engine (A* / Dijkstra / Eco) active.`
            : 'Live routing APIs offline. Spatial Graph Engine (A* / Dijkstra / Eco) active.',
          'simulation'
        );
      } finally {
        setIsRoutesLoading(false);
      }
    };

    fetchRoutes();

    // Update search history: bump to top if already exists, add if new (only if destination name has changed)
    if (destination && destination.name !== lastSearchedDestNameRef.current) {
      lastSearchedDestNameRef.current = destination.name;
      const updateSearchHistory = async () => {
        const normName = destination.name.toLowerCase().trim();

        if (user) {
          try {
            // Delete ALL existing search history records with this name to avoid duplicates
            await supabase
              .from('search_history')
              .delete()
              .eq('user_id', user.id)
              .ilike('name', destination.name.trim());

            // Insert fresh at the top
            const { data, error } = await supabase
              .from('search_history')
              .insert([{ user_id: user.id, name: destination.name, coordinates: destination.coordinates }])
              .select();

            if (!error && data && data[0]) {
              const newItem = {
                id: data[0].id,
                name: data[0].name,
                coordinates: Array.isArray(data[0].coordinates)
                  ? data[0].coordinates
                  : JSON.parse(data[0].coordinates),
              };
              // Bump to top in local state (remove old occurrences, prepend new)
              setSearchHistory(prev => [
                newItem,
                ...prev.filter(h => h.name.toLowerCase().trim() !== normName).slice(0, 4),
              ]);
            }

            // Prune to keep only 5 most recent
            const { data: historyItems, error: fetchErr } = await supabase
              .from('search_history')
              .select('id')
              .eq('user_id', user.id)
              .order('created_at', { ascending: false });

            if (!fetchErr && historyItems && historyItems.length > 5) {
              const idsToDelete = historyItems.slice(5).map(item => item.id);
              await supabase.from('search_history').delete().in('id', idsToDelete);
            }
          } catch (err) {
            console.error('Failed to update search history in Supabase:', err);
          }
        } else {
          // Local-only mode: bump to top, no duplicates
          setSearchHistory(prev => [
            { name: destination.name, coordinates: destination.coordinates },
            ...prev.filter(h => h.name.toLowerCase().trim() !== normName).slice(0, 4),
          ]);
        }
      };
      updateSearchHistory();
    }


  }, [startLocation, destination, activeMapProvider, settings.googleMapsKey, settings.mapboxKey, settings.tomtomKey, settings.aiProvider, settings.aiKey, user, travelMode, weather]);

  // Real-time traffic tracking loop (only for motorized modes: car/motorbike)
  useEffect(() => {
    if (!destination || travelMode === 'walk' || travelMode === 'bicycle') return;

    // Bug 3 Fix: updateRouteWithTraffic defined BEFORE setInterval (const arrow functions are not hoisted)
    const updateRouteWithTraffic = (status, delayInfo, factor) => {
      setRouteOptions(prev => {
        if (!prev || !prev[selectedRouteIndex]) return prev;
        return prev.map((route, idx) => {
          if (idx !== selectedRouteIndex) return route;

          const distKm = parseFloat(route.distance.replace(/[^\d.]/g, ''));
          const baseMins = route.durationMinutes && !isNaN(route.durationMinutes)
            ? route.durationMinutes
            : (!isNaN(distKm) ? (distKm / (modeSpeed[travelMode] || 50)) * 60 : null);

          let newDuration = route.duration;
          if (baseMins !== null) {
            newDuration = fmtDur(baseMins * factor);
          }

          let updatedSegments = route.trafficSegments || [];
          if (updatedSegments.length > 0) {
            updatedSegments = updatedSegments.map((seg, sIdx) => {
              if (status === 'smooth') return { ...seg, trafficStatus: 'smooth' };
              const isCongestedSeg = sIdx === 1 || (sIdx === 2 && status === 'heavy');
              return { ...seg, trafficStatus: isCongestedSeg ? status : 'smooth' };
            });
          }

          return { ...route, trafficStatus: status, delayInfo: delayInfo, duration: newDuration, trafficSegments: updatedSegments };
        });
      });
    };

    const interval = setInterval(async () => {
      const selectedRoute = routeOptionsRef.current?.[selectedRouteIndex] || null;
      if (!selectedRoute) return;

      const geom = selectedRoute.geometry;
      if (!geom || geom.length < 2) return;

      let newStatus;
      let newDelayInfo = null;
      let trafficFactor;

      // 1. Try TomTom Live Traffic Flow segments if key is set
      if (settings.tomtomKey) {
        try {
          // Sample only the midpoint of the route (1 API call instead of 3)
          const midIdx = Math.floor(geom.length * 0.5);
          const pt = geom[midIdx];

          if (pt) {
            const url = `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/18/json?key=${settings.tomtomKey}&point=${pt[1]},${pt[0]}`;
            console.log(`[TomTom Poller] Fetching traffic for midpoint at coordinate ${pt[1]},${pt[0]}...`);
            const res = await fetchWithTimeout(url, { timeout: 3500 });
            if (res.ok) {
              const data = await res.json();
              if (data.flowSegmentData) {
                const current = data.flowSegmentData.currentSpeed;
                const freeFlow = data.flowSegmentData.freeFlowSpeed;
                const travelTime = data.flowSegmentData.currentTravelTime;
                const freeFlowTime = data.flowSegmentData.freeFlowTravelTime;
                const delaySec = Math.max(0, (travelTime || 0) - (freeFlowTime || 0));

                if (freeFlow > 0) {
                  const ratio = current / freeFlow;
                  if (ratio >= 0.85) {
                    newStatus = 'smooth'; trafficFactor = 1.0;
                  } else if (ratio >= 0.55) {
                    newStatus = 'moderate'; trafficFactor = 1.25;
                    newDelayInfo = delaySec > 0 ? `${Math.round(delaySec / 60)} min traffic delay` : 'Moderate traffic congestion';
                  } else if (ratio >= 0.25) {
                    newStatus = 'heavy'; trafficFactor = 1.6;
                    newDelayInfo = delaySec > 0 ? `Heavy delay: +${Math.round(delaySec / 60)} min` : 'Heavy traffic congestion';
                  } else {
                    newStatus = 'blocked'; trafficFactor = 2.5;
                    newDelayInfo = 'Road highly congested or blocked';
                  }
                  console.log(`[TomTom Poller] Live status: ${newStatus} (ratio: ${(current / freeFlow).toFixed(2)}, delay: ${Math.round(delaySec)}s)`);
                  updateRouteWithTraffic(newStatus, newDelayInfo, trafficFactor);
                  return;
                }
              } else {
                console.warn('[TomTom Poller] Returned empty flowSegmentData:', data);
              }
            } else {
              console.warn(`[TomTom Poller] Request failed with HTTP status ${res.status}`);
            }
          }
        } catch (e) {
          console.warn('TomTom live traffic routing failed, using fallback simulation:', e);
        }
      }

      // 2. Simulation fallback (runs if key is missing or API failed)
      // Pick a random traffic update with realistic conditions
      const roll = Math.random();
      if (roll < 0.65) {
        newStatus = 'smooth';
        newDelayInfo = null;
        trafficFactor = 1.0;
      } else if (roll < 0.85) {
        newStatus = 'moderate';
        const mins = Math.floor(Math.random() * 5) + 2;
        newDelayInfo = `${mins} min slow traffic ahead`;
        trafficFactor = 1.15 + (mins * 0.02);
      } else if (roll < 0.95) {
        newStatus = 'heavy';
        const mins = Math.floor(Math.random() * 12) + 6;
        newDelayInfo = `Heavy congestion: +${mins} min delay`;
        trafficFactor = 1.35 + (mins * 0.03);
      } else {
        newStatus = 'blocked';
        newDelayInfo = 'Bottleneck: Road works or accident reported';
        trafficFactor = 2.1;
      }

      updateRouteWithTraffic(newStatus, newDelayInfo, trafficFactor);

    }, 60000); // run every 60 seconds

    return () => clearInterval(interval);
  }, [destination, selectedRouteIndex, travelMode, settings.tomtomKey]);






  // Search History Action
  const handleSelectHistory = (item) => {
    stopRouteSimulation();
    setDestination({ name: item.name, coordinates: item.coordinates });
    if (window.innerWidth <= 640) {
      setIsSidebarOpen(false);
    }
  };

  const handleRemoveHistory = async (indexToRemove) => {
    const itemToRemove = searchHistory[indexToRemove];
    if (user && itemToRemove.id) {
      try {
        const { error } = await supabase
          .from('search_history')
          .delete()
          .eq('id', itemToRemove.id);

        if (error) {
          console.error('Error deleting search history from Supabase:', error);
          return;
        }
        setSearchHistory(prev => prev.filter((_, idx) => idx !== indexToRemove));
      } catch (err) {
        console.error('Failed to delete search history from Supabase:', err);
      }
    } else {
      setSearchHistory(prev => prev.filter((_, idx) => idx !== indexToRemove));
    }
  };

  // Amenities Search Action (spawns real POIs on map viewport with smart radius expansion)
  const handleAmenitiesSearch = (type, overrideRadiusKm) => {
    if (!type) {
      setActiveAmenitySearch(null);
      setPois([]);
      setPoiStatus(null);
      lastPoiCenterRef.current = null;
      return;
    }
    const radius = overrideRadiusKm ?? poiRadiusKm;
    setActiveAmenitySearch({ type, radiusKm: radius, timestamp: Date.now() });
  };

  const handleAmenitiesSearchFallback = async (type, customCenter, radiusOverride) => {
    if (!type) {
      setPois([]);
      setPoiStatus(null);
      return;
    }
    const center = customCenter || navMarkerPos || mapCenter || startLocation?.coordinates || [77.2090, 28.6139];
    const requestedRadius = radiusOverride ?? activeAmenitySearch?.radiusKm ?? poiRadiusKm;
    lastPoiCenterRef.current = center;
    const poiSeq = ++poiSearchSeqRef.current;
    if (poiPopupTimerRef.current) clearTimeout(poiPopupTimerRef.current);
    setPoiStatus({ loading: true, radiusUsed: requestedRadius, expanded: false, count: 0 });

    try {
      const result = await queryClient.fetchQuery({
        queryKey: ['smart-pois', type, center[0].toFixed(2), center[1].toFixed(2), requestedRadius, activeMapProvider, Boolean(settings.googleMapsKey), Boolean(settings.mapboxKey), Boolean(settings.tomtomKey)],
        queryFn: async () => {
          if (activeMapProvider === 'google' && settings.googleMapsKey) {
            try {
              const gPois = await searchGoogleNearbyPlaces({
                apiKey: settings.googleMapsKey,
                type,
                centerLngLat: center,
                radiusKm: requestedRadius,
              });
              if (gPois.length > 0) {
                return { pois: gPois, radiusKmUsed: requestedRadius, expanded: false };
              }
            } catch { /* fall back to smart OSM/TomTom search */ }
          }
          return searchNearbyPoisSmart(type, center, requestedRadius, {
            mapboxKey: settings.mapboxKey,
            tomtomKey: settings.tomtomKey,
          });
        },
        staleTime: 120_000,
      });
      if (poiSeq !== poiSearchSeqRef.current) return;
      setPois(result.pois);
      setPoiStatus({
        loading: false,
        type,
        radiusUsed: result.radiusKmUsed,
        expanded: result.expanded,
        count: result.pois.length,
      });
      poiPopupTimerRef.current = setTimeout(() => {
        setPoiStatus((prev) => (prev && !prev.loading ? null : prev));
      }, 3200);
    } catch {
      setPois([]);
      setPoiStatus({ loading: false, type, radiusUsed: requestedRadius, expanded: false, count: 0 });
      poiPopupTimerRef.current = setTimeout(() => {
        setPoiStatus((prev) => (prev && !prev.loading ? null : prev));
      }, 3200);
    }
  };

  // Auto-refresh active POI category only when user's live GPS moves > 1.5 km
  useEffect(() => {
    if (!activeAmenitySearch?.type || !navMarkerPos || !lastPoiCenterRef.current) return;
    const movedKm = haversineMetres(lastPoiCenterRef.current, navMarkerPos) / 1000;
    if (movedKm >= 1.5) {
      const t = setTimeout(() => {
        setActiveAmenitySearch((prev) => (prev ? { ...prev, timestamp: Date.now() } : prev));
      }, 600);
      return () => clearTimeout(t);
    }
  }, [navMarkerPos, activeAmenitySearch?.type]);

  const calculateBearing = (start, end) => {
    const toRad = (deg) => (deg * Math.PI) / 180;
    const toDeg = (rad) => (rad * 180) / Math.PI;

    const lat1 = toRad(start[1]);
    const lat2 = toRad(end[1]);
    const dLng = toRad(end[0] - start[0]);

    const y = Math.sin(dLng) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    const brng = toDeg(Math.atan2(y, x));
    return (brng + 360) % 360;
  };

  const startRouteSimulation = () => {
    const route = routeOptions[selectedRouteIndex];
    if (!route || !route.geometry || route.geometry.length < 2) return;

    stopRouteSimulation();

    setIsRouteSimulationActive(true);
    setShowArrivalToast(false);

    let currentIndex = 0;
    const geometry = route.geometry;

    // Set starting position
    setNavMarkerPos(geometry[0]);
    if (geometry.length > 1) {
      setNavMarkerBearing(calculateBearing(geometry[0], geometry[1]));
    }

    simulationIntervalRef.current = setInterval(() => {
      currentIndex++;
      if (currentIndex >= geometry.length) {
        stopRouteSimulation();
        setShowArrivalToast(true);
        setTimeout(() => setShowArrivalToast(false), 7000);
        return;
      }

      const prevPt = geometry[currentIndex - 1];
      const currPt = geometry[currentIndex];

      const bearing = calculateBearing(prevPt, currPt);
      setNavMarkerBearing(bearing);
      setNavMarkerPos(currPt);
    }, 850);
  };

  function stopRouteSimulation() {
    if (simulationIntervalRef.current) {
      clearInterval(simulationIntervalRef.current);
      simulationIntervalRef.current = null;
    }
    setIsRouteSimulationActive(false);
  }

  // Cleanup simulation timer on unmount
  useEffect(() => {
    return () => {
      if (simulationIntervalRef.current) {
        clearInterval(simulationIntervalRef.current);
      }
    };
  }, []);

  const handlePoiClick = (poi) => {
    stopRouteSimulation();
    setDestination({ name: poi.name, coordinates: poi.coordinates });
  };

  const handleRouteSelected = (idx) => {
    stopRouteSimulation();
    if (idx === selectedRouteIndex) return;
    setIsRouteSwitching(true);
    setSelectedRouteIndex(idx);

    // After route switches, zoom map to user's current GPS position
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { longitude, latitude } = pos.coords;
          setNavMarkerPos([longitude, latitude]);
        },
        () => { },
        { enableHighAccuracy: true, timeout: 4000 }
      );
    }

    setTimeout(() => {
      setIsRouteSwitching(false);
    }, 450);
  };



  if (authLoading) {
    return (
      <div style={styles.loadingScreen}>
        <div style={styles.spinner} className="spin" />
        <span style={{ marginTop: '16px', fontWeight: '600' }}>Initializing TrafficFlow AI Database...</span>
      </div>
    );
  }

  // Render Landing Page, Legal Pages, or Authentication screens if not signed in
  if (!user) {
    if (authMode === 'privacy' || authMode === 'terms') {
      return (
        <Suspense fallback={<div style={styles.loadingScreen}><div style={styles.spinner} className="spin" /></div>}>
          <LegalPage
            page={authMode}
            onBack={handleBackToLanding}
            onSwitchPage={(p) => handleNavigate(p, true)}
            theme={settings.theme}
            onToggleTheme={() =>
              handleSaveSettings({
                ...settings,
                theme: settings.theme === 'dark' ? 'light' : 'dark',
              })
            }
          />
        </Suspense>
      );
    }
    if (authMode === 'login' || authMode === 'signup') {
      return (
        <Suspense fallback={<div style={styles.loadingScreen}><div style={styles.spinner} className="spin" /></div>}>
          <Auth
            isInitialSignUp={authMode === 'signup'}
            onAuthSuccess={handleAuthSuccess}
            onBackToLanding={handleBackToLanding}
            onToggleMode={(mode) => handleNavigate(mode, true)}
          />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<div style={styles.loadingScreen}><div style={styles.spinner} className="spin" /></div>}>
        <LandingPage
          onNavigate={handleNavigate}
          theme={settings.theme}
          onToggleTheme={() =>
            handleSaveSettings({
              ...settings,
              theme: settings.theme === 'dark' ? 'light' : 'dark',
            })
          }
        />
      </Suspense>
    );
  }

  return (
    <div className="app-container">
      <Suspense fallback={null}>
        {/* Settings Dialog Modal */}
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={() => setIsSettingsOpen(false)}
          settings={settings}
          onSaveSettings={handleSaveSettings}
        />

        {/* Share Journey ETA Modal */}
        <ShareEtaModal
          isOpen={isShareEtaOpen}
          onClose={() => setIsShareEtaOpen(false)}
          destination={destination}
          selectedRoute={routeOptions[selectedRouteIndex]}
        />
      </Suspense>

      {/* ─── Sign Out Confirmation Dialog ─── */}
      {/* ─── Sign Out Confirmation & Smooth Loading Dialog ─── */}
      {showLogoutConfirm && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(15, 23, 42, 0.58)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          zIndex: 99999,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '20px',
          animation: 'fadeIn 0.2s ease',
        }}>
          <div style={{
            background: 'var(--gm-surface)',
            color: 'var(--gm-text)',
            border: '1px solid var(--gm-border)',
            borderRadius: '20px',
            padding: '28px 26px',
            maxWidth: '360px',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: '12px',
            boxShadow: 'var(--gm-shadow-panel)',
            animation: 'slideUp 0.22s cubic-bezier(0.2, 0, 0, 1)',
          }}>
            {isSigningOut ? (
              <>
                <div
                  className="spin"
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '50%',
                    border: '3px solid var(--gm-border)',
                    borderTopColor: 'var(--gm-blue)',
                    margin: '8px 0 4px',
                  }}
                />
                <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                  Signing out...
                </h2>
                <p style={{ fontSize: '0.82rem', color: 'var(--gm-text-secondary)', margin: 0 }}>
                  Safely closing your TrafficFlow Maps session
                </p>
              </>
            ) : (
              <>
                <div style={{
                  width: '54px', height: '54px', borderRadius: '16px',
                  background: 'rgba(217, 48, 37, 0.1)',
                  border: '1px solid rgba(217, 48, 37, 0.25)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '1.6rem', marginBottom: '2px',
                }}>
                  🚪
                </div>

                <h2 style={{ fontSize: '1.18rem', fontWeight: 700, margin: 0 }}>
                  Sign Out?
                </h2>

                <p style={{ fontSize: '0.84rem', color: 'var(--gm-text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  Are you sure you want to sign out of TrafficFlow Maps?
                </p>

                <div style={{ display: 'flex', gap: '10px', width: '100%', marginTop: '8px' }}>
                  <button
                    id="logout-confirm-no"
                    type="button"
                    onClick={() => setShowLogoutConfirm(false)}
                    style={{
                      flex: 1, height: '40px', borderRadius: '20px',
                      border: '1px solid var(--gm-border)',
                      background: 'var(--gm-surface-alt)',
                      color: 'var(--gm-text)', fontSize: '0.86rem', fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    No, Stay
                  </button>

                  <button
                    id="logout-confirm-yes"
                    type="button"
                    onClick={confirmLogout}
                    style={{
                      flex: 1, height: '40px', borderRadius: '20px',
                      border: 'none',
                      background: 'var(--gm-red)',
                      color: '#ffffff', fontSize: '0.86rem', fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Yes, Sign Out
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ─── Exit App Confirmation Dialog (shown when user presses back on dashboard) ─── */}
      {showExitConfirm && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(5, 8, 22, 0.85)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          zIndex: 99999,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: '20px',
          animation: 'fadeIn 0.2s ease',
        }}>
          <div style={{
            background: 'linear-gradient(145deg, rgba(15,20,40,0.98) 0%, rgba(20,28,58,0.98) 100%)',
            border: '1px solid rgba(99,102,241,0.25)',
            borderRadius: '24px',
            padding: '36px 32px',
            maxWidth: '360px',
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: '12px',
            boxShadow: '0 32px 64px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.04), inset 0 1px 0 rgba(255,255,255,0.07)',
            animation: 'slideUp 0.25s cubic-bezier(0.34,1.56,0.64,1)',
          }}>
            {/* Icon */}
            <div style={{
              width: '64px', height: '64px', borderRadius: '18px',
              background: 'linear-gradient(135deg, rgba(239,68,68,0.15) 0%, rgba(239,68,68,0.08) 100%)',
              border: '1px solid rgba(239,68,68,0.25)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '2rem', marginBottom: '4px',
            }}>
              🚪
            </div>

            {/* Title */}
            <h2 style={{
              fontSize: '1.25rem', fontWeight: '800',
              color: '#f1f5f9', margin: 0,
              letterSpacing: '-0.02em',
              fontFamily: 'var(--font-sans)',
            }}>Exit App?</h2>

            {/* Subtitle */}
            <p style={{
              fontSize: '0.875rem', color: 'rgba(148,163,184,0.85)',
              lineHeight: '1.55', margin: 0,
              fontFamily: 'var(--font-sans)',
            }}>
              Are you sure you want to leave TrafficFlow AI?
            </p>

            {/* Buttons */}
            <div style={{ display: 'flex', gap: '12px', width: '100%', marginTop: '8px' }}>
              {/* No — stay */}
              <button
                id="exit-confirm-no"
                onClick={() => setShowExitConfirm(false)}
                style={{
                  flex: 1, padding: '13px 0', borderRadius: '12px',
                  border: '1px solid rgba(99,102,241,0.3)',
                  background: 'rgba(99,102,241,0.1)',
                  color: '#a5b4fc', fontSize: '0.92rem', fontWeight: '700',
                  cursor: 'pointer', fontFamily: 'var(--font-sans)',
                  transition: 'all 0.18s ease', letterSpacing: '0.01em',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(99,102,241,0.2)'; e.currentTarget.style.borderColor = 'rgba(99,102,241,0.55)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(99,102,241,0.1)'; e.currentTarget.style.borderColor = 'rgba(99,102,241,0.3)'; }}
              >
                No, Stay
              </button>

              {/* Yes — exit */}
              <button
                id="exit-confirm-yes"
                onClick={() => {
                  setShowExitConfirm(false);
                  try {
                    window.close();
                  } catch {
                    // Suppress window close permissions warning
                  }
                  setTimeout(() => { if (!window.closed) window.location.href = 'about:blank'; }, 150);
                }}
                style={{
                  flex: 1, padding: '13px 0', borderRadius: '12px',
                  border: '1px solid rgba(239,68,68,0.3)',
                  background: 'linear-gradient(135deg, rgba(239,68,68,0.18) 0%, rgba(220,38,38,0.12) 100%)',
                  color: '#fca5a5', fontSize: '0.92rem', fontWeight: '700',
                  cursor: 'pointer', fontFamily: 'var(--font-sans)',
                  transition: 'all 0.18s ease', letterSpacing: '0.01em',
                }}
                onMouseEnter={e => { e.currentTarget.style.background = 'linear-gradient(135deg, rgba(239,68,68,0.32) 0%, rgba(220,38,38,0.24) 100%)'; e.currentTarget.style.borderColor = 'rgba(239,68,68,0.55)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'linear-gradient(135deg, rgba(239,68,68,0.18) 0%, rgba(220,38,38,0.12) 100%)'; e.currentTarget.style.borderColor = 'rgba(239,68,68,0.3)'; }}
              >
                Yes, Exit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Arrival Toast Notification ─── */}
      {showArrivalToast && (
        <div style={{
          position: 'fixed',
          bottom: '84px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 9999,
          background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
          color: '#ffffff',
          padding: '18px 28px',
          borderRadius: '20px',
          boxShadow: '0 8px 32px rgba(16, 185, 129, 0.5)',
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          animation: 'fadeIn 0.4s ease',
          maxWidth: '90vw',
          backdropFilter: 'blur(12px)',
          border: '1px solid rgba(255,255,255,0.2)',
        }}>
          <span style={{ fontSize: '2rem' }}>🎉</span>
          <div>
            <div style={{ fontWeight: '800', fontSize: '1rem', letterSpacing: '-0.01em' }}>
              You've Arrived!
            </div>
            <div style={{ fontSize: '0.8rem', opacity: 0.9, marginTop: '2px' }}>
              {destination?.name || 'Destination'} reached successfully
            </div>
          </div>
          <button
            onClick={() => setShowArrivalToast(false)}
            style={{
              background: 'rgba(255,255,255,0.2)',
              border: 'none',
              borderRadius: '50%',
              width: '28px', height: '28px',
              color: '#fff',
              fontWeight: '700',
              fontSize: '1rem',
              cursor: 'pointer',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              marginLeft: '4px',
            }}
          >✕</button>
        </div>
      )}

      {/* First-Login Keys Disclaimer Alert Dialog */}
      {showWarningOnLogin && (
        <div style={styles.disclaimerBackdrop}>
          <div className="glass-panel" style={styles.disclaimerCard}>
            <span style={styles.disclaimerEmoji}>🚨</span>
            <h3 style={styles.disclaimerTitle}>API Security Warning</h3>
            <p style={styles.disclaimerText}>
              Welcome to TrafficFlow Maps! Configure your own <strong>Mapbox</strong> or <strong>Google Maps</strong> API key (plus optional TomTom &amp; Gemini keys) in Settings.
              <br /><br />
              <strong>Note:</strong> Your keys are saved locally in your browser and synced only to your account.
            </p>
            <button onClick={() => setShowWarningOnLogin(false)} className="glow-btn" style={{ marginTop: '8px' }}>
              I Understand &amp; Agree
            </button>
          </div>
        </div>
      )}

      {/* Navigation Layout Sidebars & Interactive Map View */}
      {/* Google Maps Floating Category Chips Bar (Skeleton until map & GPS are ready) */}
      <div className={`gm-chips-bar ${!isSidebarOpen ? 'sidebar-collapsed' : ''}`} role="toolbar" aria-label="Nearby places">
        {(activeMapProvider && (!isMapReady || !isLocationReady)) ? (
          [110, 108, 86, 102, 92, 86].map((w, idx) => (
            <div
              key={idx}
              className="gm-chip skeleton-pulse"
              style={{ width: `${w}px`, cursor: 'default', pointerEvents: 'none', opacity: 0.85 }}
              aria-hidden="true"
            />
          ))
        ) : (
          <>
            {[
              { id: 'restaurant', label: 'Restaurants', icon: Utensils },
              { id: 'fuel', label: 'Gas & Fuel', icon: Fuel },
              { id: 'cafe', label: 'Coffee', icon: Coffee },
              { id: 'hospital', label: 'Hospitals', icon: Cross },
              { id: 'parking', label: 'Parking', icon: ParkingCircle },
              { id: 'hotel', label: 'Hotels', icon: BedDouble },
            ].map((chip) => {
              const Icon = chip.icon;
              const isActive = activeAmenitySearch?.type === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  className={`gm-chip ${isActive ? 'active' : ''}`}
                  onClick={() => handleAmenitiesSearch(isActive ? null : chip.id)}
                >
                  <Icon size={14} />
                  <span>{chip.label}</span>
                </button>
              );
            })}

            {/* Smart Search Range Custom Pill Dropdown */}
            <button
              ref={rangeBtnRef}
              type="button"
              className={`gm-chip ${isRangeMenuOpen ? 'active' : ''}`}
              aria-haspopup="listbox"
              aria-expanded={isRangeMenuOpen}
              onClick={() => {
                if (!isRangeMenuOpen && rangeBtnRef.current) {
                  const r = rangeBtnRef.current.getBoundingClientRect();
                  setRangeMenuPos({
                    top: r.bottom + 8,
                    left: Math.min(window.innerWidth - 188, Math.max(12, r.left)),
                  });
                }
                setIsRangeMenuOpen((prev) => !prev);
              }}
              title="Search radius (auto-expands if nothing found nearby)"
            >
              <SlidersHorizontal size={13} />
              <span>Within {poiRadiusKm} km</span>
              <ChevronDown size={14} style={{ transform: isRangeMenuOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
            </button>
          </>
        )}
      </div>

      {/* Custom Google Maps Range Dropdown Menu */}
      {isRangeMenuOpen && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 1240 }}
            onClick={() => setIsRangeMenuOpen(false)}
          />
          <div
            className="gm-dropdown-menu"
            role="listbox"
            aria-label="Search range options"
            style={{ top: `${rangeMenuPos.top}px`, left: `${rangeMenuPos.left}px` }}
          >
            {RADIUS_STEPS_KM.slice(0, 4).map((km) => {
              const active = poiRadiusKm === km;
              return (
                <button
                  key={km}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`gm-dropdown-item ${active ? 'active' : ''}`}
                  onClick={() => {
                    setPoiRadiusKm(km);
                    setIsRangeMenuOpen(false);
                    if (activeAmenitySearch?.type) {
                      handleAmenitiesSearch(activeAmenitySearch.type, km);
                    }
                  }}
                >
                  <span>Within {km} km</span>
                  {active && <Check size={14} />}
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Centered Popup Box for POI Search Status (flicker-free flexbox centering) */}
      {poiStatus && activeAmenitySearch?.type && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            padding: '16px',
          }}
        >
          <div
            role="status"
            aria-live="polite"
            style={{
              pointerEvents: 'auto',
              background: 'var(--gm-surface)',
              color: 'var(--gm-text)',
              border: '1px solid var(--gm-border)',
              boxShadow: 'var(--gm-shadow-panel)',
              borderRadius: '16px',
              padding: '16px 22px',
              minWidth: '260px',
              maxWidth: '90vw',
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            {poiStatus.loading ? (
              <div
                className="spin"
                style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  border: '2.5px solid var(--gm-border)',
                  borderTopColor: 'var(--gm-blue)',
                  flexShrink: 0,
                }}
              />
            ) : (
              <span style={{ fontSize: '1.15rem', flexShrink: 0 }}>
                {poiStatus.count > 0 ? '📍' : '🔍'}
              </span>
            )}
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.88rem', textTransform: 'capitalize' }}>
                {poiStatus.loading
                  ? `Searching ${activeAmenitySearch.type}...`
                  : poiStatus.count > 0
                    ? `${poiStatus.count} ${activeAmenitySearch.type} found`
                    : `No ${activeAmenitySearch.type} found`}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--gm-text-secondary)', marginTop: '2px' }}>
                {poiStatus.loading
                  ? `Checking within ${poiStatus.radiusUsed} km (auto-expands if needed)`
                  : `Within ${poiStatus.radiusUsed} km${poiStatus.expanded ? ' · auto-expanded' : ''}`}
              </div>
            </div>
            {!poiStatus.loading && (
              <button
                type="button"
                onClick={() => setPoiStatus(null)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--gm-text-secondary)',
                  cursor: 'pointer',
                  display: 'flex',
                  padding: '4px',
                }}
                aria-label="Close status popup"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Google Maps Top-Right Quick Controls */}
      <div className="gm-top-actions">
        <button
          type="button"
          className="gm-icon-circle"
          onClick={() => handleSaveSettings({ ...settings, theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          title={settings.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle color theme"
        >
          {settings.theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
        <button
          type="button"
          className="gm-icon-pill"
          onClick={() => setIsSettingsOpen(true)}
          title="Settings & API Keys"
        >
          <SettingsIcon size={16} />
          <span className="gm-settings-label">Settings</span>
        </button>
      </div>

      {/* Floating Hamburger Button for collapsed Sidebar */}
      {!isSidebarOpen && (
        <button
          onClick={() => setIsSidebarOpen(true)}
          className="floating-menu-btn"
          title="Open Navigation Sidebar"
        >
          <Menu size={20} />
        </button>
      )}

      <Suspense fallback={null}>
        <Sidebar
          ref={sidebarRef}
          settings={settings}
          isSidebarOpen={isSidebarOpen}
          onCollapse={() => setIsSidebarOpen(false)}
          startLocation={startLocation}
          setStartLocation={setStartLocation}
          destination={destination}
          setDestination={setDestination}
          routeOptions={routeOptions}
          selectedRouteIndex={selectedRouteIndex}
          onRouteSelected={handleRouteSelected}
          isRoutesLoading={isRoutesLoading}
          isRouteSwitching={isRouteSwitching}
          searchHistory={searchHistory}
          onSelectHistory={handleSelectHistory}
          onRemoveHistory={handleRemoveHistory}
          onAmenitiesSearch={handleAmenitiesSearch}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onLogout={handleLogout}
          user={user}
          onUseCurrentLocation={() => {
            if (navMarkerPos) {
              setStartLocation({ name: 'My Current Location', coordinates: navMarkerPos });
            } else if (navigator.geolocation) {
              navigator.geolocation.getCurrentPosition((pos) => {
                const coords = [pos.coords.longitude, pos.coords.latitude];
                setNavMarkerPos(coords);
                setStartLocation({ name: 'My Current Location', coordinates: coords });
              });
            }
          }}
          onShareEta={() => setIsShareEtaOpen(true)}
          travelMode={travelMode}
          onTravelModeChange={setTravelMode}
          isSimulationMode={isSimulationMode}
          routingError={routingError}
          isRouteSimulationActive={isRouteSimulationActive}
          onStartSimulation={startRouteSimulation}
          onStopSimulation={stopRouteSimulation}
          activeTab={sidebarActiveTab}
          setActiveTab={setSidebarActiveTab}
        />
      </Suspense>

      {!activeMapProvider && !isSyncingSettings ? (
        <div style={styles.mapPlaceholderContainer}>
          <div className="glass-panel" style={styles.mapPlaceholderCard}>
            <div style={styles.placeholderIconWrapper}>
              <Map size={40} className="pulse" style={{ color: 'var(--primary)', filter: 'drop-shadow(0 0 8px var(--primary-glow))' }} />
            </div>
            <h3 style={styles.placeholderTitle}>Configure Map Provider</h3>
            <p style={styles.placeholderText}>
              Add your <strong>Mapbox</strong>, <strong>TomTom</strong>, or <strong>Google Maps</strong> API key in Settings to load the interactive map, routing, and nearby search.
            </p>
            <button
              className="glow-btn"
              onClick={() => setIsSettingsOpen(true)}
              style={styles.placeholderBtn}
            >
              ⚙️ Setup API Keys in Settings
            </button>
          </div>
        </div>
      ) : (
        <Suspense fallback={<div style={styles.loadingScreen}><div style={styles.spinner} className="spin" /></div>}>
          {activeMapProvider === 'google' ? (
            <GoogleMapView
            onProviderError={handleMapProviderError}
            mapLayer={mapLayer}
            onToggleMapLayer={handleToggleMapLayer}
            onMapPickLocation={handleMapPickLocation}
            settings={settings}
            startLocation={startLocation}
            destination={destination}
            routeOptions={routeOptions}
            selectedRouteIndex={selectedRouteIndex}
            onRouteSelected={handleRouteSelected}
            isRoutesLoading={isRoutesLoading}
            isRouteSwitching={isRouteSwitching}
            pois={pois}
            onPoiClick={handlePoiClick}
            onMapClick={() => {
              if (window.innerWidth <= 768) {
                setIsSidebarOpen(false);
              }
            }}
            navMarkerPos={navMarkerPos}
            onMapCenterChange={setMapCenter}
            activeAmenitySearch={activeAmenitySearch}
            onAmenitiesSearchFallback={handleAmenitiesSearchFallback}
            routingError={routingError}
            onMapReadyChange={setIsMapReady}
          />
        ) : (
          <MapView
          provider={activeMapProvider}
          onProviderError={handleMapProviderError}
          mapLayer={mapLayer}
          onToggleMapLayer={handleToggleMapLayer}
          onMapPickLocation={handleMapPickLocation}
          settings={settings}
          startLocation={startLocation}
          destination={destination}
          routeOptions={routeOptions}
          selectedRouteIndex={selectedRouteIndex}
          onRouteSelected={handleRouteSelected}
          isRoutesLoading={isRoutesLoading}
          isRouteSwitching={isRouteSwitching}
          weather={weather}
          setWeather={setWeather}
          timeOfDay={timeOfDay}
          setTimeOfDay={setTimeOfDay}
          pois={pois}
          onPoiClick={handlePoiClick}
          onMapClick={() => {
            if (window.innerWidth <= 768) {
              setIsSidebarOpen(false);
            }
          }}
          navMarkerPos={navMarkerPos}
          navMarkerBearing={navMarkerBearing}
          onMapCenterChange={setMapCenter}
          activeAmenitySearch={activeAmenitySearch}
          onPoisFound={setPois}
          onAmenitiesSearchFallback={handleAmenitiesSearchFallback}
          activeRoutingEngine={activeRoutingEngine}
          routingError={routingError}
          isRouteSimulationActive={isRouteSimulationActive}
          onMapReadyChange={setIsMapReady}
        />
        )}
        </Suspense>
      )}

      {pickedMapLocation && (
        <div
          style={{
            position: 'fixed',
            bottom: '22px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 9998,
            width: 'min(92vw, 390px)',
            background: 'var(--gm-surface)',
            border: '1px solid var(--gm-border)',
            borderRadius: '18px',
            boxShadow: 'var(--gm-shadow-panel)',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--gm-blue)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Dropped Pin
              </div>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--gm-text)', marginTop: '2px', wordBreak: 'break-word' }}>
                {pickedMapLocation.name}
              </div>
              {pickedMapLocation.loading && (
                <div style={{ fontSize: '0.72rem', color: 'var(--gm-text-secondary)', marginTop: '2px' }}>
                  Fetching address...
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPickedMapLocation(null)}
              style={{
                border: 'none',
                background: 'var(--gm-surface-alt)',
                color: 'var(--gm-text-secondary)',
                borderRadius: '999px',
                width: '26px',
                height: '26px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
              aria-label="Close dropped pin"
            >
              <X size={14} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={() => {
                setDestination({
                  name: pickedMapLocation.name,
                  coordinates: pickedMapLocation.coordinates,
                });
                setIsSidebarOpen(true);
                setSidebarActiveTab('nav');
                setPickedMapLocation(null);
              }}
              style={{
                flex: 1,
                height: '36px',
                borderRadius: '18px',
                border: 'none',
                background: 'var(--gm-blue)',
                color: '#fff',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Set as Destination
            </button>
            <button
              type="button"
              onClick={() => {
                setStartLocation({
                  name: pickedMapLocation.name,
                  coordinates: pickedMapLocation.coordinates,
                });
                setIsSidebarOpen(true);
                setSidebarActiveTab('nav');
                setPickedMapLocation(null);
              }}
              style={{
                height: '36px',
                padding: '0 14px',
                borderRadius: '18px',
                border: '1px solid var(--gm-border)',
                background: 'var(--gm-surface-alt)',
                color: 'var(--gm-text)',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Set as Start
            </button>
          </div>
        </div>
      )}

    </div>
  );
}

const styles = {
  mapPlaceholderContainer: {
    flex: 1,
    height: '100%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--bg-primary)',
    padding: '24px',
  },
  mapPlaceholderCard: {
    maxWidth: '460px',
    padding: '40px 32px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: '20px',
    borderRadius: '16px',
    border: '1px solid var(--border-color)',
    boxShadow: 'var(--shadow-lg)',
  },
  placeholderIconWrapper: {
    width: '80px',
    height: '80px',
    borderRadius: '50%',
    backgroundColor: 'var(--primary-glow)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: '8px',
  },
  placeholderTitle: {
    fontSize: '1.4rem',
    fontWeight: '800',
    color: 'var(--text-primary)',
    letterSpacing: '-0.01em',
  },
  placeholderText: {
    fontSize: '0.85rem',
    color: 'var(--text-secondary)',
    lineHeight: '1.6',
  },
  placeholderBtn: {
    marginTop: '8px',
    padding: '12px 28px',
    fontSize: '0.88rem',
    fontWeight: '700',
  },
  loadingScreen: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100vw',
    height: '100vh',
    backgroundColor: 'var(--bg-primary)',
    color: 'var(--text-primary)',
    fontFamily: 'var(--font-sans)',
  },
  spinner: {
    width: '40px',
    height: '40px',
    borderRadius: '50%',
    border: '3px solid rgba(255, 255, 255, 0.1)',
    borderTopColor: 'var(--primary)',
  },
  disclaimerBackdrop: {
    position: 'fixed',
    top: 0,
    left: 0,
    width: '100vw',
    height: '100vh',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    backdropFilter: 'blur(8px)',
    zIndex: 99999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
  },
  disclaimerCard: {
    maxWidth: '440px',
    padding: '32px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    gap: '16px',
    animation: 'fadeIn 0.3s ease',
  },
  disclaimerEmoji: {
    fontSize: '2.5rem',
  },
  disclaimerTitle: {
    fontSize: '1.25rem',
    fontWeight: '700',
    color: 'var(--text-primary)',
  },
  disclaimerText: {
    fontSize: '0.85rem',
    color: 'var(--text-secondary)',
    lineHeight: '1.5',
  },
  setupKeysList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    width: '100%',
    padding: '0 4px',
  },
  setupKeyRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '14px',
    padding: '12px 14px',
    borderRadius: '10px',
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.07)',
  },
  setupKeyIcon: {
    fontSize: '1.4rem',
    marginTop: '2px',
    flexShrink: 0,
  },
  setupKeyName: {
    fontSize: '0.87rem',
    fontWeight: '700',
    color: 'var(--text-primary)',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  setupKeyDesc: {
    fontSize: '0.75rem',
    color: 'var(--text-muted)',
    marginTop: '3px',
    lineHeight: '1.4',
  },
  setupKeyRequired: {
    fontSize: '0.65rem',
    fontWeight: '700',
    padding: '2px 7px',
    borderRadius: '20px',
    background: 'rgba(239,68,68,0.15)',
    color: '#f87171',
    border: '1px solid rgba(239,68,68,0.3)',
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
  },
  setupKeyOptional: {
    fontSize: '0.65rem',
    fontWeight: '700',
    padding: '2px 7px',
    borderRadius: '20px',
    background: 'rgba(99,102,241,0.15)',
    color: '#a5b4fc',
    border: '1px solid rgba(99,102,241,0.3)',
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
  },
  skipBtn: {
    padding: '10px 20px',
    borderRadius: '8px',
    border: '1px solid var(--border-color)',
    background: 'transparent',
    color: 'var(--text-muted)',
    fontSize: '0.85rem',
    fontWeight: '600',
    cursor: 'pointer',
    fontFamily: 'var(--font-sans)',
  },
};
