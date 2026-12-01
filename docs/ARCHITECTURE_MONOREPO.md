# Digimo Fleet — Monorepo & System Architecture

This blueprint defines the target GitHub monorepo structure so **React (Web)**, **React Native (Android)**, and **Node.js (API & Real-Time Dispatch)** share one source of truth for types, validation schemas, and the 5-step mobility state machine.

---

## 1. Recommended Monorepo Layout (pnpm Workspaces + Turborepo)

```text
digimo-fleet/
├── apps/
│   ├── web/                  # React 19 + Vite + Tailwind CSS v4 (All 4 roles + Admin Cockpit)
│   ├── mobile-android/       # React Native (Expo) Android App (Employee + Driver + Manager)
│   └── api/                  # Node.js + Express + WebSockets + Drizzle ORM (Supabase Postgres)
├── packages/
│   ├── shared/               # TypeScript entities, Zod DTOs, 5-step state machine, auto-rematch scorer
│   └── ui-tokens/            # Shared Digimo Fleet color palette, spacing, typography tokens
├── docs/
│   ├── ARCHITECTURE_MONOREPO.md
│   ├── SUPABASE_DATABASE_SPEC.md
│   ├── REACT_NATIVE_ANDROID_GUIDE.md
│   └── MULTI_AI_WORKFLOW.md
├── turbo.json
├── pnpm-workspace.yaml
└── package.json
```

> **Note for AI Studio Preview**: In the root AI Studio applet, the React web app (`src/`), shared contracts (`src/types/fleet.ts`), and Node.js Express + WebSocket server (`server.ts`) live in a single runnable package so AI Studio can build and preview live on port `3000`. When migrating into the full Turborepo monorepo, move `src/types/fleet.ts` into `packages/shared`, `src/` into `apps/web`, and `server.ts` into `apps/api`.

---

## 2. Five-Step Unified State Machine

Every movement mode (`RIDE_DRIVER`, `SELF_DRIVE`, `DELIVERY`) follows one deterministic lifecycle:

```text
  [1. REQUESTED] ──(Manager Approves)──▶ [2. APPROVED]
        │                                     │
        │ (Manager Declines)                  ├─ Self-Drive ──────────────────────────┐
        ▼                                     │                                       │
   [REJECTED]                                 ├─ Ride+Driver / Delivery               │
                                              ▼                                       ▼
                                        [3. MATCHING] ──(Driver Declines)──▶ Auto-Rematch Loop
                                              │                              (appends declinedDriverIds)
                                              │ (Driver Accepts)
                                              ▼
                                        [4. ASSIGNED]
                                              │
                              (Start Trip / QR Pickup Check-In)
                                              ▼
                                        [4b. ON_TRIP]  ◀── GPS Privacy Gate: Tracking ON ONLY HERE
                                              │
                           (Complete / QR Return / POD Signature)
                                              ▼
                                        [5. COMPLETED] ◀── Auto-Off: liveLat/liveLng forced to NULL
```

---

## 3. Core Backend Responsibilities (`apps/api`)

1. **Role-Based Access Control (RBAC)**:
   - Verifies JWT Bearer tokens (Supabase Auth JWT in production; Firebase Auth ID token in preview).
   - Enforces route-level permissions: `EMPLOYEE`, `DRIVER`, `MANAGER`, `ADMIN`.
2. **Auto-Rematch Dispatch Engine**:
   - When Driver A declines an offered trip (`POST /api/requests/:id/decline`), the server atomically appends Driver A to `declinedDriverIds`, filters available drivers (`availability === 'AVAILABLE'` and not in `declinedDriverIds`), ranks by proximity & completed-trip balance, assigns Driver B, and emits `request:rematched` over WebSockets.
   - The employee stays informed in real time without restarting their request.
3. **Privacy-by-Design Telemetry Gate**:
   - GPS update endpoint (`POST /api/requests/:id/telemetry`) rejects any payload if `request.status !== 'ON_TRIP'`.
   - Completion endpoints (`POST /api/requests/:id/complete`, `POST /api/requests/:id/pod`) explicitly null out `liveLat` and `liveLng` before persisting and broadcast `tracking:stopped`.
4. **Operational Reporting**:
   - `GET /api/reports/export` streams RFC-4180 CSV reports of trips, modes, departments, estimated costs, odometer deltas, and POD recipients for finance and operations teams.
