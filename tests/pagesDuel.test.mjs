import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { onRequest } from '../functions/duel/[action].js';

test('Pages duel uses an isolated binding and two players can start a match', async () => {
  const sql = new DatabaseSync(':memory:');
  try {
    sql.exec(readFileSync(new URL('../drizzle/0000_duel_rooms.sql', import.meta.url), 'utf8'));
    const DUEL_DB = {
      prepare(query) {
        const statement = sql.prepare(query);
        return {
          bind(...args) {
            return {
              first: async () => statement.get(...args),
              run: async () => ({ meta: statement.run(...args) }),
            };
          },
        };
      },
    };
    const base = 'https://example.test';
    async function request(action, body, token, origin = base, env = { DUEL_DB }) {
      const headers = new Headers();
      if (token) headers.set('X-Player-Token', token);
      if (body) {
        headers.set('Origin', origin);
        headers.set('Content-Type', 'application/json');
      }
      const response = await onRequest({
        request: new Request(base + '/duel/' + action, {
          method: body ? 'POST' : 'GET',
          headers,
          body: body && JSON.stringify(body),
        }),
        env,
      });
      return { ...await response.json(), httpStatus: response.status };
    }
    assert.equal((await request('create', {}, null, base, {})).httpStatus, 503);
    assert.equal((await request('create', { name: 'Test', grade: 7 }, null, 'https://other.test')).httpStatus, 403);
    const host = await request('create', { name: 'Deneme A', grade: 7 });
    assert.equal(host.httpStatus, 201);
    assert.match(host.code, /^\d{6}$/);
    const guest = await request('join', { name: 'Deneme B', code: host.code });
    assert.equal(guest.httpStatus, 200);
    assert.equal((await request(host.duelId, null, 'invalid')).httpStatus, 401);
    const room = { duelId: host.duelId };
    for (const player of [host, guest]) {
      assert.equal((await request('ready', { ...room, ready: true }, player.playerToken)).httpStatus, 200);
    }
    assert.equal((await request('start', room, guest.playerToken)).httpStatus, 403);
    assert.equal((await request('start', room, host.playerToken)).httpStatus, 200);
    const playing = await request(host.duelId, null, guest.playerToken);
    assert.equal(playing.httpStatus, 200);
    assert.equal(playing.status === 'playing' && playing.question?.q?.length > 0, true);
    assert.equal((await request('leave', room, guest.playerToken)).httpStatus, 200);
  } finally {
    sql.close();
  }
});
