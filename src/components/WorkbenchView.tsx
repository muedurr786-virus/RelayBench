import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FolderOpen,
  Plus,
  Save,
  Search,
  Send,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  buildCurlCommand,
  buildVariablesMap,
  executeProxyRequest,
  formatBytes,
  formatDuration,
  interpolateTemplate,
} from '../lib/engine';
import type {
  ApiRequestSpec,
  AssertionResult,
  AssertionRule,
  EnvironmentConfig,
  ExecutionRun,
  HttpMethod,
  KeyValueRow,
  ProxyResponse,
} from '../types/api';

interface WorkbenchViewProps {
  requests: ApiRequestSpec[];
  activeRequest: ApiRequestSpec;
  environments: EnvironmentConfig[];
  activeEnvironmentId: string;
  onSelectActiveEnvironment: (envId: string) => void;
  onSelectRequest: (req: ApiRequestSpec) => void;
  onChangeActiveRequest: (req: ApiRequestSpec) => void;
  onSaveRequest: (req: ApiRequestSpec) => Promise<void> | void;
  onDeleteRequest: (reqId: string) => Promise<void> | void;
  onNewRequest: () => void;
  onRecordRun: (run: Omit<ExecutionRun, 'id' | 'executedAt'>) => Promise<void> | void;
}

const HTTP_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

