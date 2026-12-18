// Minimal openGym stand-in for the e2e tests: GET /api/token/me, GET and PUT /api/token/data.
// The tests read the received workout writes from GET /__mock/writes and clear them with
// POST /__mock/reset.
import { createServer } from 'node:http';

const TOKEN = /^ogt_[a-zA-Z0-9_-]{43}$/;
// A well-formed token that openGym has revoked.
const REVOKED = 'ogt_' + 'r'.repeat(43);
const port = Number(process.env.MOCK_OPENGYM_PORT ?? 4398);
// One routine: a known exercise with an automatic profile and an unknown one without.
const STATE = {
  unit: 'kg',
  week: {},
  dayPlan: {},
  routines: [
    {
      id: 'mock-upper',
      name: 'Mock Oberkörper',
      ex: [
        { id: '0416', sets: 2, reps: 10, weight: 10 },
        { id: '9001', n: 'Spezialübung', sets: 3, reps: 12 },
      ],
    },
  ],
};

let workouts = [];
let rev = 1;
let writes = [];

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString() || 'null'));
      } catch (error) {
        reject(error);
      }
    });
    request.on('error', reject);
  });
}

createServer(async (request, response) => {
  const auth = request.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const valid = TOKEN.test(token) && token !== REVOKED;
  const send = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  if (request.method === 'GET' && request.url === '/api/token/me') {
    if (!valid) return send(401, { error: 'unauthorized' });
    return send(200, { token: { scopes: { plans: 'read', workouts: 'apply' } } });
  }
  if (request.method === 'GET' && request.url === '/api/token/data') {
    if (!valid) return send(401, { error: 'unauthorized' });
    return send(200, { state: { ...STATE, workouts }, rev, wid: 'mock' });
  }
  if (request.method === 'PUT' && request.url === '/api/token/data') {
    if (!valid) return send(401, { error: 'unauthorized' });
    const body = await readBody(request).catch(() => null);
    if (!Array.isArray(body?.state?.workouts)) return send(400, { error: 'invalid' });
    if (body.baseRev !== rev) return send(409, { error: 'conflict' });
    writes.push(body);
    workouts = body.state.workouts;
    rev++;
    return send(200, { ok: true });
  }
  if (request.method === 'GET' && request.url === '/__mock/writes') return send(200, writes);
  if (request.method === 'POST' && request.url === '/__mock/reset') {
    workouts = [];
    writes = [];
    rev = 1;
    return send(200, { ok: true });
  }
  send(404, { error: 'not-found' });
}).listen(port, '127.0.0.1');
