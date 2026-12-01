# Digimo Fleet — Multi-AI Collaboration Playbook (GitHub Workflow)

This playbook coordinates **Google AI Studio**, **Antigravity**, and **Claude** on a single GitHub repository without merge conflicts, architectural drift, or broken contracts.

---

## 1. Clear Division of Responsibilities

| Tool | Primary Ownership | Target Directories | Guardrails |
| :--- | :--- | :--- | :--- |
| **Google AI Studio** | UI/UX design system, interactive web screens, role dashboards, Google Maps web views, typography, responsive layouts | `apps/web/`, `src/components/`, `src/views/`, `src/index.css` | Preserve shared types in `src/types/fleet.ts`; never bypass privacy gates or hardcode API keys. |
| **Antigravity** | Targeted bug fixes, UX edge-case polish, form validation fixes, responsive breakpoint QA, accessibility & state sync bugs | `apps/web/`, `src/`, `server.ts` (small surgical fixes) | Make minimal, focused PRs referencing exact reproduction steps; never rewrite unrelated working modules. |
| **Claude** | Complex backend orchestration, Supabase SQL migrations & RLS policies, auto-rematch scoring algorithms, React Native Android app, native GPS/QR modules, automated tests | `apps/api/`, `apps/mobile-android/`, `packages/shared/`, `supabase/migrations/`, `*.test.ts` | Always update `docs/ARCHITECTURE_MONOREPO.md` or `packages/shared` contracts first when changing API payloads. |

---

## 2. GitHub Branching & Handoff Protocol

1. **Single Source of Truth**: Keep `main` always green (`npm run lint && npm run build`).
2. **Branch Naming**:
   - `ui/<feature>` — Google AI Studio UI/UX work
   - `fix/<issue>` — Antigravity bug & UX fixes
   - `feat/<complex-module>` — Claude backend / Supabase / Android modules
3. **Contract-First Rule**:
   - Before adding a new field to a Trip, Vehicle, or Driver, update `packages/shared` (currently `src/types/fleet.ts`) and `docs/SUPABASE_DATABASE_SPEC.md` first, merge to `main`, and then let Web + Android consume the updated contract.

---

## 3. Ready-to-Use Handoff Prompts

### Prompt Template for Antigravity (Bug / UX Fix)
> Read `docs/ARCHITECTURE_MONOREPO.md` and `src/types/fleet.ts`. Fix `<specific bug or UX issue>` in `<component/view>` without altering the 5-step state machine or privacy-by-design rules (`liveLat`/`liveLng` must remain `null` when `status !== 'ON_TRIP'`). Run `npm run lint` and `npm run build` before committing.

### Prompt Template for Claude (Complex Backend / Supabase / React Native Android)
> Read `docs/ARCHITECTURE_MONOREPO.md`, `docs/SUPABASE_DATABASE_SPEC.md`, and `docs/REACT_NATIVE_ANDROID_GUIDE.md`. Implement `<module, e.g., Supabase Postgres migration + Drizzle repository OR Expo Android Driver app with on-trip foreground GPS>`. Reuse all types and Zod schemas from `src/types/fleet.ts` (`packages/shared`) and include unit tests verifying the auto-rematch loop and privacy auto-off gate.

### Prompt Template for Google AI Studio (New UI / UX Flow)
> Read `README.md` and `src/types/fleet.ts`. Design and wire `<new screen/feature>` matching Digimo Fleet's visual system (`Plus Jakarta Sans` + `DM Sans` + `JetBrains Mono`, 60-30-10 color balance, flat 1px borders, zero pill-badge clutter, and real working handlers connected to live state).
