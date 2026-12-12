import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Moon, Sun } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { EnvironmentsView } from './components/EnvironmentsView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { WorkbenchView } from './components/WorkbenchView';
import { WorkflowsView } from './components/WorkflowsView';
import {
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from './lib/firebase';
import {
  STARTER_ENVIRONMENTS,
  STARTER_GUEST_RUNS,
  STARTER_REQUESTS,
  STARTER_WORKFLOWS,
} from './lib/seedData';
import type {
  ApiRequestSpec,
  EnvironmentConfig,
  ExecutionRun,
  WorkflowSpec,
  WorkspaceTab,
} from './types/api';

function createBlankRequest(): ApiRequestSpec {
  return {
    id: `req_${Date.now()}`,
    name: 'Untitled Request',
    folder: 'General',
    method: 'GET',
    url: '/api/sandbox/health',
    params: [],
    headers: [{ id: `h_${Date.now()}`, key: 'Accept', value: 'application/json', enabled: true }],
    bodyType: 'none',
    body: '',
    authType: 'none',
    authToken: '',
    authHeaderName: 'x-api-key',
    assertions: [
      { id: `as_${Date.now()}`, source: 'status', property: '', operator: 'equals', expected: '200' },
    ],
  };
}

function createBlankWorkflow(defaultEnvId: string): WorkflowSpec {
  return {
    id: `wf_${Date.now()}`,
    name: 'New Automated Workflow',
    description: 'Sequential API verification pipeline',
    environmentId: defaultEnvId,
    stopOnError: true,
    lastRunStatus: 'idle',
    steps: [
      {
        id: `step_${Date.now()}`,
        name: 'Verify Endpoint',
        method: 'GET',
        url: '/api/sandbox/health',
        headers: [{ id: `sh_${Date.now()}`, key: 'Accept', value: 'application/json', enabled: true }],
        bodyType: 'none',
        body: '',
        delayMs: 0,
        extractions: [],
        assertions: [
          { id: `sa_${Date.now()}`, source: 'status', property: '', operator: 'equals', expected: '200' },
        ],
      },
    ],
  };
}

function AppShell() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('relaybench_theme') === 'dark';
    }
    return false;
  });

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const [environments, setEnvironments] = useState<EnvironmentConfig[]>(STARTER_ENVIRONMENTS);
  const [requests, setRequests] = useState<ApiRequestSpec[]>(STARTER_REQUESTS);
  const [workflows, setWorkflows] = useState<WorkflowSpec[]>(STARTER_WORKFLOWS);
  const [runs, setRuns] = useState<ExecutionRun[]>(STARTER_GUEST_RUNS);

  const [activeEnvironmentId, setActiveEnvironmentId] = useState<string>('env_sandbox');
  const [activeRequest, setActiveRequest] = useState<ApiRequestSpec>(STARTER_REQUESTS[0]);
  const [activeWorkflowId, setActiveWorkflowId] = useState<string>(STARTER_WORKFLOWS[0].id);
  const [autoRunWorkflowId, setAutoRunWorkflowId] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('relaybench_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('relaybench_theme', 'light');
    }
  }, [darkMode]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Auth state listener + user profile bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        const userRef = doc(db, 'users', nextUser.uid);
        try {
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: nextUser.uid,
              displayName: nextUser.displayName || 'Developer',
              email: nextUser.email || 'user@example.com',
              seededStarter: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const data = snap.data();
            if (typeof data.activeEnvironmentId === 'string') {
              setActiveEnvironmentId(data.activeEnvironmentId);
            }
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${nextUser.uid}`);
        }
      } else {
        setEnvironments(STARTER_ENVIRONMENTS);
        setRequests(STARTER_REQUESTS);
        setWorkflows(STARTER_WORKFLOWS);
        setRuns(STARTER_GUEST_RUNS);
        setActiveEnvironmentId('env_sandbox');
        setActiveRequest(STARTER_REQUESTS[0]);
        setActiveWorkflowId(STARTER_WORKFLOWS[0].id);
      }
    });
    return unsub;
  }, []);

  // Authenticated Firestore subscriptions
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const envQuery = query(
      collection(db, `users/${uid}/environments`),
      where('ownerId', '==', uid),
      limit(30)
    );
    const unsubEnvs = onSnapshot(
      envQuery,
      (snap) => {
        const items: EnvironmentConfig[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || 'Environment'),
            variables: Array.isArray(data.variables) ? data.variables : [],
          };
        });
        setEnvironments(items);
        if (items.length > 0) {
          setActiveEnvironmentId((prev) =>
            items.some((e) => e.id === prev) ? prev : items[0].id
          );
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/environments`)
    );

    const reqQuery = query(
      collection(db, `users/${uid}/requests`),
      where('ownerId', '==', uid),
      limit(50)
    );
    const unsubReqs = onSnapshot(
      reqQuery,
      (snap) => {
        const items: ApiRequestSpec[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || 'Request'),
            folder: String(data.folder || 'General'),
            method: data.method || 'GET',
            url: String(data.url || ''),
            params: Array.isArray(data.params) ? data.params : [],
            headers: Array.isArray(data.headers) ? data.headers : [],
            bodyType: data.bodyType || 'none',
            body: typeof data.body === 'string' ? data.body : '',
            authType: data.authType || 'none',
            authToken: typeof data.authToken === 'string' ? data.authToken : '',
            authHeaderName:
              typeof data.authHeaderName === 'string' ? data.authHeaderName : 'x-api-key',
            assertions: Array.isArray(data.assertions) ? data.assertions : [],
          };
        });
        setRequests(items);
        if (items.length > 0) {
          setActiveRequest((prev) => items.find((r) => r.id === prev.id) || items[0]);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/requests`)
    );

    const wfQuery = query(
      collection(db, `users/${uid}/workflows`),
      where('ownerId', '==', uid),
      limit(30)
    );
    const unsubWfs = onSnapshot(
      wfQuery,
      (snap) => {
        const items: WorkflowSpec[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name || 'Workflow'),
            description: typeof data.description === 'string' ? data.description : '',
            environmentId: typeof data.environmentId === 'string' ? data.environmentId : '',
            stopOnError: Boolean(data.stopOnError),
            steps: Array.isArray(data.steps) ? data.steps : [],
            lastRunStatus: data.lastRunStatus || 'idle',
            lastDurationMs:
              typeof data.lastDurationMs === 'number' ? data.lastDurationMs : undefined,
          };
        });
        setWorkflows(items);
        if (items.length > 0) {
          setActiveWorkflowId((prev) =>
            items.some((w) => w.id === prev) ? prev : items[0].id
          );
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/workflows`)
    );

    const runQuery = query(
      collection(db, `users/${uid}/runs`),
      where('ownerId', '==', uid),
      orderBy('executedAt', 'desc'),
      limit(50)
    );
    const unsubRuns = onSnapshot(
      runQuery,
      (snap) => {
        const items: ExecutionRun[] = snap.docs.map((d) => {
          const data = d.data();
          const ts = data.executedAt?.toDate ? data.executedAt.toDate().toISOString() : new Date().toISOString();
          return {
            id: d.id,
            runType: data.runType || 'request',
            targetId: typeof data.targetId === 'string' ? data.targetId : undefined,
            targetName: String(data.targetName || 'Run'),
            method: typeof data.method === 'string' ? data.method : undefined,
            url: typeof data.url === 'string' ? data.url : undefined,
            environmentName: String(data.environmentName || 'None'),
            status: data.status || 'passed',
            statusCode: Number(data.statusCode) || 0,
            durationMs: Number(data.durationMs) || 0,
            passedCount: Number(data.passedCount) || 0,
            totalAssertions: Number(data.totalAssertions) || 0,
            stepCount: typeof data.stepCount === 'number' ? data.stepCount : undefined,
            stepsPassed: typeof data.stepsPassed === 'number' ? data.stepsPassed : undefined,
            executedAt: ts,
          };
        });
        setRuns(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/runs`)
    );

    return () => {
      unsubEnvs();
      unsubReqs();
      unsubWfs();
      unsubRuns();
    };
  }, [authReady, user]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in could not be completed.');
    }
  };

  const handleSignOut = async () => {
    setAccountMenuOpen(false);
    await signOut(auth);
  };

  const handleSeedStarter = async () => {
    if (!user || isSeeding) return;
    setIsSeeding(true);
    const uid = user.uid;
    try {
      const batch = writeBatch(db);
      for (const env of STARTER_ENVIRONMENTS) {
        batch.set(doc(db, `users/${uid}/environments`, env.id), {
          ownerId: uid,
          name: env.name,
          variables: env.variables,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const req of STARTER_REQUESTS) {
        batch.set(doc(db, `users/${uid}/requests`, req.id), {
          ownerId: uid,
          name: req.name,
          folder: req.folder,
          method: req.method,
          url: req.url,
          params: req.params,
          headers: req.headers,
          bodyType: req.bodyType,
          body: req.body,
          authType: req.authType,
          authToken: req.authToken,
          authHeaderName: req.authHeaderName,
          assertions: req.assertions,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const wf of STARTER_WORKFLOWS) {
        batch.set(doc(db, `users/${uid}/workflows`, wf.id), {
          ownerId: uid,
          name: wf.name,
          description: wf.description,
          environmentId: wf.environmentId,
          stopOnError: wf.stopOnError,
          steps: wf.steps,
          lastRunStatus: 'idle',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      batch.update(doc(db, 'users', uid), {
        activeEnvironmentId: 'env_sandbox',
        seededStarter: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setActiveEnvironmentId('env_sandbox');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    } finally {
      setIsSeeding(false);
    }
  };

  const handleSelectActiveEnvironment = async (envId: string) => {
    setActiveEnvironmentId(envId);
    if (user) {
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          activeEnvironmentId: envId,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    }
  };

  const handleSaveEnvironment = async (env: EnvironmentConfig) => {
    if (!user) {
      setEnvironments((prev) => {
        const exists = prev.some((e) => e.id === env.id);
        return exists ? prev.map((e) => (e.id === env.id ? env : e)) : [...prev, env];
      });
      return;
    }

    const uid = user.uid;
    const ref = doc(db, `users/${uid}/environments`, env.id);
    const exists = environments.some((e) => e.id === env.id);
    try {
      if (exists) {
        await updateDoc(ref, {
          name: env.name.trim() || 'Environment',
          variables: env.variables.slice(0, 30),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ownerId: uid,
          name: env.name.trim() || 'Environment',
          variables: env.variables.slice(0, 30),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/environments/${env.id}`);
    }
  };

  const handleDeleteEnvironment = async (envId: string) => {
    if (!user) {
      setEnvironments((prev) => prev.filter((e) => e.id !== envId));
      return;
    }
    try {
      await deleteDoc(doc(db, `users/${user.uid}/environments`, envId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/environments/${envId}`);
    }
  };

  const handleSaveRequest = async (req: ApiRequestSpec) => {
    if (!user) {
      setRequests((prev) => {
        const exists = prev.some((r) => r.id === req.id);
        return exists ? prev.map((r) => (r.id === req.id ? req : r)) : [req, ...prev];
      });
      return;
    }

    const uid = user.uid;
    const ref = doc(db, `users/${uid}/requests`, req.id);
    const exists = requests.some((r) => r.id === req.id);
    const payload = {
      name: (req.name || 'Untitled Request').slice(0, 120),
      folder: (req.folder || 'General').slice(0, 80),
      method: req.method,
      url: (req.url || '/').slice(0, 2000),
      params: req.params.slice(0, 30),
      headers: req.headers.slice(0, 30),
      bodyType: req.bodyType,
      body: (req.body || '').slice(0, 32000),
      authType: req.authType,
      authToken: (req.authToken || '').slice(0, 1000),
      authHeaderName: (req.authHeaderName || 'x-api-key').slice(0, 80),
      assertions: req.assertions.slice(0, 20),
      updatedAt: serverTimestamp(),
    };
    try {
      if (exists) {
        await updateDoc(ref, payload);
      } else {
        await setDoc(ref, {
          ...payload,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/requests/${req.id}`);
    }
  };

  const handleDeleteRequest = async (reqId: string) => {
    if (!user) {
      setRequests((prev) => {
        const next = prev.filter((r) => r.id !== reqId);
        if (activeRequest.id === reqId && next[0]) {
          setActiveRequest(next[0]);
        }
        return next;
      });
      return;
    }
    try {
      await deleteDoc(doc(db, `users/${user.uid}/requests`, reqId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/requests/${reqId}`);
    }
  };

  const handleSaveWorkflow = async (wf: WorkflowSpec) => {
    if (!user) {
      setWorkflows((prev) => {
        const exists = prev.some((w) => w.id === wf.id);
        return exists ? prev.map((w) => (w.id === wf.id ? wf : w)) : [wf, ...prev];
      });
      return;
    }

    const uid = user.uid;
    const ref = doc(db, `users/${uid}/workflows`, wf.id);
    const exists = workflows.some((w) => w.id === wf.id);
    const basePayload: Record<string, unknown> = {
      name: (wf.name || 'Untitled Workflow').slice(0, 120),
      description: (wf.description || '').slice(0, 400),
      environmentId: wf.environmentId || '',
      stopOnError: wf.stopOnError,
      steps: wf.steps.slice(0, 20),
      lastRunStatus: wf.lastRunStatus,
      updatedAt: serverTimestamp(),
    };
    if (typeof wf.lastDurationMs === 'number') {
      basePayload.lastDurationMs = wf.lastDurationMs;
      basePayload.lastRunAt = serverTimestamp();
    }

    try {
      if (exists) {
        await updateDoc(ref, basePayload);
      } else {
        await setDoc(ref, {
          ...basePayload,
          ownerId: uid,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/workflows/${wf.id}`);
    }
  };

  const handleDeleteWorkflow = async (wfId: string) => {
    if (!user) {
      setWorkflows((prev) => prev.filter((w) => w.id !== wfId));
      return;
    }
    try {
      await deleteDoc(doc(db, `users/${user.uid}/workflows`, wfId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/workflows/${wfId}`);
    }
  };

  const handleRecordRun = useCallback(
    async (run: Omit<ExecutionRun, 'id' | 'executedAt'>) => {
      const id = `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      if (!user) {
        setRuns((prev) => [
          { ...run, id, executedAt: new Date().toISOString() },
          ...prev.slice(0, 49),
        ]);
        return;
      }

      const uid = user.uid;
      const payload: Record<string, unknown> = {
        ownerId: uid,
        runType: run.runType,
        targetName: run.targetName.slice(0, 140),
        environmentName: (run.environmentName || 'None').slice(0, 80),
        status: run.status,
        statusCode: run.statusCode,
        durationMs: run.durationMs,
        passedCount: run.passedCount,
        totalAssertions: run.totalAssertions,
        executedAt: serverTimestamp(),
      };
      if (run.targetId) payload.targetId = run.targetId.slice(0, 128);
      if (run.method) payload.method = run.method.slice(0, 16);
      if (run.url) payload.url = run.url.slice(0, 2000);
      if (typeof run.stepCount === 'number') payload.stepCount = run.stepCount;
      if (typeof run.stepsPassed === 'number') payload.stepsPassed = run.stepsPassed;

      try {
        await setDoc(doc(db, `users/${uid}/runs`, id), payload);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}/runs/${id}`);
      }
    },
    [user]
  );

  const activeWorkflow = useMemo(
    () => workflows.find((w) => w.id === activeWorkflowId) || workflows[0] || null,
    [workflows, activeWorkflowId]
  );

  const handleCreateRequest = () => {
    const fresh = createBlankRequest();
    setActiveRequest(fresh);
    setRequests((prev) => [fresh, ...prev]);
    setActiveTab('workbench');
    if (user) {
      void handleSaveRequest(fresh);
    }
  };

  const handleCreateWorkflow = () => {
    const fresh = createBlankWorkflow(activeEnvironmentId || environments[0]?.id || '');
    setWorkflows((prev) => [fresh, ...prev]);
    setActiveWorkflowId(fresh.id);
    setActiveTab('workflows');
    if (user) {
      void handleSaveWorkflow(fresh);
    }
  };

  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'dashboard', label: 'Overview' },
    { id: 'workbench', label: 'Workbench' },
    { id: 'workflows', label: 'Workflows' },
    { id: 'environments', label: 'Environments' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Three-Zone Top Bar */}
      <header className="h-14 px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-8 shrink-0 sticky top-0 z-30">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          RelayBench
        </button>

        <nav className="flex items-center gap-6 text-sm font-medium overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                  isActive
                    ? 'text-slate-900 dark:text-slate-100 border-blue-600'
                    : 'text-slate-500 dark:text-slate-400 border-transparent hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="relative shrink-0" ref={menuRef}>
          {!user ? (
            <button
              type="button"
              onClick={() => void handleSignIn()}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Sign in
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {user.displayName || user.email || 'Account'}
              </button>

              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-lg py-1.5 z-40">
                  <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {user.displayName || 'Developer'}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {user.email}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDarkMode((d) => !d);
                      setAccountMenuOpen(false);
                    }}
                    className="w-full px-3.5 py-2 text-left text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-between"
                  >
                    <span>{darkMode ? 'Light Appearance' : 'Dark Appearance'}</span>
                    {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="w-full px-3.5 py-2 text-left text-xs text-red-600 dark:text-red-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Sign out
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </header>

      {authError && (
        <div className="px-6 py-2 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-400 flex items-center justify-between">
          <span>{authError}</span>
          <button
            type="button"
            onClick={() => setAuthError(null)}
            className="font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Workspace Body */}
      <main className="flex-1">
        {activeTab === 'dashboard' && (
          <DashboardView
            runs={runs}
            workflows={workflows}
            requests={requests}
            environments={environments}
            isSignedIn={Boolean(user)}
            isSeeding={isSeeding}
            onSeedStarter={() => void handleSeedStarter()}
            onOpenRequest={(req) => {
              setActiveRequest(req);
              setActiveTab('workbench');
            }}
            onRunWorkflow={(wf) => {
              setActiveWorkflowId(wf.id);
              setAutoRunWorkflowId(wf.id);
              setActiveTab('workflows');
            }}
            onOpenWorkflow={(wf) => {
              setActiveWorkflowId(wf.id);
              setActiveTab('workflows');
            }}
            onNewRequest={handleCreateRequest}
            onNewWorkflow={handleCreateWorkflow}
          />
        )}

        {activeTab === 'workbench' && (
          <WorkbenchView
            requests={requests}
            activeRequest={activeRequest}
            environments={environments}
            activeEnvironmentId={activeEnvironmentId}
            onSelectActiveEnvironment={(id) => void handleSelectActiveEnvironment(id)}
            onSelectRequest={(req) => setActiveRequest(req)}
            onChangeActiveRequest={(req) => setActiveRequest(req)}
            onSaveRequest={handleSaveRequest}
            onDeleteRequest={handleDeleteRequest}
            onNewRequest={handleCreateRequest}
            onRecordRun={handleRecordRun}
          />
        )}

        {activeTab === 'workflows' && (
          <WorkflowsView
            workflows={workflows}
            activeWorkflow={activeWorkflow}
            environments={environments}
            autoRunWorkflowId={autoRunWorkflowId}
            onConsumeAutoRun={() => setAutoRunWorkflowId(null)}
            onSelectWorkflow={(wf) => setActiveWorkflowId(wf.id)}
            onSaveWorkflow={handleSaveWorkflow}
            onDeleteWorkflow={handleDeleteWorkflow}
            onNewWorkflow={handleCreateWorkflow}
            onRecordRun={handleRecordRun}
          />
        )}

        {activeTab === 'environments' && (
          <EnvironmentsView
            environments={environments}
            activeEnvironmentId={activeEnvironmentId}
            onSelectActiveEnvironment={(id) => void handleSelectActiveEnvironment(id)}
            onSaveEnvironment={handleSaveEnvironment}
            onDeleteEnvironment={handleDeleteEnvironment}
          />
        )}
      </main>

      {/* Quiet Footer with Theme Switch for Guest Mode */}
      <footer className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
        <div>
          {user
            ? `Synced to cloud workspace · ${user.email}`
            : 'Local preview mode · Sign in to persist collections and workflow history'}
        </div>
        <button
          type="button"
          onClick={() => setDarkMode((d) => !d)}
          className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
        >
          {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          {darkMode ? 'Light mode' : 'Dark mode'}
        </button>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
