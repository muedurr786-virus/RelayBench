import type {
  ApiRequestSpec,
  EnvironmentConfig,
  ExecutionRun,
  WorkflowSpec,
} from '../types/api';

export const STARTER_ENVIRONMENTS: EnvironmentConfig[] = [
  {
    id: 'env_sandbox',
    name: 'Sandbox Local',
    variables: [
      { id: 'v1', key: 'baseUrl', value: '/api/sandbox', isSecret: false },
      { id: 'v2', key: 'clientId', value: 'relaybench_studio', isSecret: false },
      { id: 'v3', key: 'clientSecret', value: 'rb_sec_98124a', isSecret: true },
      { id: 'v4', key: 'defaultRole', value: 'platform-engineer', isSecret: false },
    ],
  },
  {
    id: 'env_public',
    name: 'JSONPlaceholder',
    variables: [
      { id: 'v5', key: 'baseUrl', value: 'https://jsonplaceholder.typicode.com', isSecret: false },
      { id: 'v6', key: 'postLimit', value: '5', isSecret: false },
    ],
  },
];

export const STARTER_REQUESTS: ApiRequestSpec[] = [
  {
    id: 'req_health',
    name: 'Service Health Check',
    folder: 'Sandbox Core',
    method: 'GET',
    url: '/api/sandbox/health',
    params: [],
    headers: [{ id: 'h1', key: 'Accept', value: 'application/json', enabled: true }],
    bodyType: 'none',
    body: '',
    authType: 'none',
    authToken: '',
    authHeaderName: 'x-api-key',
    assertions: [
      { id: 'a1', source: 'status', property: '', operator: 'equals', expected: '200' },
      { id: 'a2', source: 'json_path', property: '$.status', operator: 'equals', expected: 'healthy' },
      { id: 'a3', source: 'latency', property: '', operator: 'lt', expected: '500' },
    ],
  },
  {
    id: 'req_auth',
    name: 'Issue Bearer Token',
    folder: 'Sandbox Core',
    method: 'POST',
    url: '/api/sandbox/auth/token',
    params: [],
    headers: [{ id: 'h2', key: 'Content-Type', value: 'application/json', enabled: true }],
    bodyType: 'json',
    body: JSON.stringify(
      {
        clientId: '{{clientId}}',
        clientSecret: '{{clientSecret}}',
      },
      null,
      2
    ),
    authType: 'none',
    authToken: '',
    authHeaderName: 'x-api-key',
    assertions: [
      { id: 'a4', source: 'status', property: '', operator: 'equals', expected: '200' },
      { id: 'a5', source: 'json_path', property: '$.token', operator: 'exists', expected: '' },
    ],
  },
  {
    id: 'req_list_users',
    name: 'List Sandbox Users',
    folder: 'Sandbox Users',
    method: 'GET',
    url: '/api/sandbox/users',
    params: [{ id: 'p1', key: 'role', value: '', enabled: false }],
    headers: [{ id: 'h3', key: 'Accept', value: 'application/json', enabled: true }],
    bodyType: 'none',
    body: '',
    authType: 'none',
    authToken: '',
    authHeaderName: 'x-api-key',
    assertions: [
      { id: 'a6', source: 'status', property: '', operator: 'equals', expected: '200' },
      { id: 'a7', source: 'json_path', property: '$.ok', operator: 'equals', expected: 'true' },
    ],
  },
  {
    id: 'req_create_user',
    name: 'Create Sandbox User',
    folder: 'Sandbox Users',
    method: 'POST',
    url: '/api/sandbox/users',
    params: [],
    headers: [{ id: 'h4', key: 'Content-Type', value: 'application/json', enabled: true }],
    bodyType: 'json',
    body: JSON.stringify(
      {
        name: 'Avery Lin',
        email: 'avery.lin@acme.dev',
        role: '{{defaultRole}}',
      },
      null,
      2
    ),
    authType: 'none',
    authToken: '',
    authHeaderName: 'x-api-key',
    assertions: [
      { id: 'a8', source: 'status', property: '', operator: 'equals', expected: '201' },
      { id: 'a9', source: 'json_path', property: '$.data.id', operator: 'exists', expected: '' },
    ],
  },
  {
    id: 'req_public_posts',
    name: 'Fetch Public Posts',
    folder: 'Public REST',
    method: 'GET',
    url: 'https://jsonplaceholder.typicode.com/posts',
    params: [{ id: 'p2', key: '_limit', value: '5', enabled: true }],
    headers: [{ id: 'h5', key: 'Accept', value: 'application/json', enabled: true }],
    bodyType: 'none',
    body: '',
    authType: 'none',
    authToken: '',
    authHeaderName: 'x-api-key',
    assertions: [
      { id: 'a10', source: 'status', property: '', operator: 'equals', expected: '200' },
      { id: 'a11', source: 'json_path', property: '$[0].id', operator: 'equals', expected: '1' },
    ],
  },
];

