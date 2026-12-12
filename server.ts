import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface SandboxUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: 'active' | 'pending';
  createdAt: string;
}

interface SandboxOrder {
  id: string;
  userId: string;
  plan: string;
  amount: number;
  currency: string;
  status: 'created' | 'confirmed';
  createdAt: string;
}

const sandboxUsers: SandboxUser[] = [
  {
    id: 'usr_101',
    name: 'Elena Rostova',
    email: 'elena@acme.dev',
    role: 'admin',
    status: 'active',
    createdAt: '2026-12-01T09:15:00.000Z',
  },
  {
    id: 'usr_102',
    name: 'Marcus Vance',
    email: 'marcus@acme.dev',
    role: 'developer',
    status: 'active',
    createdAt: '2026-12-04T14:30:00.000Z',
  },
];

const sandboxOrders: SandboxOrder[] = [
  {
    id: 'ord_901',
    userId: 'usr_101',
    plan: 'team-monthly',
    amount: 4900,
    currency: 'USD',
    status: 'confirmed',
    createdAt: '2026-12-02T11:00:00.000Z',
  },
];

const BLOCKED_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '0.0.0.0',
]);

function resolveTargetUrl(rawUrl: string): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Request URL is required.');
  }

  if (trimmed.startsWith('/')) {
    return new URL(trimmed, `http://127.0.0.1:${PORT}`);
  }

  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS protocols are supported.');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(hostname)) {
    throw new Error(`Requests to restricted host "${hostname}" are not permitted.`);
  }

  // Rewrite self-origin APP_URL calls to loopback so server proxy reaches local sandbox cleanly
  const appUrl = process.env.APP_URL;
  if (appUrl) {
    try {
      const appOrigin = new URL(appUrl).origin;
      if (parsed.origin === appOrigin) {
        return new URL(`${parsed.pathname}${parsed.search}`, `http://127.0.0.1:${PORT}`);
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }

  return parsed;
}

async function createServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '5mb' }));
  app.use(express.text({ type: ['text/*', 'application/xml'], limit: '5mb' }));

  // --- Built-in Sandbox API Endpoints ---
  app.get('/api/sandbox/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      status: 'healthy',
      service: 'relaybench-sandbox',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/sandbox/auth/token', (req: Request, res: Response) => {
    const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
    const clientId = typeof body.clientId === 'string' ? body.clientId : 'demo_client';
    const token = `rb_tok_${Buffer.from(`${clientId}:${Date.now()}`).toString('base64url').slice(0, 24)}`;
    res.status(200).json({
      ok: true,
      token,
      tokenType: 'Bearer',
      expiresIn: 3600,
      scope: 'users:read users:write orders:write',
      issuedAt: new Date().toISOString(),
    });
  });

  app.get('/api/sandbox/users', (req: Request, res: Response) => {
    const roleFilter = typeof req.query.role === 'string' ? req.query.role.toLowerCase() : null;
    const filtered = roleFilter
      ? sandboxUsers.filter((u) => u.role.toLowerCase() === roleFilter)
      : sandboxUsers;
    res.json({
      ok: true,
      items: filtered,
      total: filtered.length,
    });
  });

  app.post('/api/sandbox/users', (req: Request, res: Response) => {
    const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const role = typeof body.role === 'string' ? body.role.trim() : 'developer';

    if (!name || !email) {
      res.status(400).json({
        ok: false,
        error: 'Both "name" and "email" fields are required.',
      });
      return;
    }

    const newUser: SandboxUser = {
      id: `usr_${Math.floor(200 + Math.random() * 799)}`,
      name: name.slice(0, 120),
      email: email.slice(0, 160),
      role: role.slice(0, 40),
      status: 'active',
      createdAt: new Date().toISOString(),
    };
    sandboxUsers.unshift(newUser);
    if (sandboxUsers.length > 40) {
      sandboxUsers.pop();
    }

    res.status(201).json({
      ok: true,
      data: newUser,
    });
  });

  app.get('/api/sandbox/users/:id', (req: Request, res: Response) => {
    const user = sandboxUsers.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ ok: false, error: `User "${req.params.id}" not found.` });
      return;
    }
    res.json({ ok: true, data: user });
  });

  app.patch('/api/sandbox/users/:id', (req: Request, res: Response) => {
    const user = sandboxUsers.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ ok: false, error: `User "${req.params.id}" not found.` });
      return;
    }
    const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
    if (typeof body.name === 'string' && body.name.trim()) {
      user.name = body.name.trim().slice(0, 120);
    }
    if (typeof body.role === 'string' && body.role.trim()) {
      user.role = body.role.trim().slice(0, 40);
    }
    if (body.status === 'active' || body.status === 'pending') {
      user.status = body.status;
    }
    res.json({ ok: true, data: user });
  });

  app.delete('/api/sandbox/users/:id', (req: Request, res: Response) => {
    const idx = sandboxUsers.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: `User "${req.params.id}" not found.` });
      return;
    }
    const [removed] = sandboxUsers.splice(idx, 1);
    res.json({ ok: true, deleted: true, id: removed.id });
  });

  app.get('/api/sandbox/orders', (_req: Request, res: Response) => {
    res.json({ ok: true, items: sandboxOrders, total: sandboxOrders.length });
  });

  app.post('/api/sandbox/orders', (req: Request, res: Response) => {
    const body = typeof req.body === 'object' && req.body !== null ? req.body : {};
    const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const plan = typeof body.plan === 'string' ? body.plan.trim() : 'pro-monthly';
    const amount = typeof body.amount === 'number' && Number.isFinite(body.amount) ? body.amount : 2900;
    if (!userId) {
      res.status(400).json({ ok: false, error: '"userId" is required.' });
      return;
    }
    const order: SandboxOrder = {
      id: `ord_${Math.floor(1000 + Math.random() * 8999)}`,
      userId,
      plan,
      amount,
      currency: 'USD',
      status: 'confirmed',
      createdAt: new Date().toISOString(),
    };
    sandboxOrders.unshift(order);
    if (sandboxOrders.length > 40) {
      sandboxOrders.pop();
    }
    res.status(201).json({ ok: true, data: order });
  });

  app.all('/api/sandbox/echo', (req: Request, res: Response) => {
    res.json({
      ok: true,
      method: req.method,
      query: req.query,
      headers: {
        'content-type': req.headers['content-type'] ?? null,
        authorization: req.headers['authorization'] ? '[REDACTED_PRESENT]' : null,
        'user-agent': req.headers['user-agent'] ?? null,
        'x-api-key': req.headers['x-api-key'] ? '[PRESENT]' : null,
      },
      body: req.body ?? null,
      receivedAt: new Date().toISOString(),
    });
  });

  // --- Server-Side HTTP Proxy ---
  app.post('/api/proxy', async (req: Request, res: Response) => {
    const payload = req.body as {
      method?: string;
      url?: string;
      headers?: Record<string, string>;
      params?: Array<{ key: string; value: string; enabled?: boolean }>;
      body?: string;
      timeoutMs?: number;
    };

    const method = (payload?.method || 'GET').toUpperCase();
    const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
    if (!allowedMethods.has(method)) {
      res.status(400).json({ ok: false, error: `Unsupported HTTP method: ${method}` });
      return;
    }

    let targetUrl: URL;
    try {
      targetUrl = resolveTargetUrl(payload?.url || '');
      if (Array.isArray(payload?.params)) {
        for (const p of payload.params) {
          if (p.enabled !== false && p.key.trim()) {
            targetUrl.searchParams.set(p.key.trim(), p.value ?? '');
          }
        }
      }
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Invalid target URL.',
      });
      return;
    }

    const sanitizedHeaders = new Headers();
    if (payload?.headers && typeof payload.headers === 'object') {
      const forbidden = new Set(['host', 'connection', 'content-length', 'transfer-encoding']);
      for (const [k, v] of Object.entries(payload.headers)) {
        const key = k.trim();
        if (key && typeof v === 'string' && !forbidden.has(key.toLowerCase())) {
          sanitizedHeaders.set(key, v);
        }
      }
    }

    const timeoutMs = Math.min(Math.max(Number(payload?.timeoutMs) || 15000, 1000), 30000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const startedAt = performance.now();

    try {
      const hasBody = method !== 'GET' && method !== 'HEAD' && typeof payload?.body === 'string' && payload.body.length > 0;
      const upstreamResponse = await fetch(targetUrl.toString(), {
        method,
        headers: sanitizedHeaders,
        body: hasBody ? payload.body : undefined,
        signal: controller.signal,
      });

      const rawText = method === 'HEAD' ? '' : await upstreamResponse.text();
      const durationMs = Math.round(performance.now() - startedAt);
      const sizeBytes = Buffer.byteLength(rawText, 'utf8');

      const responseHeaders: Record<string, string> = {};
      upstreamResponse.headers.forEach((val, key) => {
        responseHeaders[key] = val;
      });

      let parsedJson: unknown = undefined;
      let isJson = false;
      if (rawText.trim()) {
        try {
          parsedJson = JSON.parse(rawText);
          isJson = true;
        } catch {
          isJson = false;
        }
      }

      res.status(200).json({
        ok: true,
        resolvedUrl: targetUrl.toString(),
        status: upstreamResponse.status,
        statusText: upstreamResponse.statusText,
        durationMs,
        sizeBytes,
        headers: responseHeaders,
        body: rawText,
        isJson,
        jsonBody: parsedJson,
      });
    } catch (err) {
      const durationMs = Math.round(performance.now() - startedAt);
      const message =
        err instanceof Error && err.name === 'AbortError'
          ? `Request timed out after ${timeoutMs} ms`
          : err instanceof Error
            ? err.message
            : 'Network request failed';
      res.status(200).json({
        ok: false,
        resolvedUrl: targetUrl.toString(),
        status: 0,
        statusText: 'Network Error',
        durationMs,
        sizeBytes: 0,
        headers: {},
        body: '',
        isJson: false,
        error: message,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RelayBench server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
