# Digimo Fleet — Workplace Mobility Platform

**One app. Every move.** Digimo Fleet unifies corporate **Ride + Driver**, **Self-Drive** (QR pickup & return), and inter-site **Delivery** (with Proof of Delivery) into one clean five-step flow (**Request → Approve → Match → Track → Complete**) with **Privacy by Design** (on-trip-only, role-based, auto-off tracking).

---

## What Is Included in This Repository

1. **Working Full-Stack Web App (`React 19 + Vite + Tailwind CSS v4 + Node.js/Express + WebSockets`)**
   - All four role workspaces: **Employee**, **Driver**, **Manager**, and **Admin Operational Cockpit**.
   - Real-time persistence via **Firebase Firestore + Firebase Auth** (provisioned for immediate AI Studio preview) alongside Node.js Express API routes (`/api/health`, `/api/reports/export`, `/api/dispatch/match-score`) and a server-authoritative WebSocket broadcast channel (`/ws`).
   - Modern **Google Maps Platform** integration (`@vis.gl/react-google-maps`, `AdvancedMarker`, Places API New `AutocompleteSuggestion`, Routes API `Route.computeRoutes()`).
2. **GitHub Monorepo & Multi-Platform Blueprints (`/docs/`)**
   - [`docs/ARCHITECTURE_MONOREPO.md`](./docs/ARCHITECTURE_MONOREPO.md) — Target monorepo structure for **React Web**, **React Native Android**, **Node.js API**, and **Shared TypeScript/Zod Contracts**.
   - [`docs/SUPABASE_DATABASE_SPEC.md`](./docs/SUPABASE_DATABASE_SPEC.md) — Production **Supabase PostgreSQL** DDL, Drizzle ORM schema, Row-Level Security (RLS) policies, on-trip privacy trigger, and Realtime channels.
   - [`docs/REACT_NATIVE_ANDROID_GUIDE.md`](./docs/REACT_NATIVE_ANDROID_GUIDE.md) — Android mobile app implementation plan using React Native (Expo), Google Maps SDK for Android, QR scanner, on-trip-only background GPS, and POD capture.
   - [`docs/MULTI_AI_WORKFLOW.md`](./docs/MULTI_AI_WORKFLOW.md) — Operating playbook for coordinating **Google AI Studio** (UI/UX), **Antigravity** (bug & UX fixes), and **Claude** (complex backend/Supabase/Android native code) via GitHub.

---

## Quick Start (Local & GitHub)

```bash
npm install
cp .env.example .env
# Populate VITE_GOOGLE_MAPS_API_KEY (and SUPABASE_* when deploying against Supabase)
npm run dev
```

The Express + Vite dev server runs on `http://localhost:3000`.
