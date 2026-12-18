import test from 'node:test';
import assert from 'node:assert/strict';
import { uuid } from '../web/src/lib/uuid.js';

test('uuid gives distinct RFC 4122 version 4 IDs', () => {
  const ids = new Set(Array.from({ length: 200 }, uuid));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
