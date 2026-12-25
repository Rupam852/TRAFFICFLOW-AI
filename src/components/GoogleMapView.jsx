import { useEffect, useRef, useState } from 'react';
import { LocateFixed, RotateCw, Box, X, Navigation, MapPin, Layers } from 'lucide-react';
import { loadGoogleMapsApi, onGoogleAuthFailure } from '../utils/googleMaps';

const DARK_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#1b212d' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1b212d' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a94a6' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2b3445' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#39465e' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f172a' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1b2b27' }] },
];

export default function GoogleMapView({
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
  onMapCenterChange,
  activeAmenitySearch,
  onAmenitiesSearchFallback,
  routingError,
  isRoutesLoading,
  isRouteSwitching,
  onMapReadyChange,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const mapsApiRef = useRef(null);
  const overlaysRef = useRef([]);
  const navMarkerRef = useRef(null);
  const lastFittedKeyRef = useRef('');

  const [mapReady, setMapReady] = useState(false);
  const [sdkError, setSdkError] = useState('');
  const [autoFollow, setAutoFollow] = useState(true);
  const [activePoiCard, setActivePoiCard] = useState(null);
  const onMapPickLocationRef = useRef(onMapPickLocation);
  useEffect(() => {
    onMapPickLocationRef.current = onMapPickLocation;
  }, [onMapPickLocation]);

  // Initialize Google Maps JS SDK
  useEffect(() => {
    let cancelled = false;
    const unsubAuth = onGoogleAuthFailure((err) => {
      if (cancelled) return;
      setSdkError(err?.message || 'Google Maps authentication failed.');
      setMapReady(false);
      if (onMapReadyChange) onMapReadyChange(false);
      if (onProviderError) onProviderError('google');
    });

    loadGoogleMapsApi(settings.googleMapsKey)
      .then((maps) => {
        if (cancelled || !containerRef.current) return;
        mapsApiRef.current = maps;

        const center = navMarkerPos
          ? { lat: navMarkerPos[1], lng: navMarkerPos[0] }
          : { lat: 28.6139, lng: 77.2090 };

        const map = new maps.Map(containerRef.current, {
          center,
          zoom: navMarkerPos ? 15 : 11,
          disableDefaultUI: true,
          clickableIcons: true,
          mapTypeId: mapLayer === 'satellite' ? 'hybrid' : 'roadmap',
          styles: mapLayer === 'satellite' ? null : (settings.theme === 'dark' ? DARK_MAP_STYLES : null),
        });

        const trafficLayer = new maps.TrafficLayer();
        trafficLayer.setMap(map);

        map.addListener('click', (e) => {
          setActivePoiCard(null);
          if (onMapClick) onMapClick();
          if (e?.latLng && onMapPickLocationRef.current) {
            onMapPickLocationRef.current([e.latLng.lng(), e.latLng.lat()]);
          }
        });

        map.addListener('dragstart', () => setAutoFollow(false));
        map.addListener('idle', () => {
          const c = map.getCenter();
          if (c && onMapCenterChange) onMapCenterChange([c.lng(), c.lat()]);
        });

        mapRef.current = map;
        setSdkError('');
        setMapReady(true);
        if (onMapReadyChange) onMapReadyChange(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setSdkError(err?.message || 'Unable to load Google Maps API.');
        setMapReady(false);
        if (onMapReadyChange) onMapReadyChange(false);
        if (onProviderError) onProviderError('google');
      });

    return () => {
      cancelled = true;
      unsubAuth();
      overlaysRef.current.forEach((o) => o.setMap(null));
      overlaysRef.current = [];
      if (navMarkerRef.current) {
        navMarkerRef.current.setMap(null);
        navMarkerRef.current = null;
      }
      mapRef.current = null;
      setMapReady(false);
      if (onMapReadyChange) onMapReadyChange(false);
    };
  }, [settings.googleMapsKey]);

  // Sync Dark / Light theme and Satellite / Map layer
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    mapRef.current.setOptions({
      mapTypeId: mapLayer === 'satellite' ? 'hybrid' : 'roadmap',
      styles: mapLayer === 'satellite' ? null : (settings.theme === 'dark' ? DARK_MAP_STYLES : null),
    });
  }, [settings.theme, mapLayer, mapReady]);

  // Trigger nearby POI search when a category chip or radius changes
  const onAmenitiesSearchFallbackRef = useRef(onAmenitiesSearchFallback);
  useEffect(() => {
    onAmenitiesSearchFallbackRef.current = onAmenitiesSearchFallback;
  }, [onAmenitiesSearchFallback]);

  useEffect(() => {
    if (!activeAmenitySearch?.type || !mapReady || !mapRef.current) return;
    const { type, radiusKm } = activeAmenitySearch;
    const c = mapRef.current.getCenter();
    if (c && onAmenitiesSearchFallbackRef.current) {
      onAmenitiesSearchFallbackRef.current(type, [c.lng(), c.lat()], radiusKm);
    }
  }, [activeAmenitySearch, mapReady]);

  // Draw GPS marker
  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps || !navMarkerPos) return;

    const pos = { lat: navMarkerPos[1], lng: navMarkerPos[0] };
    if (!navMarkerRef.current) {
      navMarkerRef.current = new maps.Marker({
        position: pos,
        map,
        title: 'Your Location',
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#1a73e8',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        },
        zIndex: 999,
      });
    } else {
      navMarkerRef.current.setPosition(pos);
    }

    if (autoFollow && !destination) {
      map.panTo(pos);
      if ((map.getZoom() || 11) < 14) map.setZoom(15);
    }
  }, [mapReady, navMarkerPos, autoFollow, destination]);

  // Draw routes, start/destination markers, and POIs
  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (!mapReady || !map || !maps) return;

    overlaysRef.current.forEach((o) => o.setMap(null));
    overlaysRef.current = [];

    const isUsingLiveGpsOrigin =
      Boolean(navMarkerPos) && startLocation?.name?.toLowerCase() === 'my current location';
    if (startLocation?.coordinates && destination?.coordinates && !isUsingLiveGpsOrigin) {
      const m = new maps.Marker({
        position: { lat: startLocation.coordinates[1], lng: startLocation.coordinates[0] },
        map,
        title: startLocation.name || 'Start',
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 7,
          fillColor: '#10b981',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2.5,
        },
      });
      overlaysRef.current.push(m);
    }

    if (destination?.coordinates) {
      const m = new maps.Marker({
        position: { lat: destination.coordinates[1], lng: destination.coordinates[0] },
        map,
        title: destination.name || 'Destination',
      });
      overlaysRef.current.push(m);
    }

    if (Array.isArray(routeOptions) && routeOptions.length > 0) {
      routeOptions.forEach((route, idx) => {
        const coords = Array.isArray(route?.geometry) ? route.geometry : (route?.geometry?.coordinates || []);
        if (coords.length < 2) return;
        const isSelected = idx === selectedRouteIndex;
        const poly = new maps.Polyline({
          path: coords.map((c) => ({ lat: c[1], lng: c[0] })),
          geodesic: true,
          strokeColor: isSelected ? '#1a73e8' : '#94a3b8',
          strokeOpacity: isSelected ? 0.95 : 0.65,
          strokeWeight: isSelected ? 6 : 4,
          zIndex: isSelected ? 20 : 10,
          map,
        });
        poly.addListener('click', () => {
          if (onRouteSelected) onRouteSelected(idx);
        });
        overlaysRef.current.push(poly);
      });

      const fitKey = `${startLocation?.coordinates?.join(',')}_${destination?.coordinates?.join(',')}_${selectedRouteIndex}`;
      const selectedRoute = routeOptions[selectedRouteIndex] || routeOptions[0];
      const path = Array.isArray(selectedRoute?.geometry) ? selectedRoute.geometry : (selectedRoute?.geometry?.coordinates || []);
      if (fitKey !== lastFittedKeyRef.current && path.length > 1) {
        lastFittedKeyRef.current = fitKey;
        const bounds = new maps.LatLngBounds();
        path.forEach((c) => bounds.extend({ lat: c[1], lng: c[0] }));
        map.fitBounds(bounds, { top: 80, right: 60, bottom: 80, left: window.innerWidth > 768 ? 420 : 40 });
      }
    }

    if (Array.isArray(pois) && pois.length > 0) {
      pois.forEach((poi) => {
        if (!Array.isArray(poi.coordinates)) return;
        const m = new maps.Marker({
          position: { lat: poi.coordinates[1], lng: poi.coordinates[0] },
          map,
          title: poi.name,
          zIndex: 100,
          icon: {
            path: maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#ea4335',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
          },
        });
        m.addListener('click', (e) => {
          const domEv = e?.domEvent;
          setActivePoiCard({
            poi,
            x: domEv?.clientX || window.innerWidth / 2,
            y: domEv?.clientY || window.innerHeight / 2,
          });
        });
        overlaysRef.current.push(m);
      });

      if (!Array.isArray(routeOptions) || routeOptions.length === 0) {
        const poiBounds = new maps.LatLngBounds();
        if (navMarkerPos) poiBounds.extend({ lat: navMarkerPos[1], lng: navMarkerPos[0] });
        pois.slice(0, 8).forEach((p) => {
          if (Array.isArray(p.coordinates)) {
            poiBounds.extend({ lat: p.coordinates[1], lng: p.coordinates[0] });
          }
        });
        map.fitBounds(poiBounds, { top: 88, right: 60, bottom: 60, left: window.innerWidth > 768 ? 420 : 40 });
      }
    }
  }, [mapReady, startLocation, destination, routeOptions, selectedRouteIndex, pois, onRouteSelected]);

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      {(isRoutesLoading || isRouteSwitching) && (
        <div style={styles.loaderOverlay}>
          <div style={styles.loaderCard}>
            <div className="route-switch-spinner" />
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              {isRoutesLoading ? 'Calculating Google routes...' : 'Updating route...'}
            </span>
          </div>
        </div>
      )}

      {sdkError ? (
        <div style={styles.errorBanner}>
          <h3>Google Maps Error</h3>
          <span>{sdkError}</span>
        </div>
      ) : (
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      )}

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
                  left: '14px',
                  right: '14px',
                  bottom: '84px',
                }),
            zIndex: 9999,
            background: 'var(--gm-surface)',
            border: '1px solid var(--gm-border)',
            borderRadius: '16px',
            boxShadow: 'var(--gm-shadow-panel)',
            padding: '12px 14px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--gm-text)' }}>
                {activePoiCard.poi.name}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--gm-text-secondary)', marginTop: '2px' }}>
                {activePoiCard.poi.distanceLabel} {activePoiCard.poi.address ? `· ${activePoiCard.poi.address}` : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActivePoiCard(null)}
              style={styles.closeBtn}
              aria-label="Close place details"
            >
              <X size={14} />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              const p = activePoiCard.poi;
              setActivePoiCard(null);
              if (onPoiClick) onPoiClick(p);
            }}
            style={styles.dirBtn}
          >
            <Navigation size={13} />
            <span>Directions</span>
          </button>
        </div>
      )}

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
            type="button"
            onClick={() => {
              setAutoFollow(true);
              if (mapRef.current && navMarkerPos) {
                mapRef.current.panTo({ lat: navMarkerPos[1], lng: navMarkerPos[0] });
                mapRef.current.setZoom(16);
              }
            }}
            className="glass-panel map-control-btn recenter-btn-responsive"
            title="Recenter Map"
          >
            <LocateFixed size={14} /> <span className="control-btn-text">Recenter</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            if (mapRef.current) {
              const b = mapRef.current.getHeading() || 0;
              mapRef.current.setHeading((b + 45) % 360);
            }
          }}
          className="glass-panel map-control-btn"
          title="Rotate Map 45°"
        >
          <RotateCw size={14} /> <span className="control-btn-text">Rotate</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (mapRef.current) {
              const t = mapRef.current.getTilt() || 0;
              mapRef.current.setTilt(t === 0 ? 45 : 0);
            }
          }}
          className="glass-panel map-control-btn"
          title="Toggle 2D/3D Perspective"
        >
          <Box size={14} /> <span className="control-btn-text">3D view</span>
        </button>
      </div>

      {destination && routingError && (
        <div className="routing-status-responsive" style={styles.statusBanner}>
          <MapPin size={14} style={{ color: 'var(--gm-blue)' }} />
          <span>{routingError}</span>
        </div>
      )}
    </div>
  );
}

