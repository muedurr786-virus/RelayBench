export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface KeyValueRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export type AssertionSource = 'status' | 'latency' | 'json_path' | 'header' | 'body_contains';
export type AssertionOperator = 'equals' | 'not_equals' | 'contains' | 'lt' | 'gt' | 'exists';

export interface AssertionRule {
  id: string;
  source: AssertionSource;
  property: string;
  operator: AssertionOperator;
  expected: string;
}

export interface AssertionResult {
  ruleId: string;
  label: string;
  passed: boolean;
  expected: string;
  actual: string;
}

export interface ExtractionRule {
  id: string;
  jsonPath: string;
  variableName: string;
}

export interface ApiRequestSpec {
  id: string;
  name: string;
  folder: string;
  method: HttpMethod;
  url: string;
  params: KeyValueRow[];
  headers: KeyValueRow[];
  bodyType: 'none' | 'json' | 'text';
  body: string;
  authType: 'none' | 'bearer' | 'apikey';
  authToken: string;
  authHeaderName: string;
  assertions: AssertionRule[];
  updatedAt?: string;
}

export interface ProxyResponse {
  ok: boolean;
  resolvedUrl: string;
  status: number;
  statusText: string;
  durationMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  body: string;
  isJson: boolean;
  jsonBody?: unknown;
  error?: string;
}

export interface EnvironmentVariable {
  id: string;
  key: string;
  value: string;
  isSecret: boolean;
}

export interface EnvironmentConfig {
  id: string;
  name: string;
  variables: EnvironmentVariable[];
  updatedAt?: string;
}

export interface WorkflowStep {
  id: string;
  name: string;
  method: HttpMethod;
  url: string;
  headers: KeyValueRow[];
  bodyType: 'none' | 'json' | 'text';
  body: string;
  delayMs: number;
  extractions: ExtractionRule[];
  assertions: AssertionRule[];
}

export interface WorkflowSpec {
  id: string;
  name: string;
  description: string;
  environmentId: string;
  stopOnError: boolean;
  steps: WorkflowStep[];
  lastRunStatus: 'idle' | 'passed' | 'failed';
  lastDurationMs?: number;
  lastRunAt?: string;
}

export interface WorkflowStepExecution {
  stepId: string;
  stepName: string;
  method: HttpMethod;
  resolvedUrl: string;
  status: 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
  statusCode: number;
  durationMs: number;
  sizeBytes: number;
  assertions: AssertionResult[];
  extractedVariables: Record<string, string>;
  responseBody: string;
  isJson: boolean;
  error?: string;
}

export interface ExecutionRun {
  id: string;
  runType: 'request' | 'workflow';
  targetId?: string;
  targetName: string;
  method?: string;
  url?: string;
  environmentName: string;
  status: 'passed' | 'failed';
  statusCode: number;
  durationMs: number;
  passedCount: number;
  totalAssertions: number;
  stepCount?: number;
  stepsPassed?: number;
  executedAt: string;
}

export type WorkspaceTab = 'dashboard' | 'workbench' | 'workflows' | 'environments';
