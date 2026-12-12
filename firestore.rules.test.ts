// Reference security rule validation harness covering the Dirty Dozen payloads
// specified in security_spec.md against the Firestore ruleset.

export interface SecurityTestCase {
  id: string;
  title: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
}

export const dirtyDozenCases: SecurityTestCase[] = [
  {
    id: 'DD-01',
    title: 'Unauthenticated read denied',
    operation: 'get',
    path: '/users/u1/requests/r1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    title: 'Unverified email write denied',
    operation: 'create',
    path: '/users/u1/environments/e1',
    auth: { uid: 'u1', email_verified: false },
    payload: { ownerId: 'u1', name: 'Local', variables: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    title: 'Cross-tenant read denied',
    operation: 'get',
    path: '/users/u1/environments/e1',
    auth: { uid: 'u2', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    title: 'Cross-tenant list denied',
    operation: 'list',
    path: '/users/u1/runs',
    auth: { uid: 'u2', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    title: 'Owner spoofing on create denied',
    operation: 'create',
    path: '/users/u1/requests/r1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      ownerId: 'u2',
      name: 'Spoofed',
      folder: 'General',
      method: 'GET',
      url: '/api/sandbox/health',
      bodyType: 'none',
      authType: 'none',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    title: 'Shadow field injection denied',
    operation: 'create',
    path: '/users/u1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      uid: 'u1',
      displayName: 'Tester',
      email: 't@example.com',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    title: 'Immutable createdAt mutation denied',
    operation: 'update',
    path: '/users/u1/workflows/w1',
    auth: { uid: 'u1', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    title: 'Client-forged executedAt timestamp denied',
    operation: 'create',
    path: '/users/u1/runs/run1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      ownerId: 'u1',
      runType: 'request',
      targetName: 'Health',
      status: 'passed',
      statusCode: 200,
      durationMs: 12,
      passedCount: 1,
      totalAssertions: 1,
      executedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    title: 'Path ID poisoning (>128 chars) denied',
    operation: 'create',
    path: `/users/u1/requests/${'a'.repeat(160)}`,
    auth: { uid: 'u1', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    title: 'Workflow step array flooding (>20 steps) denied',
    operation: 'create',
    path: '/users/u1/workflows/w1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      ownerId: 'u1',
      name: 'Flood',
      stopOnError: true,
      steps: Array.from({ length: 25 }, (_, i) => ({ id: `s_${i}` })),
      lastRunStatus: 'idle',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    title: 'Invalid HTTP method enum denied',
    operation: 'create',
    path: '/users/u1/requests/r1',
    auth: { uid: 'u1', email_verified: true },
    payload: {
      ownerId: 'u1',
      name: 'Bad Method',
      folder: 'General',
      method: 'TRACE',
      url: '/api/sandbox/health',
      bodyType: 'none',
      authType: 'none',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    title: 'Run history update tampering denied',
    operation: 'update',
    path: '/users/u1/runs/run1',
    auth: { uid: 'u1', email_verified: true },
    payload: { status: 'passed' },
    expected: 'PERMISSION_DENIED',
  },
];
