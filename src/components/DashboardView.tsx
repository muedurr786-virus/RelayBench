import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Play,
  Plus,
  Search,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { formatDuration } from '../lib/engine';
import type {
  ApiRequestSpec,
  EnvironmentConfig,
  ExecutionRun,
  WorkflowSpec,
} from '../types/api';

interface DashboardViewProps {
  runs: ExecutionRun[];
  workflows: WorkflowSpec[];
  requests: ApiRequestSpec[];
  environments: EnvironmentConfig[];
  isSignedIn: boolean;
  isSeeding: boolean;
  onSeedStarter: () => void;
  onOpenRequest: (req: ApiRequestSpec) => void;
  onRunWorkflow: (wf: WorkflowSpec) => void;
  onOpenWorkflow: (wf: WorkflowSpec) => void;
  onNewRequest: () => void;
  onNewWorkflow: () => void;
}

export function DashboardView({
  runs,
  workflows,
  requests,
  isSignedIn,
  isSeeding,
  onSeedStarter,
  onOpenRequest,
  onRunWorkflow,
  onOpenWorkflow,
  onNewRequest,
  onNewWorkflow,
}: DashboardViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passed' | 'failed'>('all');

  const stats = useMemo(() => {
    const total = runs.length;
    const passed = runs.filter((r) => r.status === 'passed').length;
    const passRate = total > 0 ? Math.round((passed / total) * 100) : 0;

    const sortedLatencies = [...runs].map((r) => r.durationMs).sort((a, b) => a - b);
    const medianLatency =
      sortedLatencies.length > 0
        ? sortedLatencies[Math.floor(sortedLatencies.length / 2)]
        : 0;

    return {
      total,
      passed,
      passRate,
      medianLatency,
      workflowCount: workflows.length,
    };
  }, [runs, workflows]);

  const chartRuns = useMemo(() => {
    return [...runs].slice(0, 14).reverse();
  }, [runs]);

  const maxLatency = useMemo(() => {
    const maxVal = Math.max(...chartRuns.map((r) => r.durationMs), 100);
    return maxVal;
  }, [chartRuns]);

  const filteredRuns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return runs.filter((run) => {
      if (statusFilter !== 'all' && run.status !== statusFilter) return false;
      if (!q) return true;
      return (
        run.targetName.toLowerCase().includes(q) ||
        (run.url && run.url.toLowerCase().includes(q)) ||
        run.environmentName.toLowerCase().includes(q)
      );
    });
  }, [runs, searchQuery, statusFilter]);

  const isEmptyWorkspace = requests.length === 0 && workflows.length === 0 && runs.length === 0;

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-8">
      {/* Header Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            Operations Overview
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Monitor endpoint latency, assertion pass rates, and automated multi-step workflow runs.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {isSignedIn && isEmptyWorkspace && (
            <button
              type="button"
              onClick={onSeedStarter}
              disabled={isSeeding}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              {isSeeding ? 'Loading Starter...' : 'Load Starter Workspace'}
            </button>
          )}
          <button
            type="button"
            onClick={onNewRequest}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Request
          </button>
          <button
            type="button"
            onClick={onNewWorkflow}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Workflow
          </button>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Recorded Runs
          </div>
          <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {stats.total}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {stats.passed} passed · {stats.total - stats.passed} failed
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Assertion Pass Rate
          </div>
          <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {stats.total > 0 ? `${stats.passRate}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {stats.total > 0 ? 'Across requests & workflows' : 'Run a test to compute'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Median Latency
          </div>
          <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {stats.total > 0 ? formatDuration(stats.medianLatency) : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Measured server-side round trip
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Automated Workflows
          </div>
          <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">
            {stats.workflowCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {requests.length} saved endpoints
          </div>
        </div>
      </div>

      {/* Main Split: Latency Chart + Automated Workflows Quick Launch */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Latency Trend Panel */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent Run Latency
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Duration per execution across recent single requests and workflows
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500" />
                Passed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-red-600 dark:bg-red-500" />
                Failed
              </span>
            </div>
          </div>

          {chartRuns.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg text-center px-4">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No latency data recorded yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Send an API request or run an automated workflow to plot response durations.
              </p>
            </div>
          ) : (
            <div className="h-44 flex items-end gap-2 pt-4 pb-1 border-b border-slate-200 dark:border-slate-800">
              {chartRuns.map((run) => {
                const heightPct = Math.max(8, Math.round((run.durationMs / maxLatency) * 100));
                const isPass = run.status === 'passed';
                return (
                  <div
                    key={run.id}
                    className="flex-1 h-full flex flex-col items-center justify-end group relative"
                  >
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 bg-slate-900 dark:bg-slate-800 text-white text-[11px] font-mono tabular-nums px-2 py-1 rounded whitespace-nowrap z-10">
                      {run.targetName} · {run.durationMs} ms
                    </div>
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full max-w-8 rounded-t transition-opacity group-hover:opacity-80 ${
                        isPass
                          ? 'bg-emerald-600 dark:bg-emerald-500'
                          : 'bg-red-600 dark:bg-red-500'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          )}

          {chartRuns.length > 0 && (
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>Oldest ({chartRuns.length} runs shown)</span>
              <span>Peak: {formatDuration(maxLatency)}</span>
            </div>
          )}
        </div>

        {/* Automated Workflows Quick Launch */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Automated Workflows
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                One-click sequential test runs
              </p>
            </div>
            <button
              type="button"
              onClick={onNewWorkflow}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
            >
              Create
            </button>
          </div>

          {workflows.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center border border-dashed border-slate-200 dark:border-slate-800 rounded-lg p-5 text-center space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No workflows configured yet. Chain requests together with automatic token & ID extraction.
              </p>
              <button
                type="button"
                onClick={isSignedIn ? onSeedStarter : onNewWorkflow}
                className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
              >
                {isSignedIn ? 'Load Starter Workflows' : 'Create First Workflow'}
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 -mx-5">
              {workflows.slice(0, 5).map((wf) => (
                <div
                  key={wf.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onOpenWorkflow(wf)}
                    className="min-w-0 text-left flex-1 group"
                  >
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                      {wf.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {wf.steps.length} steps
                      {wf.lastRunStatus !== 'idle' && (
                        <>
                          {' · '}
                          <span
                            className={
                              wf.lastRunStatus === 'passed'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-red-700 dark:text-red-400'
                            }
                          >
                            Last run {wf.lastRunStatus}
                          </span>
                        </>
                      )}
                      {typeof wf.lastDurationMs === 'number' && ` · ${wf.lastDurationMs} ms`}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunWorkflow(wf)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="w-3 h-3" />
                    Run
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Execution History Data Grid */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Execution History
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter runs..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 w-48"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(['all', 'passed', 'failed'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap shrink-0 ${
                    statusFilter === tab
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredRuns.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {runs.length === 0 ? 'No execution runs logged yet' : 'No matching execution runs'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {runs.length === 0
                ? 'Execute an endpoint in the Workbench or run an automated workflow.'
                : 'Try adjusting your search query or status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                  <th className="py-2.5 px-5">Target</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Environment</th>
                  <th className="py-2.5 px-3">Result</th>
                  <th className="py-2.5 px-3 text-right">Assertions</th>
                  <th className="py-2.5 px-3 text-right">Latency</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {filteredRuns.slice(0, 25).map((run) => {
                  const matchedReq = requests.find((r) => r.id === run.targetId);
                  const matchedWf = workflows.find((w) => w.id === run.targetId);
                  return (
                    <tr
                      key={run.id}
                      className="h-10 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 px-5 font-medium text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2 min-w-0">
                          {run.method && (
                            <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                              {run.method}
                            </span>
                          )}
                          <span className="truncate max-w-xs">{run.targetName}</span>
                        </div>
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400 capitalize whitespace-nowrap">
                        {run.runType}
                      </td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {run.environmentName || 'None'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 font-medium ${
                            run.status === 'passed'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }`}
                        >
                          {run.status === 'passed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="tabular-nums">
                            {run.status === 'passed' ? 'Passed' : 'Failed'}
                            {run.statusCode > 0 ? ` · ${run.statusCode}` : ''}
                          </span>
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {run.passedCount}/{run.totalAssertions}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatDuration(run.durationMs)}
                      </td>
                      <td className="py-2 px-5 text-right whitespace-nowrap">
                        {matchedReq ? (
                          <button
                            type="button"
                            onClick={() => onOpenRequest(matchedReq)}
                            className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                          >
                            Inspect
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ) : matchedWf ? (
                          <button
                            type="button"
                            onClick={() => onOpenWorkflow(matchedWf)}
                            className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-medium"
                          >
                            Open
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
