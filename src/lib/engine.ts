import type {
  ApiRequestSpec,
  AssertionResult,
  AssertionRule,
  EnvironmentConfig,
  ExtractionRule,
  KeyValueRow,
  ProxyResponse,
} from '../types/api';

export function buildVariablesMap(
  environment?: EnvironmentConfig | null,
  overrides: Record<string, string> = {}
): Record<string, string> {
  const map: Record<string, string> = {};
  if (environment) {
    for (const v of environment.variables) {
      if (v.key.trim()) {
        map[v.key.trim()] = v.value ?? '';
      }
    }
  }
  return { ...map, ...overrides };
}

export function interpolateTemplate(input: string, vars: Record<string, string>): string {
  if (!input) return input;
  return input.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (match, key: string) => {
    return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match;
  });
}

export function extractJsonPath(data: unknown, rawPath: string): unknown {
  if (data === null || data === undefined) return undefined;
  const cleaned = rawPath.trim().replace(/^\$\.?/, '');
  if (!cleaned) return data;

  const segments = cleaned
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);

  let current: unknown = data;
  for (const segment of segments) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const idx = Number(segment);
      if (Number.isNaN(idx) || idx < 0 || idx >= current.length) return undefined;
      current = current[idx];
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return undefined;
    }
  }
  return current;
}

export function extractVariablesFromResponse(
  extractions: ExtractionRule[],
  response: ProxyResponse
): Record<string, string> {
  const extracted: Record<string, string> = {};
  if (!response.isJson || response.jsonBody === undefined) {
    return extracted;
  }
  for (const rule of extractions) {
    const varName = rule.variableName.trim();
    const path = rule.jsonPath.trim();
    if (!varName || !path) continue;
    const val = extractJsonPath(response.jsonBody, path);
    if (val !== undefined && val !== null) {
      extracted[varName] = typeof val === 'object' ? JSON.stringify(val) : String(val);
    }
  }
  return extracted;
}

export function evaluateAssertions(
  rules: AssertionRule[],
  response: ProxyResponse,
  vars: Record<string, string> = {}
): AssertionResult[] {
  return rules.map((rule) => {
    const expected = interpolateTemplate(rule.expected ?? '', vars);
    let actualRaw: unknown = '';
    let label = '';

    switch (rule.source) {
      case 'status': {
        actualRaw = response.status;
        label = `Status ${rule.operator.replace('_', ' ')} ${expected}`;
        break;
      }
      case 'latency': {
        actualRaw = response.durationMs;
        label = `Latency ${rule.operator} ${expected} ms`;
        break;
      }
      case 'header': {
        const headerKey = rule.property.trim().toLowerCase();
        const foundEntry = Object.entries(response.headers).find(
          ([k]) => k.toLowerCase() === headerKey
        );
        actualRaw = foundEntry ? foundEntry[1] : undefined;
        label = `Header "${rule.property}" ${rule.operator.replace('_', ' ')} ${expected || '(present)'}`;
        break;
      }
      case 'json_path': {
        actualRaw = response.isJson ? extractJsonPath(response.jsonBody, rule.property) : undefined;
        label = `${rule.property || '$'} ${rule.operator.replace('_', ' ')} ${expected || '(exists)'}`;
        break;
      }
      case 'body_contains': {
        actualRaw = response.body;
        label = `Body contains "${expected}"`;
        break;
      }
    }

    const actualStr =
      actualRaw === undefined
        ? 'undefined'
        : typeof actualRaw === 'object'
          ? JSON.stringify(actualRaw)
          : String(actualRaw);

    let passed = false;
    switch (rule.operator) {
      case 'exists':
        passed = actualRaw !== undefined && actualRaw !== null && actualStr !== '';
        break;
      case 'equals':
        passed = actualStr === expected;
        break;
      case 'not_equals':
        passed = actualStr !== expected;
        break;
      case 'contains':
        passed = actualStr.toLowerCase().includes(expected.toLowerCase());
        break;
      case 'lt': {
        const a = Number(actualRaw);
        const b = Number(expected);
        passed = Number.isFinite(a) && Number.isFinite(b) && a < b;
        break;
      }
      case 'gt': {
        const a = Number(actualRaw);
        const b = Number(expected);
        passed = Number.isFinite(a) && Number.isFinite(b) && a > b;
        break;
      }
    }

    return {
      ruleId: rule.id,
      label,
      passed,
      expected: rule.operator === 'exists' ? 'non-empty' : expected,
      actual: actualStr,
    };
  });
}

