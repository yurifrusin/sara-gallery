import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { postAll, captionFor, isMarked } from './instagram.js';

const work = file => ({ file, image: `instagram/${file}`, title: 'Harbour', year: '2024', medium: 'Oil', dimensions: '', notes: 'Note', tags: ['north sea', 'blue'] });

// A stand-in for both Instagram and the website. "publish" decides how the final step answers.
async function run(files, { ledger = {}, publish = 'ok', username = 'sara' } = {}) {
  const calls = [];
  const server = http.createServer(async (req, res) => {
    let body = '';
    for await (const c of req) body += c;
    const { pathname } = new URL(req.url, 'http://x');
    calls.push({ route: `${req.method} ${pathname}`, body: Object.fromEntries(new URLSearchParams(body)), auth: req.headers.authorization });
    const send = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (pathname.endsWith('/media_publish')) {
      if (publish === 'refuse') return send({ error: { message: 'limit reached' } }, 400);
      if (publish === 'drop') return req.socket.destroy();
      return send({ id: 'm1' });
    }
    if (pathname === '/me/assigned_instagram_accounts') return send({ data: [{ id: '7', username: 'other' }, { id: '42', username: 'sara' }] });
    if (pathname === '/42/media') return send({ id: 'c1' });
    if (pathname === '/c1') return send({ status_code: 'FINISHED' });
    if (pathname === '/m1') return send({ permalink: 'https://insta/p/1' });
    send({});
  }).listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const saved = structuredClone(ledger);
  const result = await postAll({
    queue: files.map(work), ledger, username, token: 'T', site: `${base}/`, api: base, wait: 1, log() {},
    save: async (f, e) => { if (e) saved[f] = e; else delete saved[f]; },
  }).finally(() => { server.closeAllConnections(); server.close(); });
  return { calls, saved, ...result, published: calls.filter(c => c.route.endsWith('media_publish')).length };
}

test('posts a work and records the link', async () => {
  const r = await run(['a.jpg']);
  assert.equal(r.posted, 1);
  assert.equal(r.saved['a.jpg'].link, 'https://insta/p/1');
  const made = r.calls.find(c => c.route === 'POST /42/media');
  assert.match(made.body.image_url, /\/instagram\/a\.jpg$/);
  assert.equal(made.auth, 'Bearer T');
});
test('never posts a recorded work again', async () => {
  const r = await run(['a.jpg'], { ledger: { 'a.jpg': { status: 'posted' } } });
  assert.deepEqual(r.calls.map(c => c.route), ['GET /me/assigned_instagram_accounts']); // only checks the connection
});
test('posts at most three in one run', async () => assert.equal((await run(['a', 'b', 'c', 'd'])).published, 3));
test('a refused post can be tried again', async () => {
  const r = await run(['a.jpg'], { publish: 'refuse' });
  assert.deepEqual([r.failed, r.saved], [1, {}]);
});
test('an interrupted post is not tried again', async () => {
  const r = await run(['a.jpg'], { publish: 'drop' });
  assert.equal(r.failed, 1);
  assert.match(r.saved['a.jpg'].status, /check Instagram/);
});
test('refuses to post to any other account', () => assert.rejects(run(['a.jpg'], { username: 'someone' }), /does not give access to @someone/));
test('captions and marks', () => {
  assert.equal(captionFor(work('a')), 'Harbour, 2024\nOil\n\nNote\n\n#northsea #blue');
  assert.ok(captionFor({ ...work('a'), notes: 'x'.repeat(5000) }).length <= 2200);
  assert.deepEqual(['Yes', ' x ', 'no', '', undefined].map(isMarked), [true, true, false, false, false]);
});
