# Digimo Fleet — Firestore Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **PII Isolation**: `/users/{userId}` stores email and account identity; only the owner (`request.auth.uid == userId`) or a verified admin may read it.
2. **No Self-Assigned Privileges**: New users registering `/users/{userId}` cannot assign themselves `MANAGER`, `DRIVER`, or `ADMIN` roles; non-admin self-registration is strictly locked to `role == 'EMPLOYEE'`.
3. **On-Trip Privacy-by-Design**: Live coordinates (`liveLat`, `liveLng`) on `/requests/{requestId}` MUST be `null` whenever `status != 'ON_TRIP'`, enforcing automatic tracking cutoff upon completion or cancellation.
4. **Immutable Ownership & Creation Timestamps**: `requesterUid`, `id`, and `createdAt` can never be mutated after document creation; `createdAt` on create and `updatedAt` on update must equal `request.time`.
5. **Terminal State Locking**: Once a mobility request reaches `COMPLETED`, `REJECTED`, or `CANCELLED`, non-admin users cannot alter the document.
6. **Zero Shadow Fields & Bounded Arrays**: Every write validates strict `keys().hasAll(...)` and `keys().hasOnly(...)`, string length ceilings, and bounded `declinedDriverIds.size() <= 20`.
7. **Query Security Without Client Trust**: Every `allow list` evaluates `resource.data` directly with zero `get()`/`exists()` lookups inside list predicates.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Admin Privilege Escalation**: Non-admin creates `/users/{uid}` with `{ role: "ADMIN" }`.
2. **Email Spoofing Attack**: Unverified auth token (`email_verified: false`) with admin email attempts to list `/vehicles` or write `/requests`.
3. **PII Blanket Read**: Authenticated employee B attempts `get(/users/employeeA)`.
4. **Shadow Field Injection**: Employee creates `/requests/{id}` with extra field `{ isPreApproved: true }`.
5. **Identity Spoofing**: Employee A creates `/requests/{id}` with `requesterUid: "employeeB"`.
6. **Tracking Leak Outside On-Trip**: Driver sets `{ status: "COMPLETED", liveLat: 37.7749, liveLng: -122.4194 }`.
7. **Timestamp Forgery**: Client creates `/requests/{id}` with a backdated `createdAt` not equal to `request.time`.
8. **State Shortcutting**: Employee creates `/requests/{id}` directly with `status: "APPROVED"` or `"ON_TRIP"`.
9. **Terminal State Mutation**: Driver modifies `purpose` or `status` on an already `COMPLETED` request.
10. **ID Poisoning**: Attacker writes `/requests/../../admin_override` or a 500-character document ID.
11. **Array Exhaustion**: Payload sets `declinedDriverIds` with 50 entries or non-string elements.
12. **Vehicle Inventory Tampering**: Non-admin employee attempts to create or delete a document in `/vehicles/{vehicleId}`.
