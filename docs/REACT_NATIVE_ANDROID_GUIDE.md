# Digimo Fleet — React Native Android Implementation Guide

This blueprint guides **Claude** and your mobile engineering workflow when building `apps/mobile-android` using **React Native (Expo SDK 52+ with Development Builds)** targeting Android smartphones used by Employees, Drivers, and Managers.

---

## 1. Stack & Core Android Dependencies

- **Framework**: Expo (React Native + TypeScript) with `expo-router` (file-based navigation with role-gated tab groups).
- **Shared Contracts**: Imports types, enums, and Zod validators directly from `@digimo/shared`.
- **Maps & Places**:
  - `react-native-maps` configured with `PROVIDER_GOOGLE` (Google Maps SDK for Android).
  - Places API (New) via backend proxy or Android Places SDK (New) with session tokens.
  - Driver turn-by-turn navigation handoff via `google.navigation:q=lat,lng&mode=d` deep link (or Google Navigation SDK for Android if upgraded to Fleet Engine enterprise licensing).
- **Self-Drive QR Scanner**: `expo-camera` (`CameraView` with `barcodeScannerSettings={{ barcodeTypes: ['qr'] }}`).
- **On-Trip Privacy-by-Design GPS**: `expo-location` + `expo-task-manager` foreground service notification (Android 14+ `FOREGROUND_SERVICE_LOCATION`).
- **Delivery Proof of Delivery (POD)**: `react-native-signature-canvas` (signature capture) + `expo-image-picker` (camera photo upload to Supabase `delivery-pod` bucket).
- **Push Notifications**: `expo-notifications` + Firebase Cloud Messaging (FCM v1) for instant Manager Approval alerts and Driver Auto-Rematch job offers.

---

## 2. Role-Based Navigation Tree (`expo-router`)

```text
app/
├── (auth)/
│   └── sign-in.tsx               # Google / Corporate SSO via Supabase Auth
├── (employee)/
│   ├── _layout.tsx               # Bottom Tabs: Home · Activity · Live Trip · Profile
│   ├── index.tsx                 # "Good morning" calm home: Ride + Driver, Self-Drive, Delivery
│   ├── book/[mode].tsx           # Places Autocomplete pickup/drop-off + purpose + submit
│   ├── qr-checkin/[id].tsx       # Camera QR verification + odometer + condition check
│   └── trip/[id].tsx             # Live map (only mounted while ON_TRIP)
├── (driver)/
│   ├── _layout.tsx               # Bottom Tabs: Dispatch · Active Trip · Today · Profile
│   ├── index.tsx                 # Availability toggle + incoming job offer (Accept / Decline)
│   ├── active/[id].tsx           # Pickup nav button + Start Trip + Complete / Delivery POD
│   └── pod/[id].tsx              # Recipient name + signature pad + photo capture
└── (manager)/
    ├── _layout.tsx               # Bottom Tabs: Approvals · Team Activity
    └── index.tsx                 # Swipe/tap Approve or Decline decision lane
```

---

## 3. Android Privacy-by-Design Location Service

To guarantee **On-Trip Only · Role-Based · Auto-Off** on Android:

1. **Start Tracking ONLY on `ON_TRIP`**:
   - Request `ACCESS_FINE_LOCATION` when the driver taps **Start Trip** (or employee completes Self-Drive QR pickup).
   - Start a visible Android Foreground Service notification: *"Digimo Fleet — Trip active. Location sharing turns off automatically when you complete the trip."*
   - Emit coordinates every `8 seconds` or `25 meters` to `POST /api/requests/:id/telemetry`.
2. **Hard Automatic Cutoff on Completion**:
   - Immediately call `Location.stopLocationUpdatesAsync(DIGIMO_TRIP_LOCATION_TASK)` the instant `POST /api/requests/:id/complete` or `POST /api/requests/:id/pod` succeeds (or if the server WebSocket emits `tracking:stopped`).
   - Never register persistent background geofences or off-duty polling.

---

## 4. Android Build & Google Maps Security Checklist

- Add `MapsApiSettings.addInternalUsageAttributionId(context, "gmp_mcp_codeassist_v1_aistudio")` in Android native initialization when configuring the Maps SDK.
- Restrict the Android Google Maps API key in Google Cloud Console by **Android package name + SHA-1 signing fingerprint** (separate from the Web HTTP-referrer-restricted key).
- Store the key via Android `BuildConfig` / Expo `app.config.ts` environment variables (`ANDROID_GOOGLE_MAPS_API_KEY`) — never hardcode keys in `AndroidManifest.xml` or Git commits.
