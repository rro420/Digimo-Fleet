import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { ShieldCheck } from 'lucide-react';
import type { MobilityRequest } from '../types/fleet';
import { formatModeLabel } from '../types/fleet';

interface RouteOverlayProps {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  onRouteComputed?: (summary: { distanceKm: number; durationMins: number }) => void;
}

interface MapPolyline {
  setOptions: (opts: { strokeColor: string; strokeOpacity: number; strokeWeight: number }) => void;
  setMap: (map: unknown | null) => void;
}

function RouteOverlay({ origin, destination, onRouteComputed }: RouteOverlayProps) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<MapPolyline[]>([]);

  useEffect(() => {
    if (!map || !routesLib) return;

    polylinesRef.current.forEach((p) => p.setMap(null));
    polylinesRef.current = [];

    const request = {
      origin,
      destination,
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };

    const RouteClass = (routesLib as unknown as { Route?: { computeRoutes: (req: unknown) => Promise<{ routes?: any[] }> } }).Route;
    if (!RouteClass?.computeRoutes) return;

    let cancelled = false;
    RouteClass.computeRoutes(request)
      .then((res) => {
        if (cancelled) return;
        const primaryRoute = res?.routes?.[0];
        if (!primaryRoute) return;

        if (typeof primaryRoute.createPolylines === 'function') {
          const lines: MapPolyline[] = primaryRoute.createPolylines();
          lines.forEach((line) => {
            line.setOptions({
              strokeColor: '#2563eb',
              strokeOpacity: 0.9,
              strokeWeight: 5,
            });
            line.setMap(map);
          });
          polylinesRef.current = lines;
        }

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48);
        }

        if (onRouteComputed && primaryRoute.distanceMeters != null && primaryRoute.durationMillis != null) {
          onRouteComputed({
            distanceKm: Math.round((primaryRoute.distanceMeters / 1000) * 10) / 10,
            durationMins: Math.max(1, Math.round(primaryRoute.durationMillis / 60000)),
          });
        }
      })
      .catch((err: unknown) => {
        const msg = String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('OVER_QUERY_LIMIT') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
      });

    return () => {
      cancelled = true;
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, [map, routesLib, origin.lat, origin.lng, destination.lat, destination.lng, onRouteComputed]);

  return null;
}

interface FleetMapProps {
  requests: MobilityRequest[];
  focusedRequest?: MobilityRequest | null;
  heightClass?: string;
  showRouteForFocused?: boolean;
}

const DEFAULT_CENTER = { lat: 37.7835, lng: -122.409 };

export const FleetMap: React.FC<FleetMapProps> = ({
  requests,
  focusedRequest = null,
  heightClass = 'h-[380px]',
  showRouteForFocused = true,
}) => {
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMins: number } | null>(null);
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  // Privacy by Design: strictly show live vehicle positions ONLY for ON_TRIP requests
  const liveOnTripRequests = requests.filter(
    (r) => r.status === 'ON_TRIP' && r.liveLat != null && r.liveLng != null
  );

  const center =
    focusedRequest && focusedRequest.status === 'ON_TRIP' && focusedRequest.liveLat != null && focusedRequest.liveLng != null
      ? { lat: focusedRequest.liveLat, lng: focusedRequest.liveLng }
      : focusedRequest
      ? { lat: focusedRequest.pickupLat, lng: focusedRequest.pickupLng }
      : liveOnTripRequests[0] && liveOnTripRequests[0].liveLat != null && liveOnTripRequests[0].liveLng != null
      ? { lat: liveOnTripRequests[0].liveLat, lng: liveOnTripRequests[0].liveLng }
      : DEFAULT_CENTER;

  if (!apiKey) {
    return (
      <div className={`${heightClass} w-full rounded-xl border border-slate-200 bg-slate-100 flex flex-col items-center justify-center p-6 text-center`}>
        <p className="text-sm font-medium text-slate-800">Google Maps API key is not configured yet.</p>
        <p className="text-xs text-slate-500 mt-1 max-w-sm">
          Set VITE_GOOGLE_MAPS_API_KEY in Secrets to enable live Google Maps, Routes, and Places Autocomplete.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className={`${heightClass} w-full rounded-xl overflow-hidden border border-slate-200 relative bg-slate-100`}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={center}
          defaultZoom={13}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          className="w-full h-full"
        >
          {focusedRequest && showRouteForFocused && (
            <>
              <RouteOverlay
                origin={{ lat: focusedRequest.pickupLat, lng: focusedRequest.pickupLng }}
                destination={{ lat: focusedRequest.dropoffLat, lng: focusedRequest.dropoffLng }}
                onRouteComputed={setRouteSummary}
              />
              <AdvancedMarker
                position={{ lat: focusedRequest.pickupLat, lng: focusedRequest.pickupLng }}
                title={`Pickup: ${focusedRequest.pickupAddress}`}
              >
                <Pin background="#d97706" borderColor="#92400e" glyphColor="#ffffff" glyphText="A" />
              </AdvancedMarker>
              <AdvancedMarker
                position={{ lat: focusedRequest.dropoffLat, lng: focusedRequest.dropoffLng }}
                title={`Destination: ${focusedRequest.dropoffAddress}`}
              >
                <Pin background="#dc2626" borderColor="#991b1b" glyphColor="#ffffff" glyphText="B" />
              </AdvancedMarker>
            </>
          )}

          {liveOnTripRequests.map((req) => (
            <AdvancedMarker
              key={req.id}
              position={{ lat: req.liveLat!, lng: req.liveLng! }}
              title={`${formatModeLabel(req.mode)} · ${req.assignedVehiclePlate || 'Active vehicle'}`}
            >
              <div className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-md border border-white/20 whitespace-nowrap">
                {req.assignedVehiclePlate || 'LIVE'} · {req.pickupEtaMins ?? 8}m
              </div>
            </AdvancedMarker>
          ))}
        </GoogleMap>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>
            Privacy by design · On-trip only ({liveOnTripRequests.length} active tracked) · Auto-off at completion
          </span>
        </div>
        {routeSummary && (
          <span className="font-mono tabular-nums text-slate-700">
            Route: {routeSummary.distanceKm} km · ~{routeSummary.durationMins} min
          </span>
        )}
      </div>
    </div>
  );
};
