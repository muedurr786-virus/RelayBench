# Security Specification & Hardening Audit

## 1. Data Invariants
1. All workspace documents (`environments`, `requests`, `workflows`, `runs`) belong strictly to a single authenticated, email-verified user (`users/{userId}`).
2. Cross-user reads, lists, writes, updates, and deletes are strictly forbidden.
3. Document IDs (`userId`, `envId`, `requestId`, `workflowId`, `runId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. `ownerId` (or `uid` on `/users/{userId}`) must equal `request.auth.uid` on creation and remain immutable on update.
5. `createdAt`, `updatedAt`, and `executedAt` timestamps must match `request.time` (server timestamps).
6. All string fields enforce explicit `.size()` ceilings; all array fields (`variables`, `params`, `headers`, `assertions`, `steps`) enforce strict max element counts (`<= 30` or `<= 20`) to prevent Denial of Wallet attacks.
7. Execution runs (`/users/{userId}/runs/{runId}`) are immutable audit records once created (updates disallowed; owner may delete).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: `GET /users/u1/requests/r1` without `request.auth` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: `POST /users/u1/environments/e1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-Tenant Read**: User `u2` reads `/users/u1` or `/users/u1/environments/e1` -> `PERMISSION_DENIED`.
4. **Cross-Tenant List**: User `u2` queries `/users/u1/runs` -> `PERMISSION_DENIED`.
5. **Owner Spoofing on Create**: User `u1` creates `/users/u1/requests/r1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
6. **Shadow / Ghost Field Injection**: User `u1` creates `/users/u1` with `{ ..., isAdmin: true }` -> `PERMISSION_DENIED` (`hasOnly` rejection).
7. **Immutable Field Mutation**: User `u1` updates `createdAt` or `ownerId` on `/users/u1/workflows/w1` -> `PERMISSION_DENIED`.
8. **Client-Forged Timestamp**: User `u1` creates `/users/u1/runs/run1` with backdated `executedAt` -> `PERMISSION_DENIED` (`request.time` mismatch).
9. **Path ID Poisoning**: User `u1` creates `/users/u1/requests/${'a'.repeat(300)}` -> `PERMISSION_DENIED` (`isValidId` rejection).
10. **Oversized Payload / Array Flooding**: User `u1` creates `/users/u1/workflows/w1` with 100 steps (`steps.size() > 20`) or 50KB body -> `PERMISSION_DENIED`.
11. **Invalid Enum Injection**: User `u1` creates `/users/u1/requests/r1` with `method: "TRACE"` or `bodyType: "script"` -> `PERMISSION_DENIED`.
12. **Run History Tampering**: User `u1` attempts `UPDATE` on `/users/u1/runs/run1` to change `status: "passed"` -> `PERMISSION_DENIED`.
