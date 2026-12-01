# Digimo Fleet — Supabase (PostgreSQL) Database & Security Spec

This document provides the production **Supabase PostgreSQL** schema, Row-Level Security (RLS) policies, Privacy-by-Design triggers, and Drizzle ORM mapping for `apps/api` when deploying Digimo Fleet from GitHub.

---

## 1. PostgreSQL Schema (SQL Migration `0001_init.sql`)

```sql
-- Enums
CREATE TYPE user_role AS ENUM ('EMPLOYEE', 'DRIVER', 'MANAGER', 'ADMIN');
CREATE TYPE driver_availability AS ENUM ('AVAILABLE', 'ON_TRIP', 'OFF_DUTY');
CREATE TYPE vehicle_category AS ENUM ('SEDAN', 'SUV', 'VAN', 'EV_COMPACT');
CREATE TYPE vehicle_status AS ENUM ('AVAILABLE', 'IN_USE', 'MAINTENANCE');
CREATE TYPE mobility_mode AS ENUM ('RIDE_DRIVER', 'SELF_DRIVE', 'DELIVERY');
CREATE TYPE request_status AS ENUM (
  'REQUESTED', 'APPROVED', 'MATCHING', 'ASSIGNED',
  'ON_TRIP', 'COMPLETED', 'REJECTED', 'CANCELLED'
);

-- 1. Profiles (linked 1:1 to auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'Operations',
  role user_role NOT NULL DEFAULT 'EMPLOYEE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Vehicles
CREATE TABLE public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plate_number TEXT NOT NULL UNIQUE,
  make_model TEXT NOT NULL,
  category vehicle_category NOT NULL,
  seats INTEGER NOT NULL CHECK (seats BETWEEN 1 AND 24),
  qr_code_token TEXT NOT NULL UNIQUE,
  status vehicle_status NOT NULL DEFAULT 'AVAILABLE',
  odometer_km INTEGER NOT NULL DEFAULT 0 CHECK (odometer_km >= 0),
  fuel_percent INTEGER NOT NULL DEFAULT 100 CHECK (fuel_percent BETWEEN 0 AND 100),
  active_trip_id UUID,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Drivers
CREATE TABLE public.drivers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'Fleet Operations',
  availability driver_availability NOT NULL DEFAULT 'OFF_DUTY',
  assigned_vehicle_id UUID REFERENCES public.vehicles(id) ON DELETE SET NULL,
  rating NUMERIC(2,1) NOT NULL DEFAULT 5.0,
  completed_trips INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Mobility Requests (Unified 5-Step Lifecycle)
CREATE TABLE public.mobility_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID NOT NULL REFERENCES public.profiles(id),
  department TEXT NOT NULL,
  mode mobility_mode NOT NULL,
  status request_status NOT NULL DEFAULT 'REQUESTED',
  pickup_address TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  dropoff_address TEXT NOT NULL,
  dropoff_lat DOUBLE PRECISION NOT NULL,
  dropoff_lng DOUBLE PRECISION NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  purpose TEXT NOT NULL,
  estimated_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  passengers INTEGER DEFAULT 1,
  package_details TEXT,
  assigned_driver_id UUID REFERENCES public.drivers(id),
  assigned_vehicle_id UUID REFERENCES public.vehicles(id),
  declined_driver_ids UUID[] NOT NULL DEFAULT '{}',
  manager_id UUID REFERENCES public.profiles(id),
  manager_decision_note TEXT,
  pickup_eta_mins INTEGER,
  -- Privacy-by-Design: Strictly NULL unless status = 'ON_TRIP'
  live_lat DOUBLE PRECISION,
  live_lng DOUBLE PRECISION,
  pickup_odometer_km INTEGER,
  return_odometer_km INTEGER,
  condition_notes TEXT,
  pod_recipient TEXT,
  pod_photo_url TEXT,
  pod_signature_url TEXT,
  pod_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT on_trip_privacy_gate CHECK (
    (status = 'ON_TRIP') OR (live_lat IS NULL AND live_lng IS NULL)
  )
);

CREATE INDEX idx_requests_status ON public.mobility_requests(status);
CREATE INDEX idx_requests_requester ON public.mobility_requests(requester_id);
CREATE INDEX idx_requests_driver ON public.mobility_requests(assigned_driver_id);
```

---

## 2. Privacy-by-Design Auto-Off Trigger

Guarantees that the moment any trip leaves `ON_TRIP` (such as `COMPLETED` or `CANCELLED`), GPS coordinates are scrubbed at the database engine level:

```sql
CREATE OR REPLACE FUNCTION public.enforce_privacy_auto_off()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status <> 'ON_TRIP' THEN
    NEW.live_lat := NULL;
    NEW.live_lng := NULL;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_privacy_auto_off
BEFORE INSERT OR UPDATE ON public.mobility_requests
FOR EACH ROW EXECUTE FUNCTION public.enforce_privacy_auto_off();
```

---

## 3. Row-Level Security (RLS) Policy Matrix

| Table | Employee | Driver | Manager | Admin |
| :--- | :--- | :--- | :--- | :--- |
| `profiles` | Read/update own name & dept (no role changes) | Read/update own | Read own + department team | Full access |
| `vehicles` | Read active vehicles | Read active vehicles | Read active vehicles | Full CRUD |
| `drivers` | Read active driver display names | Update own `availability` | Read active drivers | Full CRUD |
| `mobility_requests` | Create own (`REQUESTED`); read own; Self-Drive QR check-in/out on own `APPROVED`/`ON_TRIP` | Read assigned; accept/decline `MATCHING`; update GPS while `ON_TRIP`; submit POD & complete | Read department requests; approve/reject `REQUESTED` | Full oversight |

---

## 4. Supabase Realtime & Storage Buckets

- **Realtime Channels**:
  - `fleet:requests:department:<dept>` — Manager approval lane live stream.
  - `fleet:driver:<driver_id>` — Instant dispatch offers & auto-rematch notifications.
  - `fleet:trip:<request_id>` — Ephemeral GPS broadcast active strictly during `ON_TRIP`.
- **Storage Buckets**:
  - `delivery-pod` (private bucket, signed URLs with 1-hour expiry) for Proof of Delivery photos and signature PNGs.
  - `vehicle-inspections` (private bucket) for optional Self-Drive pickup/return exterior photos.
