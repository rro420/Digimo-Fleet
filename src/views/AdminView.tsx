import React, { useMemo, useState } from 'react';
import { Download, MapPin, Plus, X } from 'lucide-react';
import { FleetMap } from '../components/FleetMap';
import { addFleetVehicle } from '../lib/fleetStore';
import {
  formatModeLabel,
  formatStatusLabel,
  type DriverProfile,
  type MobilityMode,
  type MobilityRequest,
  type Vehicle,
  type VehicleCategory,
} from '../types/fleet';

interface AdminViewProps {
  vehicles: Vehicle[];
  drivers: DriverProfile[];
  requests: MobilityRequest[];
  onNotify: (message: string) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({
  vehicles,
  drivers,
  requests,
  onNotify,
}) => {
  const [modeFilter, setModeFilter] = useState<'ALL' | MobilityMode>('ALL');
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [mapExpanded, setMapExpanded] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Add Vehicle modal state
  const [plateNumber, setPlateNumber] = useState('');
  const [makeModel, setMakeModel] = useState('');
  const [category, setCategory] = useState<VehicleCategory>('EV_COMPACT');
  const [seats, setSeats] = useState(5);
  const [odometerKm, setOdometerKm] = useState(1200);
  const [fuelPercent, setFuelPercent] = useState(100);
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [vehicleError, setVehicleError] = useState<string | null>(null);

  const activeTripsCount = useMemo(
    () => requests.filter((r) => ['MATCHING', 'ASSIGNED', 'ON_TRIP'].includes(r.status)).length,
    [requests]
  );

  const availableCarsCount = useMemo(
    () => vehicles.filter((v) => v.status === 'AVAILABLE').length,
    [vehicles]
  );

  const utilizationPct = useMemo(() => {
    if (vehicles.length === 0) return 0;
    const inUse = vehicles.filter((v) => v.status === 'IN_USE').length;
    return Math.round(((inUse + activeTripsCount * 0.5) / Math.max(1, vehicles.length)) * 100);
  }, [vehicles, activeTripsCount]);

  const clampedUtilization = Math.min(100, utilizationPct);

  const filteredRequests = useMemo(() => {
    if (modeFilter === 'ALL') return requests;
    return requests.filter((r) => r.mode === modeFilter);
  }, [requests, modeFilter]);

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingVehicle(true);
    setVehicleError(null);
    try {
      await addFleetVehicle({
        plateNumber,
        makeModel,
        category,
        seats: Number(seats),
        odometerKm: Number(odometerKm),
        fuelPercent: Number(fuelPercent),
      });
      onNotify(`Vehicle ${plateNumber.toUpperCase()} added with QR pickup token.`);
      setShowAddVehicle(false);
      setPlateNumber('');
      setMakeModel('');
    } catch (err) {
      setVehicleError(err instanceof Error ? err.message : 'Unable to add vehicle.');
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleExportReport = async () => {
    setExporting(true);
    try {
      const response = await fetch('/api/reports/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: requests.map((r) => ({
            id: r.id,
            mode: r.mode,
            status: r.status,
            requesterName: r.requesterName,
            department: r.department,
            pickupAddress: r.pickupAddress,
            dropoffAddress: r.dropoffAddress,
            scheduledAt: r.scheduledAt,
            estimatedCost: r.estimatedCost,
            assignedDriverName: r.assignedDriverName,
            assignedVehiclePlate: r.assignedVehiclePlate,
            podRecipient: r.podRecipient,
          })),
        }),
      });
      if (!response.ok) throw new Error('Report export failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `digimo-fleet-report-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify(`Exported ${requests.length} fleet records to CSV.`);
    } catch {
      onNotify('Unable to export CSV report right now.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-violet-700">Admin Operational Cockpit</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
            One operational cockpit
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Fleet health, privacy-gated live activity, and quick actions in a single view.
          </p>
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums">
          {drivers.filter((d) => d.availability === 'AVAILABLE').length}/{drivers.length} drivers available
        </div>
      </div>

      {/* Top Cockpit KPI + Quick Actions Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-blue-600 text-white rounded-xl p-5 flex flex-col justify-between min-h-[124px]">
            <span className="text-4xl font-bold font-mono tabular-nums tracking-tight">
              {activeTripsCount}
            </span>
            <span className="text-xs font-semibold tracking-wide uppercase text-blue-100 mt-3">
              Active trips
            </span>
          </div>

          <div className="bg-emerald-600 text-white rounded-xl p-5 flex flex-col justify-between min-h-[124px]">
            <span className="text-4xl font-bold font-mono tabular-nums tracking-tight">
              {clampedUtilization}%
            </span>
            <span className="text-xs font-semibold tracking-wide uppercase text-emerald-100 mt-3">
              Utilization
            </span>
          </div>

          <div className="bg-amber-500 text-white rounded-xl p-5 flex flex-col justify-between min-h-[124px]">
            <span className="text-4xl font-bold font-mono tabular-nums tracking-tight">
              {availableCarsCount}
            </span>
            <span className="text-xs font-semibold tracking-wide uppercase text-amber-50 mt-3">
              Available cars
            </span>
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddVehicle(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold tracking-wide uppercase text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors min-h-[40px]"
          >
            <Plus className="w-4 h-4" />
            Add vehicle
          </button>
          <button
            type="button"
            onClick={() => setMapExpanded((v) => !v)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold tracking-wide uppercase text-slate-900 bg-amber-300 hover:bg-amber-400 rounded-xl transition-colors min-h-[40px]"
          >
            <MapPin className="w-4 h-4" />
            {mapExpanded ? 'Standard map height' : 'Expand live map'}
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportReport()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold tracking-wide uppercase text-white bg-violet-600 hover:bg-violet-700 rounded-xl transition-colors min-h-[40px] disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Exporting CSV...' : 'Export report'}
          </button>
        </div>
      </div>

      {/* Live Map Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Live on-trip fleet map</h2>
            <p className="text-xs text-slate-500">
              Displays active on-trip vehicles only. Completed and off-duty vehicles remain private.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(['ALL', 'RIDE_DRIVER', 'SELF_DRIVE', 'DELIVERY'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setModeFilter(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  modeFilter === m
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m === 'ALL' ? 'All modes' : formatModeLabel(m)}
              </button>
            ))}
          </div>
        </div>

        <FleetMap
          requests={filteredRequests}
          focusedRequest={filteredRequests.find((r) => r.status === 'ON_TRIP') ?? null}
          heightClass={mapExpanded ? 'h-[520px]' : 'h-[360px]'}
          showRouteForFocused={true}
        />
      </section>

      {/* Fleet Inventory & Movement Operations Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Fleet vehicles ({vehicles.length})</h2>
            <span className="text-xs text-slate-500">QR tokens ready for Self-Drive</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">QR Token</th>
                  <th className="py-3 px-4 text-right">Odometer</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {vehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 font-mono">{v.plateNumber}</div>
                      <div className="text-xs text-slate-500">
                        {v.makeModel} · {v.seats} seats · {v.fuelPercent}% charge/fuel
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{v.qrCodeToken}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                      {v.odometerKm.toLocaleString()} km
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          v.status === 'AVAILABLE'
                            ? 'text-emerald-700'
                            : v.status === 'IN_USE'
                            ? 'text-blue-700'
                            : 'text-amber-700'
                        }
                      >
                        {v.status === 'AVAILABLE'
                          ? 'Available'
                          : v.status === 'IN_USE'
                          ? 'In use'
                          : 'Maintenance'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Recent movements ({filteredRequests.length})</h2>
            <span className="text-xs text-slate-500">All departments</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Move</th>
                  <th className="py-3 px-4">Driver / Car</th>
                  <th className="py-3 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredRequests.slice(0, 8).map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 max-w-[220px]">
                      <div className="font-medium text-slate-900 truncate">
                        {r.pickupAddress} → {r.dropoffAddress}
                      </div>
                      <div className="text-xs text-slate-500">
                        {formatModeLabel(r.mode)} · {r.requesterName}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {r.assignedDriverName || 'Self-Drive'}
                      {r.assignedVehiclePlate ? ` · ${r.assignedVehiclePlate}` : ''}
                    </td>
                    <td className="py-3 px-4 text-right text-xs font-semibold whitespace-nowrap text-slate-800">
                      {formatStatusLabel(r.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Add Vehicle Modal */}
      {showAddVehicle && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-xl border border-slate-200 shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Add fleet vehicle</h2>
                <p className="text-xs text-slate-500">Automatically generates a Self-Drive QR pickup token.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddVehicle(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddVehicle} className="p-6 space-y-4">
              {vehicleError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {vehicleError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plate" className="block text-xs font-medium text-slate-700 mb-1.5">
                    License plate
                  </label>
                  <input
                    id="plate"
                    type="text"
                    value={plateNumber}
                    onChange={(e) => setPlateNumber(e.target.value)}
                    placeholder="DGM-890E"
                    className="w-full px-3 py-2.5 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="category" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Category
                  </label>
                  <select
                    id="category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as VehicleCategory)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="EV_COMPACT">EV Compact</option>
                    <option value="SEDAN">Sedan</option>
                    <option value="SUV">SUV</option>
                    <option value="VAN">Delivery Van</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="make-model" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Make & model
                </label>
                <input
                  id="make-model"
                  type="text"
                  value={makeModel}
                  onChange={(e) => setMakeModel(e.target.value)}
                  placeholder="Hyundai Ioniq 6"
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="seats" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Seats
                  </label>
                  <input
                    id="seats"
                    type="number"
                    min={1}
                    max={24}
                    value={seats}
                    onChange={(e) => setSeats(Number(e.target.value))}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="veh-odo" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Odometer km
                  </label>
                  <input
                    id="veh-odo"
                    type="number"
                    min={0}
                    value={odometerKm}
                    onChange={(e) => setOdometerKm(Number(e.target.value))}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="veh-fuel" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Fuel/EV %
                  </label>
                  <input
                    id="veh-fuel"
                    type="number"
                    min={0}
                    max={100}
                    value={fuelPercent}
                    onChange={(e) => setFuelPercent(Number(e.target.value))}
                    className="w-full px-3 py-2.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddVehicle(false)}
                  className="px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingVehicle}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-60"
                >
                  {savingVehicle ? 'Adding...' : 'Save vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
