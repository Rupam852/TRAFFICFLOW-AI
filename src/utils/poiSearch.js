import { haversineKm } from './pathfinding.js';

const CATEGORY_CONFIG = {
  fuel: {
    mapbox: 'gas_station',
    tomtom: '7311', // Petrol Station
    overpass: ['"amenity"="fuel"'],
    nominatim: ['fuel', 'petrol pump'],
    label: 'Fuel Station',
  },
  petrol: {
    mapbox: 'gas_station',
    tomtom: '7311',
    overpass: ['"amenity"="fuel"'],
    nominatim: ['fuel', 'petrol pump'],
    label: 'Fuel Station',
  },
  restaurant: {
    mapbox: 'restaurant',
    tomtom: '7315',
    overpass: ['"amenity"~"restaurant|fast_food|dhaba"'],
    nominatim: ['restaurant', 'hotel restaurant'],
    label: 'Restaurant',
  },
  cafe: {
    mapbox: 'cafe',
    tomtom: '9376',
    overpass: ['"amenity"~"cafe|ice_cream"'],
    nominatim: ['cafe', 'coffee'],
    label: 'Coffee / Cafe',
  },
  hospital: {
    mapbox: 'hospital',
    tomtom: '7321',
    overpass: ['"amenity"~"hospital|clinic|doctors|pharmacy"'],
    nominatim: ['hospital', 'clinic'],
    label: 'Hospital / Clinic',
  },
  parking: {
    mapbox: 'parking',
    tomtom: '7369',
    overpass: ['"amenity"="parking"'],
    nominatim: ['parking'],
    label: 'Parking',
  },
  hotel: {
    mapbox: 'hotel',
    tomtom: '7314',
    overpass: ['"tourism"~"hotel|guest_house|motel|hostel"'],
    nominatim: ['hotel', 'guest house'],
    label: 'Hotel / Stay',
  },
};

export const RADIUS_STEPS_KM = [3, 10, 25, 50, 100];

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

function computeViewbox(centerLngLat, radiusKm) {
  const [lng, lat] = centerLngLat;
  const latDelta = radiusKm / 111.0;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const lngDelta = radiusKm / (111.0 * cosLat);
  // Nominatim viewbox: left,top,right,bottom (minLon,maxLat,maxLon,minLat)
  return `${(lng - lngDelta).toFixed(5)},${(lat + latDelta).toFixed(5)},${(lng + lngDelta).toFixed(5)},${(lat - latDelta).toFixed(5)}`;
}

async function queryNominatimBounded(type, centerLngLat, radiusKm) {
  const cfg = CATEGORY_CONFIG[type] || { nominatim: [type], label: type };
  const viewbox = computeViewbox(centerLngLat, radiusKm);
  const results = [];

  for (const q of cfg.nominatim) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&viewbox=${viewbox}&bounded=1&limit=12`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      if (!Array.isArray(data)) continue;

      for (const item of data) {
        const pLat = parseFloat(item.lat);
        const pLng = parseFloat(item.lon);
        if (Number.isNaN(pLat) || Number.isNaN(pLng)) continue;
        const distKm = haversineKm(centerLngLat, [pLng, pLat]);
        if (distKm > radiusKm) continue;

        const shortName = item.name || item.display_name?.split(',')[0] || cfg.label;
        results.push({
          name: shortName,
          type,
          coordinates: [pLng, pLat],
          distanceKm: distKm,
          distanceLabel: distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`,
          address: item.display_name || '',
        });
      }
      if (results.length >= 6) break;
    } catch {
      clearTimeout(timer);
    }
  }
  return results;
}

