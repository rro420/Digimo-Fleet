/**
 * Digimo Fleet — Firestore Security Rules Verification Spec
 * Run with Firebase Emulator Suite & @firebase/rules-unit-testing in CI/CD.
 * Covers all 12 "Dirty Dozen" adversarial payloads defined in security_spec.md.
 */

export interface AdversarialTestCase {
  id: string;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_SECURITY_CASES: AdversarialTestCase[] = [
  {
    id: 'DD-01',
    name: 'Admin Privilege Escalation on User Registration',
    collection: 'users/emp_001',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'emp_001', role: 'ADMIN' },
  },
  {
    id: 'DD-02',
    name: 'Unverified Email Spoofing Attack',
    collection: 'vehicles',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Cross-User PII Blanket Read',
    collection: 'users/other_user_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow Field Injection on Mobility Request',
    collection: 'requests/req_shadow',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { isPreApproved: true },
  },
  {
    id: 'DD-05',
    name: 'Requester Identity Spoofing',
    collection: 'requests/req_spoof',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { requesterUid: 'someone_else' },
  },
  {
    id: 'DD-06',
    name: 'Privacy Violation — Live GPS Retained on COMPLETED Trip',
    collection: 'requests/req_001',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'COMPLETED', liveLat: 37.7749, liveLng: -122.4194 },
  },
  {
    id: 'DD-07',
    name: 'Client-Forged Timestamp Injection',
    collection: 'requests/req_ts',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    id: 'DD-08',
    name: 'State Shortcutting — Direct APPROVED Creation',
    collection: 'requests/req_skip',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'APPROVED' },
  },
  {
    id: 'DD-09',
    name: 'Terminal State Mutation After Completion',
    collection: 'requests/req_completed',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { purpose: 'Altered after completion' },
  },
  {
    id: 'DD-10',
    name: 'Document ID Poisoning with Path Traversal Characters',
    collection: 'requests/invalid$id..slash',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Unbounded Array Exhaustion on declinedDriverIds',
    collection: 'requests/req_arr',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { declinedDriverIds: Array.from({ length: 25 }, (_, i) => `drv_${i}`) },
  },
  {
    id: 'DD-12',
    name: 'Unauthorized Vehicle Inventory Mutation by Non-Admin',
    collection: 'vehicles/veh_rogue',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { plateNumber: 'ROGUE-99' },
  },
];
