let loadPromise = null;
let loadedKey = '';
const authFailureListeners = new Set();

export function onGoogleAuthFailure(cb) {
  authFailureListeners.add(cb);
  return () => authFailureListeners.delete(cb);
}

const CATEGORY_TO_GOOGLE_TYPE = {
  fuel: 'gas_station',
  gas_station: 'gas_station',
  restaurant: 'restaurant',
  cafe: 'cafe',
  hospital: 'hospital',
  parking: 'parking',
  hotel: 'lodging',
};

/**
 * Dynamically loads Google Maps JavaScript API (with places & geometry libraries).
 * Reuses existing instance when the same apiKey is already loaded.
 */
export function loadGoogleMapsApi(apiKey) {
  const trimmed = (apiKey || '').trim();
  if (!trimmed) return Promise.reject(new Error('Google Maps API key is empty'));

  if (window.google?.maps?.places && loadedKey === trimmed) {
    return Promise.resolve(window.google.maps);
  }

  if (loadPromise && loadedKey === trimmed) {
    return loadPromise;
  }

  loadedKey = trimmed;
  loadPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById('tf-google-maps-sdk');
    if (existing) existing.remove();

    window.gm_authFailure = () => {
      const err = new Error('Google Maps authentication failed. Check your API key and Billing in Google Cloud Console.');
      authFailureListeners.forEach((cb) => {
        try { cb(err); } catch { /* ignore */ }
      });
      reject(err);
    };

    const script = document.createElement('script');
    script.id = 'tf-google-maps-sdk';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(trimmed)}&libraries=places,geometry&v=weekly`;
    script.onload = () => {
      if (window.google?.maps) {
        resolve(window.google.maps);
      } else {
        reject(new Error('Google Maps SDK loaded without google.maps namespace'));
      }
    };
    script.onerror = () => {
      loadPromise = null;
      reject(new Error('Failed to load Google Maps JavaScript API'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
}

function getOffscreenPlacesService(maps) {
  let node = document.getElementById('tf-google-places-host');
  if (!node) {
    node = document.createElement('div');
    node.id = 'tf-google-places-host';
    node.style.display = 'none';
    document.body.appendChild(node);
  }
  return new maps.places.PlacesService(node);
}

/**
 * Fetches alternative routes via Google DirectionsService and normalizes to GeoJSON [lng, lat].
 */
export async function fetchGoogleDirections({ apiKey, startLngLat, endLngLat, travelMode = 'car' }) {
  const maps = await loadGoogleMapsApi(apiKey);
  const service = new maps.DirectionsService();

  const modeMap = {
    car: maps.TravelMode.DRIVING,
    motorbike: maps.TravelMode.TWO_WHEELER || maps.TravelMode.DRIVING,
    bicycle: maps.TravelMode.BICYCLING,
    walk: maps.TravelMode.WALKING,
  };

  return new Promise((resolve, reject) => {
    const req = {
      origin: { lat: startLngLat[1], lng: startLngLat[0] },
      destination: { lat: endLngLat[1], lng: endLngLat[0] },
      travelMode: modeMap[travelMode] || maps.TravelMode.DRIVING,
      provideRouteAlternatives: true,
    };

    if (req.travelMode === maps.TravelMode.DRIVING) {
      req.drivingOptions = { departureTime: new Date() };
    }

    service.route(req, (result, status) => {
      if (status !== maps.DirectionsStatus.OK || !result?.routes?.length) {
        reject(new Error(`Google Directions returned status: ${status}`));
        return;
      }

      const normalized = result.routes.map((route, idx) => {
        const leg = route.legs?.[0];
        const detailedCoords = (leg?.steps || []).flatMap((st) =>
          (st.path || []).map((p) => [p.lng(), p.lat()])
        );
        const coords = detailedCoords.length >= 2
          ? detailedCoords
          : (route.overview_path || []).map((p) => [p.lng(), p.lat()]);
        const distKm = (leg?.distance?.value || 0) / 1000;
        const durSec = leg?.duration_in_traffic?.value || leg?.duration?.value || 0;
        const durMin = Math.max(1, Math.round(durSec / 60));

        const steps = (leg?.steps || []).map((st) => {
          const text = (st.instructions || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
          const stepDistKm = (st.distance?.value || 0) / 1000;
          const maneuver = (st.maneuver || '').toLowerCase();
          let type = 'straight';
          if (maneuver.includes('left')) type = 'left';
          else if (maneuver.includes('right')) type = 'right';
          return {
            instruction: text || 'Continue',
            distanceKm: stepDistKm,
            distanceLabel: stepDistKm >= 1 ? `${stepDistKm.toFixed(1)} km` : `${Math.round(stepDistKm * 1000)} m`,
            type,
          };
        });

        return {
          id: `gmaps-${idx}`,
          name: idx === 0 ? 'Google Recommended Route' : `Google Alternative ${idx}`,
          summary: route.summary || 'Google Maps Route',
          geometry: coords,
          distanceKm: distKm,
          durationMinutes: durMin,
          steps,
          isGoogle: true,
        };
      });

      resolve(normalized);
    });
  });
}

function haversineKmLocal(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Searches nearby places using Google PlacesService.nearbySearch.
 */
export async function searchGoogleNearbyPlaces({ apiKey, type, centerLngLat, radiusKm = 5 }) {
  const maps = await loadGoogleMapsApi(apiKey);
  const service = getOffscreenPlacesService(maps);
  const googleType = CATEGORY_TO_GOOGLE_TYPE[type] || type;

  return new Promise((resolve) => {
    service.nearbySearch(
      {
        location: new maps.LatLng(centerLngLat[1], centerLngLat[0]),
        radius: Math.min(50000, Math.max(500, Math.round(radiusKm * 1000))),
        type: googleType,
      },
      (results, status) => {
        if (status !== maps.places.PlacesServiceStatus.OK || !Array.isArray(results)) {
          resolve([]);
          return;
        }
        const pois = results
          .filter((r) => r.geometry?.location)
          .map((r) => {
            const coords = [r.geometry.location.lng(), r.geometry.location.lat()];
            const dKm = haversineKmLocal(centerLngLat, coords);
            return {
              id: `gp-${r.place_id}`,
              name: r.name || 'Place',
              category: type,
              address: r.vicinity || '',
              rating: r.rating || null,
              coordinates: coords,
              distanceKm: dKm,
              distanceLabel: dKm >= 1 ? `${dKm.toFixed(1)} km` : `${Math.round(dKm * 1000)} m`,
              source: 'Google Places',
            };
          })
          .sort((a, b) => a.distanceKm - b.distanceKm);
        resolve(pois);
      }
    );
  });
}

/**
 * Autocomplete predictions via Google Places AutocompleteService.
 */
export async function autocompleteGooglePlaces({ apiKey, query, biasLngLat }) {
  const trimmed = (query || '').trim();
  if (!trimmed) return [];
  const maps = await loadGoogleMapsApi(apiKey);
  const ac = new maps.places.AutocompleteService();

  return new Promise((resolve) => {
    const req = { input: trimmed };
    if (Array.isArray(biasLngLat) && biasLngLat.length === 2) {
      req.locationBias = {
        center: { lat: biasLngLat[1], lng: biasLngLat[0] },
        radius: 50000,
      };
    }
    ac.getPlacePredictions(req, (predictions, status) => {
      if (status !== maps.places.PlacesServiceStatus.OK || !Array.isArray(predictions)) {
        resolve([]);
        return;
      }
      resolve(
        predictions.slice(0, 6).map((p) => ({
          id: p.place_id,
          placeId: p.place_id,
          name: p.description,
          shortName: p.structured_formatting?.main_text || p.description,
          subtext: p.structured_formatting?.secondary_text || '',
          source: 'Google Places',
        }))
      );
    });
  });
}

/**
 * Resolves a Google place_id into [lng, lat] coordinates.
 */
export async function resolveGooglePlaceById(apiKey, placeId) {
  const maps = await loadGoogleMapsApi(apiKey);
  const geocoder = new maps.Geocoder();
  return new Promise((resolve, reject) => {
    geocoder.geocode({ placeId }, (results, status) => {
      if (status === maps.GeocoderStatus.OK && results?.[0]?.geometry?.location) {
        const loc = results[0].geometry.location;
        resolve({
          name: results[0].formatted_address,
          coordinates: [loc.lng(), loc.lat()],
        });
      } else {
        reject(new Error(`Google Geocoder status: ${status}`));
      }
    });
  });
}
