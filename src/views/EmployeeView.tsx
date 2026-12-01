import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Car,
  CheckCircle2,
  MapPin,
  Package,
  QrCode,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { FleetMap } from '../components/FleetMap';
import { PlaceAutocompleteInput, type SelectedLocation } from '../components/PlaceAutocompleteInput';
import { StepRail } from '../components/StepRail';
import {
  cancelPendingRequest,
  checkInSelfDriveQr,
  createMobilityRequest,
  returnSelfDriveQr,
} from '../lib/fleetStore';
import {
  estimateTripCost,
  formatModeLabel,
  formatStatusLabel,
  type MobilityMode,
  type MobilityRequest,
  type UserAccount,
  type Vehicle,
} from '../types/fleet';

interface EmployeeViewProps {
  user: UserAccount;
  requests: MobilityRequest[];
  vehicles: Vehicle[];
  onNotify: (message: string) => void;
  onEmitSocket: (type: string, payload: Record<string, unknown>) => void;
}

export const EmployeeView: React.FC<EmployeeViewProps> = ({
  user,
  requests,
  vehicles,
  onNotify,
  onEmitSocket,
}) => {
  const [bookingMode, setBookingMode] = useState<MobilityMode | null>(null);
  const [pickup, setPickup] = useState<SelectedLocation | null>({
    address: 'Digimo HQ · Building A',
    lat: 37.7897,
    lng: -122.3972,
  });
  const [dropoff, setDropoff] = useState<SelectedLocation | null>(null);
  const [scheduledAt, setScheduledAt] = useState('Today · 14:30');
  const [purpose, setPurpose] = useState('');
  const [passengers, setPassengers] = useState(1);
  const [packageDetails, setPackageDetails] = useState('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Self-Drive QR modal state
  const [qrModal, setQrModal] = useState<{
    type: 'PICKUP' | 'RETURN';
    request: MobilityRequest;
  } | null>(null);
  const [qrTokenInput, setQrTokenInput] = useState('');
  const [odometerInput, setOdometerInput] = useState('');
  const [fuelInput, setFuelInput] = useState('85');
  const [conditionNotes, setConditionNotes] = useState('');
  const [qrError, setQrError] = useState<string | null>(null);

  // Live Tracking selection
  const [trackedRequestId, setTrackedRequestId] = useState<string | null>(null);

  const availableVehicles = useMemo(
    () => vehicles.filter((v) => v.status === 'AVAILABLE'),
    [vehicles]
  );

  const myRequests = useMemo(() => {
    const owned = requests.filter((r) => r.requesterUid === user.uid);
    return owned.length > 0 ? owned : requests;
  }, [requests, user.uid]);

  const trackedRequest = useMemo(() => {
    if (trackedRequestId) {
      return myRequests.find((r) => r.id === trackedRequestId) ?? null;
    }
    return myRequests.find((r) => r.status === 'ON_TRIP') ?? null;
  }, [myRequests, trackedRequestId]);

  const estimatedCost = useMemo(() => {
    if (!bookingMode || !pickup || !dropoff) return 0;
    return estimateTripCost(bookingMode, pickup.lat, pickup.lng, dropoff.lat, dropoff.lng);
  }, [bookingMode, pickup, dropoff]);

  const firstName = user.name.split(' ')[0] || 'there';

  const openBooking = (mode: MobilityMode) => {
    setBookingMode(mode);
    setFormError(null);
    if (mode === 'SELF_DRIVE' && availableVehicles[0]) {
      setSelectedVehicleId(availableVehicles[0].id);
    }
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingMode) return;
    if (!pickup || !dropoff) {
      setFormError('Select both a pickup location and a destination.');
      return;
    }
    if (purpose.trim().length < 2) {
      setFormError('Enter a brief purpose for manager approval.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    try {
      const chosenVehicle =
        bookingMode === 'SELF_DRIVE'
          ? vehicles.find((v) => v.id === selectedVehicleId) ?? null
          : null;

      const reqId = await createMobilityRequest(user.uid, user.name, {
        mode: bookingMode,
        department: user.department,
        pickupAddress: pickup.address,
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropoffAddress: dropoff.address,
        dropoffLat: dropoff.lat,
        dropoffLng: dropoff.lng,
        scheduledAt: scheduledAt.trim() || 'Today · ASAP',
        purpose: purpose.trim(),
        estimatedCost: estimatedCost || 18,
        passengers: bookingMode === 'DELIVERY' ? 0 : passengers,
        packageDetails: bookingMode === 'DELIVERY' ? packageDetails.trim() || 'Standard parcel' : null,
        assignedVehicleId: chosenVehicle?.id ?? null,
        assignedVehiclePlate: chosenVehicle?.plateNumber ?? null,
      });

      onEmitSocket('trip:status', { requestId: reqId, status: 'REQUESTED', mode: bookingMode });
      onNotify(`${formatModeLabel(bookingMode)} request submitted for manager approval.`);
      setBookingMode(null);
      setPurpose('');
      setPackageDetails('');
      setDropoff(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const openQrFlow = (type: 'PICKUP' | 'RETURN', request: MobilityRequest) => {
    const vehicle = vehicles.find((v) => v.id === request.assignedVehicleId);
    setQrModal({ type, request });
    setQrTokenInput(vehicle?.qrCodeToken ?? '');
    setOdometerInput(String((vehicle?.odometerKm ?? 14000) + (type === 'RETURN' ? 18 : 0)));
    setFuelInput(String(vehicle?.fuelPercent ?? 85));
    setConditionNotes(type === 'PICKUP' ? 'Exterior & tires verified clean' : 'Parked in Garage Level 2 · Clean');
    setQrError(null);
  };

  const handleQrSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrModal) return;
    const vehicle = vehicles.find((v) => v.id === qrModal.request.assignedVehicleId);
    if (!vehicle) {
      setQrError('Assigned vehicle not found in fleet registry.');
      return;
    }

    setSubmitting(true);
    setQrError(null);
    try {
      if (qrModal.type === 'PICKUP') {
        await checkInSelfDriveQr(
          qrModal.request,
          vehicle,
          qrTokenInput,
          Number(odometerInput) || vehicle.odometerKm,
          conditionNotes
        );
        onEmitSocket('trip:status', { requestId: qrModal.request.id, status: 'ON_TRIP' });
        onNotify(`QR verified for ${vehicle.plateNumber}. Trip started and on-trip tracking enabled.`);
      } else {
        await returnSelfDriveQr(
          qrModal.request,
          vehicle,
          Number(odometerInput) || vehicle.odometerKm + 10,
          Number(fuelInput) || 80,
          conditionNotes
        );
        onEmitSocket('tracking:stopped', { requestId: qrModal.request.id });
        onNotify(`Vehicle ${vehicle.plateNumber} returned. Live tracking turned off automatically.`);
      }
      setQrModal(null);
    } catch (err) {
      setQrError(err instanceof Error ? err.message : 'QR verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (reqId: string) => {
    await cancelPendingRequest(reqId);
    onNotify('Pending request cancelled.');
  };

  return (
    <div className="space-y-8">
      {/* Greeting & Three Simple Choices */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-blue-700">Employee Workspace</p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
              Good morning, {firstName}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Choose the mode that fits the moment — every move follows the same five-step flow.
            </p>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {availableVehicles.length} pool vehicles ready
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => openBooking('RIDE_DRIVER')}
            className="group text-left bg-blue-600 hover:bg-blue-700 text-white rounded-xl p-5 transition-colors flex flex-col justify-between min-h-[152px]"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-mono opacity-80">01</span>
              <span className="w-9 h-9 rounded-lg bg-slate-900/25 flex items-center justify-center">
                <UserCheck className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold tracking-tight">Ride + Driver</h2>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="text-sm text-blue-100 mt-1">Book a driver-led corporate trip with auto-rematch.</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openBooking('SELF_DRIVE')}
            className="group text-left bg-amber-300 hover:bg-amber-400 text-slate-900 rounded-xl p-5 transition-colors flex flex-col justify-between min-h-[152px]"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-mono text-slate-800/80">02</span>
              <span className="w-9 h-9 rounded-lg bg-white/80 flex items-center justify-center text-slate-900">
                <Car className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold tracking-tight">Self-Drive</h2>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="text-sm text-slate-800 mt-1">Reserve a company vehicle with QR pickup & return.</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openBooking('DELIVERY')}
            className="group text-left bg-red-500 hover:bg-red-600 text-white rounded-xl p-5 transition-colors flex flex-col justify-between min-h-[152px]"
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-mono opacity-85">03</span>
              <span className="w-9 h-9 rounded-lg bg-slate-900/25 flex items-center justify-center">
                <Package className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold tracking-tight">Delivery</h2>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
              </div>
              <p className="text-sm text-red-50 mt-1">Move parcels across sites with signature proof of delivery.</p>
            </div>
          </button>
        </div>
      </section>

      {/* Live Tracking & My Activity Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: My Activity List */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">My activity</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live status across Request, Approve, Match, Track, and Complete.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {myRequests.length} {myRequests.length === 1 ? 'trip' : 'trips'}
            </span>
          </div>

          {myRequests.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm font-medium text-slate-800">No mobility requests yet</p>
              <p className="text-xs text-slate-500">
                Choose Ride + Driver, Self-Drive, or Delivery above to create your first booking.
              </p>
              <button
                type="button"
                onClick={() => openBooking('RIDE_DRIVER')}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700"
              >
                Book first ride
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {myRequests.map((req) => (
                <div key={req.id} className="p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                        <span className="font-semibold text-slate-900">{formatModeLabel(req.mode)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{req.scheduledAt}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">${req.estimatedCost.toFixed(2)}</span>
                        {req.assignedVehiclePlate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-700">{req.assignedVehiclePlate}</span>
                          </>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 truncate">
                        {req.pickupAddress} → {req.dropoffAddress}
                      </h3>
                      <p className="text-xs text-slate-600">{req.purpose}</p>
                      {req.declinedDriverIds.length > 0 && req.status === 'MATCHING' && (
                        <p className="text-xs text-amber-700 font-medium">
                          Auto-rematched ({req.declinedDriverIds.length} prior decline handled automatically) — awaiting {req.assignedDriverName || 'next driver'}.
                        </p>
                      )}
                      {req.assignedDriverName && req.mode !== 'SELF_DRIVE' && (
                        <p className="text-xs text-slate-500">
                          Driver: <span className="font-medium text-slate-800">{req.assignedDriverName}</span>
                          {req.pickupEtaMins ? ` · ETA ${req.pickupEtaMins} min` : ''}
                        </p>
                      )}
                      {req.podRecipient && (
                        <p className="text-xs text-emerald-700 font-medium">
                          Delivered to {req.podRecipient} · Proof captured
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-semibold whitespace-nowrap ${
                          req.status === 'ON_TRIP'
                            ? 'text-blue-700'
                            : req.status === 'COMPLETED'
                            ? 'text-emerald-700'
                            : req.status === 'REJECTED' || req.status === 'CANCELLED'
                            ? 'text-red-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {formatStatusLabel(req.status)}
                      </span>
                    </div>
                  </div>

                  <StepRail status={req.status} />

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {req.status === 'ON_TRIP' && (
                      <button
                        type="button"
                        onClick={() => setTrackedRequestId(req.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 min-h-[40px]"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Focus live map
                      </button>
                    )}

                    {req.mode === 'SELF_DRIVE' && req.status === 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => openQrFlow('PICKUP', req)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-amber-300 rounded-lg hover:bg-amber-400 min-h-[40px]"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        Scan QR & start drive
                      </button>
                    )}

                    {req.mode === 'SELF_DRIVE' && req.status === 'ON_TRIP' && (
                      <button
                        type="button"
                        onClick={() => openQrFlow('RETURN', req)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 min-h-[40px]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Return car & stop tracking
                      </button>
                    )}

                    {req.status === 'REQUESTED' && (
                      <button
                        type="button"
                        onClick={() => void handleCancel(req.id)}
                        className="px-3 py-2 text-xs font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50 min-h-[40px]"
                      >
                        Cancel request
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right: On-Trip Live Map Card */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Live when it matters</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {trackedRequest && trackedRequest.status === 'ON_TRIP'
                  ? `${formatModeLabel(trackedRequest.mode)} · ${trackedRequest.assignedVehiclePlate || 'Active vehicle'} en route`
                  : 'Location sharing turns on strictly during active trips and switches off at completion.'}
              </p>
            </div>
          </div>

          <FleetMap
            requests={myRequests}
            focusedRequest={trackedRequest}
            heightClass="h-[340px]"
            showRouteForFocused={Boolean(trackedRequest)}
          />

          <div className="grid grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
            <div>
              <p className="font-semibold text-emerald-700">On-trip only</p>
              <p className="text-slate-500 mt-0.5">Starts at trip begin.</p>
            </div>
            <div>
              <p className="font-semibold text-violet-700">Role-based</p>
              <p className="text-slate-500 mt-0.5">Authorized views only.</p>
            </div>
            <div>
              <p className="font-semibold text-red-700">Auto-off</p>
              <p className="text-slate-500 mt-0.5">Cleared on completion.</p>
            </div>
          </div>
        </section>
      </div>

      {/* Booking Modal */}
      {bookingMode && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  New {formatModeLabel(bookingMode)} Request
                </h2>
                <p className="text-xs text-slate-500">
                  Step 1 of 5 · Routes directly to department manager review.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingMode(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
                aria-label="Close booking form"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitBooking} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <PlaceAutocompleteInput
                id="pickup-location"
                label="Pickup location"
                placeholder="Search address or select office site"
                value={pickup}
                onSelect={setPickup}
              />

              <PlaceAutocompleteInput
                id="dropoff-location"
                label="Destination"
                placeholder="Search destination via Google Places"
                value={dropoff}
                onSelect={setDropoff}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="scheduled-at" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Pickup time
                  </label>
                  <input
                    id="scheduled-at"
                    type="text"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    placeholder="Today · 14:30"
                    required
                  />
                </div>

                {bookingMode === 'RIDE_DRIVER' && (
                  <div>
                    <label htmlFor="passengers" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Passengers
                    </label>
                    <input
                      id="passengers"
                      type="number"
                      min={1}
                      max={12}
                      value={passengers}
                      onChange={(e) => setPassengers(Number(e.target.value))}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                )}

                {bookingMode === 'SELF_DRIVE' && (
                  <div>
                    <label htmlFor="vehicle-select" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Reserve pool vehicle
                    </label>
                    <select
                      id="vehicle-select"
                      value={selectedVehicleId}
                      onChange={(e) => setSelectedVehicleId(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {availableVehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.plateNumber} · {v.makeModel} ({v.fuelPercent}%)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {bookingMode === 'DELIVERY' && (
                  <div>
                    <label htmlFor="package-details" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Package details
                    </label>
                    <input
                      id="package-details"
                      type="text"
                      value={packageDetails}
                      onChange={(e) => setPackageDetails(e.target.value)}
                      placeholder="e.g. 2 boxes · Signed contracts"
                      className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="trip-purpose" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Business purpose (shown to manager)
                </label>
                <input
                  id="trip-purpose"
                  type="text"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Client site visit, studio transfer, or warehouse drop"
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div className="flex items-center justify-between px-4 py-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <span className="text-slate-600">Estimated department cost</span>
                <span className="font-mono font-semibold text-sm text-slate-900 tabular-nums">
                  ${estimatedCost > 0 ? estimatedCost.toFixed(2) : '18.00'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setBookingMode(null)}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? 'Submitting...' : 'Submit request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Self-Drive QR Pickup / Return Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-amber-600" />
                <h2 className="text-base font-bold text-slate-900">
                  {qrModal.type === 'PICKUP' ? 'Scan & drive check-in' : 'Return vehicle & close'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
                aria-label="Close QR dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleQrSubmit} className="p-6 space-y-4">
              {qrError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {qrError}
                </div>
              )}

              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
                <p className="font-semibold text-slate-900">
                  Vehicle: {qrModal.request.assignedVehiclePlate}
                </p>
                <p className="text-slate-600 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  {qrModal.type === 'PICKUP'
                    ? 'On-trip tracking begins only after QR verification.'
                    : 'Returning the vehicle automatically shuts off GPS tracking.'}
                </p>
              </div>

              {qrModal.type === 'PICKUP' && (
                <div>
                  <label htmlFor="qr-token" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Vehicle QR code token
                  </label>
                  <input
                    id="qr-token"
                    type="text"
                    value={qrTokenInput}
                    onChange={(e) => setQrTokenInput(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm font-mono border border-slate-300 rounded-lg"
                    required
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="odometer" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Odometer (km)
                  </label>
                  <input
                    id="odometer"
                    type="number"
                    value={odometerInput}
                    onChange={(e) => setOdometerInput(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                {qrModal.type === 'RETURN' && (
                  <div>
                    <label htmlFor="fuel-pct" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Fuel / Charge (%)
                    </label>
                    <input
                      id="fuel-pct"
                      type="number"
                      min={0}
                      max={100}
                      value={fuelInput}
                      onChange={(e) => setFuelInput(e.target.value)}
                      className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="condition-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Condition check notes
                </label>
                <input
                  id="condition-notes"
                  type="text"
                  value={conditionNotes}
                  onChange={(e) => setConditionNotes(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setQrModal(null)}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`px-5 py-2.5 text-sm font-semibold rounded-lg disabled:opacity-60 ${
                    qrModal.type === 'PICKUP'
                      ? 'bg-amber-300 hover:bg-amber-400 text-slate-900'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {submitting
                    ? 'Saving...'
                    : qrModal.type === 'PICKUP'
                    ? 'Confirm QR & drive'
                    : 'Complete return'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