export const STARTER_WORKFLOWS: WorkflowSpec[] = [
  {
    id: 'wf_user_onboarding',
    name: 'User Provisioning & Order Pipeline',
    description:
      'Obtains an auth token, creates a new user, provisions a subscription order with extracted IDs, and verifies the user record.',
    environmentId: 'env_sandbox',
    stopOnError: true,
    lastRunStatus: 'idle',
    steps: [
      {
        id: 'step_1',
        name: 'Issue Auth Token',
        method: 'POST',
        url: '/api/sandbox/auth/token',
        headers: [{ id: 'sh1', key: 'Content-Type', value: 'application/json', enabled: true }],
        bodyType: 'json',
        body: JSON.stringify(
          {
            clientId: '{{clientId}}',
            clientSecret: '{{clientSecret}}',
          },
          null,
          2
        ),
        delayMs: 0,
        extractions: [{ id: 'ex1', jsonPath: '$.token', variableName: 'authToken' }],
        assertions: [
          { id: 'sa1', source: 'status', property: '', operator: 'equals', expected: '200' },
          { id: 'sa2', source: 'json_path', property: '$.token', operator: 'exists', expected: '' },
        ],
      },
      {
        id: 'step_2',
        name: 'Create User Account',
        method: 'POST',
        url: '/api/sandbox/users',
        headers: [
          { id: 'sh2', key: 'Content-Type', value: 'application/json', enabled: true },
          { id: 'sh3', key: 'Authorization', value: 'Bearer {{authToken}}', enabled: true },
        ],
        bodyType: 'json',
        body: JSON.stringify(
          {
            name: 'Nadia Patel',
            email: 'nadia.patel@acme.dev',
            role: '{{defaultRole}}',
          },
          null,
          2
        ),
        delayMs: 50,
        extractions: [{ id: 'ex2', jsonPath: '$.data.id', variableName: 'createdUserId' }],
        assertions: [
          { id: 'sa3', source: 'status', property: '', operator: 'equals', expected: '201' },
          { id: 'sa4', source: 'json_path', property: '$.data.id', operator: 'exists', expected: '' },
        ],
      },
      {
        id: 'step_3',
        name: 'Create Subscription Order',
        method: 'POST',
        url: '/api/sandbox/orders',
        headers: [
          { id: 'sh4', key: 'Content-Type', value: 'application/json', enabled: true },
          { id: 'sh5', key: 'Authorization', value: 'Bearer {{authToken}}', enabled: true },
        ],
        bodyType: 'json',
        body: JSON.stringify(
          {
            userId: '{{createdUserId}}',
            plan: 'team-annual',
            amount: 49000,
          },
          null,
          2
        ),
        delayMs: 50,
        extractions: [{ id: 'ex3', jsonPath: '$.data.id', variableName: 'orderId' }],
        assertions: [
          { id: 'sa5', source: 'status', property: '', operator: 'equals', expected: '201' },
          { id: 'sa6', source: 'json_path', property: '$.data.status', operator: 'equals', expected: 'confirmed' },
        ],
      },
      {
        id: 'step_4',
        name: 'Verify Provisioned User',
        method: 'GET',
        url: '/api/sandbox/users/{{createdUserId}}',
        headers: [{ id: 'sh6', key: 'Authorization', value: 'Bearer {{authToken}}', enabled: true }],
        bodyType: 'none',
        body: '',
        delayMs: 0,
        extractions: [],
        assertions: [
          { id: 'sa7', source: 'status', property: '', operator: 'equals', expected: '200' },
          {
            id: 'sa8',
            source: 'json_path',
            property: '$.data.email',
            operator: 'equals',
            expected: 'nadia.patel@acme.dev',
          },
        ],
      },
    ],
  },
  {
    id: 'wf_health_echo',
    name: 'Core Health & Header Integrity',
    description: 'Verifies sandbox availability, response time SLA (<400ms), and header echo handling.',
    environmentId: 'env_sandbox',
    stopOnError: true,
    lastRunStatus: 'idle',
    steps: [
      {
        id: 'step_h1',
        name: 'Check Service Health',
        method: 'GET',
        url: '/api/sandbox/health',
        headers: [],
        bodyType: 'none',
        body: '',
        delayMs: 0,
        extractions: [{ id: 'ex_h1', jsonPath: '$.service', variableName: 'serviceName' }],
        assertions: [
          { id: 'sa_h1', source: 'status', property: '', operator: 'equals', expected: '200' },
          { id: 'sa_h2', source: 'latency', property: '', operator: 'lt', expected: '400' },
        ],
      },
      {
        id: 'step_h2',
        name: 'Echo Payload Verification',
        method: 'POST',
        url: '/api/sandbox/echo',
        headers: [
          { id: 'sh_h2', key: 'Content-Type', value: 'application/json', enabled: true },
          { id: 'sh_h3', key: 'x-api-key', value: 'rb_verify_key', enabled: true },
        ],
        bodyType: 'json',
        body: JSON.stringify({ service: '{{serviceName}}', probe: 'integrity' }, null, 2),
        delayMs: 0,
        extractions: [],
        assertions: [
          { id: 'sa_h3', source: 'status', property: '', operator: 'equals', expected: '200' },
          { id: 'sa_h4', source: 'json_path', property: '$.body.probe', operator: 'equals', expected: 'integrity' },
        ],
      },
    ],
  },
];

