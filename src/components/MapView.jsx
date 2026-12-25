import { useEffect, useRef, useState } from 'react';
import { RotateCw, Box, X, Navigation, MapPin, LocateFixed, Layers } from 'lucide-react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';

function getMapStyle(provider, theme, tomtomKey, mapLayer = 'default') {
  if (provider === 'tomtom' && tomtomKey) {
    if (mapLayer === 'satellite') {
      return {
        version: 8,
        sources: {
          'tomtom-sat': {
            type: 'raster',
            tiles: [
              `https://api.tomtom.com/map/1/tile/sat/main/{z}/{x}/{y}.jpg?tileSize=512&key=${encodeURIComponent(tomtomKey)}`,
            ],
            tileSize: 512,
            attribution: '© TomTom',
          },
          'tomtom-traffic': {
            type: 'raster',
            tiles: [
              `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?tileSize=256&key=${encodeURIComponent(tomtomKey)}`,
            ],
            tileSize: 256,
          },
        },
        layers: [
          { id: 'tomtom-sat-layer', type: 'raster', source: 'tomtom-sat' },
          { id: 'tomtom-traffic-layer', type: 'raster', source: 'tomtom-traffic', paint: { 'raster-opacity': 0.72 } },
        ],
      };
    }
    const tomLayer = theme === 'light' ? 'main' : 'night';
    return {
      version: 8,
      sources: {
        'tomtom-base': {
          type: 'raster',
          tiles: [
            `https://api.tomtom.com/map/1/tile/basic/${tomLayer}/{z}/{x}/{y}.png?tileSize=512&key=${encodeURIComponent(tomtomKey)}`,
          ],
          tileSize: 512,
          attribution: '© TomTom',
        },
        'tomtom-traffic': {
          type: 'raster',
          tiles: [
            `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png?tileSize=256&key=${encodeURIComponent(tomtomKey)}`,
          ],
          tileSize: 256,
        },
      },
      layers: [
        { id: 'tomtom-base-layer', type: 'raster', source: 'tomtom-base' },
        { id: 'tomtom-traffic-layer', type: 'raster', source: 'tomtom-traffic', paint: { 'raster-opacity': 0.72 } },
      ],
    };
  }
  if (mapLayer === 'satellite') {
    return 'mapbox://styles/mapbox/satellite-streets-v12';
  }
  return theme === 'light' ? 'mapbox://styles/mapbox/streets-v12' : 'mapbox://styles/mapbox/dark-v11';
}

