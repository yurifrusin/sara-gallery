// Posts works marked "yes" in the spreadsheet's instagram column to Instagram, once each.
// Runs after the website is published, because Instagram fetches the picture from there.
// instagram-posted.json is the record of what has gone out, so an old copy of the
// spreadsheet can never cause a work to be posted twice.
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
export const LEDGER = path.join(root, 'instagram-posted.json');
export const QUEUE = path.join(root, '.build/instagram.json');
const PER_RUN = 3; // the rest follow on later runs, so followers are not flooded

export const isMarked = v => /^(y|yes|x|true|1)$/i.test((v ?? '').trim());
export const readLedger = () => fs.readFile(LEDGER, 'utf8').then(JSON.parse, e => { if (e.code === 'ENOENT') return {}; throw e; });

export function captionFor(w) {
  const tags = [...new Set(w.tags.map(t => t.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean))].slice(0, 20).map(t => `#${t}`).join(' ');
  const head = [[w.title, w.year].filter(Boolean).join(', '), [w.medium, w.dimensions].filter(Boolean).join(', ')].filter(Boolean).join('\n');
  const room = 2150 - head.length - tags.length; // Instagram allows 2,200 characters
  const notes = w.notes.length > room ? `${w.notes.slice(0, room - 1)}…` : w.notes;
  return [head, notes, tags].filter(Boolean).join('\n\n');
}

export async function postAll({ queue, ledger, save, token, site, username, api = 'https://graph.facebook.com/v27.0', wait = 15_000, limit = PER_RUN, log = console.log }) {
  const call = async (method, route, params = {}) => {
    const url = new URL(`${api}/${route}`);
    const body = new URLSearchParams(params);
    if (method === 'GET') url.search = body;
    const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}` }, ...(method === 'POST' && { body }), signal: AbortSignal.timeout(60_000) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) throw Object.assign(new Error(json.error?.message ?? `Instagram answered ${res.status}`), { refused: res.status >= 400 && res.status < 500 });
    return json;
  };
  const until = async (what, check) => {
    for (let i = 0; i < 20; i++) { if (await check()) return; await sleep(wait); }
    throw new Error(`${what} took too long`);
  };

  const due = queue.filter(w => !ledger[w.file]);
  let failed = 0;
  // The token (Meta's "Unified login") can cover several accounts, so insist on the one in site.json.
  const { data: accounts = [] } = await call('GET', 'me/assigned_instagram_accounts', { fields: 'id,username' });
  const me = accounts.find(a => a.username?.toLowerCase() === username.toLowerCase());
  if (!me) throw new Error(`The saved token does not give access to @${username} (it covers: ${accounts.map(a => a.username).join(', ') || 'no accounts'})`);
  log(`::notice::Connected to Instagram as @${me.username}`);
  let posted = 0;
  for (const w of due.slice(0, limit)) {
    try {
      const image_url = new URL(w.image, site).href;
      await until('The picture on the website', async () => (await fetch(image_url, { method: 'HEAD' })).ok);
      const { id } = await call('POST', `${me.id}/media`, { image_url, caption: captionFor(w), alt_text: [w.title, w.medium].filter(Boolean).join('. ') });
      await until('Instagram', async () => {
        const { status_code } = await call('GET', id, { fields: 'status_code' });
        if (['ERROR', 'EXPIRED'].includes(status_code)) throw new Error('Instagram could not process the picture');
        return status_code === 'FINISHED';
      });
      // Record the attempt first. If the connection drops now we cannot know whether it went out,
      // and a missing post is easier to fix than a duplicate.
      await save(w.file, { status: 'check Instagram: the last attempt was interrupted' });
      let media;
      try {
        media = await call('POST', `${me.id}/media_publish`, { creation_id: id });
      } catch (e) {
        if (e.refused) await save(w.file, null); // definitely not posted, so it can be tried again
        throw e;
      }
      const { permalink } = await call('GET', media.id, { fields: 'permalink' }).catch(() => ({}));
      await save(w.file, { status: 'posted', date: new Date().toISOString().slice(0, 10), link: permalink ?? '' });
      posted++;
      log(`Posted "${w.title}" to @${me.username} ${permalink ?? ''}`);
    } catch (e) {
      failed++;
      log(`::error::"${w.title}" was not confirmed on Instagram: ${e.message}`);
    }
  }
  return { posted, failed };
}

// Saves one entry on top of whatever is newest on GitHub.
async function saveToGitHub(file, entry) {
  const git = (...a) => execFileSync('git', a, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] }).toString();
  for (let attempt = 1; ; attempt++) {
    git('fetch', '-q', 'origin', 'main');
    git('reset', '-q', '--hard', 'origin/main');
    const ledger = await readLedger();
    if (entry) ledger[file] = entry; else delete ledger[file];
    await fs.writeFile(LEDGER, JSON.stringify(ledger, null, 2) + '\n');
    git('add', LEDGER);
    if (!git('status', '--porcelain', '--', LEDGER)) return;
    git('-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-qm', 'Update the Instagram record');
    try { git('push', '-q', 'origin', 'HEAD:main'); return; } catch (e) { if (attempt === 4) throw e; }
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const queue = JSON.parse(await fs.readFile(QUEUE, 'utf8'));
  if (!process.env.GITHUB_ACTIONS) {
    for (const w of queue) console.log(`Would post ${w.file}:\n${captionFor(w)}\n`);
  } else if (!process.env.INSTAGRAM_TOKEN) {
    console.log(queue.length ? `::warning::${queue.length} work(s) are marked for Instagram, but no account is connected yet` : 'Instagram is not connected yet');
  } else {
    const { instagram: username } = JSON.parse(await fs.readFile(path.join(root, 'site.json'), 'utf8'));
    const { posted, failed } = await postAll({ queue, username, ledger: await readLedger(), save: saveToGitHub, token: process.env.INSTAGRAM_TOKEN, site: process.env.SITE_URL });
    console.log(`${posted} posted, ${failed} failed`);
    if (failed) process.exitCode = 1;
  }
}
