import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  CreateRequestInputSchema,
  CreateVehicleInputSchema,
  selectNextAvailableDriver,
  type CreateRequestInput,
  type CreateVehicleInput,
  type DriverAvailability,
  type DriverProfile,
  type MobilityRequest,
  type UserAccount,
  type Vehicle,
} from '../types/fleet';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function syncUserAccount(
  uid: string,
  email: string,
  displayName: string | null
): Promise<UserAccount> {
  const userPath = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserAccount;
    }
    const isAdminEmail = email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    const payload = {
      uid,
      email,
      name: (displayName || email.split('@')[0] || 'Digimo User').slice(0, 120),
      department: isAdminEmail ? 'Fleet Operations' : 'Product & Ops',
      role: isAdminEmail ? 'ADMIN' : 'EMPLOYEE',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      uid,
      email,
      name: payload.name,
      department: payload.department,
      role: payload.role as UserAccount['role'],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function seedInitialFleetIfEmpty(adminUid: string, adminName: string): Promise<void> {
  try {
    const vehiclesSnap = await getDocs(
      query(collection(db, 'vehicles'), where('isActive', '==', true))
    );
    if (!vehiclesSnap.empty) {
      return;
    }

    const batch = writeBatch(db);

    const vehicles: Omit<Vehicle, 'createdAt' | 'updatedAt'>[] = [
      {
        id: 'veh_ev_01',
        plateNumber: 'DGM-401E',
        makeModel: 'Hyundai Ioniq 5',
        category: 'EV_COMPACT',
        seats: 5,
        qrCodeToken: 'QR-DGM-401E',
        status: 'AVAILABLE',
        odometerKm: 14280,
        fuelPercent: 92,
        activeTripId: null,
        isActive: true,
      },
      {
        id: 'veh_sd_02',
        plateNumber: 'DGM-218S',
        makeModel: 'Toyota Camry Hybrid',
        category: 'SEDAN',
        seats: 5,
        qrCodeToken: 'QR-DGM-218S',
        status: 'IN_USE',
        odometerKm: 31850,
        fuelPercent: 78,
        activeTripId: 'req_live_01',
        isActive: true,
      },
      {
        id: 'veh_vn_03',
        plateNumber: 'DGM-775V',
        makeModel: 'Ford E-Transit Cargo',
        category: 'VAN',
        seats: 2,
        qrCodeToken: 'QR-DGM-775V',
        status: 'AVAILABLE',
        odometerKm: 22190,
        fuelPercent: 86,
        activeTripId: null,
        isActive: true,
      },
      {
        id: 'veh_su_04',
        plateNumber: 'DGM-512X',
        makeModel: 'Kia EV9 Fleet',
        category: 'SUV',
        seats: 7,
        qrCodeToken: 'QR-DGM-512X',
        status: 'AVAILABLE',
        odometerKm: 9840,
        fuelPercent: 95,
        activeTripId: null,
        isActive: true,
      },
    ];

    for (const v of vehicles) {
      batch.set(doc(db, 'vehicles', v.id), {
        ...v,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const drivers: Omit<DriverProfile, 'updatedAt'>[] = [
      {
        id: 'drv_01',
        uid: adminUid,
        displayName: 'Marcus Vance',
        department: 'Fleet Operations',
        availability: 'AVAILABLE',
        assignedVehicleId: 'veh_ev_01',
        assignedVehiclePlate: 'DGM-401E',
        rating: 4.9,
        completedTrips: 142,
        isActive: true,
      },
      {
        id: 'drv_02',
        uid: 'driver_demo_priya',
        displayName: 'Priya Nair',
        department: 'Fleet Operations',
        availability: 'AVAILABLE',
        assignedVehicleId: 'veh_su_04',
        assignedVehiclePlate: 'DGM-512X',
        rating: 4.95,
        completedTrips: 118,
        isActive: true,
      },
      {
        id: 'drv_03',
        uid: 'driver_demo_tomas',
        displayName: 'Tomas Alvarez',
        department: 'Logistics',
        availability: 'ON_TRIP',
        assignedVehicleId: 'veh_sd_02',
        assignedVehiclePlate: 'DGM-218S',
        rating: 4.85,
        completedTrips: 164,
        isActive: true,
      },
    ];

    for (const d of drivers) {
      batch.set(doc(db, 'drivers', d.id), {
        ...d,
        updatedAt: serverTimestamp(),
      });
    }

    const seedRequests: Omit<MobilityRequest, 'createdAt' | 'updatedAt'>[] = [
      {
        id: 'req_live_01',
        requesterUid: adminUid,
        requesterName: adminName,
        department: 'Engineering',
        mode: 'RIDE_DRIVER',
        status: 'ON_TRIP',
        pickupAddress: 'Digimo HQ · Building A',
        pickupLat: 37.7897,
        pickupLng: -122.3972,
        dropoffAddress: 'Regional Hub · Bay Terminal',
        dropoffLat: 37.7749,
        dropoffLng: -122.4194,
        scheduledAt: 'Today · 09:30',
        purpose: 'Quarterly partner review and equipment handoff',
        estimatedCost: 24.5,
        passengers: 2,
        packageDetails: null,
        assignedDriverId: 'drv_03',
        assignedDriverUid: 'driver_demo_tomas',
        assignedDriverName: 'Tomas Alvarez',
        assignedVehicleId: 'veh_sd_02',
        assignedVehiclePlate: 'DGM-218S',
        declinedDriverIds: [],
        managerDecisionNote: 'Approved for Q4 partner sync',
        pickupEtaMins: 6,
        liveLat: 37.7825,
        liveLng: -122.4081,
        pickupOdometerKm: null,
        returnOdometerKm: null,
        conditionNotes: null,
        podRecipient: null,
        podSignatureData: null,
        podNotes: null,
      },
      {
        id: 'req_pending_02',
        requesterUid: adminUid,
        requesterName: 'Maya Chen',
        department: 'Product Design',
        mode: 'RIDE_DRIVER',
        status: 'REQUESTED',
        pickupAddress: 'Digimo HQ · Main Lobby',
        pickupLat: 37.7897,
        pickupLng: -122.3972,
        dropoffAddress: 'West Campus · Studio 4',
        dropoffLat: 37.7689,
        dropoffLng: -122.4312,
        scheduledAt: 'Today · 11:15',
        purpose: 'Client prototype workshop & usability testing',
        estimatedCost: 28.0,
        passengers: 3,
        packageDetails: null,
        assignedDriverId: null,
        assignedDriverUid: null,
        assignedDriverName: null,
        assignedVehicleId: null,
        assignedVehiclePlate: null,
        declinedDriverIds: [],
        managerDecisionNote: null,
        pickupEtaMins: null,
        liveLat: null,
        liveLng: null,
        pickupOdometerKm: null,
        returnOdometerKm: null,
        conditionNotes: null,
        podRecipient: null,
        podSignatureData: null,
        podNotes: null,
      },
      {
        id: 'req_self_03',
        requesterUid: adminUid,
        requesterName: adminName,
        department: 'Operations',
        mode: 'SELF_DRIVE',
        status: 'APPROVED',
        pickupAddress: 'Digimo HQ · Garage Level 2',
        pickupLat: 37.7897,
        pickupLng: -122.3972,
        dropoffAddress: 'North Site · Innovation Annex',
        dropoffLat: 37.8044,
        dropoffLng: -122.4158,
        scheduledAt: 'Today · 13:00',
        purpose: 'Facility audit and vendor walkthrough',
        estimatedCost: 14.2,
        passengers: 1,
        packageDetails: null,
        assignedDriverId: null,
        assignedDriverUid: null,
        assignedDriverName: null,
        assignedVehicleId: 'veh_ev_01',
        assignedVehiclePlate: 'DGM-401E',
        declinedDriverIds: [],
        managerDecisionNote: 'Vehicle DGM-401E cleared for QR pickup',
        pickupEtaMins: null,
        liveLat: null,
        liveLng: null,
        pickupOdometerKm: null,
        returnOdometerKm: null,
        conditionNotes: null,
        podRecipient: null,
        podSignatureData: null,
        podNotes: null,
      },
      {
        id: 'req_match_04',
        requesterUid: adminUid,
        requesterName: 'Jordan Lee',
        department: 'IT Support',
        mode: 'DELIVERY',
        status: 'MATCHING',
        pickupAddress: 'Digimo HQ · Mailroom Dock',
        pickupLat: 37.7897,
        pickupLng: -122.3972,
        dropoffAddress: 'South Warehouse · Receiving Bay 3',
        dropoffLat: 37.7618,
        dropoffLng: -122.3924,
        scheduledAt: 'Today · 10:45',
        purpose: 'Urgent hardware replacement crates',
        estimatedCost: 19.5,
        passengers: 0,
        packageDetails: '3 sealed laptop cartons · Fragile · 14kg',
        assignedDriverId: 'drv_01',
        assignedDriverUid: adminUid,
        assignedDriverName: 'Marcus Vance',
        assignedVehicleId: 'veh_vn_03',
        assignedVehiclePlate: 'DGM-775V',
        declinedDriverIds: [],
        managerDecisionNote: 'Priority IT courier approved',
        pickupEtaMins: 8,
        liveLat: null,
        liveLng: null,
        pickupOdometerKm: null,
        returnOdometerKm: null,
        conditionNotes: null,
        podRecipient: null,
        podSignatureData: null,
        podNotes: null,
      },
    ];

    for (const r of seedRequests) {
      batch.set(doc(db, 'requests', r.id), {
        ...r,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedInitialFleet');
  }
}

export function subscribeVehicles(
  onData: (vehicles: Vehicle[]) => void
): Unsubscribe {
  const q = query(collection(db, 'vehicles'), where('isActive', '==', true));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as Vehicle);
      onData(items.sort((a, b) => a.plateNumber.localeCompare(b.plateNumber)));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'vehicles')
  );
}

export function subscribeDrivers(
  onData: (drivers: DriverProfile[]) => void
): Unsubscribe {
  const q = query(collection(db, 'drivers'), where('isActive', '==', true));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as DriverProfile);
      onData(items.sort((a, b) => a.displayName.localeCompare(b.displayName)));
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'drivers')
  );
}

export function subscribeRequests(
  uid: string,
  isAdmin: boolean,
  onData: (requests: MobilityRequest[]) => void
): Unsubscribe {
  const baseCol = collection(db, 'requests');
  const q = isAdmin
    ? query(baseCol, orderBy('createdAt', 'desc'))
    : query(baseCol, where('requesterUid', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => d.data() as MobilityRequest);
      onData(items);
    },
    (error) => handleFirestoreError(error, OperationType.LIST, 'requests')
  );
}

