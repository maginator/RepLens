// Minimal openGym stand-in for the settings e2e tests: only GET /api/token/me.
import { createServer } from 'node:http';

const TOKEN = /^ogt_[a-zA-Z0-9_-]{43}$/;
// A well-formed token that openGym has revoked.
const REVOKED = 'ogt_' + 'r'.repeat(43);
const port = Number(process.env.MOCK_OPENGYM_PORT ?? 4398);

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
  send(404, { error: 'not-found' });
}).listen(port, '127.0.0.1');
