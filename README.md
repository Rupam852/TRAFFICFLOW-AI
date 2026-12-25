# 🧭 TrafficFlow Maps — Multi-Algorithm AI Navigation

[![Vite](https://img.shields.io/badge/Vite-B73BFE?style=for-the-badge&logo=vite&logoColor=FFD62B)](https://vite.dev/)
[![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-1C1C1C?style=for-the-badge&logo=supabase&logoColor=3ECF8E)](https://supabase.com/)
[![Mapbox](https://img.shields.io/badge/Mapbox-000000?style=for-the-badge&logo=mapbox&logoColor=white)](https://www.mapbox.com/)
[![Google Maps](https://img.shields.io/badge/Google_Maps-4285F4?style=for-the-badge&logo=googlemaps&logoColor=white)](https://developers.google.com/maps)
[![TomTom](https://img.shields.io/badge/TomTom-FF3300?style=for-the-badge&logo=tomtom&logoColor=white)](https://developer.tomtom.com/)

**TrafficFlow Maps** is an AI-powered, multi-provider navigation web application built with React, Vite, Zustand, TanStack Query, and Supabase. Inspired by the Google Maps UI Kit, it supports **Mapbox GL**, **TomTom**, and **Google Maps** with automatic 3-way fallback, multi-algorithm pathfinding (`A*`, `Dijkstra`, `Traffic-Aware K-Path`), pre-display AI route verification, 5-source auto-expanding nearby discovery, and an integrated AI Copilot.

---

## 🚀 Key Features

### 1. 🗺️ Multi-Provider Map Engine & 3-Way Fallback
- **Manual Provider Toggle in Settings**: Switch anytime between **Mapbox GL**, **TomTom**, and **Google Maps**.
- **Automatic 3-Way Fallback**: If the selected provider fails or lacks a key, it automatically falls back across your other configured keys (`Mapbox ↔ TomTom ↔ Google Maps`).
- **Satellite & Default Map View**: Toggle between **Default Map** and **Satellite** layers across Mapbox (`satellite-streets-v12`), TomTom (`sat/main`), and Google Maps (`hybrid`).
- **Eye-Comfort Light & Dark Themes**: Syncs both the UI and map tiles (`streets-v12` / `dark-v11` / TomTom `night` / Google dark styles).
- **3D Tilt, Rotate & Recenter**: Interactive map perspective controls with one-click GPS recentering.

### 2. 🧠 Multi-Algorithm Pathfinding & AI Verification
- **Multi-Algorithm Consensus**: Computes and ranks routes using **A\***, **Dijkstra**, and **Traffic-Aware K-Path** algorithms, displaying algorithm badges on every route card.
- **Pre-Display AI Route Verification**: Checks route geometry (end gap to destination, straight-line jumps, detour ratio) and uses Gemini / OpenAI (when configured) to verify routes before displaying them.
- **Tap Anywhere on Map**: Click/tap any spot on the map to reverse-geocode the address into a **Dropped Pin** card with one-tap **Set as Destination** or **Set as Start**.
- **4 Travel Modes**: `Drive`, `2-Wheeler`, `Cycle`, and `Walk`.

### 3. 📍 Smart Nearby POI Discovery & Autocomplete
- **5-Source Auto-Expanding Search**: Queries Google Places, Mapbox Search Box, TomTom Nearby, Photon, and Overpass/Nominatim, automatically expanding the radius (`3 km → 10 km → 25 km → 50 km → 100 km`) when no places are found nearby.
- **Progressive Streaming Autocomplete**: Cancels stale requests with `AbortController` and streams ranked matches from fast providers immediately.
- **Tap-to-Inspect Place Cards**: Click any map marker to view details and launch directions.

### 4. ✨ AI Copilot (Cognitive Advisor)
- Works **both with an active route** (live ETA, traffic, safety tips) and **without a route** (places, traffic rules, and TrafficFlow Maps guidance).
- Supports **Google Gemini** (`gemini-2.5-flash`) and **OpenAI** (`gpt-3.5-turbo` / `gpt-4o`).

### 5. 🔐 Authentication, Privacy & Cloud Sync
- **Google & GitHub OAuth** via Supabase Authentication (no hardcoded credentials).
- **Per-User Settings & Search History**: API keys and recent searches sync privately per user via Supabase Row Level Security (RLS) and cache locally in `localStorage`.
- **Dedicated Legal Pages**: Built-in **Privacy Policy** and **Terms of Service** pages.

---

## 🛠️ Technology Stack

| Layer | Technology |
|---|---|
| **Front-End Core** | React 19, Vite 8, Zustand, TanStack Query |
| **Styling & Icons** | CSS Design Tokens (Light/Dark Eye-Comfort), Lucide React |
| **Database & Auth** | Supabase (PostgreSQL, GoTrue, Google & GitHub OAuth, RLS) |
| **Map Providers** | Mapbox GL JS (`mapbox-gl`), TomTom Tiles & Traffic, Google Maps JS API |
| **Routing Engines** | Google Directions, Mapbox Directions, OSRM, Custom Spatial Graph (`A*`, `Dijkstra`) |
| **POI & Geocoding** | Google Places, Mapbox Search Box, TomTom Search, Photon, Overpass, Nominatim |
| **AI Copilot** | Google Gemini & OpenAI |

---

## ⚙️ Environment Variables & Local Setup

> [!IMPORTANT]
> Never commit `.env` or personal API keys to GitHub. This repository uses `.env.example` as a safe template.

### Prerequisites
- **Node.js v18+**
- A **[Supabase](https://supabase.com/)** project with tables from [`supabase_setup.sql`](./supabase_setup.sql)

### Steps

1. **Clone the Repository**:
   ```bash
   git clone <your-fork-or-repo-url>
   cd TRAFFICFLOW-AI
   ```

2. **Install Dependencies**:
   ```bash
   npm install
   ```

3. **Configure Environment Variables**:
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and add your Supabase project values:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```

4. **Set Up Supabase Tables**:
   Run the SQL inside [`supabase_setup.sql`](./supabase_setup.sql) in your Supabase **SQL Editor** (plus `google_maps_key TEXT DEFAULT ''` on `user_settings` if creating fresh).

5. **Start the Development Server**:
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173/` in your browser.

6. **Build for Production**:
   ```bash
   npm run build
   ```

---

## 🗂️ Project Structure

```
TRAFFICFLOW-AI/
├── public/
│   ├── logo.svg                # Compass Flow vector brand logo
│   ├── favicon.png             # 64x64 app icon
│   ├── favicon-32.png          # 32x32 tab icon
│   ├── favicon-192.png         # 192x192 PWA icon
│   └── favicon-512.png         # 512x512 touch icon
├── src/
│   ├── components/
│   │   ├── AiPanel.jsx         # AI Copilot chat panel
│   │   ├── Auth.jsx            # Google & GitHub OAuth sign-in card
│   │   ├── BrandLogo.jsx       # Reusable Compass Flow SVG brand mark
│   │   ├── ErrorBoundary.jsx   # Runtime error boundary
│   │   ├── GoogleMapView.jsx   # Google Maps JS SDK view + TrafficLayer
│   │   ├── LandingPage.jsx     # Public landing page with interactive preview
│   │   ├── LegalPage.jsx       # Privacy Policy & Terms of Service
│   │   ├── MapView.jsx         # Mapbox GL / TomTom map canvas + overlays
│   │   ├── SettingsModal.jsx   # Per-user API keys, theme & map provider toggle
│   │   ├── ShareEtaModal.jsx   # Share route & ETA modal
│   │   └── Sidebar.jsx         # Directions, routes, history & AI tabs
│   ├── lib/
│   │   └── supabase.js         # Supabase client (reads VITE_SUPABASE_* env vars)
│   ├── store/
│   │   └── useMapStore.js      # Zustand navigation & UI state store
│   ├── utils/
│   │   ├── ai.js               # Gemini / OpenAI route analysis & verification
│   │   ├── googleMaps.js       # Google Maps SDK loader, Directions & Places helpers
│   │   ├── pathfinding.js      # A*, Dijkstra, Penalty K-Path & enrichment
│   │   ├── poiSearch.js        # 5-source auto-expanding nearby POI discovery
│   │   └── usage.js            # Local API usage counters
│   ├── App.jsx                 # App orchestration, routing & 3-way map fallback
│   ├── index.css               # Global theme tokens, animations & responsive CSS
│   └── main.jsx                # React root entry point
├── .env.example                # Safe environment variable template
├── index.html                  # App shell & PNG favicon links
├── supabase_setup.sql          # Supabase schema & RLS policies
└── vite.config.js              # Vite configuration
```

---

## 📋 In-App API Keys (Configured Per User in Settings)

| Service | Purpose | Notes |
|---|---|---|
| **Mapbox GL** | Vector maps, Search Box, Directions | Free tier: 50,000 map loads/month |
| **Google Maps** | Google Maps, Places, Directions, Traffic | Requires Google Cloud Billing (monthly free credit) |
| **TomTom** | TomTom map tiles, live traffic flow, search | Free tier: 2,500 requests/day |
| **Google Gemini / OpenAI** | AI Copilot & route verification | Optional; works with local heuristics if blank |
| **OpenWeatherMap** | Live weather telemetry | Optional |

---

## 📄 License

This project is open for educational and portfolio use. All third-party APIs are subject to their respective terms of service and usage limits.
