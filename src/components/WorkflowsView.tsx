import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Play,
  Plus,
  Save,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  buildVariablesMap,
  executeProxyRequest,
  extractVariablesFromResponse,
  formatBytes,
  formatDuration,
} from '../lib/engine';
import type {
  EnvironmentConfig,
  ExecutionRun,
  ExtractionRule,
  HttpMethod,
  WorkflowSpec,
  WorkflowStep,
  WorkflowStepExecution,
} from '../types/api';
import { AssertionsEditor, KeyValueEditor } from './WorkbenchView';

interface WorkflowsViewProps {
  workflows: WorkflowSpec[];
  activeWorkflow: WorkflowSpec | null;
  environments: EnvironmentConfig[];
  autoRunWorkflowId: string | null;
  onConsumeAutoRun: () => void;
  onSelectWorkflow: (wf: WorkflowSpec) => void;
  onSaveWorkflow: (wf: WorkflowSpec) => Promise<void> | void;
  onDeleteWorkflow: (wfId: string) => Promise<void> | void;
  onNewWorkflow: () => void;
  onRecordRun: (run: Omit<ExecutionRun, 'id' | 'executedAt'>) => Promise<void> | void;
}

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

export function WorkflowsView({
  workflows,
  activeWorkflow,
  environments,
  autoRunWorkflowId,
  onConsumeAutoRun,
  onSelectWorkflow,
  onSaveWorkflow,
  onDeleteWorkflow,
  onNewWorkflow,
  onRecordRun,
}: WorkflowsViewProps) {
  const [draft, setDraft] = useState<WorkflowSpec | null>(activeWorkflow);
  const [expandedSteps, setExpandedSteps] = useState<Record<string, boolean>>({});
  const [iterations, setIterations] = useState<number>(1);
  const [isRunning, setIsRunning] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [stepResults, setStepResults] = useState<Record<string, WorkflowStepExecution>>({});
  const [contextVars, setContextVars] = useState<Record<string, string>>({});
  const [runSummary, setRunSummary] = useState<{
    status: 'passed' | 'failed';
    durationMs: number;
    passedSteps: number;
    totalSteps: number;
    iteration: number;
    totalIterations: number;
  } | null>(null);

  useEffect(() => {
    setDraft(activeWorkflow);
    setStepResults({});
    setContextVars({});
    setRunSummary(null);
    if (activeWorkflow?.steps[0]) {
      setExpandedSteps({ [activeWorkflow.steps[0].id]: true });
    }
  }, [activeWorkflow?.id]);

  const runWorkflow = async (targetWf: WorkflowSpec) => {
    if (isRunning || targetWf.steps.length === 0) return;
    setIsRunning(true);
    setRunSummary(null);

    const env = environments.find((e) => e.id === targetWf.environmentId) || null;
    let finalStatus: 'passed' | 'failed' = 'passed';
    let finalDuration = 0;
    let finalPassedSteps = 0;

    try {
      for (let iter = 1; iter <= iterations; iter++) {
        let runtimeVars = buildVariablesMap(env);
        setContextVars(runtimeVars);

        const initialMap: Record<string, WorkflowStepExecution> = {};
        for (const s of targetWf.steps) {
          initialMap[s.id] = {
            stepId: s.id,
            stepName: s.name,
            method: s.method,
            resolvedUrl: s.url,
            status: 'pending',
            statusCode: 0,
            durationMs: 0,
            sizeBytes: 0,
            assertions: [],
            extractedVariables: {},
            responseBody: '',
            isJson: false,
          };
        }
        setStepResults(initialMap);

        let iterDuration = 0;
        let iterPassedSteps = 0;
        let iterFailed = false;
        let totalAssertionsCount = 0;
        let passedAssertionsCount = 0;
        let lastStatusCode = 200;

        for (let i = 0; i < targetWf.steps.length; i++) {
          const step = targetWf.steps[i];

          if (iterFailed && targetWf.stopOnError) {
            setStepResults((prev) => ({
              ...prev,
              [step.id]: { ...prev[step.id], status: 'skipped' },
            }));
            continue;
          }

          if (step.delayMs > 0) {
            await new Promise((r) => setTimeout(r, Math.min(step.delayMs, 5000)));
          }

          setStepResults((prev) => ({
            ...prev,
            [step.id]: { ...prev[step.id], status: 'running' },
          }));

          const result = await executeProxyRequest(
            {
              method: step.method,
              url: step.url,
              headers: step.headers,
              bodyType: step.bodyType,
              body: step.body,
              assertions: step.assertions,
            },
            runtimeVars
          );

          const extracted = extractVariablesFromResponse(step.extractions, result.response);
          runtimeVars = { ...runtimeVars, ...extracted };
          setContextVars(runtimeVars);

          iterDuration += result.response.durationMs;
          lastStatusCode = result.response.status || lastStatusCode;

          const stepAssertionsTotal =
            result.assertionResults.length > 0 ? result.assertionResults.length : 1;
          const stepAssertionsPassed =
            result.assertionResults.length > 0
              ? result.assertionResults.filter((a) => a.passed).length
              : result.allPassed
                ? 1
                : 0;

          totalAssertionsCount += stepAssertionsTotal;
          passedAssertionsCount += stepAssertionsPassed;

          if (result.allPassed) {
            iterPassedSteps += 1;
          } else {
            iterFailed = true;
          }

          setStepResults((prev) => ({
            ...prev,
            [step.id]: {
              stepId: step.id,
              stepName: step.name,
              method: step.method,
              resolvedUrl: result.response.resolvedUrl,
              status: result.allPassed ? 'passed' : 'failed',
              statusCode: result.response.status,
              durationMs: result.response.durationMs,
              sizeBytes: result.response.sizeBytes,
              assertions: result.assertionResults,
              extractedVariables: extracted,
              responseBody:
                result.response.isJson && result.response.jsonBody !== undefined
                  ? JSON.stringify(result.response.jsonBody, null, 2)
                  : result.response.body,
              isJson: result.response.isJson,
              error: result.response.error,
            },
          }));
        }

        finalStatus = iterFailed ? 'failed' : 'passed';
        finalDuration = iterDuration;
        finalPassedSteps = iterPassedSteps;

        setRunSummary({
          status: finalStatus,
          durationMs: finalDuration,
          passedSteps: iterPassedSteps,
          totalSteps: targetWf.steps.length,
          iteration: iter,
          totalIterations: iterations,
        });

        await onRecordRun({
          runType: 'workflow',
          targetId: targetWf.id,
          targetName:
            iterations > 1 ? `${targetWf.name} (Run ${iter}/${iterations})` : targetWf.name,
          environmentName: env?.name || 'None',
          status: finalStatus,
          statusCode: lastStatusCode,
          durationMs: finalDuration,
          passedCount: passedAssertionsCount,
          totalAssertions: totalAssertionsCount,
          stepCount: targetWf.steps.length,
          stepsPassed: iterPassedSteps,
        });
      }

      const updatedWorkflow: WorkflowSpec = {
        ...targetWf,
        lastRunStatus: finalStatus,
        lastDurationMs: finalDuration,
      };
      setDraft(updatedWorkflow);
      await onSaveWorkflow(updatedWorkflow);
    } finally {
      setIsRunning(false);
    }
  };

  useEffect(() => {
    if (autoRunWorkflowId && draft && draft.id === autoRunWorkflowId && !isRunning) {
      onConsumeAutoRun();
      void runWorkflow(draft);
    }
  }, [autoRunWorkflowId, draft?.id]);

  const handleSave = async () => {
    if (!draft) return;
    setIsSaving(true);
    try {
      await onSaveWorkflow(draft);
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 1800);
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddStep = () => {
    if (!draft || draft.steps.length >= 20) return;
    const newStep: WorkflowStep = {
      id: `step_${Date.now()}`,
      name: `Step ${draft.steps.length + 1}`,
      method: 'GET',
      url: '/api/sandbox/health',
      headers: [{ id: `h_${Date.now()}`, key: 'Accept', value: 'application/json', enabled: true }],
      bodyType: 'none',
      body: '',
      delayMs: 0,
      extractions: [],
      assertions: [
        { id: `as_${Date.now()}`, source: 'status', property: '', operator: 'equals', expected: '200' },
      ],
    };
    setDraft({ ...draft, steps: [...draft.steps, newStep] });
    setExpandedSteps((prev) => ({ ...prev, [newStep.id]: true }));
  };

  const handleMoveStep = (index: number, delta: -1 | 1) => {
    if (!draft) return;
    const target = index + delta;
    if (target < 0 || target >= draft.steps.length) return;
    const copy = [...draft.steps];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setDraft({ ...draft, steps: copy });
  };

  const handleUpdateStep = (stepId: string, patch: Partial<WorkflowStep>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      steps: draft.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
    });
  };

  const handleRemoveStep = (stepId: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      steps: draft.steps.filter((s) => s.id !== stepId),
    });
  };

  const runtimeVarEntries = useMemo(() => Object.entries(contextVars), [contextVars]);

  return (
    <div className="flex flex-col lg:flex-row min-h-[calc(100vh-3.5rem)]">
      {/* Workflow List Sidebar */}
      <aside className="w-full lg:w-64 xl:w-72 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0">
        <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Workflows ({workflows.length})
          </span>
          <button
            type="button"
            onClick={onNewWorkflow}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1 max-h-56 lg:max-h-none">
          {workflows.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-500 dark:text-slate-400">
              No automated workflows yet.
            </div>
          ) : (
            workflows.map((wf) => {
              const isSelected = draft?.id === wf.id;
              return (
                <div
                  key={wf.id}
                  className={`group flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs transition-colors ${
                    isSelected
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-slate-900 dark:text-slate-100 font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectWorkflow(wf)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="truncate">{wf.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {wf.steps.length} steps
                      {wf.lastRunStatus !== 'idle' && ` · ${wf.lastRunStatus}`}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteWorkflow(wf.id)}
                    aria-label={`Delete ${wf.name}`}
                    className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Workflow Builder & Runner */}
      <div className="flex-1 bg-slate-50 dark:bg-slate-950 p-5 lg:p-8 overflow-y-auto">
        {!draft ? (
          <div className="max-w-xl mx-auto mt-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Select or Create an Automated Workflow
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Chain sequential API calls, extract tokens or record IDs via JSONPath, and verify assertions automatically.
            </p>
            <button
              type="button"
              onClick={onNewWorkflow}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Workflow
            </button>
          </div>
        ) : (
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Workflow Header & Controls */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="flex-1 space-y-2 min-w-0">
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="w-full text-lg font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-200 dark:hover:border-slate-800 focus:border-blue-600 focus:outline-none py-0.5"
                    placeholder="Workflow name"
                  />
                  <input
                    type="text"
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    className="w-full text-xs text-slate-600 dark:text-slate-400 bg-transparent border-b border-transparent hover:border-slate-200 dark:hover:border-slate-800 focus:border-blue-600 focus:outline-none py-0.5"
                    placeholder="Describe what this automated pipeline tests..."
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {savedFlag ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Save className="w-3.5 h-3.5" />}
                    {savedFlag ? 'Saved' : isSaving ? 'Saving...' : 'Save'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void runWorkflow(draft)}
                    disabled={isRunning || draft.steps.length === 0}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isRunning ? 'Running Pipeline...' : 'Run Workflow'}
                  </button>
                </div>
              </div>

              {/* Execution Settings Bar */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex items-center gap-2">
                  <span>Environment:</span>
                  <select
                    value={draft.environmentId}
                    onChange={(e) => setDraft({ ...draft, environmentId: e.target.value })}
                    className="px-2.5 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
                  >
                    <option value="">None</option>
                    {environments.map((env) => (
                      <option key={env.id} value={env.id}>
                        {env.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span>Iterations:</span>
                  <select
                    value={iterations}
                    onChange={(e) => setIterations(Number(e.target.value))}
                    className="px-2.5 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100 font-mono tabular-nums"
                  >
                    <option value={1}>1x</option>
                    <option value={3}>3x</option>
                    <option value={5}>5x</option>
                  </select>
                </div>

                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.stopOnError}
                    onChange={(e) => setDraft({ ...draft, stopOnError: e.target.checked })}
                    className="rounded border-slate-300 dark:border-slate-700 text-blue-600"
                  />
                  <span>Stop on step failure</span>
                </label>
              </div>
            </div>

            {/* Live Run Summary & Extracted Variable Context */}
            {(runSummary || runtimeVarEntries.length > 0) && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                {runSummary && (
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 font-medium">
                      {runSummary.status === 'passed' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <XCircle className="w-4 h-4 text-red-600 dark:text-red-400" />
                      )}
                      <span
                        className={
                          runSummary.status === 'passed'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }
                      >
                        {runSummary.status === 'passed' ? 'Workflow Passed' : 'Workflow Failed'}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-700 dark:text-slate-300 tabular-nums">
                        {runSummary.passedSteps}/{runSummary.totalSteps} steps passed
                      </span>
                      {runSummary.totalIterations > 1 && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600 dark:text-slate-400 tabular-nums">
                            Iteration {runSummary.iteration}/{runSummary.totalIterations}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      Total duration: {formatDuration(runSummary.durationMs)}
                    </div>
                  </div>
                )}

                {runtimeVarEntries.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Runtime Variable Scope
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs font-mono">
                      {runtimeVarEntries.map(([k, v]) => (
                        <div
                          key={k}
                          className="px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md flex items-center justify-between gap-2 truncate"
                        >
                          <span className="text-slate-500 dark:text-slate-400 shrink-0">{k}:</span>
                          <span className="text-slate-900 dark:text-slate-100 truncate">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Sequential Pipeline Steps */}
            <div className="space-y-3">
              {draft.steps.map((step, index) => {
                const exec = stepResults[step.id];
                const isExpanded = Boolean(expandedSteps[step.id]);
                return (
                  <div
                    key={step.id}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden"
                  >
                    {/* Step Summary Row */}
                    <div className="px-4 py-3 flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSteps((prev) => ({
                            ...prev,
                            [step.id]: !prev[step.id],
                          }))
                        }
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="font-mono text-xs text-slate-400 tabular-nums shrink-0">
                          {String(index + 1).padStart(2, '0')}.
                        </span>
                        <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 w-14 shrink-0">
                          {step.method}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {step.name}
                          </div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                            {step.url}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-3 shrink-0">
                        {exec && (
                          <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums">
                            {exec.status === 'passed' && (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  {exec.statusCode} · {exec.durationMs} ms
                                </span>
                              </>
                            )}
                            {exec.status === 'failed' && (
                              <>
                                <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                <span className="text-red-700 dark:text-red-400">
                                  {exec.statusCode || 'ERR'} · {exec.durationMs} ms
                                </span>
                              </>
                            )}
                            {exec.status === 'running' && (
                              <>
                                <Clock className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 animate-spin" />
                                <span className="text-blue-600 dark:text-blue-400">Running</span>
                              </>
                            )}
                            {exec.status === 'skipped' && (
                              <span className="text-slate-400">Skipped</span>
                            )}
                          </div>
                        )}

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleMoveStep(index, -1)}
                            disabled={index === 0}
                            aria-label="Move step up"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveStep(index, 1)}
                            disabled={index === draft.steps.length - 1}
                            aria-label="Move step down"
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveStep(step.id)}
                            aria-label="Delete step"
                            className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Expanded Step Configuration & Execution Output */}
                    {isExpanded && (
                      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-5 bg-slate-50/40 dark:bg-slate-950/30">
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                          <div className="md:col-span-4 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Step Name
                            </label>
                            <input
                              type="text"
                              value={step.name}
                              onChange={(e) => handleUpdateStep(step.id, { name: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
                            />
                          </div>

                          <div className="md:col-span-2 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Method
                            </label>
                            <select
                              value={step.method}
                              onChange={(e) =>
                                handleUpdateStep(step.id, {
                                  method: e.target.value as HttpMethod,
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
                            >
                              {METHODS.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="md:col-span-4 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Endpoint URL
                            </label>
                            <input
                              type="text"
                              value={step.url}
                              onChange={(e) => handleUpdateStep(step.id, { url: e.target.value })}
                              className="w-full px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
                            />
                          </div>

                          <div className="md:col-span-2 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Delay (ms)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={5000}
                              value={step.delayMs}
                              onChange={(e) =>
                                handleUpdateStep(step.id, {
                                  delayMs: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                              Headers
                            </div>
                            <KeyValueEditor
                              rows={step.headers}
                              keyPlaceholder="Header"
                              valuePlaceholder="Value or {{var}}"
                              onChange={(headers) => handleUpdateStep(step.id, { headers })}
                            />
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                Body Payload
                              </span>
                              <select
                                value={step.bodyType}
                                onChange={(e) =>
                                  handleUpdateStep(step.id, {
                                    bodyType: e.target.value as WorkflowStep['bodyType'],
                                  })
                                }
                                className="text-[11px] px-2 py-0.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded text-slate-700 dark:text-slate-300"
                              >
                                <option value="none">None</option>
                                <option value="json">JSON</option>
                                <option value="text">Text</option>
                              </select>
                            </div>
                            {step.bodyType !== 'none' ? (
                              <textarea
                                value={step.body}
                                onChange={(e) => handleUpdateStep(step.id, { body: e.target.value })}
                                rows={4}
                                spellCheck={false}
                                className="w-full p-2.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
                              />
                            ) : (
                              <div className="p-3 text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-md">
                                No request body
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Variable Extractions */}
                        <div className="space-y-2">
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            Extract Variables from JSON Response (available to downstream steps)
                          </div>
                          <ExtractionsEditor
                            extractions={step.extractions}
                            onChange={(extractions) => handleUpdateStep(step.id, { extractions })}
                          />
                        </div>

                        {/* Step Assertions */}
                        <div className="space-y-2">
                          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            Step Assertions
                          </div>
                          <AssertionsEditor
                            assertions={step.assertions}
                            onChange={(assertions) => handleUpdateStep(step.id, { assertions })}
                          />
                        </div>

                        {/* Live Step Execution Output */}
                        {exec && exec.status !== 'pending' && exec.status !== 'running' && (
                          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                Execution Output
                              </span>
                              <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                {exec.resolvedUrl} · {formatBytes(exec.sizeBytes)}
                              </span>
                            </div>

                            {Object.keys(exec.extractedVariables).length > 0 && (
                              <div className="text-xs font-mono text-blue-700 dark:text-blue-400">
                                Extracted:{' '}
                                {Object.entries(exec.extractedVariables)
                                  .map(([k, v]) => `${k}=${v}`)
                                  .join(' · ')}
                              </div>
                            )}

                            {exec.assertions.length > 0 && (
                              <div className="space-y-1">
                                {exec.assertions.map((a) => (
                                  <div
                                    key={a.ruleId}
                                    className="flex items-center gap-2 text-xs"
                                  >
                                    {a.passed ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0" />
                                    )}
                                    <span className="text-slate-800 dark:text-slate-200">
                                      {a.label}
                                    </span>
                                    {!a.passed && (
                                      <span className="font-mono text-[11px] text-red-600 dark:text-red-400">
                                        (actual: {a.actual})
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {exec.responseBody && (
                              <pre className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48">
                                {exec.responseBody}
                              </pre>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={handleAddStep}
                className="w-full py-3 border border-dashed border-slate-300 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-center gap-2 transition-colors bg-white/50 dark:bg-slate-900/40"
              >
                <Plus className="w-4 h-4" />
                Add Pipeline Step
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function ExtractionsEditor({
  extractions,
  onChange,
}: {
  extractions: ExtractionRule[];
  onChange: (next: ExtractionRule[]) => void;
}) {
  const handleAdd = () => {
    onChange([
      ...extractions,
      {
        id: `ex_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        jsonPath: '$.data.id',
        variableName: 'extractedId',
      },
    ]);
  };

  return (
    <div className="space-y-2">
      {extractions.map((rule) => (
        <div
          key={rule.id}
          className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center"
        >
          <input
            type="text"
            value={rule.jsonPath}
            onChange={(e) =>
              onChange(
                extractions.map((x) =>
                  x.id === rule.id ? { ...x, jsonPath: e.target.value } : x
                )
              )
            }
            placeholder="$.data.token"
            className="sm:col-span-5 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
          />
          <span className="sm:col-span-1 text-center text-xs text-slate-400">→</span>
          <input
            type="text"
            value={rule.variableName}
            onChange={(e) =>
              onChange(
                extractions.map((x) =>
                  x.id === rule.id ? { ...x, variableName: e.target.value } : x
                )
              )
            }
            placeholder="variableName"
            className="sm:col-span-4 px-2.5 py-1.5 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => onChange(extractions.filter((x) => x.id !== rule.id))}
            aria-label="Remove extraction"
            className="sm:col-span-1 p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 justify-self-end"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={handleAdd}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
      >
        <Plus className="w-3.5 h-3.5" />
        Add Variable Extraction
      </button>
    </div>
  );
}
