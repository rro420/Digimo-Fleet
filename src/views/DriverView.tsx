import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Navigation,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { FleetMap } from '../components/FleetMap';
import { SignaturePad } from '../components/SignaturePad';
import {
  acceptDriverOffer,
  completeDriverTripOrDelivery,
  declineAndAutoRematch,
  startDriverTrip,
  updateDriverAvailability,
  updateLiveOnTripCoordinates,
} from '../lib/fleetStore';
import {
  formatModeLabel,
  formatStatusLabel,
  type DriverProfile,
  type MobilityRequest,
  type Vehicle,
} from '../types/fleet';

interface DriverViewProps {
  drivers: DriverProfile[];
  requests: MobilityRequest[];
  vehicles: Vehicle[];
  onNotify: (message: string) => void;
  onEmitSocket: (type: string, payload: Record<string, unknown>) => void;
}

export const DriverView: React.FC<DriverViewProps> = ({
  drivers,
  requests,
  vehicles,
  onNotify,
  onEmitSocket,
}) => {
  const [activeDriverId, setActiveDriverId] = useState<string>(() => drivers[0]?.id ?? 'drv_01');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [podRequest, setPodRequest] = useState<MobilityRequest | null>(null);
  const [podRecipient, setPodRecipient] = useState('');
  const [podNotes, setPodNotes] = useState('Delivered intact at reception desk');
  const [podSignature, setPodSignature] = useState<string | null>(null);

  const currentDriver = useMemo(
    () => drivers.find((d) => d.id === activeDriverId) ?? drivers[0] ?? null,
    [drivers, activeDriverId]
  );

  const driverOffers = useMemo(() => {
    if (!currentDriver) return [];
    return requests.filter(
      (r) =>
        r.mode !== 'SELF_DRIVE' &&
        r.status === 'MATCHING' &&
        (r.assignedDriverId === currentDriver.id || r.assignedDriverId === null)
    );
  }, [requests, currentDriver]);

  const activeTrips = useMemo(() => {
    if (!currentDriver) return [];
    return requests.filter(
      (r) =>
        r.assignedDriverId === currentDriver.id &&
        (r.status === 'ASSIGNED' || r.status === 'ON_TRIP')
    );
  }, [requests, currentDriver]);

  const completedToday = useMemo(() => {
    if (!currentDriver) return [];
    return requests.filter(
      (r) => r.assignedDriverId === currentDriver.id && r.status === 'COMPLETED'
    );
  }, [requests, currentDriver]);

  const primaryTrip = activeTrips[0] ?? driverOffers[0] ?? null;

  const handleToggleAvailability = async () => {
    if (!currentDriver) return;
    const next = currentDriver.availability === 'AVAILABLE' ? 'OFF_DUTY' : 'AVAILABLE';
    await updateDriverAvailability(currentDriver.id, next);
    onNotify(`${currentDriver.displayName} is now ${next === 'AVAILABLE' ? 'Available for dispatch' : 'Off duty'}.`);
  };

  const handleAccept = async (req: MobilityRequest) => {
    setBusyId(req.id);
    try {
      await acceptDriverOffer(req);
      onEmitSocket('trip:status', { requestId: req.id, status: 'ASSIGNED' });
      onNotify(`Trip accepted. Navigate to ${req.pickupAddress}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDeclineRematch = async (req: MobilityRequest) => {
    setBusyId(req.id);
    try {
      const { rematchedDriver } = await declineAndAutoRematch(req, drivers, vehicles);
      onEmitSocket('dispatch:rematch', {
        requestId: req.id,
        nextDriver: rematchedDriver?.displayName ?? null,
      });
      if (rematchedDriver) {
        onNotify(
          `Offer declined. Auto-rematched seamlessly to ${rematchedDriver.displayName} without restarting the request.`
        );
      } else {
        onNotify('Offer declined. No additional available drivers found — queued for dispatch pool.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleStartTrip = async (req: MobilityRequest) => {
    setBusyId(req.id);
    try {
      await startDriverTrip(req);
      onEmitSocket('telemetry:update', {
        requestId: req.id,
        status: 'ON_TRIP',
        lat: req.pickupLat,
        lng: req.pickupLng,
      });
      onNotify('Trip started. On-trip GPS tracking is now live for authorized viewers.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendGpsStep = async (req: MobilityRequest) => {
    if (req.status !== 'ON_TRIP') return;
    setBusyId(req.id);
    try {
      const curLat = req.liveLat ?? req.pickupLat;
      const curLng = req.liveLng ?? req.pickupLng;
      // Move 35% closer toward destination on live checkpoint update
      const nextLat = curLat + (req.dropoffLat - curLat) * 0.35;
      const nextLng = curLng + (req.dropoffLng - curLng) * 0.35;
      const nextEta = Math.max(2, (req.pickupEtaMins ?? 10) - 3);
      await updateLiveOnTripCoordinates(req, nextLat, nextLng, nextEta);
      onEmitSocket('telemetry:update', {
        requestId: req.id,
        status: 'ON_TRIP',
        lat: nextLat,
        lng: nextLng,
      });
      onNotify(`Live position updated · ETA ${nextEta} min.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCompleteRide = async (req: MobilityRequest) => {
    if (req.mode === 'DELIVERY') {
      setPodRequest(req);
      setPodRecipient(req.requesterName);
      setPodSignature(null);
      return;
    }
    setBusyId(req.id);
    try {
      await completeDriverTripOrDelivery(req);
      onEmitSocket('tracking:stopped', { requestId: req.id });
      onNotify('Trip completed. Location tracking automatically turned off.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePodSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!podRequest || !podRecipient.trim()) return;
    setBusyId(podRequest.id);
    try {
      await completeDriverTripOrDelivery(podRequest, {
        recipient: podRecipient.trim(),
        signatureData: podSignature,
        notes: podNotes.trim(),
      });
      onEmitSocket('tracking:stopped', { requestId: podRequest.id });
      onNotify(`Proof of delivery recorded for ${podRecipient.trim()}. Tracking auto-stopped.`);
      setPodRequest(null);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Driver Availability Control */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div>
          <p className="text-xs font-medium text-emerald-700">Driver Workspace</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-0.5">
            {currentDriver
              ? currentDriver.availability === 'AVAILABLE'
                ? "You're available"
                : currentDriver.availability === 'ON_TRIP'
                ? 'On active trip'
                : "You're off duty"
              : 'Driver console'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Clear requests, instant auto-rematch on decline, and automatic GPS shutoff after completion.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {drivers.length > 1 && (
            <select
              aria-label="Switch driver profile"
              value={currentDriver?.id ?? ''}
              onChange={(e) => setActiveDriverId(e.target.value)}
              className="px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
            >
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.displayName} ({d.availability})
                </option>
              ))}
            </select>
          )}

          {currentDriver && currentDriver.availability !== 'ON_TRIP' && (
            <button
              type="button"
              onClick={() => void handleToggleAvailability()}
              className={`px-4 py-2.5 text-sm font-semibold rounded-lg min-h-[44px] transition-colors whitespace-nowrap ${
                currentDriver.availability === 'AVAILABLE'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              {currentDriver.availability === 'AVAILABLE' ? 'Available · Go off duty' : 'Go available'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Offers & Active Job Queue */}
        <div className="lg:col-span-5 space-y-4">
          {/* Incoming Offers */}
          {driverOffers.map((offer) => (
            <section
              key={offer.id}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3 bg-emerald-600 text-white flex items-center justify-between">
                <span className="text-sm font-semibold">
                  New {formatModeLabel(offer.mode).toLowerCase()} · {offer.pickupEtaMins ?? 8} min away
                </span>
                <span className="text-xs font-mono opacity-90">{offer.assignedVehiclePlate || 'Fleet'}</span>
              </div>
              <div className="p-5 space-y-4">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">
                    {offer.requesterName} · {offer.department} · {offer.scheduledAt}
                  </p>
                  <h2 className="text-base font-bold text-slate-900">
                    {offer.pickupAddress} → {offer.dropoffAddress}
                  </h2>
                  <p className="text-sm text-slate-600">{offer.purpose}</p>
                  {offer.packageDetails && (
                    <p className="text-xs font-medium text-red-700">Cargo: {offer.packageDetails}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === offer.id}
                    onClick={() => void handleAccept(offer)}
                    className="flex-1 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg min-h-[44px] disabled:opacity-60"
                  >
                    Accept trip
                  </button>
                  <button
                    type="button"
                    disabled={busyId === offer.id}
                    onClick={() => void handleDeclineRematch(offer)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg min-h-[44px] disabled:opacity-60 whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Decline (Rematch)
                  </button>
                </div>
              </div>
            </section>
          ))}

          {/* Active Assigned / On-Trip Jobs */}
          {activeTrips.map((trip) => (
            <section key={trip.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-blue-700">
                  {formatModeLabel(trip.mode)} · {formatStatusLabel(trip.status)}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {trip.assignedVehiclePlate || 'Assigned'}
                </span>
              </div>

              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {trip.pickupAddress} → {trip.dropoffAddress}
                </h2>
                <p className="text-xs text-slate-600 mt-1">
                  {trip.mode === 'DELIVERY' ? 'Sender' : 'Passenger'}: {trip.requesterName} ({trip.department})
                </p>
                {trip.packageDetails && (
                  <p className="text-xs text-slate-700 mt-1">Package: {trip.packageDetails}</p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${trip.dropoffLat},${trip.dropoffLng}`)}&travelmode=driving`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg min-h-[44px]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Navigate in Maps
                </a>

                {trip.status === 'ASSIGNED' && (
                  <button
                    type="button"
                    disabled={busyId === trip.id}
                    onClick={() => void handleStartTrip(trip)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg min-h-[44px] disabled:opacity-60"
                  >
                    <Navigation className="w-4 h-4" />
                    Start trip (enable GPS)
                  </button>
                )}

                {trip.status === 'ON_TRIP' && (
                  <>
                    <button
                      type="button"
                      disabled={busyId === trip.id}
                      onClick={() => void handleSendGpsStep(trip)}
                      className="px-3.5 py-2.5 text-xs font-medium text-blue-700 border border-blue-200 hover:bg-blue-50 rounded-lg min-h-[44px]"
                    >
                      Update live GPS
                    </button>
                    <button
                      type="button"
                      disabled={busyId === trip.id}
                      onClick={() => void handleCompleteRide(trip)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg min-h-[44px] disabled:opacity-60"
                    >
                      {trip.mode === 'DELIVERY' ? (
                        <>
                          <PackageCheck className="w-4 h-4" />
                          Capture POD & finish
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Complete & stop GPS
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </section>
          ))}

          {driverOffers.length === 0 && activeTrips.length === 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">No active dispatch offers for {currentDriver?.displayName}</p>
              <p className="text-xs text-slate-500">
                Approve a Ride + Driver or Delivery request in the Manager view or switch driver profiles above.
              </p>
            </div>
          )}

          {/* Today's Completed Trips */}
          <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Completed today ({completedToday.length})
            </h3>
            {completedToday.length === 0 ? (
              <p className="text-xs text-slate-500">Completed trips and POD receipts will appear here.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-xs">
                {completedToday.map((t) => (
                  <li key={t.id} className="py-2.5 flex items-center justify-between gap-2">
                    <span className="truncate text-slate-800">
                      {t.pickupAddress} → {t.dropoffAddress}
                    </span>
                    <span className="text-emerald-700 font-medium shrink-0">Tracking off</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right: Route Preview & Live Map */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Pickup & route map</h2>
              <p className="text-xs text-slate-500">
                {primaryTrip
                  ? `${primaryTrip.pickupAddress} → ${primaryTrip.dropoffAddress}`
                  : 'Select or accept a trip to preview its Google Maps route.'}
              </p>
            </div>
          </div>

          <FleetMap
            requests={requests}
            focusedRequest={primaryTrip}
            heightClass="h-[420px]"
            showRouteForFocused={Boolean(primaryTrip)}
          />
        </section>
      </div>

      {/* Delivery Proof of Delivery Modal */}
      {podRequest && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Proof of Delivery (POD)</h2>
                <p className="text-xs text-slate-500">
                  {podRequest.dropoffAddress} · {podRequest.packageDetails || 'Corporate delivery'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPodRequest(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
                aria-label="Close POD modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePodSubmit} className="p-6 space-y-4">
              <div>
                <label htmlFor="pod-recipient" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Received by (full name)
                </label>
                <input
                  id="pod-recipient"
                  type="text"
                  value={podRecipient}
                  onChange={(e) => setPodRecipient(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <SignaturePad onChange={setPodSignature} />

              <div>
                <label htmlFor="pod-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Delivery handoff notes
                </label>
                <input
                  id="pod-notes"
                  type="text"
                  value={podNotes}
                  onChange={(e) => setPodNotes(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <p className="text-xs text-slate-600 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Submitting POD closes the delivery and turns off live tracking automatically.
              </p>

              <div className="flex items-center justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setPodRequest(null)}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === podRequest.id}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg disabled:opacity-60"
                >
                  {busyId === podRequest.id ? 'Saving...' : 'Confirm delivery'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