export async function executeProxyRequest(
  spec: {
    method: ApiRequestSpec['method'];
    url: string;
    params?: KeyValueRow[];
    headers?: KeyValueRow[];
    bodyType?: ApiRequestSpec['bodyType'];
    body?: string;
    authType?: ApiRequestSpec['authType'];
    authToken?: string;
    authHeaderName?: string;
    assertions?: AssertionRule[];
  },
  vars: Record<string, string>
): Promise<{
  response: ProxyResponse;
  assertionResults: AssertionResult[];
  allPassed: boolean;
}> {
  const resolvedUrl = interpolateTemplate(spec.url, vars);

  const headerRecord: Record<string, string> = {};
  for (const row of spec.headers || []) {
    if (row.enabled && row.key.trim()) {
      headerRecord[row.key.trim()] = interpolateTemplate(row.value ?? '', vars);
    }
  }

  if (spec.bodyType === 'json' && !Object.keys(headerRecord).some((k) => k.toLowerCase() === 'content-type')) {
    headerRecord['Content-Type'] = 'application/json';
  }

  if (spec.authType === 'bearer' && spec.authToken?.trim()) {
    headerRecord['Authorization'] = `Bearer ${interpolateTemplate(spec.authToken.trim(), vars)}`;
  } else if (spec.authType === 'apikey' && spec.authToken?.trim()) {
    const keyName = spec.authHeaderName?.trim() || 'x-api-key';
    headerRecord[keyName] = interpolateTemplate(spec.authToken.trim(), vars);
  }

  const resolvedParams = (spec.params || []).map((p) => ({
    key: interpolateTemplate(p.key, vars),
    value: interpolateTemplate(p.value, vars),
    enabled: p.enabled,
  }));

  const resolvedBody =
    spec.bodyType && spec.bodyType !== 'none' && spec.body
      ? interpolateTemplate(spec.body, vars)
      : undefined;

  const res = await fetch('/api/proxy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      method: spec.method,
      url: resolvedUrl,
      headers: headerRecord,
      params: resolvedParams,
      body: resolvedBody,
    }),
  });

  const proxyData = (await res.json()) as ProxyResponse;
  const rules = spec.assertions || [];
  const assertionResults = evaluateAssertions(rules, proxyData, vars);
  const httpOk = proxyData.status >= 200 && proxyData.status < 400;
  const assertionsOk = assertionResults.every((a) => a.passed);
  const allPassed =
    Boolean(proxyData.ok) && (rules.length > 0 ? assertionsOk : httpOk);

  return {
    response: proxyData,
    assertionResults,
    allPassed,
  };
}

export function buildCurlCommand(spec: ApiRequestSpec, vars: Record<string, string>): string {
  const urlBase = interpolateTemplate(spec.url, vars);
  const activeParams = spec.params.filter((p) => p.enabled && p.key.trim());
  const queryString = activeParams
    .map(
      (p) =>
        `${encodeURIComponent(interpolateTemplate(p.key, vars))}=${encodeURIComponent(
          interpolateTemplate(p.value, vars)
        )}`
    )
    .join('&');

  const fullUrl = queryString
    ? `${urlBase}${urlBase.includes('?') ? '&' : '?'}${queryString}`
    : urlBase;

  const lines: string[] = [`curl -X ${spec.method} "${fullUrl}"`];
  for (const h of spec.headers) {
    if (h.enabled && h.key.trim()) {
      lines.push(`  -H "${h.key.trim()}: ${interpolateTemplate(h.value, vars)}"`);
    }
  }
  if (spec.authType === 'bearer' && spec.authToken.trim()) {
    lines.push(`  -H "Authorization: Bearer ${interpolateTemplate(spec.authToken, vars)}"`);
  } else if (spec.authType === 'apikey' && spec.authToken.trim()) {
    lines.push(
      `  -H "${spec.authHeaderName || 'x-api-key'}: ${interpolateTemplate(spec.authToken, vars)}"`
    );
  }
  if (spec.bodyType !== 'none' && spec.body.trim() && spec.method !== 'GET' && spec.method !== 'HEAD') {
    const escaped = interpolateTemplate(spec.body, vars).replace(/'/g, `'\\''`);
    lines.push(`  -d '${escaped}'`);
  }
  return lines.join(' \\\n');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}
