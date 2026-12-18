import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { createAuth } from './auth.js';
import { createDrafts } from './drafts.js';
import { createOpenGym } from './opengym.js';
import { createCameras } from './cameras.js';
import { createPreferences } from './preferences.js';
import { isLocalPeer } from './network.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'microphone=(), camera=(self), display-capture=()',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
};

const CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isApi(url) {
  return url === '/api' || url.startsWith('/api/') || url.startsWith('/api?');
}

function originOf(text) {
  try {
    return new URL(text).origin;
  } catch {
    return null;
  }
}

function isJson(request) {
  const type = (request.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  return type === 'application/json';
}

function originGuard(config) {
  let warned = false;
  return async function checkOrigin(request, reply) {
    if (!CHANGING.has(request.method)) return;
    const expected = config.publicUrl ? config.publicUrl.origin : originOf(`${request.protocol}://${request.host}`);
    const origin = request.headers.origin;
    if (!expected || !origin || originOf(origin) !== expected) {
      if (!warned && !config.trustProxy && !config.publicUrl && request.headers['x-forwarded-proto']) {
        warned = true;
        request.log.warn(
          'Anfrage abgelehnt: Origin passt nicht zur Adresse. Läuft RepLens hinter einem Reverse Proxy, setze REPLENS_TRUST_PROXY=true oder REPLENS_PUBLIC_URL.',
        );
      }
      return reply.code(403).send({ error: 'origin' });
    }
    if (!isJson(request)) return reply.code(415).send({ error: 'json-required' });
  };
}

export async function buildApp({ config, db, vault, clock = Date.now, log = true, webRoot = 'dist/web', deps = {}, https = null }) {
  // REPLENS_TRUST_PROXY trusts exactly one hop, the reverse proxy in front of RepLens, and only
  // when it connects from loopback or a private network. request.ip is then the address that
  // proxy appended. A client that reaches the port directly keeps its own address.
  const trustProxy = config.trustProxy ? (address, hop) => hop === 0 && isLocalPeer(address) : false;
  // maxParamLength: a 512-character preference key can be several times longer URL-encoded.
  const app = Fastify({ logger: log, trustProxy, ...(https ? { https } : {}), forceCloseConnections: true, routerOptions: { maxParamLength: 4096 } });

  app.addHook('onRequest', async (request, reply) => {
    reply.headers(SECURITY_HEADERS);
    if (isApi(request.url)) reply.header('Cache-Control', 'no-store');
  });
  app.addHook('onRequest', originGuard(config));

  app.setErrorHandler((error, request, reply) => {
    const status = error.statusCode >= 400 && error.statusCode < 500 ? error.statusCode : 500;
    if (status === 500) request.log.error(error);
    return reply.code(status).send({ error: status === 415 ? 'json-required' : status === 500 ? 'internal' : 'bad-request' });
  });

  await app.register(fastifyCookie);

  const auth = createAuth({ db, config, clock });
  app.decorate('requireSession', auth.requireSession);
  app.get('/api/health', async () => ({ ok: true }));
  await app.register(auth.authRoutes);
  const drafts = createDrafts({ db, vault });
  await app.register(drafts.routes);
  await app.register(createOpenGym({ db, vault, config, deps, drafts }));
  await app.register(createCameras({ db, vault, deps }));
  await app.register(createPreferences({ db }));

  const root = resolve(webRoot);
  const hasWeb = existsSync(root);
  if (hasWeb) {
    await app.register(fastifyStatic, { root });
  }

  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split('?')[0];
    const lastSegment = path.slice(path.lastIndexOf('/') + 1);
    const spa = hasWeb && ['GET', 'HEAD'].includes(request.method) && !isApi(request.url) && !lastSegment.includes('.');
    if (spa) return reply.sendFile('index.html');
    return reply.code(404).send({ error: 'not-found' });
  });

  return app;
}
