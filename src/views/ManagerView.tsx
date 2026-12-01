import React, { useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { reviewMobilityRequest } from '../lib/fleetStore';
import {
  formatModeLabel,
  formatStatusLabel,
  type DriverProfile,
  type MobilityRequest,
  type Vehicle,
} from '../types/fleet';

interface ManagerViewProps {
  requests: MobilityRequest[];
  drivers: DriverProfile[];
  vehicles: Vehicle[];
  onNotify: (message: string) => void;
  onEmitSocket: (type: string, payload: Record<string, unknown>) => void;
}

export const ManagerView: React.FC<ManagerViewProps> = ({
  requests,
  drivers,
  vehicles,
  onNotify,
  onEmitSocket,
}) => {
  const [notesByReq, setNotesByReq] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'PENDING' | 'ACTIVE' | 'DONE'>('ALL');

  const pendingRequests = useMemo(
    () => requests.filter((r) => r.status === 'REQUESTED'),
    [requests]
  );

  const filteredActivity = useMemo(() => {
    if (filter === 'PENDING') return requests.filter((r) => r.status === 'REQUESTED');
    if (filter === 'ACTIVE') {
      return requests.filter((r) => ['APPROVED', 'MATCHING', 'ASSIGNED', 'ON_TRIP'].includes(r.status));
    }
    if (filter === 'DONE') {
      return requests.filter((r) => ['COMPLETED', 'REJECTED', 'CANCELLED'].includes(r.status));
    }
    return requests;
  }, [requests, filter]);

  const totalDeptCost = useMemo(
    () => requests.reduce((sum, r) => (r.status !== 'REJECTED' && r.status !== 'CANCELLED' ? sum + r.estimatedCost : sum), 0),
    [requests]
  );

  const handleDecision = async (req: MobilityRequest, decision: 'APPROVED' | 'REJECTED') => {
    setProcessingId(req.id);
    try {
      const note = notesByReq[req.id] ?? '';
      const res = await reviewMobilityRequest(req, decision, note, drivers, vehicles);
      onEmitSocket('trip:status', { requestId: req.id, status: res.nextStatus });
      if (decision === 'REJECTED') {
        onNotify(`Request by ${req.requesterName} declined.`);
      } else if (req.mode === 'SELF_DRIVE') {
        onNotify(`Approved Self-Drive reservation for ${req.requesterName}. QR pickup unlocked.`);
      } else {
        onNotify(
          res.matchedDriverName
            ? `Approved and dispatched to ${res.matchedDriverName}.`
            : 'Approved and queued for next available driver.'
        );
      }
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-amber-700">Manager Workspace</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 mt-0.5">
            Department approval, without the chase
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review purpose, schedule, and estimated cost in one decision lane.
          </p>
        </div>
        <div className="text-xs text-slate-600 font-mono tabular-nums">
          Department spend: <span className="font-semibold text-slate-900">${totalDeptCost.toFixed(2)}</span>
        </div>
      </div>

      {/* Pending Decision Lane */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Waiting for review ({pendingRequests.length})
          </h2>
        </div>

        {pendingRequests.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <p className="text-sm font-medium text-slate-800">All caught up</p>
            <p className="text-xs text-slate-500 mt-1">
              New Ride + Driver, Self-Drive, and Delivery requests appear here automatically.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {pendingRequests.map((req) => (
              <article
                key={req.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      <strong className="text-slate-900 font-semibold">{req.requesterName}</strong> · {req.department}
                    </span>
                    <span className="font-semibold text-amber-700">{formatModeLabel(req.mode)}</span>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {req.pickupAddress} → {req.dropoffAddress}
                    </h3>
                    <p className="text-sm text-slate-600 mt-1">{req.purpose}</p>
                    {req.packageDetails && (
                      <p className="text-xs text-slate-500 mt-1">Package: {req.packageDetails}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-100 text-xs">
                    <div>
                      <p className="text-slate-500">Time</p>
                      <p className="font-medium text-slate-900 mt-0.5">{req.scheduledAt}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Est. cost</p>
                      <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                        ${req.estimatedCost.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Detail</p>
                      <p className="font-medium text-slate-900 mt-0.5">
                        {req.mode === 'SELF_DRIVE'
                          ? req.assignedVehiclePlate || 'Pool car'
                          : req.mode === 'DELIVERY'
                          ? 'Courier'
                          : `${req.passengers ?? 1} pax`}
                      </p>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={notesByReq[req.id] ?? ''}
                    onChange={(e) => setNotesByReq((prev) => ({ ...prev, [req.id]: e.target.value }))}
                    placeholder="Optional manager note (visible to requester)"
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={processingId === req.id}
                    onClick={() => void handleDecision(req, 'APPROVED')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors min-h-[44px] disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    Approve & dispatch
                  </button>
                  <button
                    type="button"
                    disabled={processingId === req.id}
                    onClick={() => void handleDecision(req, 'REJECTED')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-medium text-red-700 border border-red-200 hover:bg-red-50 rounded-lg transition-colors min-h-[44px] disabled:opacity-60"
                  >
                    <X className="w-4 h-4" />
                    Decline
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Team Activity Ledger */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Team activity</h2>
            <p className="text-xs text-slate-500">Complete movement ledger across modes and approval outcomes.</p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
            {(['ALL', 'PENDING', 'ACTIVE', 'DONE'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  filter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'ALL' ? 'All' : tab === 'PENDING' ? 'Pending' : tab === 'ACTIVE' ? 'Active' : 'Closed'}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">Requester</th>
                <th className="py-3 px-4">Mode</th>
                <th className="py-3 px-4">Route & Purpose</th>
                <th className="py-3 px-4">Assignment</th>
                <th className="py-3 px-4 text-right">Est. Cost</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredActivity.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{req.requesterName}</div>
                    <div className="text-xs text-slate-500">{req.department}</div>
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                    {formatModeLabel(req.mode)}
                  </td>
                  <td className="py-3 px-4 max-w-xs">
                    <div className="text-slate-900 truncate">
                      {req.pickupAddress} → {req.dropoffAddress}
                    </div>
                    <div className="text-xs text-slate-500 truncate">{req.purpose}</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {req.assignedDriverName || (req.mode === 'SELF_DRIVE' ? 'Self-Drive' : 'Unassigned')}
                    {req.assignedVehiclePlate ? ` · ${req.assignedVehiclePlate}` : ''}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    ${req.estimatedCost.toFixed(2)}
                  </td>
                  <td className="py-3 px-4 text-right text-xs font-semibold whitespace-nowrap text-slate-700">
                    {formatStatusLabel(req.status)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
