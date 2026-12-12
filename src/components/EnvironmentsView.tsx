import { useState } from 'react';
import { Check, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import type { EnvironmentConfig, EnvironmentVariable } from '../types/api';

interface EnvironmentsViewProps {
  environments: EnvironmentConfig[];
  activeEnvironmentId: string;
  onSelectActiveEnvironment: (envId: string) => void;
  onSaveEnvironment: (env: EnvironmentConfig) => Promise<void> | void;
  onDeleteEnvironment: (envId: string) => Promise<void> | void;
}

export function EnvironmentsView({
  environments,
  activeEnvironmentId,
  onSelectActiveEnvironment,
  onSaveEnvironment,
  onDeleteEnvironment,
}: EnvironmentsViewProps) {
  const [selectedId, setSelectedId] = useState<string>(
    environments[0]?.id || ''
  );
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [newEnvName, setNewEnvName] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);

  const selectedEnv =
    environments.find((e) => e.id === selectedId) || environments[0] || null;

  const handleCreateEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newEnvName.trim();
    if (!trimmed) return;
    const id = `env_${Date.now()}`;
    const created: EnvironmentConfig = {
      id,
      name: trimmed,
      variables: [
        { id: `var_${Date.now()}`, key: 'baseUrl', value: '/api/sandbox', isSecret: false },
      ],
    };
    setSavingId(id);
    try {
      await onSaveEnvironment(created);
      setSelectedId(id);
      setNewEnvName('');
    } finally {
      setSavingId(null);
    }
  };

  const handleUpdateVariable = (
    env: EnvironmentConfig,
    varId: string,
    patch: Partial<EnvironmentVariable>
  ) => {
    const updated: EnvironmentConfig = {
      ...env,
      variables: env.variables.map((v) => (v.id === varId ? { ...v, ...patch } : v)),
    };
    void onSaveEnvironment(updated);
  };

  const handleAddVariable = (env: EnvironmentConfig) => {
    if (env.variables.length >= 30) return;
    const updated: EnvironmentConfig = {
      ...env,
      variables: [
        ...env.variables,
        { id: `var_${Date.now()}`, key: '', value: '', isSecret: false },
      ],
    };
    void onSaveEnvironment(updated);
  };

  const handleRemoveVariable = (env: EnvironmentConfig, varId: string) => {
    const updated: EnvironmentConfig = {
      ...env,
      variables: env.variables.filter((v) => v.id !== varId),
    };
    void onSaveEnvironment(updated);
  };

  return (
    <div className="p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Environments & Variables
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Reference shared variables using <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded">{'{{variableName}}'}</code> across requests and workflow steps.
          </p>
        </div>

        <form onSubmit={handleCreateEnv} className="flex items-center gap-2 shrink-0">
          <input
            type="text"
            value={newEnvName}
            onChange={(e) => setNewEnvName(e.target.value)}
            placeholder="New environment name..."
            className="px-3 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 w-48"
          />
          <button
            type="submit"
            disabled={!newEnvName.trim() || savingId !== null}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Environment
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        {/* Environment List */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-200 dark:divide-slate-800">
          {environments.length === 0 ? (
            <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
              No environments yet. Create one above to store base URLs and API credentials.
            </div>
          ) : (
            environments.map((env) => {
              const isSelected = selectedEnv?.id === env.id;
              const isActive = activeEnvironmentId === env.id;
              return (
                <button
                  key={env.id}
                  type="button"
                  onClick={() => setSelectedId(env.id)}
                  className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors ${
                    isSelected
                      ? 'bg-slate-50 dark:bg-slate-800/70'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {env.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {env.variables.length} variables
                      {isActive ? ' · Active' : ''}
                    </div>
                  </div>
                  {isActive && (
                    <Check className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Selected Environment Variable Table */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {!selectedEnv ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Select or create an environment to manage its variables.
            </div>
          ) : (
            <>
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="text"
                    value={selectedEnv.name}
                    onChange={(e) =>
                      void onSaveEnvironment({ ...selectedEnv, name: e.target.value })
                    }
                    className="text-base font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-600 focus:outline-none px-1 py-0.5"
                  />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectActiveEnvironment(selectedEnv.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      activeEnvironmentId === selectedEnv.id
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    {activeEnvironmentId === selectedEnv.id ? 'Active Environment' : 'Set as Active'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddVariable(selectedEnv)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Variable
                  </button>
                  {environments.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void onDeleteEnvironment(selectedEnv.id)}
                      aria-label="Delete environment"
                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-950/40">
                      <th className="py-2.5 px-5 w-1/3">Variable Key</th>
                      <th className="py-2.5 px-3">Value</th>
                      <th className="py-2.5 px-3 w-24 text-center">Secret</th>
                      <th className="py-2.5 px-5 w-16 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                    {selectedEnv.variables.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-8 text-center text-slate-500 dark:text-slate-400"
                        >
                          No variables defined in this environment.
                        </td>
                      </tr>
                    ) : (
                      selectedEnv.variables.map((variable) => {
                        const revealed = Boolean(revealedKeys[variable.id]);
                        return (
                          <tr key={variable.id} className="h-11">
                            <td className="py-1.5 px-5">
                              <input
                                type="text"
                                value={variable.key}
                                onChange={(e) =>
                                  handleUpdateVariable(selectedEnv, variable.id, {
                                    key: e.target.value,
                                  })
                                }
                                placeholder="variableName"
                                className="w-full font-mono text-xs bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none border-b border-transparent focus:border-blue-500 py-1"
                              />
                            </td>
                            <td className="py-1.5 px-3">
                              <div className="flex items-center gap-2">
                                <input
                                  type={variable.isSecret && !revealed ? 'password' : 'text'}
                                  value={variable.value}
                                  onChange={(e) =>
                                    handleUpdateVariable(selectedEnv, variable.id, {
                                      value: e.target.value,
                                    })
                                  }
                                  placeholder="Value"
                                  className="w-full font-mono text-xs bg-transparent text-slate-700 dark:text-slate-300 focus:outline-none border-b border-transparent focus:border-blue-500 py-1"
                                />
                                {variable.isSecret && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedKeys((prev) => ({
                                        ...prev,
                                        [variable.id]: !prev[variable.id],
                                      }))
                                    }
                                    aria-label={revealed ? 'Hide value' : 'Reveal value'}
                                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                                  >
                                    {revealed ? (
                                      <EyeOff className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eye className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-1.5 px-3 text-center">
                              <input
                                type="checkbox"
                                checked={variable.isSecret}
                                onChange={(e) =>
                                  handleUpdateVariable(selectedEnv, variable.id, {
                                    isSecret: e.target.checked,
                                  })
                                }
                                aria-label="Mark as secret"
                                className="rounded border-slate-300 dark:border-slate-700 text-blue-600 focus:ring-blue-500"
                              />
                            </td>
                            <td className="py-1.5 px-5 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveVariable(selectedEnv, variable.id)
                                }
                                aria-label="Remove variable"
                                className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