const styles = {
  loaderOverlay: {
    position: 'absolute',
    inset: 0,
    zIndex: 40,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  loaderCard: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '10px 16px',
    borderRadius: '999px',
    background: 'var(--gm-surface)',
    border: '1px solid var(--gm-border)',
    boxShadow: 'var(--gm-shadow-pill)',
  },
  errorBanner: {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
    padding: '24px',
    textAlign: 'center',
    background: 'var(--bg-primary)',
    color: 'var(--gm-text)',
  },
  closeBtn: {
    border: 'none',
    background: 'var(--gm-surface-alt)',
    color: 'var(--gm-text-secondary)',
    borderRadius: '999px',
    width: '24px',
    height: '24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    flexShrink: 0,
  },
  dirBtn: {
    marginTop: '10px',
    width: '100%',
    padding: '8px 12px',
    borderRadius: '999px',
    border: 'none',
    background: 'var(--gm-blue)',
    color: '#fff',
    fontSize: '0.78rem',
    fontWeight: 600,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    cursor: 'pointer',
  },
  statusBanner: {
    position: 'absolute',
    bottom: '20px',
    left: '50%',
    transform: 'translateX(-50%)',
    padding: '8px 14px',
    borderRadius: '999px',
    fontSize: '0.78rem',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    zIndex: 80,
  },
};