export default function MapView({
  provider = 'mapbox',
  onProviderError,
  mapLayer = 'default',
  onToggleMapLayer,
  onMapPickLocation,
  settings,
  startLocation,
  destination,
  routeOptions,
  selectedRouteIndex,
  onRouteSelected,
  pois,
  onPoiClick,
  onMapClick,
  navMarkerPos,
  navMarkerBearing,
  onMapCenterChange,
  activeAmenitySearch,
  onAmenitiesSearchFallback,
  routingError,
  isRoutesLoading,
  isRouteSwitching,
  isRouteSimulationActive,
  onMapReadyChange,
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const navMarkerRef = useRef(null);
  const lastAppliedStyleKeyRef = useRef(`${settings.theme}_${mapLayer}`);
  const [mapLoaded, setMapLoaded] = useState(false);
  const [mapboxError, setMapboxError] = useState(false);
  const [autoFollow, setAutoFollow] = useState(true);
  const [isNetworkOnline, setIsNetworkOnline] = useState(navigator.onLine);
  const [styleLoadedTrigger, setStyleLoadedTrigger] = useState(0);
  const [activePoiCard, setActivePoiCard] = useState(null); // { poi, x, y }

  useEffect(() => {
    const handleOnline = () => setIsNetworkOnline(true);
    const handleOffline = () => setIsNetworkOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Refs to track map boundary updates and avoid jumping zoom loops
  const lastRouteKeyRef = useRef('');
  const wasSimulationActiveRef = useRef(false);
  const navMarkerPosRef = useRef(navMarkerPos);
  const navMarkerBearingRef = useRef(navMarkerBearing);

  useEffect(() => {
    navMarkerPosRef.current = navMarkerPos;
    navMarkerBearingRef.current = navMarkerBearing;
  }, [navMarkerPos, navMarkerBearing]);

  const onMapClickRef = useRef(onMapClick);
  const onPoiClickRef = useRef(onPoiClick);
  const onRouteSelectedRef = useRef(onRouteSelected);
  const onMapCenterChangeRef = useRef(onMapCenterChange);
  const onAmenitiesSearchFallbackRef = useRef(onAmenitiesSearchFallback);
  const onMapPickLocationRef = useRef(onMapPickLocation);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
    onPoiClickRef.current = onPoiClick;
    onRouteSelectedRef.current = onRouteSelected;
    onMapCenterChangeRef.current = onMapCenterChange;
    onAmenitiesSearchFallbackRef.current = onAmenitiesSearchFallback;
    onMapPickLocationRef.current = onMapPickLocation;
  }, [onMapClick, onPoiClick, onRouteSelected, onMapCenterChange, onAmenitiesSearchFallback, onMapPickLocation]);

  // Initialize Mapbox GL JS map (supports Mapbox vector styles & TomTom raster+traffic styles)
  useEffect(() => {
    const hasRequiredKey = provider === 'tomtom' ? Boolean(settings.tomtomKey) : Boolean(settings.mapboxKey);
    if (!hasRequiredKey || !mapContainerRef.current) return;

    try {
      mapboxgl.accessToken = provider === 'mapbox' ? settings.mapboxKey : (settings.mapboxKey || 'tomtom-raster-mode');

      const style = getMapStyle(provider, settings.theme, settings.tomtomKey, mapLayer);

      const map = new mapboxgl.Map({
        container: mapContainerRef.current,
        style: style,
        center: navMarkerPos || [77.2090, 28.6139],
        zoom: navMarkerPos ? 15 : 11,
        pitch: 45, // default premium 3D tilt
        bearing: 0,
        antialias: true
      });

      mapRef.current = map;

      const markReady = () => {
        setMapLoaded(true);
        setMapboxError(false);
        if (onMapReadyChange) onMapReadyChange(true);
      };

      map.on('load', markReady);

      map.on('style.load', () => {
        markReady();
        setStyleLoadedTrigger(prev => prev + 1);
      });

      map.on('error', (err) => {
        const msg = String(err?.error?.message || '').toLowerCase();
        const status = err?.error?.status;
        if (status === 401 || status === 403 || msg.includes('access token') || msg.includes('unauthorized')) {
          setMapboxError(true);
          if (onProviderError) onProviderError(provider);
        }
      });

      map.on('click', (e) => {
        setActivePoiCard(null);
        if (onMapClickRef.current) onMapClickRef.current();
        if (e?.lngLat && onMapPickLocationRef.current) {
          onMapPickLocationRef.current([e.lngLat.lng, e.lngLat.lat]);
        }
      });

      map.on('dragstart', () => {
        setAutoFollow(false);
      });

      map.on('moveend', () => {
        const center = map.getCenter();
        if (center && onMapCenterChangeRef.current) {
          onMapCenterChangeRef.current([center.lng, center.lat]);
        }
      });

      return () => {
        map.remove();
        mapRef.current = null;
        setMapLoaded(false);
        if (onMapReadyChange) onMapReadyChange(false);
      };
    } catch (err) {
      console.error('Failed to instantiate map:', err);
      setTimeout(() => {
        setMapboxError(true);
        if (onProviderError) onProviderError(provider);
      }, 0);
    }
  }, [provider, settings.mapboxKey, settings.tomtomKey]);

  // Handle dynamic map style switching on theme or satellite layer changes
  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return;
    const styleKey = `${settings.theme}_${mapLayer}`;
    if (lastAppliedStyleKeyRef.current === styleKey) return;
    lastAppliedStyleKeyRef.current = styleKey;
    const style = getMapStyle(provider, settings.theme, settings.tomtomKey, mapLayer);
    mapRef.current.setStyle(style);
  }, [provider, settings.theme, settings.tomtomKey, mapLayer, mapLoaded]);

  // Draw routes, markers, and POIs on the Mapbox Map
  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return;
    const map = mapRef.current;
    if (!map.isStyleLoaded()) return;

    // Track if a new route needs one-time auto-zoom (only mark as fitted once geometry exists)
    const fitKey = `${startLocation?.coordinates?.join(',')}_${destination?.coordinates?.join(',')}_${selectedRouteIndex}`;
    const shouldFitBounds = fitKey !== lastRouteKeyRef.current;

    // Clear old markers
    markersRef.current.forEach(m => m.remove());
    markersRef.current = [];

    // Clear old route sources/layers
    if (map.getLayer('route-line')) map.removeLayer('route-line');
    if (map.getLayer('route-outline')) map.removeLayer('route-outline');
    if (map.getSource('route-source')) map.removeSource('route-source');

    // 1. Render Start Pin only when navigating from a custom/different origin (avoid duplicate dot at live GPS)
    const isUsingLiveGpsOrigin =
      navMarkerRef.current && startLocation?.name?.toLowerCase() === 'my current location';
    if (startLocation?.coordinates && destination?.coordinates && !isUsingLiveGpsOrigin) {
      const el = document.createElement('div');
      el.className = 'start-marker';
      el.style.width = '18px';
      el.style.height = '18px';
      el.style.borderRadius = '50%';
      el.style.backgroundColor = '#6366f1';
      el.style.border = '3px solid #ffffff';
      el.style.boxShadow = '0 0 10px rgba(99,102,241,0.6)';

      const m = new mapboxgl.Marker(el)
        .setLngLat(startLocation.coordinates)
        .addTo(map);
      markersRef.current.push(m);
    }

    // 2. Render Destination Pin (crisp Google Maps Red Teardrop SVG)
    if (destination?.coordinates) {
      const el = document.createElement('div');
      el.className = 'destination-marker';
      el.style.width = '30px';
      el.style.height = '38px';
      el.style.cursor = 'pointer';
      el.innerHTML = `<svg viewBox="0 0 24 32" width="30" height="38" style="filter:drop-shadow(0 3px 6px rgba(0,0,0,0.4))"><path d="M12 0C5.37 0 0 5.37 0 12c0 8.25 12 20 12 20s12-11.75 12-20C24 5.37 18.63 0 12 0z" fill="#ea4335"/><circle cx="12" cy="11.5" r="4.5" fill="#ffffff"/></svg>`;

      const m = new mapboxgl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat(destination.coordinates)
        .addTo(map);
      markersRef.current.push(m);
    }

    // 3. Render Amenities POIs with crisp Vector SVG Pins + Hover/Tap Info Card
    const POI_SVG = {
      fuel: {
        bg: '#1a73e8',
        label: 'Fuel Station',
        svg: '<path d="M3 22V4a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v18H3zm10-10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9.5l-2.5-2.5 1.4-1.4 3.5 3.5A2 2 0 0 1 23 10.5V19a3.5 3.5 0 0 1-7 0v-5h-3v-2zM5 6v5h6V6H5z" fill="#fff"/>',
      },
      restaurant: {
        bg: '#ea8600',
        label: 'Restaurant',
        svg: '<path d="M7 2v9a3 3 0 0 1-2 2.83V22H3v-8.17A3 3 0 0 1 1 11V2h2v7h1V2h2v7h1V2h2zm10 0v20h-2v-8h-3V7a5 5 0 0 1 5-5z" fill="#fff" transform="translate(2,0) scale(0.9)"/>',
      },
      cafe: {
        bg: '#795548',
        label: 'Coffee & Cafe',
        svg: '<path d="M18 8h1a4 4 0 0 1 0 8h-1v1a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V8h16zm0 6h1a2 2 0 0 0 0-4h-1v4zM6 2h2v3H6V2zm4 0h2v3h-2V2zm4 0h2v3h-2V2z" fill="#fff"/>',
      },
      hospital: {
        bg: '#d93025',
        label: 'Hospital & Clinic',
        svg: '<path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm-2 11h-3v3h-4v-3H7v-4h3V7h4v3h3v4z" fill="#fff"/>',
      },
      parking: {
        bg: '#1967d2',
        label: 'Parking',
        svg: '<path d="M6 3h7a5 5 0 0 1 0 10H9v8H6V3zm3 7h4a2 2 0 0 0 0-4H9v4z" fill="#fff"/>',
      },
      hotel: {
        bg: '#8430ce',
        label: 'Hotel & Stay',
        svg: '<path d="M7 13c1.66 0 3-1.34 3-3S8.66 7 7 7s-3 1.34-3 3 1.34 3 3 3zm12-6h-8v7H3V5H1v15h2v-3h18v3h2v-9c0-2.21-1.79-4-4-4z" fill="#fff"/>',
      },
    };
    POI_SVG.petrol = POI_SVG.fuel;

    if (pois && pois.length > 0) {
      pois.forEach(poi => {
        const meta = POI_SVG[poi.type] || {
          bg: '#d93025',
          label: 'Place',
          svg: '<circle cx="12" cy="12" r="5" fill="#fff"/>',
        };
        const el = document.createElement('div');
        el.className = 'poi-marker';
        el.style.width = '32px';
        el.style.height = '32px';
        el.style.cursor = 'pointer';

        const inner = document.createElement('div');
        inner.style.width = '100%';
        inner.style.height = '100%';
        inner.style.borderRadius = '50%';
        inner.style.backgroundColor = meta.bg;
        inner.style.border = '2.5px solid #ffffff';
        inner.style.boxShadow = '0 3px 10px rgba(0,0,0,0.38)';
        inner.style.display = 'flex';
        inner.style.alignItems = 'center';
        inner.style.justifyContent = 'center';
        inner.style.transition = 'transform 0.15s ease';
        inner.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">${meta.svg}</svg>`;
        el.appendChild(inner);

        el.addEventListener('mouseenter', () => {
          inner.style.transform = 'scale(1.16)';
        });

        el.addEventListener('mouseleave', () => {
          inner.style.transform = 'scale(1)';
        });

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const pt = map.project(poi.coordinates);
          setActivePoiCard({
            poi: { ...poi, categoryLabel: meta.label, color: meta.bg },
            x: pt.x,
            y: pt.y,
          });
        });

        const m = new mapboxgl.Marker(el)
          .setLngLat(poi.coordinates)
          .addTo(map);
        markersRef.current.push(m);
      });
    }

    // 4. Render Active Route
    if (routeOptions && routeOptions.length > 0) {
      const route = routeOptions[selectedRouteIndex];
      if (route && route.geometry && route.geometry.length >= 2) {
        const pathCoords = route.geometry; // Array of [lng, lat]

        // Assemble route features collection (for different traffic colors)
        const features = [];
        if (route.trafficSegments && route.trafficSegments.length > 0) {
          route.trafficSegments.forEach(seg => {
            features.push({
              type: 'Feature',
              properties: {
                trafficStatus: seg.trafficStatus || 'smooth'
              },
              geometry: {
                type: 'LineString',
                coordinates: seg.geometry
              }
            });
          });
        } else {
          features.push({
            type: 'Feature',
            properties: {
              trafficStatus: route.trafficStatus || 'smooth'
            },
            geometry: {
              type: 'LineString',
              coordinates: pathCoords
            }
          });
        }

        // Add GEOJSON route source
        map.addSource('route-source', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: features
          }
        });

        // 4a. White outline Layer
        map.addLayer({
          id: 'route-outline',
          type: 'line',
          source: 'route-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round'
          },
          paint: {
            'line-color': '#ffffff',
            'line-width': 12,
            'line-opacity': 0.6
          }
        });

        // 4b. Base route path + traffic congestion styling
        map.addLayer({
          id: 'route-line',
          type: 'line',
          source: 'route-source',
          layout: {
            'line-join': 'round',
            'line-cap': 'round'
          },
          paint: {
            'line-color': [
              'match',
              ['get', 'trafficStatus'],
              'moderate', '#f59e0b',
              'heavy', '#ef4444',
              'blocked', '#7f1d1d',
              '#3b82f6' // smooth / default
            ],
            'line-width': 7
          }
        });

        // Allow selection/click on route line (cleaned up on re-run)
        const handleRouteLineClick = () => {
          if (onRouteSelectedRef.current) {
            onRouteSelectedRef.current(selectedRouteIndex);
          }
        };
        map.on('click', 'route-line', handleRouteLineClick);

        // One-time Google Maps style auto-zoom when a route is set/selected; user is free to pan/zoom afterwards
        if (shouldFitBounds && pathCoords.length > 0) {
          lastRouteKeyRef.current = fitKey;
          setAutoFollow(false);
          const bounds = new mapboxgl.LngLatBounds();
          pathCoords.forEach(pt => bounds.extend(pt));
          if (startLocation?.coordinates) bounds.extend(startLocation.coordinates);
          if (destination?.coordinates) bounds.extend(destination.coordinates);

          map.fitBounds(bounds, {
            padding: {
              top: 90,
              bottom: 70,
              left: window.innerWidth > 768 ? 430 : 40,
              right: 50,
            },
            duration: 1000,
          });
        }
      }
    }
  }, [startLocation, destination, routeOptions, selectedRouteIndex, mapLoaded, pois, styleLoadedTrigger]);

  // Handle GPS location dot rendering and movement
  useEffect(() => {
    if (!mapLoaded || !mapRef.current) return;
    const map = mapRef.current;

    if (!navMarkerPos) {
      if (navMarkerRef.current) {
        navMarkerRef.current.remove();
        navMarkerRef.current = null;
      }
      return;
    }

    const hasBearing = navMarkerBearing !== undefined && navMarkerBearing !== null;

    if (!navMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'nav-marker';
      el.style.width = '22px';
      el.style.height = '22px';
      el.style.borderRadius = '50%';
      el.style.backgroundColor = '#3b82f6';
      el.style.border = '3px solid #ffffff';
      el.style.boxShadow = '0 0 14px rgba(59,130,246,0.9)';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';

      const arrow = document.createElement('div');
      arrow.className = 'nav-arrow';
      arrow.style.width = '0';
      arrow.style.height = '0';
      arrow.style.borderLeft = '5px solid transparent';
      arrow.style.borderRight = '5px solid transparent';
      arrow.style.borderBottom = '9px solid #ffffff';
      arrow.style.transition = 'transform 0.15s ease';
      arrow.style.display = hasBearing ? 'block' : 'none';
      if (hasBearing) {
        arrow.style.transform = `rotate(${navMarkerBearing}deg)`;
      }
      el.appendChild(arrow);

      navMarkerRef.current = new mapboxgl.Marker(el)
        .setLngLat(navMarkerPos)
        .addTo(map);

      map.flyTo({ center: navMarkerPos, zoom: 15, duration: 900 });
      setTimeout(() => {
        setAutoFollow(true);
      }, 0);
      return;
    } else {
      navMarkerRef.current.setLngLat(navMarkerPos);
      const arrow = navMarkerRef.current.getElement().querySelector('.nav-arrow');
      if (arrow) {
        if (hasBearing) {
          arrow.style.display = 'block';
          arrow.style.transform = `rotate(${navMarkerBearing}deg)`;
        } else {
          arrow.style.display = 'none';
        }
      }
    }

    if (autoFollow) {
      map.easeTo({
        center: navMarkerPos,
        duration: 500,
        ...(hasBearing ? { bearing: navMarkerBearing, pitch: 45 } : {}),
      });
    }
  }, [navMarkerPos, navMarkerBearing, mapLoaded, autoFollow]);

  // Adjust map viewport during simulation mode switches
  useEffect(() => {
    if (isRouteSimulationActive) {
      setTimeout(() => {
        setAutoFollow(true);
      }, 0);
      const pos = navMarkerPosRef.current;
      const bearing = navMarkerBearingRef.current;
      if (mapRef.current && pos) {
        mapRef.current.easeTo({
          center: pos,
          zoom: 16,
          pitch: 45,
          bearing: bearing !== null ? bearing : 0
        });
      }
    } else if (wasSimulationActiveRef.current) {
      if (mapRef.current) {
        mapRef.current.easeTo({ pitch: 0, bearing: 0 });
      }
    }
    wasSimulationActiveRef.current = isRouteSimulationActive;
  }, [isRouteSimulationActive]);

  // Trigger smart amenities search around current map center or user GPS
  useEffect(() => {
    if (!activeAmenitySearch || !mapLoaded || !mapRef.current) return;

    const { type, radiusKm } = activeAmenitySearch;
    const center = mapRef.current.getCenter();
    if (center && onAmenitiesSearchFallbackRef.current) {
      onAmenitiesSearchFallbackRef.current(type, [center.lng, center.lat], radiusKm);
    }
  }, [activeAmenitySearch, mapLoaded]);

  return (
    <div style={styles.container}>
      {/* Route Calculation/Switching Map Overlay */}
      {(isRoutesLoading || isRouteSwitching) && (
        <div style={styles.mapLoaderOverlay}>
          <div style={styles.mapLoaderCard}>
            <div className="route-switch-spinner" />
            <span style={{ fontSize: '0.85rem', fontWeight: '600', color: 'var(--text-primary)' }}>
              {isRoutesLoading ? 'Calculating optimal paths...' : 'Recalculating traffic telemetry...'}
            </span>
          </div>
        </div>
      )}

      {mapboxError ? (
        <div style={styles.errorBanner}>
          <h3>Mapbox GL JS Loading Error</h3>
          <span>Please make sure your Mapbox Access Token is configured correctly, or check your internet connection.</span>
        </div>
      ) : (
        <div ref={mapContainerRef} style={styles.mapContainer} />
      )}

      {/* Google Maps-style POI Click Info Card */}
      {activePoiCard?.poi && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            ...(window.innerWidth > 768
              ? {
                left: `${Math.min(window.innerWidth - 300, Math.max(16, activePoiCard.x - 135))}px`,
                top: `${Math.max(76, activePoiCard.y - 165)}px`,
                width: '270px',
              }
              : {
                left: '16px',
                right: '16px',
                bottom: 'calc(20px + env(safe-area-inset-bottom))',
              }),
            zIndex: 1100,
            background: 'var(--gm-surface)',
            color: 'var(--gm-text)',
            border: '1px solid var(--gm-border)',
            borderRadius: '16px',
            boxShadow: 'var(--gm-shadow-panel)',
            padding: '14px',
            animation: 'fadeIn 0.15s ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: activePoiCard.poi.color || 'var(--gm-blue)',
                  display: 'inline-block',
                }}
              />
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--gm-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {activePoiCard.poi.categoryLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActivePoiCard(null)}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--gm-text-secondary)',
                cursor: 'pointer',
                padding: '2px',
                display: 'flex',
              }}
              aria-label="Close place details"
            >
              <X size={15} />
            </button>
          </div>

          <div style={{ fontWeight: 700, fontSize: '0.94rem', marginTop: '4px', lineHeight: 1.25 }}>
            {activePoiCard.poi.name}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: '6px', fontSize: '0.76rem', color: 'var(--gm-text-secondary)' }}>
            <MapPin size={13} style={{ color: activePoiCard.poi.color || 'var(--gm-blue)', flexShrink: 0 }} />
            <span>
              {activePoiCard.poi.distanceLabel ? `${activePoiCard.poi.distanceLabel} away` : 'Nearby'}
              {activePoiCard.poi.address ? ` · ${activePoiCard.poi.address}` : ''}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (onPoiClickRef.current) onPoiClickRef.current(activePoiCard.poi);
              setActivePoiCard(null);
            }}
            style={{
              marginTop: '10px',
              width: '100%',
              height: '34px',
              borderRadius: '17px',
              border: 'none',
              background: 'var(--gm-blue)',
              color: '#fff',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
            }}
          >
            <Navigation size={13} style={{ transform: 'rotate(45deg)' }} />
            <span>Directions</span>
          </button>
        </div>
      )}

      {/* Map Perspective & Navigation Controls Stack */}
      <div className="map-controls-stack">
        {onToggleMapLayer && (
          <button
            type="button"
            onClick={onToggleMapLayer}
            className="glass-panel map-control-btn"
            title={mapLayer === 'satellite' ? 'Switch to Default Map' : 'Switch to Satellite View'}
            style={mapLayer === 'satellite' ? { borderColor: 'var(--gm-blue)', color: 'var(--gm-blue)' } : undefined}
          >
            <Layers size={14} /> <span className="control-btn-text">{mapLayer === 'satellite' ? 'Map view' : 'Satellite'}</span>
          </button>
        )}

        {navMarkerPos && (
          <button
            onClick={() => {
              setAutoFollow(true);
              if (mapRef.current && navMarkerPos) {
                mapRef.current.easeTo({ center: navMarkerPos, zoom: 16 });
              }
            }}
            className="glass-panel map-control-btn recenter-btn-responsive"
            title="Recenter Map"
          >
            <LocateFixed size={14} /> <span className="control-btn-text">Recenter</span>
          </button>
        )}

        <button
          onClick={() => {
            if (mapRef.current) {
              const currentBearing = mapRef.current.getBearing() || 0;
              mapRef.current.easeTo({ bearing: (currentBearing + 45) % 360 });
            }
          }}
          className="glass-panel map-control-btn"
          title="Rotate Map 45°"
        >
          <RotateCw size={14} /> <span className="control-btn-text">Rotate</span>
        </button>

        <button
          onClick={() => {
            if (mapRef.current) {
              const currentPitch = mapRef.current.getPitch() || 0;
              mapRef.current.easeTo({ pitch: currentPitch === 0 ? 45 : 0 });
            }
          }}
          className="glass-panel map-control-btn"
          title="Toggle 2D/3D Perspective"
        >
          <Box size={14} /> <span className="control-btn-text">3D view</span>
        </button>
      </div>

      {/* Floating Offline / Routing Notice Indicator */}
      {destination && (!isNetworkOnline || routingError) && (
        <div
          className="routing-status-responsive"
          style={styles.routingStatusBanner}
        >
          <div style={styles.statusRow}>
            {!isNetworkOnline ? (
              <>
                <span className="status-dot offline" />
                <span style={{ fontWeight: '700', fontSize: '0.75rem', color: 'var(--gm-red)' }}>Offline</span>
              </>
            ) : (
              <span style={{ fontWeight: '700', fontSize: '0.75rem', color: 'var(--gm-amber)' }}>⚠️ Route Notice</span>
            )}
          </div>
          <div style={styles.statusErrorText} title={routingError || 'Network offline'}>
            {routingError || 'Network offline'}
          </div>
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    position: 'relative',
    flex: 1,
    height: '100%',
    width: '100%',
    overflow: 'hidden',
  },
  mapContainer: {
    width: '100%',
    height: '100%',
  },
  errorBanner: {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'var(--bg-secondary)',
    color: 'var(--text-primary)',
    padding: '24px',
    textAlign: 'center',
  },
  weatherWidget: {
    position: 'absolute',
    bottom: '20px',
    left: '20px',
    padding: '16px 20px',
    zIndex: 100,
    width: '280px',
  },
  widgetHeader: {
    display: 'block',
    fontSize: '0.9rem',
    fontWeight: '700',
    color: 'var(--text-primary)',
    marginBottom: '12px',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  widgetGroup: {
    marginBottom: '12px',
  },
  widgetLabel: {
    display: 'block',
    fontSize: '0.75rem',
    fontWeight: '600',
    color: 'var(--text-secondary)',
    marginBottom: '6px',
  },
  btnRow: {
    display: 'flex',
    gap: '6px',
    flexWrap: 'wrap',
  },
  widgetBtn: {
    padding: '6px 10px',
    borderRadius: '6px',
    fontSize: '0.75rem',
    fontWeight: '600',
    border: '1px solid',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    transition: 'var(--transition-smooth)',
  },
  controlsStack: {
    position: 'absolute',
    bottom: '28px',
    right: '16px',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    zIndex: 90,
  },
  routingStatusBanner: {
    position: 'absolute',
    bottom: '24px',
    left: '50%',
    transform: 'translateX(-50%)',
    padding: '6px 14px',
    borderRadius: '20px',
    zIndex: 90,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '2px',
    maxWidth: '90%',
    width: 'auto',
    textAlign: 'center',
    transition: 'all 0.3s ease',
  },
  statusRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.8rem',
  },
  statusErrorText: {
    fontSize: '0.65rem',
    color: '#ef4444',
    marginTop: '2px',
    fontWeight: '600',
  },
  mapLoaderOverlay: {
    position: 'absolute',
    inset: 0,
    background: 'rgba(15, 23, 42, 0.35)',
    backdropFilter: 'blur(3px)',
    zIndex: 9999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'var(--transition-smooth)',
  },
  mapLoaderCard: {
    padding: '20px 24px',
    borderRadius: '16px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '12px',
    boxShadow: 'var(--shadow-lg)',
    backgroundColor: 'var(--bg-glass)',
    border: '1px solid var(--border-color)',
    maxWidth: '280px',
    textAlign: 'center',
  },
  closeWidgetBtn: {
    position: 'absolute',
    top: '12px',
    right: '12px',
    background: 'none',
    border: 'none',
    color: 'var(--text-secondary)',
    cursor: 'pointer',
    padding: '4px',
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'var(--transition-smooth)',
  },
  weatherTriggerBtn: {
    position: 'absolute',
    bottom: '24px',
    left: '20px',
    padding: '10px 16px',
    borderRadius: '20px',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    zIndex: 90,
    cursor: 'pointer',
    boxShadow: 'var(--gm-shadow-pill)',
    border: '1px solid var(--gm-border)',
    background: 'var(--gm-surface)',
    color: 'var(--gm-text)',
    fontWeight: 600,
    fontSize: '0.82rem',
    transition: 'var(--transition-smooth)',
  },
};
