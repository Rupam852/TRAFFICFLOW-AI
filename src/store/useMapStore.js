import { create } from 'zustand';

/**
 * Centralized Zustand Store for TrafficFlow Maps
 * Manages routing, climate/weather, POI discovery, and drawer UI state
 * without prop-drilling or redundant re-renders.
 */
export const useMapStore = create((set) => ({
  // Route & Location State
  startLocation: null,
  destination: null,
  routeOptions: [],
  selectedRouteIndex: 0,
  isRoutesLoading: false,
  isRouteSwitching: false,
  isSimulationMode: false,
  routingError: null,
  activeRoutingEngine: null,

  // Map & POI State
  pois: [],
  mapCenter: [77.2090, 28.6139],
  activeAmenitySearch: null,

  // Environment & Travel Mode State
  weather: typeof window !== 'undefined' ? (localStorage.getItem('tf_weather') || 'clear') : 'clear',
  timeOfDay: 'day',
  travelMode: 'car',

  // UI Drawer & Panel State
  isSidebarOpen: typeof window !== 'undefined' ? window.innerWidth > 768 : true,
  sidebarActiveTab: 'nav',
  isWeatherPanelOpen: false,
  isMapReady: false,

  // Actions
  setStartLocation: (startLocation) => set({ startLocation }),
  setDestination: (destination) => set({ destination }),
  setRouteOptions: (updater) =>
    set((state) => ({
      routeOptions: typeof updater === 'function' ? updater(state.routeOptions) : updater,
    })),
  setSelectedRouteIndex: (selectedRouteIndex) => set({ selectedRouteIndex }),
  setIsRoutesLoading: (isRoutesLoading) => set({ isRoutesLoading }),
  setIsRouteSwitching: (isRouteSwitching) => set({ isRouteSwitching }),
  setIsSimulationMode: (isSimulationMode) => set({ isSimulationMode }),
  setRoutingError: (routingError) => set({ routingError }),
  setActiveRoutingEngine: (activeRoutingEngine) => set({ activeRoutingEngine }),
  setPois: (pois) => set({ pois }),
  setMapCenter: (mapCenter) => set({ mapCenter }),
  setActiveAmenitySearch: (activeAmenitySearch) => set({ activeAmenitySearch }),
  setWeather: (weather) => set({ weather }),
  setTimeOfDay: (timeOfDay) => set({ timeOfDay }),
  setTravelMode: (travelMode) => set({ travelMode }),
  setIsSidebarOpen: (isSidebarOpen) => set({ isSidebarOpen }),
  setSidebarActiveTab: (sidebarActiveTab) => set({ sidebarActiveTab }),
  setIsWeatherPanelOpen: (isWeatherPanelOpen) => set({ isWeatherPanelOpen }),
  setIsMapReady: (isMapReady) => set({ isMapReady }),
}));
