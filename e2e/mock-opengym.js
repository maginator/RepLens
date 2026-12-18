// Minimal openGym stand-in for the e2e tests: GET /api/token/me and GET /api/token/data.
import { createServer } from 'node:http';

const TOKEN = /^ogt_[a-zA-Z0-9_-]{43}$/;
// A well-formed token that openGym has revoked.
const REVOKED = 'ogt_' + 'r'.repeat(43);
const port = Number(process.env.MOCK_OPENGYM_PORT ?? 4398);
// One routine: a known exercise with an automatic profile and an unknown one without.
const DATA = {
  state: {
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
  },
};

createServer((request, response) => {
  const auth = request.headers.authorization ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const send = (status, body) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  if (request.method === 'GET' && request.url === '/api/token/me') {
    if (!TOKEN.test(token) || token === REVOKED) return send(401, { error: 'unauthorized' });
    return send(200, { token: { scopes: ['routines:read', 'workouts:write'] } });
  }
  if (request.method === 'GET' && request.url === '/api/token/data') {
    if (!TOKEN.test(token) || token === REVOKED) return send(401, { error: 'unauthorized' });
    return send(200, DATA);
  }
  send(404, { error: 'not-found' });
}).listen(port, '127.0.0.1');
