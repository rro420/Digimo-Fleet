import { z } from 'zod';

export type UserRole = 'EMPLOYEE' | 'DRIVER' | 'MANAGER' | 'ADMIN';
export type DriverAvailability = 'AVAILABLE' | 'ON_TRIP' | 'OFF_DUTY';
export type VehicleCategory = 'SEDAN' | 'SUV' | 'VAN' | 'EV_COMPACT';
export type VehicleStatus = 'AVAILABLE' | 'IN_USE' | 'MAINTENANCE';
export type MobilityMode = 'RIDE_DRIVER' | 'SELF_DRIVE' | 'DELIVERY';
export type RequestStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'MATCHING'
  | 'ASSIGNED'
  | 'ON_TRIP'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export interface UserAccount {
  uid: string;
  email: string;
  name: string;
  department: string;
  role: UserRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DriverProfile {
  id: string;
  uid: string;
  displayName: string;
  department: string;
  availability: DriverAvailability;
  assignedVehicleId: string | null;
  assignedVehiclePlate: string | null;
  rating: number;
  completedTrips: number;
  isActive: boolean;
  updatedAt?: unknown;
}

export interface Vehicle {
  id: string;
  plateNumber: string;
  makeModel: string;
  category: VehicleCategory;
  seats: number;
  qrCodeToken: string;
  status: VehicleStatus;
  odometerKm: number;
  fuelPercent: number;
  activeTripId: string | null;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MobilityRequest {
  id: string;
  requesterUid: string;
  requesterName: string;
  department: string;
  mode: MobilityMode;
  status: RequestStatus;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  scheduledAt: string;
  purpose: string;
  estimatedCost: number;
  passengers: number | null;
  packageDetails: string | null;
  assignedDriverId: string | null;
  assignedDriverUid: string | null;
  assignedDriverName: string | null;
  assignedVehicleId: string | null;
  assignedVehiclePlate: string | null;
  declinedDriverIds: string[];
  managerDecisionNote: string | null;
  pickupEtaMins: number | null;
  liveLat: number | null;
  liveLng: number | null;
  pickupOdometerKm: number | null;
  returnOdometerKm: number | null;
  conditionNotes: string | null;
  podRecipient: string | null;
  podSignatureData: string | null;
  podNotes: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const CreateRequestInputSchema = z.object({
  mode: z.enum(['RIDE_DRIVER', 'SELF_DRIVE', 'DELIVERY']),
  department: z.string().trim().min(1).max(80),
  pickupAddress: z.string().trim().min(2).max(240),
  pickupLat: z.number().min(-90).max(90),
  pickupLng: z.number().min(-180).max(180),
  dropoffAddress: z.string().trim().min(2).max(240),
  dropoffLat: z.number().min(-90).max(90),
  dropoffLng: z.number().min(-180).max(180),
  scheduledAt: z.string().trim().min(4).max(64),
  purpose: z.string().trim().min(2).max(240),
  estimatedCost: z.number().min(0).max(50000),
  passengers: z.number().int().min(0).max(24).nullable(),
  packageDetails: z.string().trim().max(240).nullable(),
  assignedVehicleId: z.string().max(128).nullable(),
  assignedVehiclePlate: z.string().max(32).nullable(),
});

export type CreateRequestInput = z.infer<typeof CreateRequestInputSchema>;

export const CreateVehicleInputSchema = z.object({
  plateNumber: z.string().trim().min(2).max(32),
  makeModel: z.string().trim().min(2).max(100),
  category: z.enum(['SEDAN', 'SUV', 'VAN', 'EV_COMPACT']),
  seats: z.number().int().min(1).max(24),
  odometerKm: z.number().int().min(0).max(2000000),
  fuelPercent: z.number().int().min(0).max(100),
});

export type CreateVehicleInput = z.infer<typeof CreateVehicleInputSchema>;

export const FIVE_STEPS = [
  { key: 'REQUEST', number: 1, label: 'Request' },
  { key: 'APPROVE', number: 2, label: 'Approve' },
  { key: 'MATCH', number: 3, label: 'Match' },
  { key: 'TRACK', number: 4, label: 'Track' },
  { key: 'COMPLETE', number: 5, label: 'Complete' },
] as const;

export function getStepIndex(status: RequestStatus): number {
  switch (status) {
    case 'REQUESTED':
      return 0;
    case 'APPROVED':
      return 1;
    case 'MATCHING':
    case 'ASSIGNED':
      return 2;
    case 'ON_TRIP':
      return 3;
    case 'COMPLETED':
      return 4;
    case 'REJECTED':
    case 'CANCELLED':
    default:
      return -1;
  }
}

export function formatModeLabel(mode: MobilityMode): string {
  switch (mode) {
    case 'RIDE_DRIVER':
      return 'Ride + Driver';
    case 'SELF_DRIVE':
      return 'Self-Drive';
    case 'DELIVERY':
      return 'Delivery';
  }
}

export function formatStatusLabel(status: RequestStatus): string {
  switch (status) {
    case 'REQUESTED':
      return 'Pending Approval';
    case 'APPROVED':
      return 'Approved';
    case 'MATCHING':
      return 'Matching Driver';
    case 'ASSIGNED':
      return 'Driver Assigned';
    case 'ON_TRIP':
      return 'On Trip · Live';
    case 'COMPLETED':
      return 'Completed';
    case 'REJECTED':
      return 'Declined';
    case 'CANCELLED':
      return 'Cancelled';
  }
}

export function selectNextAvailableDriver(
  drivers: DriverProfile[],
  declinedIds: string[]
): DriverProfile | null {
  const excluded = new Set(declinedIds);
  const candidates = drivers
    .filter((d) => d.isActive && d.availability === 'AVAILABLE' && !excluded.has(d.id))
    .sort((a, b) => a.completedTrips - b.completedTrips || b.rating - a.rating);
  return candidates[0] ?? null;
}

export function estimateTripCost(
  mode: MobilityMode,
  pickupLat: number,
  pickupLng: number,
  dropoffLat: number,
  dropoffLng: number
): number {
  const km = haversineKm(pickupLat, pickupLng, dropoffLat, dropoffLng);
  const effectiveKm = Math.max(2, km * 1.25);
  if (mode === 'SELF_DRIVE') {
    return Math.round((8 + effectiveKm * 0.65) * 100) / 100;
  }
  if (mode === 'DELIVERY') {
    return Math.round((12 + effectiveKm * 1.1) * 100) / 100;
  }
  return Math.round((15 + effectiveKm * 1.45) * 100) / 100;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