export const STARTER_GUEST_RUNS: ExecutionRun[] = [
  {
    id: 'run_seed_1',
    runType: 'workflow',
    targetId: 'wf_user_onboarding',
    targetName: 'User Provisioning & Order Pipeline',
    environmentName: 'Sandbox Local',
    status: 'passed',
    statusCode: 200,
    durationMs: 148,
    passedCount: 8,
    totalAssertions: 8,
    stepCount: 4,
    stepsPassed: 4,
    executedAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
  },
  {
    id: 'run_seed_2',
    runType: 'request',
    targetId: 'req_health',
    targetName: 'Service Health Check',
    method: 'GET',
    url: '/api/sandbox/health',
    environmentName: 'Sandbox Local',
    status: 'passed',
    statusCode: 200,
    durationMs: 19,
    passedCount: 3,
    totalAssertions: 3,
    executedAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
  },
  {
    id: 'run_seed_3',
    runType: 'workflow',
    targetId: 'wf_health_echo',
    targetName: 'Core Health & Header Integrity',
    environmentName: 'Sandbox Local',
    status: 'passed',
    statusCode: 200,
    durationMs: 42,
    passedCount: 4,
    totalAssertions: 4,
    stepCount: 2,
    stepsPassed: 2,
    executedAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
  },
];