async function queryOverpass(type, centerLngLat, radiusKm) {
  const cfg = CATEGORY_CONFIG[type] || { overpass: [`"amenity"="${type}"`], label: type };
  const radiusM = Math.round(radiusKm * 1000);
  const [lng, lat] = centerLngLat;

  const clauses = cfg.overpass
    .map(
      (tag) =>
        `node[${tag}](around:${radiusM},${lat},${lng});way[${tag}](around:${radiusM},${lat},${lng});`
    )
    .join('');

  const overpassQL = `[out:json][timeout:6];(${clauses});out center 15;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: `data=${encodeURIComponent(overpassQL)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      const elements = data?.elements || [];
      if (!Array.isArray(elements)) continue;

      const parsed = [];
      for (const el of elements) {
        const pLat = el.lat ?? el.center?.lat;
        const pLng = el.lon ?? el.center?.lon;
        if (typeof pLat !== 'number' || typeof pLng !== 'number') continue;
        const distKm = haversineKm(centerLngLat, [pLng, pLat]);
        if (distKm > radiusKm) continue;

        const name =
          el.tags?.name ||
          el.tags?.brand ||
          el.tags?.operator ||
          `${cfg.label}`;
        parsed.push({
          name,
          type,
          coordinates: [pLng, pLat],
          distanceKm: distKm,
          distanceLabel: distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`,
          address: el.tags?.['addr:street'] || el.tags?.['addr:city'] || '',
        });
      }
      return parsed;
    } catch {
      clearTimeout(timer);
    }
  }
  return [];
}

function dedupeAndSort(items) {
  const unique = [];
  for (const item of items) {
    // Merge duplicates from Mapbox / TomTom / OSM within 250 meters of each other
    const isDuplicate = unique.some(
      (existing) => haversineKm(existing.coordinates, item.coordinates) < 0.25
    );
    if (isDuplicate) continue;
    unique.push(item);
  }
  unique.sort((a, b) => a.distanceKm - b.distanceKm);
  return unique.slice(0, 12);
}

async function queryPhotonBounded(type, centerLngLat, radiusKm) {
  const cfg = CATEGORY_CONFIG[type] || { nominatim: [type], label: type };
  const [lng, lat] = centerLngLat;
  const results = [];
  for (const q of cfg.nominatim) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${lat}&lon=${lng}&limit=15`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = await res.json();
      for (const f of data?.features || []) {
        const coords = f.geometry?.coordinates;
        if (!coords || coords.length < 2) continue;
        const distKm = haversineKm(centerLngLat, coords);
        if (distKm > radiusKm) continue;
        const props = f.properties || {};
        results.push({
          name: props.name || props.street || cfg.label,
          type,
          coordinates: coords,
          distanceKm: distKm,
          distanceLabel: distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`,
          address: [props.city, props.state].filter(Boolean).join(', '),
        });
      }
      if (results.length >= 6) break;
    } catch {
      clearTimeout(timer);
    }
  }
  return results;
}

async function queryMapboxSearchBox(type, centerLngLat, radiusKm, mapboxKey) {
  if (!mapboxKey) return [];
  const cfg = CATEGORY_CONFIG[type];
  if (!cfg?.mapbox) return [];
  const [lng, lat] = centerLngLat;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://api.mapbox.com/search/searchbox/v1/category/${cfg.mapbox}?proximity=${lng},${lat}&limit=25&access_token=${mapboxKey}`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    const results = [];
    for (const f of data?.features || []) {
      const coords = f.geometry?.coordinates;
      if (!coords || coords.length < 2) continue;
      const distKm = haversineKm(centerLngLat, coords);
      if (distKm > radiusKm) continue;
      const props = f.properties || {};
      results.push({
        name: props.name || cfg.label,
        type,
        coordinates: coords,
        distanceKm: distKm,
        distanceLabel: distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`,
        address: props.full_address || props.place_formatted || '',
      });
    }
    return results;
  } catch {
    clearTimeout(timer);
    return [];
  }
}

async function queryTomTomNearby(type, centerLngLat, radiusKm, tomtomKey) {
  if (!tomtomKey) return [];
  const cfg = CATEGORY_CONFIG[type];
  if (!cfg?.tomtom) return [];
  const [lng, lat] = centerLngLat;
  const radiusM = Math.min(100000, Math.round(radiusKm * 1000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const url = `https://api.tomtom.com/search/2/nearbySearch/.json?lat=${lat}&lon=${lng}&radius=${radiusM}&categorySet=${cfg.tomtom}&limit=20&key=${tomtomKey}`;
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    const results = [];
    for (const item of data?.results || []) {
      const pLat = item.position?.lat;
      const pLng = item.position?.lon;
      if (typeof pLat !== 'number' || typeof pLng !== 'number') continue;
      const distKm = haversineKm(centerLngLat, [pLng, pLat]);
      if (distKm > radiusKm) continue;
      results.push({
        name: item.poi?.name || cfg.label,
        type,
        coordinates: [pLng, pLat],
        distanceKm: distKm,
        distanceLabel: distKm < 1 ? `${Math.round(distKm * 1000)} m` : `${distKm.toFixed(1)} km`,
        address: item.address?.freeformAddress || '',
      });
    }
    return results;
  } catch {
    clearTimeout(timer);
    return [];
  }
}

/**
 * Smart Progressive-Radius POI Search:
 * Queries Mapbox Search Box + TomTom Nearby (when keys exist) + OSM Overpass/Nominatim/Photon.
 * Automatically expands (3 km -> 10 km -> 25 km -> 50 km -> 100 km) if nothing is found nearby.
 */
export async function searchNearbyPoisSmart(type, centerLngLat, requestedRadiusKm = 3, apiKeys = {}) {
  const { mapboxKey = '', tomtomKey = '' } = apiKeys;
  const startIdx = Math.max(
    0,
    RADIUS_STEPS_KM.findIndex((r) => r >= requestedRadiusKm)
  );
  const candidateRadii = RADIUS_STEPS_KM.slice(startIdx === -1 ? 0 : startIdx);
  const maxRadius = candidateRadii[candidateRadii.length - 1];

  // Query radius-independent APIs once up to maxRadius, then filter per step
  const [allMapbox, allPhoton] = await Promise.all([
    queryMapboxSearchBox(type, centerLngLat, maxRadius, mapboxKey),
    queryPhotonBounded(type, centerLngLat, maxRadius),
  ]);

  for (let i = 0; i < candidateRadii.length; i++) {
    const rKm = candidateRadii[i];
    const [tomtomRes, overpassRes, nominatimRes] = await Promise.all([
      queryTomTomNearby(type, centerLngLat, rKm, tomtomKey),
      queryOverpass(type, centerLngLat, rKm),
      queryNominatimBounded(type, centerLngLat, rKm),
    ]);
    const mapboxInRange = allMapbox.filter((p) => p.distanceKm <= rKm);
    const photonInRange = allPhoton.filter((p) => p.distanceKm <= rKm);
    const combined = dedupeAndSort([
      ...mapboxInRange,
      ...tomtomRes,
      ...overpassRes,
      ...nominatimRes,
      ...photonInRange,
    ]);
    if (combined.length > 0) {
      return {
        pois: combined,
        radiusKmUsed: rKm,
        expanded: i > 0,
        requestedRadiusKm: candidateRadii[0],
      };
    }
  }

  return {
    pois: [],
    radiusKmUsed: candidateRadii[candidateRadii.length - 1],
    expanded: true,
    requestedRadiusKm: candidateRadii[0],
  };
}