function getMethodColor(method: HttpMethod): string {
  switch (method) {
    case 'GET':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'POST':
      return 'text-blue-700 dark:text-blue-400';
    case 'PUT':
    case 'PATCH':
      return 'text-amber-700 dark:text-amber-400';
    case 'DELETE':
      return 'text-red-700 dark:text-red-400';
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

export function WorkbenchView({
  requests,
  activeRequest,
  environments,
  activeEnvironmentId,
  onSelectActiveEnvironment,
  onSelectRequest,
  onChangeActiveRequest,
  onSaveRequest,
  onDeleteRequest,
  onNewRequest,
  onRecordRun,
}: WorkbenchViewProps) {
  const [reqTab, setReqTab] = useState<'params' | 'headers' | 'body' | 'auth' | 'assertions'>('params');
  const [resTab, setResTab] = useState<'body' | 'headers' | 'assertions'>('body');
  const [searchTerm, setSearchTerm] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const [copiedBody, setCopiedBody] = useState(false);
  const [rawView, setRawView] = useState(false);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [response, setResponse] = useState<ProxyResponse | null>(null);
  const [assertionResults, setAssertionResults] = useState<AssertionResult[]>([]);

  const activeEnv = useMemo(
    () => environments.find((e) => e.id === activeEnvironmentId) || null,
    [environments, activeEnvironmentId]
  );

  const varsMap = useMemo(() => buildVariablesMap(activeEnv), [activeEnv]);

  const resolvedUrlPreview = useMemo(
    () => interpolateTemplate(activeRequest.url, varsMap),
    [activeRequest.url, varsMap]
  );

  const groupedRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = requests.filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.url.toLowerCase().includes(q) ||
        r.folder.toLowerCase().includes(q)
    );
    const groups: Record<string, ApiRequestSpec[]> = {};
    for (const r of filtered) {
      const folder = r.folder || 'General';
      if (!groups[folder]) groups[folder] = [];
      groups[folder].push(r);
    }
    return groups;
  }, [requests, searchTerm]);

  useEffect(() => {
    setResponse(null);
    setAssertionResults([]);
    setJsonError(null);
  }, [activeRequest.id]);

  const handleSend = async () => {
    if (!activeRequest.url.trim() || isSending) return;
    setIsSending(true);
    try {
      const result = await executeProxyRequest(activeRequest, varsMap);
      setResponse(result.response);
      setAssertionResults(result.assertionResults);

      if (result.assertionResults.length > 0 && !result.allPassed) {
        setResTab('assertions');
      } else {
        setResTab('body');
      }

      const passedAssertions = result.assertionResults.filter((a) => a.passed).length;
      await onRecordRun({
        runType: 'request',
        targetId: activeRequest.id,
        targetName: activeRequest.name || activeRequest.url,
        method: activeRequest.method,
        url: result.response.resolvedUrl || activeRequest.url,
        environmentName: activeEnv?.name || 'None',
        status: result.allPassed ? 'passed' : 'failed',
        statusCode: result.response.status,
        durationMs: result.response.durationMs,
        passedCount:
          result.assertionResults.length > 0
            ? passedAssertions
            : result.allPassed
              ? 1
              : 0,
        totalAssertions:
          result.assertionResults.length > 0 ? result.assertionResults.length : 1,
      });
    } finally {
      setIsSending(false);
    }
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSaveRequest(activeRequest);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 1800);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyCurl = () => {
    const cmd = buildCurlCommand(activeRequest, varsMap);
    void navigator.clipboard?.writeText(cmd);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1800);
  };

  const handleFormatJson = () => {
    if (!activeRequest.body.trim()) return;
    try {
      const parsed = JSON.parse(activeRequest.body);
      onChangeActiveRequest({
        ...activeRequest,
        body: JSON.stringify(parsed, null, 2),
      });
      setJsonError(null);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON payload');
    }
  };

  const updateKvList = (
    field: 'params' | 'headers',
    next: KeyValueRow[]
  ) => {
    onChangeActiveRequest({ ...activeRequest, [field]: next });
  };

  const updateAssertions = (next: AssertionRule[]) => {
    onChangeActiveRequest({ ...activeRequest, assertions: next });
  };

  const formattedResponseBody = useMemo(() => {
    if (!response) return '';
    if (!rawView && response.isJson && response.jsonBody !== undefined) {
      return JSON.stringify(response.jsonBody, null, 2);
    }
    return response.body;
  }, [response, rawView]);

  return (
    <div className="flex flex-col lg:flex-row min-h-[calc(100vh-3.5rem)]">
      {/* Collection Sidebar */}
      <aside className="w-full lg:w-64 xl:w-72 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search endpoints..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <button
            type="button"
            onClick={onNewRequest}
            title="New Request"
            aria-label="New Request"
            className="p-1.5 text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 rounded-md transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-4 max-h-64 lg:max-h-none">
          {Object.keys(groupedRequests).length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <p>No saved requests.</p>
              <button
                type="button"
                onClick={onNewRequest}
                className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
              >
                Create an endpoint
              </button>
            </div>
          ) : (
            Object.entries(groupedRequests).map(([folder, items]) => (
              <div key={folder} className="space-y-1">
                <div className="px-2 py-1 flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{folder}</span>
                </div>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const isSelected = item.id === activeRequest.id;
                    return (
                      <div
                        key={item.id}
                        className={`group flex items-center justify-between gap-1 rounded-md px-2 py-1.5 text-xs transition-colors ${
                          isSelected
                            ? 'bg-blue-50 dark:bg-blue-950/50 text-slate-900 dark:text-slate-100 font-medium'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onSelectRequest(item)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left"
                        >
                          <span
                            className={`font-mono text-[10px] font-semibold w-10 shrink-0 ${getMethodColor(
                              item.method
                            )}`}
                          >
                            {item.method}
                          </span>
                          <span className="truncate">{item.name}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteRequest(item.id)}
                          aria-label={`Delete ${item.name}`}
                          className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-opacity shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* Main Workbench Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-slate-50 dark:bg-slate-950">
        {/* Top Metadata & Actions Row */}
        <div className="px-5 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <input
              type="text"
              value={activeRequest.folder}
              onChange={(e) =>
                onChangeActiveRequest({ ...activeRequest, folder: e.target.value })
              }
              aria-label="Folder name"
              className="w-32 text-xs text-slate-500 dark:text-slate-400 bg-transparent border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-600 focus:outline-none py-0.5 truncate"
            />
            <span className="text-slate-300 dark:text-slate-700">/</span>
            <input
              type="text"
              value={activeRequest.name}
              onChange={(e) =>
                onChangeActiveRequest({ ...activeRequest, name: e.target.value })
              }
              aria-label="Request name"
              className="flex-1 min-w-40 text-sm font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-600 focus:outline-none py-0.5"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={activeEnvironmentId}
              onChange={(e) => onSelectActiveEnvironment(e.target.value)}
              aria-label="Active Environment"
              className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="">No Environment</option>
              {environments.map((env) => (
                <option key={env.id} value={env.id}>
                  Env: {env.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleCopyCurl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {copiedCurl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Terminal className="w-3.5 h-3.5" />}
              {copiedCurl ? 'Copied cURL' : 'cURL'}
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {savedNotice ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Save className="w-3.5 h-3.5" />}
              {savedNotice ? 'Saved' : isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>

        {/* URL Bar */}
        <div className="p-4 sm:px-5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-stretch gap-2">
            <select
              value={activeRequest.method}
              onChange={(e) =>
                onChangeActiveRequest({
                  ...activeRequest,
                  method: e.target.value as HttpMethod,
                })
              }
              aria-label="HTTP Method"
              className={`px-3 py-2 text-xs font-mono font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/30 shrink-0 ${getMethodColor(
                activeRequest.method
              )}`}
            >
              {HTTP_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={activeRequest.url}
              onChange={(e) =>
                onChangeActiveRequest({ ...activeRequest, url: e.target.value })
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void handleSend();
                }
              }}
              placeholder="https://api.example.com/v1/resource or /api/sandbox/health"
              className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />

            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={isSending || !activeRequest.url.trim()}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {isSending ? 'Sending...' : 'Send'}
            </button>
          </div>

          {activeRequest.url.includes('{{') && (
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
              Resolved: {resolvedUrlPreview}
            </div>
          )}
        </div>

        {/* Request Config & Response Split */}
        <div className="flex-1 p-4 sm:p-5 grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
          {/* Request Configuration Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3 pt-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto">
              {(
                [
                  { id: 'params', label: `Params (${activeRequest.params.filter((p) => p.enabled).length})` },
                  { id: 'headers', label: `Headers (${activeRequest.headers.filter((h) => h.enabled).length})` },
                  { id: 'body', label: 'Body' },
                  { id: 'auth', label: 'Auth' },
                  { id: 'assertions', label: `Assertions (${activeRequest.assertions.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReqTab(tab.id)}
                  className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    reqTab === tab.id
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="p-4">
              {(reqTab === 'params' || reqTab === 'headers') && (
                <KeyValueEditor
                  rows={reqTab === 'params' ? activeRequest.params : activeRequest.headers}
                  keyPlaceholder={reqTab === 'params' ? 'Query key' : 'Header name'}
                  valuePlaceholder={reqTab === 'params' ? 'Value or {{var}}' : 'Value or {{var}}'}
                  onChange={(next) => updateKvList(reqTab, next)}
                />
              )}

              {reqTab === 'body' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      {(['none', 'json', 'text'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() =>
                            onChangeActiveRequest({ ...activeRequest, bodyType: mode })
                          }
                          className={`px-3 py-1 text-xs font-medium rounded-md uppercase transition-colors whitespace-nowrap ${
                            activeRequest.bodyType === mode
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                    {activeRequest.bodyType === 'json' && (
                      <button
                        type="button"
                        onClick={handleFormatJson}
                        className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                      >
                        Format JSON
                      </button>
                    )}
                  </div>

                  {activeRequest.bodyType === 'none' ? (
                    <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                      This request does not send a body payload.
                    </div>
                  ) : (
                    <>
                      <textarea
                        value={activeRequest.body}
                        onChange={(e) => {
                          setJsonError(null);
                          onChangeActiveRequest({ ...activeRequest, body: e.target.value });
                        }}
                        rows={12}
                        spellCheck={false}
                        placeholder={
                          activeRequest.bodyType === 'json'
                            ? '{\n  "key": "value"\n}'
                            : 'Raw request body...'
                        }
                        className="w-full p-3 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                      />
                      {jsonError && (
                        <p className="text-xs text-red-600 dark:text-red-400">{jsonError}</p>
                      )}
                    </>
                  )}
                </div>
              )}

              {reqTab === 'auth' && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Authentication Type
                    </label>
                    <select
                      value={activeRequest.authType}
                      onChange={(e) =>
                        onChangeActiveRequest({
                          ...activeRequest,
                          authType: e.target.value as ApiRequestSpec['authType'],
                        })
                      }
                      className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                    >
                      <option value="none">No Auth</option>
                      <option value="bearer">Bearer Token</option>
                      <option value="apikey">API Key Header</option>
                    </select>
                  </div>

                  {activeRequest.authType === 'apikey' && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Header Name
                      </label>
                      <input
                        type="text"
                        value={activeRequest.authHeaderName}
                        onChange={(e) =>
                          onChangeActiveRequest({
                            ...activeRequest,
                            authHeaderName: e.target.value,
                          })
                        }
                        placeholder="x-api-key"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}

                  {activeRequest.authType !== 'none' && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {activeRequest.authType === 'bearer' ? 'Bearer Token' : 'API Key Value'}
                      </label>
                      <input
                        type="text"
                        value={activeRequest.authToken}
                        onChange={(e) =>
                          onChangeActiveRequest({
                            ...activeRequest,
                            authToken: e.target.value,
                          })
                        }
                        placeholder="Paste token or use {{authToken}}"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>
              )}

              {reqTab === 'assertions' && (
                <AssertionsEditor
                  assertions={activeRequest.assertions}
                  onChange={updateAssertions}
                />
              )}
            </div>
          </div>

          {/* Response Inspector Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Response
              </div>
              {response && (
                <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                  <span
                    className={`font-semibold ${
                      response.status >= 200 && response.status < 300
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : response.status >= 300 && response.status < 400
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {response.status > 0
                      ? `${response.status} ${response.statusText}`
                      : 'Network Error'}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-600 dark:text-slate-400">
                    {formatDuration(response.durationMs)}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">·</span>
                  <span className="text-slate-600 dark:text-slate-400">
                    {formatBytes(response.sizeBytes)}
                  </span>
                </div>
              )}
            </div>

            {isSending ? (
              <div className="p-5 space-y-3 animate-pulse">
                <div className="h-4 w-1/3 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="h-32 w-full bg-slate-100 dark:bg-slate-800/60 rounded" />
              </div>
            ) : !response ? (
              <div className="p-12 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Ready to send request
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Click Send to execute through the server proxy and evaluate assertions.
                </p>
              </div>
            ) : (
              <div>
                <div className="px-3 pt-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'body', label: 'Body' },
                        { id: 'headers', label: `Headers (${Object.keys(response.headers).length})` },
                        {
                          id: 'assertions',
                          label: `Assertions (${assertionResults.filter((a) => a.passed).length}/${assertionResults.length})`,
                        },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setResTab(tab.id)}
                        className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                          resTab === tab.id
                            ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                            : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {resTab === 'body' && (
                    <div className="flex items-center gap-2 pb-1">
                      {response.isJson && (
                        <button
                          type="button"
                          onClick={() => setRawView((v) => !v)}
                          className="text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 whitespace-nowrap"
                        >
                          {rawView ? 'Pretty' : 'Raw'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(formattedResponseBody);
                          setCopiedBody(true);
                          setTimeout(() => setCopiedBody(false), 1600);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 whitespace-nowrap"
                      >
                        {copiedBody ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        {copiedBody ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-4">
                  {resTab === 'body' && (
                    response.error ? (
                      <div className="p-4 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-400">
                        {response.error}
                      </div>
                    ) : (
                      <pre className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-[420px] leading-relaxed">
                        {formattedResponseBody || '(Empty response body)'}
                      </pre>
                    )
                  )}

                  {resTab === 'headers' && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {Object.entries(response.headers).map(([k, v]) => (
                            <tr key={k}>
                              <td className="py-2 pr-4 font-mono font-medium text-slate-700 dark:text-slate-300 align-top whitespace-nowrap">
                                {k}
                              </td>
                              <td className="py-2 font-mono text-slate-600 dark:text-slate-400 break-all">
                                {v}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {resTab === 'assertions' && (
                    assertionResults.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        No assertions configured on this request.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-200 dark:divide-slate-800">
                        {assertionResults.map((res) => (
                          <div
                            key={res.ruleId}
                            className="py-2.5 flex items-start justify-between gap-3 text-xs"
                          >
                            <div className="flex items-start gap-2 min-w-0">
                              {res.passed ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                              ) : (
                                <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                              )}
                              <div className="space-y-0.5 min-w-0">
                                <div className="font-medium text-slate-900 dark:text-slate-100">
                                  {res.label}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                                  Actual: {res.actual}
                                </div>
                              </div>
                            </div>
                            <span
                              className={`font-medium shrink-0 ${
                                res.passed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {res.passed ? 'Pass' : 'Fail'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function KeyValueEditor({
  rows,
  keyPlaceholder,
  valuePlaceholder,
  onChange,
}: {
  rows: KeyValueRow[];
  keyPlaceholder: string;
  valuePlaceholder: string;
  onChange: (next: KeyValueRow[]) => void;
}) {
  const handleAdd = () => {
    if (rows.length >= 30) return;
    onChange([
      ...rows,
      { id: `kv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, key: '', value: '', enabled: true },
    ]);
  };

  return (
    <div className="space-y-2">
      {rows.length > 0 && (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {rows.map((row) => (
            <div key={row.id} className="flex items-center gap-2 px-2.5 py-1.5 bg-white dark:bg-slate-900">
              <input
                type="checkbox"
                checked={row.enabled}
                onChange={(e) =>
                  onChange(
                    rows.map((r) => (r.id === row.id ? { ...r, enabled: e.target.checked } : r))
                  )
                }
                aria-label="Enable row"
                className="rounded border-slate-300 dark:border-slate-700 text-blue-600 shrink-0"
              />
              <input
                type="text"
                value={row.key}
                onChange={(e) =>
                  onChange(
                    rows.map((r) => (r.id === row.id ? { ...r, key: e.target.value } : r))
                  )
                }
                placeholder={keyPlaceholder}
                className="w-2/5 min-w-0 font-mono text-xs bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none py-1"
              />
              <input
                type="text"
                value={row.value}
                onChange={(e) =>
                  onChange(
                    rows.map((r) => (r.id === row.id ? { ...r, value: e.target.value } : r))
                  )
                }
                placeholder={valuePlaceholder}
                className="flex-1 min-w-0 font-mono text-xs bg-transparent text-slate-600 dark:text-slate-300 focus:outline-none py-1"
              />
              <button
                type="button"
                onClick={() => onChange(rows.filter((r) => r.id !== row.id))}
                aria-label="Remove row"
                className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={handleAdd}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline py-1"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Row
      </button>
    </div>
  );
}

export function AssertionsEditor({
  assertions,
  onChange,
}: {
  assertions: AssertionRule[];
  onChange: (next: AssertionRule[]) => void;
}) {
  const handleAdd = () => {
    if (assertions.length >= 20) return;
    onChange([
      ...assertions,
      {
        id: `as_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        source: 'status',
        property: '',
        operator: 'equals',
        expected: '200',
      },
    ]);
  };

  return (
    <div className="space-y-2.5">
      {assertions.map((rule) => (
        <div
          key={rule.id}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50/60 dark:bg-slate-950/50"
        >
          <select
            value={rule.source}
            onChange={(e) =>
              onChange(
                assertions.map((a) =>
                  a.id === rule.id
                    ? { ...a, source: e.target.value as AssertionRule['source'] }
                    : a
                )
              )
            }
            className="sm:col-span-3 px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
          >
            <option value="status">Status Code</option>
            <option value="json_path">JSON Path</option>
            <option value="latency">Latency (ms)</option>
            <option value="header">Header</option>
            <option value="body_contains">Body Text</option>
          </select>

          <input
            type="text"
            value={rule.property}
            disabled={rule.source === 'status' || rule.source === 'latency' || rule.source === 'body_contains'}
            onChange={(e) =>
              onChange(
                assertions.map((a) => (a.id === rule.id ? { ...a, property: e.target.value } : a))
              )
            }
            placeholder={
              rule.source === 'json_path'
                ? '$.data.id'
                : rule.source === 'header'
                  ? 'content-type'
                  : '—'
            }
            className="sm:col-span-3 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 disabled:opacity-40"
          />

          <select
            value={rule.operator}
            onChange={(e) =>
              onChange(
                assertions.map((a) =>
                  a.id === rule.id
                    ? { ...a, operator: e.target.value as AssertionRule['operator'] }
                    : a
                )
              )
            }
            className="sm:col-span-2 px-2 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
          >
            <option value="equals">equals</option>
            <option value="not_equals">not equals</option>
            <option value="contains">contains</option>
            <option value="lt">&lt;</option>
            <option value="gt">&gt;</option>
            <option value="exists">exists</option>
          </select>

          <input
            type="text"
            value={rule.expected}
            disabled={rule.operator === 'exists'}
            onChange={(e) =>
              onChange(
                assertions.map((a) => (a.id === rule.id ? { ...a, expected: e.target.value } : a))
              )
            }
            placeholder={rule.operator === 'exists' ? '—' : 'Expected'}
            className="sm:col-span-3 px-2 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 disabled:opacity-40"
          />

          <button
            type="button"
            onClick={() => onChange(assertions.filter((a) => a.id !== rule.id))}
            aria-label="Delete assertion"
            className="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 justify-self-end"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}

      <button
        type="button"
        onClick={handleAdd}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline py-1"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Assertion Rule
      </button>
    </div>
  );
}
