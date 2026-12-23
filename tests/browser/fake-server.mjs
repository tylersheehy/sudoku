// A small stand-in for the real server (server/), with the same requests and replies, kept in memory.
// It doesn't check move logs or saved games; the real server's own tests do that.
import http from 'node:http';

const REPLY_HEADERS = {
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Session-Token',
};

export async function startFakeServer() {
  const users = new Map(); // Google token -> { id, nickname, slots, scores }
  const state = { online: true, requests: [], users, sessions: new Map(), submitError: null };
  const fail = (status, error) => { throw Object.assign(new Error(error), { status }); };

  function answer(method, url, body, session) {
    const path = url.pathname, user = state.sessions.get(session);
    if (path === '/v1/auth/google') {
      if (!users.has(body.token)) users.set(body.token, { id: users.size + 1, nickname: '', slots: {}, scores: {} });
      const who = users.get(body.token), token = `session-${who.id}-${state.sessions.size}`;
      state.sessions.set(token, who);
      return { token, user_id: who.id, nickname: who.nickname };
    }
    if (!user) fail(401, 'sign in required');
    if (path === '/v1/me') {
      users.forEach((u, token) => { if (u === user) users.delete(token); });
      state.sessions.forEach((u, s) => { if (u === user) state.sessions.delete(s); });
      return { deleted: true };
    }
    if (path === '/v1/me/nickname') {
      if ([...users.values()].some((u) => u !== user && u.nickname.toLowerCase() === body.nickname.toLowerCase())) fail(409, 'name taken');
      user.nickname = body.nickname;
      return { nickname: body.nickname };
    }
    if (path === '/v1/daily') return { day: +url.searchParams.get('day'), server_time: Date.now(), clues: [] };
    if (path === '/v1/daily/submit') {
      if (state.submitError) fail(...state.submitError);
      const key = `${body.day}-${body.difficulty}`;
      let elapsed = 0;
      const log = Buffer.from(body.move_log, 'hex');
      for (let i = 0; i < log.length; i += 6) elapsed += log.readUInt32LE(i);
      user.scores[key] ||= { hints_used: 0, elapsed_ms: elapsed, mistakes: 0, finished_at: body.finished_at, ranked: true };
      return user.scores[key];
    }
    if (path === '/v1/leaderboard') {
      const key = `${url.searchParams.get('day')}-${url.searchParams.get('difficulty')}`;
      const entries = [...users.values()].filter((u) => u.nickname && u.scores[key])
        .map((u) => ({ user_id: u.id, nickname: u.nickname, ...u.scores[key] }))
        .sort((a, b) => a.elapsed_ms - b.elapsed_ms).map((e, i) => ({ ...e, rank: i + 1 }));
      return { entries, me: entries.find((e) => e.user_id === user.id) || null };
    }
    if (path === '/v1/leaderboard/report') return { reported: true };
    if (path === '/v1/sync') return { slots: user.slots, server_time: Date.now() };
    const slot = path.slice('/v1/sync/'.length), now = user.slots[slot];
    if (body.base_revision !== (now?.revision || 0)) {
      throw Object.assign(new Error('conflict'), { status: 409, reply: now || { revision: 0, edited_at: 0, state_blob: null } });
    }
    user.slots[slot] = { revision: body.base_revision + 1, edited_at: Math.min(Date.now(), body.edited_at), state_blob: body.state_blob };
    return { revision: user.slots[slot].revision, edited_at: user.slots[slot].edited_at };
  }

  const server = http.createServer(async (req, res) => {
    if (!state.online) { req.socket.destroy(); return; }
    if (req.headers.origin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
    for (const [k, v] of Object.entries(REPLY_HEADERS)) res.setHeader(k, v);
    if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
    let text = '';
    for await (const part of req) text += part;
    const url = new URL(req.url, 'http://fake'), body = text ? JSON.parse(text) : {};
    state.requests.push(`${req.method} ${url.pathname}`);
    let status = 200, reply;
    try {
      reply = answer(req.method, url, body, (req.headers.authorization || '').replace('Bearer ', ''));
    } catch (err) {
      status = err.status || 500;
      reply = err.reply || { error: err.message };
    }
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(reply));
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  return Object.assign(state, {
    address: `http://127.0.0.1:${server.address().port}`,
    user: (google) => users.get(google),
    stop: () => new Promise((done) => { server.closeAllConnections(); server.close(done); }),
  });
}