export async function createMobilityRequest(
  requesterUid: string,
  requesterName: string,
  rawInput: CreateRequestInput
): Promise<string> {
  const parsed = CreateRequestInputSchema.parse(rawInput);
  const id = makeSafeId('req');
  const path = `requests/${id}`;
  try {
    await setDoc(doc(db, 'requests', id), {
      id,
      requesterUid,
      requesterName: requesterName.slice(0, 120),
      department: parsed.department,
      mode: parsed.mode,
      status: 'REQUESTED',
      pickupAddress: parsed.pickupAddress,
      pickupLat: parsed.pickupLat,
      pickupLng: parsed.pickupLng,
      dropoffAddress: parsed.dropoffAddress,
      dropoffLat: parsed.dropoffLat,
      dropoffLng: parsed.dropoffLng,
      scheduledAt: parsed.scheduledAt,
      purpose: parsed.purpose,
      estimatedCost: parsed.estimatedCost,
      passengers: parsed.passengers,
      packageDetails: parsed.packageDetails,
      assignedDriverId: null,
      assignedDriverUid: null,
      assignedDriverName: null,
      assignedVehicleId: parsed.assignedVehicleId,
      assignedVehiclePlate: parsed.assignedVehiclePlate,
      declinedDriverIds: [],
      managerDecisionNote: null,
      pickupEtaMins: null,
      // Privacy by Design: strictly null until ON_TRIP
      liveLat: null,
      liveLng: null,
      pickupOdometerKm: null,
      returnOdometerKm: null,
      conditionNotes: null,
      podRecipient: null,
      podSignatureData: null,
      podNotes: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function reviewMobilityRequest(
  request: MobilityRequest,
  decision: 'APPROVED' | 'REJECTED',
  note: string,
  drivers: DriverProfile[],
  vehicles: Vehicle[]
): Promise<{ nextStatus: MobilityRequest['status']; matchedDriverName: string | null }> {
  const path = `requests/${request.id}`;
  try {
    if (decision === 'REJECTED') {
      await updateDoc(doc(db, 'requests', request.id), {
        status: 'REJECTED',
        managerDecisionNote: (note || 'Declined by department manager').slice(0, 240),
        liveLat: null,
        liveLng: null,
        updatedAt: serverTimestamp(),
      });
      return { nextStatus: 'REJECTED', matchedDriverName: null };
    }

    if (request.mode === 'SELF_DRIVE') {
      const assignedVehicle =
        vehicles.find((v) => v.id === request.assignedVehicleId) ||
        vehicles.find((v) => v.status === 'AVAILABLE');
      await updateDoc(doc(db, 'requests', request.id), {
        status: 'APPROVED',
        assignedVehicleId: assignedVehicle?.id ?? request.assignedVehicleId,
        assignedVehiclePlate: assignedVehicle?.plateNumber ?? request.assignedVehiclePlate,
        managerDecisionNote: (note || 'Approved for Self-Drive QR pickup').slice(0, 240),
        liveLat: null,
        liveLng: null,
        updatedAt: serverTimestamp(),
      });
      return { nextStatus: 'APPROVED', matchedDriverName: null };
    }

    // Ride + Driver or Delivery -> Auto-Match first available driver
    const matchedDriver = selectNextAvailableDriver(drivers, request.declinedDriverIds);
    const assignedVehicle =
      vehicles.find((v) => v.id === matchedDriver?.assignedVehicleId) ||
      vehicles.find((v) => v.status === 'AVAILABLE');

    await updateDoc(doc(db, 'requests', request.id), {
      status: 'MATCHING',
      assignedDriverId: matchedDriver?.id ?? null,
      assignedDriverUid: matchedDriver?.uid ?? null,
      assignedDriverName: matchedDriver?.displayName ?? null,
      assignedVehicleId: assignedVehicle?.id ?? null,
      assignedVehiclePlate: assignedVehicle?.plateNumber ?? null,
      pickupEtaMins: matchedDriver ? 7 : null,
      managerDecisionNote: (note || 'Approved & dispatched to driver pool').slice(0, 240),
      liveLat: null,
      liveLng: null,
      updatedAt: serverTimestamp(),
    });
    return { nextStatus: 'MATCHING', matchedDriverName: matchedDriver?.displayName ?? null };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function acceptDriverOffer(request: MobilityRequest): Promise<void> {
  const path = `requests/${request.id}`;
  try {
    await updateDoc(doc(db, 'requests', request.id), {
      status: 'ASSIGNED',
      pickupEtaMins: request.pickupEtaMins ?? 6,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function declineAndAutoRematch(
  request: MobilityRequest,
  drivers: DriverProfile[],
  vehicles: Vehicle[]
): Promise<{ rematchedDriver: DriverProfile | null }> {
  const path = `requests/${request.id}`;
  const updatedDeclined = request.assignedDriverId
    ? [...new Set([...request.declinedDriverIds, request.assignedDriverId])].slice(0, 20)
    : request.declinedDriverIds;

  const nextDriver = selectNextAvailableDriver(drivers, updatedDeclined);
  const nextVehicle =
    vehicles.find((v) => v.id === nextDriver?.assignedVehicleId) ||
    vehicles.find((v) => v.status === 'AVAILABLE');

  try {
    await updateDoc(doc(db, 'requests', request.id), {
      status: 'MATCHING',
      declinedDriverIds: updatedDeclined,
      assignedDriverId: nextDriver?.id ?? null,
      assignedDriverUid: nextDriver?.uid ?? null,
      assignedDriverName: nextDriver?.displayName ?? null,
      assignedVehicleId: nextVehicle?.id ?? null,
      assignedVehiclePlate: nextVehicle?.plateNumber ?? null,
      pickupEtaMins: nextDriver ? 9 : null,
      updatedAt: serverTimestamp(),
    });
    return { rematchedDriver: nextDriver };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function startDriverTrip(request: MobilityRequest): Promise<void> {
  const path = `requests/${request.id}`;
  // Start live tracking cleanly at pickup location (On-Trip Only privacy gate)
  const initialLat = request.pickupLat;
  const initialLng = request.pickupLng;
  try {
    await updateDoc(doc(db, 'requests', request.id), {
      status: 'ON_TRIP',
      liveLat: initialLat,
      liveLng: initialLng,
      pickupEtaMins: 12,
      updatedAt: serverTimestamp(),
    });
    if (request.assignedDriverId) {
      await updateDoc(doc(db, 'drivers', request.assignedDriverId), {
        availability: 'ON_TRIP',
        updatedAt: serverTimestamp(),
      });
    }
    if (request.assignedVehicleId) {
      await updateDoc(doc(db, 'vehicles', request.assignedVehicleId), {
        status: 'IN_USE',
        activeTripId: request.id,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLiveOnTripCoordinates(
  request: MobilityRequest,
  lat: number,
  lng: number,
  etaMins: number
): Promise<void> {
  if (request.status !== 'ON_TRIP') return;
  const path = `requests/${request.id}`;
  try {
    await updateDoc(doc(db, 'requests', request.id), {
      liveLat: lat,
      liveLng: lng,
      pickupEtaMins: Math.max(1, Math.round(etaMins)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeDriverTripOrDelivery(
  request: MobilityRequest,
  pod?: { recipient: string; signatureData: string | null; notes: string }
): Promise<void> {
  const path = `requests/${request.id}`;
  try {
    await updateDoc(doc(db, 'requests', request.id), {
      status: 'COMPLETED',
      // Privacy by Design Auto-Off: strictly clear live GPS on completion
      liveLat: null,
      liveLng: null,
      podRecipient: pod?.recipient ? pod.recipient.slice(0, 120) : request.podRecipient,
      podSignatureData: pod?.signatureData ? pod.signatureData.slice(0, 120000) : request.podSignatureData,
      podNotes: pod?.notes ? pod.notes.slice(0, 240) : request.podNotes,
      updatedAt: serverTimestamp(),
    });

    if (request.assignedDriverId) {
      await updateDoc(doc(db, 'drivers', request.assignedDriverId), {
        availability: 'AVAILABLE',
        updatedAt: serverTimestamp(),
      });
    }
    if (request.assignedVehicleId) {
      await updateDoc(doc(db, 'vehicles', request.assignedVehicleId), {
        status: 'AVAILABLE',
        activeTripId: null,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function checkInSelfDriveQr(
  request: MobilityRequest,
  vehicle: Vehicle,
  scannedQrToken: string,
  pickupOdometerKm: number,
  conditionNotes: string
): Promise<void> {
  if (scannedQrToken.trim().toUpperCase() !== vehicle.qrCodeToken.toUpperCase()) {
    throw new Error(`QR token mismatch. Expected ${vehicle.qrCodeToken} for ${vehicle.plateNumber}.`);
  }
  const path = `requests/${request.id}`;
  try {
    await updateDoc(doc(db, 'requests', request.id), {
      status: 'ON_TRIP',
      pickupOdometerKm: Math.max(0, Math.round(pickupOdometerKm)),
      conditionNotes: (conditionNotes || 'Exterior clean, interior checked').slice(0, 300),
      liveLat: request.pickupLat,
      liveLng: request.pickupLng,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'vehicles', vehicle.id), {
      status: 'IN_USE',
      odometerKm: Math.max(vehicle.odometerKm, Math.round(pickupOdometerKm)),
      activeTripId: request.id,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function returnSelfDriveQr(
  request: MobilityRequest,
  vehicle: Vehicle,
  returnOdometerKm: number,
  fuelPercent: number,
  conditionNotes: string
): Promise<void> {
  const path = `requests/${request.id}`;
  try {
    await updateDoc(doc(db, 'requests', request.id), {
      status: 'COMPLETED',
      returnOdometerKm: Math.max(0, Math.round(returnOdometerKm)),
      conditionNotes: (conditionNotes || 'Returned in good condition').slice(0, 300),
      // Privacy by Design Auto-Off
      liveLat: null,
      liveLng: null,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'vehicles', vehicle.id), {
      status: 'AVAILABLE',
      odometerKm: Math.max(vehicle.odometerKm, Math.round(returnOdometerKm)),
      fuelPercent: Math.min(100, Math.max(0, Math.round(fuelPercent))),
      activeTripId: null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDriverAvailability(
  driverId: string,
  availability: DriverAvailability
): Promise<void> {
  const path = `drivers/${driverId}`;
  try {
    await updateDoc(doc(db, 'drivers', driverId), {
      availability,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addFleetVehicle(rawInput: CreateVehicleInput): Promise<string> {
  const parsed = CreateVehicleInputSchema.parse(rawInput);
  const id = makeSafeId('veh');
  const qrToken = `QR-${parsed.plateNumber.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()}`;
  const path = `vehicles/${id}`;
  try {
    await setDoc(doc(db, 'vehicles', id), {
      id,
      plateNumber: parsed.plateNumber.toUpperCase(),
      makeModel: parsed.makeModel,
      category: parsed.category,
      seats: parsed.seats,
      qrCodeToken: qrToken.slice(0, 64),
      status: 'AVAILABLE',
      odometerKm: parsed.odometerKm,
      fuelPercent: parsed.fuelPercent,
      activeTripId: null,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cancelPendingRequest(requestId: string): Promise<void> {
  const path = `requests/${requestId}`;
  try {
    await updateDoc(doc(db, 'requests', requestId), {
      status: 'CANCELLED',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
