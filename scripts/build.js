// Turns artworks/ + artworks.csv into a ready-to-publish website in dist/.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import exifr from 'exifr';
import { readCsv, writeCsv, newRow, fileKey, slugify, splitTags, titleFromFile, isThumbName, thumbKey } from './catalogue.js';
import { captionKey, readCaption, blankCaption } from './captions.js';
import { isMarked, readLedger, QUEUE } from './instagram.js';

const root = path.resolve(import.meta.dirname, '..');
const at = (...p) => path.join(root, ...p);
const IMAGE = /\.(jpe?g|png|webp|tiff?|gif|avif)$/i;
const inside = size => ({ width: size, height: size, fit: 'inside' });
const SIZES = { small: inside(320), medium: inside(960), strip: { height: 280 }, full: inside(2560) };
// "::warning::" lines show up as warnings on the GitHub Actions page.
const warn = m => console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'Warning: '}${m}`);

// Makes a web-sized copy, unless an earlier run already made the same one.
const fingerprint = input => createHash('sha1').update(input).digest('hex').slice(0, 8);
async function webCopy(input, slug, size) {
  const hash = fingerprint(input);
  const src = `img/${slug}-${hash}-${size}.webp`;
  if (!await fs.access(at('dist', src)).then(() => true, () => false)) {
    await sharp(input).rotate().resize({ ...SIZES[size], withoutEnlargement: true })
      .webp({ quality: size === 'full' ? 90 : 82 }).toFile(at('dist', src));
  }
  keep.add(path.basename(src));
  const { width: w, height: h } = await sharp(at('dist', src)).metadata();
  return { src, w, h };
}

// Instagram accepts JPEGs between 4:5 and 1.91:1. Other shapes get white margins, never a crop.
async function instagramPicture(input, ratio, out) {
  const width = 1440, height = Math.round(width / Math.min(1.9, Math.max(0.8, ratio)));
  await sharp(input).rotate().resize(width, height, { fit: 'contain', background: '#fff' })
    .flatten({ background: '#fff' }).jpeg({ quality: 92 }).toFile(out);
}

const list = async (folder, wanted = IMAGE, advice = 'as JPG or PNG') => (await fs.readdir(at(folder), { recursive: true, withFileTypes: true }).catch(e => { if (e.code === 'ENOENT') return []; throw e; }))
  .filter(e => e.isFile() && !e.name.startsWith('.'))
  .map(e => path.relative(at(folder), path.join(e.parentPath, e.name)).replaceAll('\\', '/'))
  .filter(f => wanted.test(f) || warn(`${folder}/${f} was skipped: please save it ${advice}`))
  .sort();
for (const folder of ['artworks', 'thumbnails']) {
  for (const f of await list(folder)) {
    const place = await exifr.gps(at(folder, f)).catch(() => null);
    if (Number.isFinite(place?.latitude)) warn(`${folder}/${f} contains the location where it was taken, which is public in this repository`);
  }
}
const inArtworks = await list('artworks');
const files = inArtworks.filter(f => !isThumbName(f));
const thumbs = new Map([
  ...inArtworks.filter(isThumbName).map(f => [thumbKey(f), `artworks/${f}`]),
  ...(await list('thumbnails')).map(f => [thumbKey(f), `thumbnails/${f}`]),
]);
for (const [key, f] of thumbs) if (!files.some(w => thumbKey(w) === key)) warn(`${f} does not match the name of any artwork`);

const captions = new Map((await list('captions', /\.txt$/i, 'as plain text (.txt)')).map(f => [captionKey(f), f]));
for (const [key, f] of captions) if (!files.some(w => captionKey(w) === key)) warn(`captions/${f} does not match the name of any artwork`);

// 1. Give every new image a row in the spreadsheet, and a caption file to fill in.
const rows = await fs.readFile(at('artworks.csv')).then(readCsv, e => { if (e.code === 'ENOENT') return []; throw e; });
const byFile = new Map(rows.map(r => [fileKey(r.file), r]));
let added = 0;
for (const file of files) {
  if (byFile.has(fileKey(file))) continue;
  const meta = await exifr.parse(at('artworks', file), { xmp: true, iptc: true }).catch(() => ({}));
  const row = newRow(file, meta ?? {});
  rows.push(row);
  byFile.set(fileKey(file), row);
  added++;
  if (!captions.has(captionKey(file))) {
    const out = at('captions', file.replace(/\.[^.]+$/, '.txt'));
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, blankCaption(row));
  }
}
// What is written in a caption file goes into the spreadsheet; lines left empty change nothing.
let filled = 0;
for (const r of rows) {
  const f = captions.get(captionKey(r.file));
  if (!f) continue;
  const { loose, ...found } = readCaption(await fs.readFile(at('captions', f)));
  if (loose) warn(`captions/${f} has notes without a label such as "Title:"; they are not shown until tidied up`);
  if (Object.keys(found).every(k => (r[k] ?? '').replace(/\r\n?/g, '\n') === found[k])) continue;
  Object.assign(r, found);
  filled++;
}
if (added || filled) await fs.writeFile(at('artworks.csv'), writeCsv(rows));

// 2. Make web-sized copies. Camera details and GPS location are left out of them.
await fs.mkdir(at('dist/img'), { recursive: true });
const onDisk = new Map(files.map(f => [fileKey(f), f]));
await fs.rm(at('dist/instagram'), { recursive: true, force: true });
const ledger = await readLedger(), queue = [];
const works = [], slugs = new Set(['gallery']), keep = new Set(), done = new Set();
for (const [order, r] of rows.entries()) {
  const file = onDisk.get(fileKey(r.file));
  if (!file) { warn(`artworks.csv lists "${r.file}" but there is no such image in artworks/`); continue; }
  if (done.has(file)) { warn(`artworks.csv lists "${r.file}" twice; the first row is used`); continue; }
  done.add(file);
  try {
    const input = await fs.readFile(at('artworks', file));
    let slug = slugify(file);
    for (let n = 2, base = slug; slugs.has(slug); n++) slug = `${base}-${n}`;
    const full = await webCopy(input, slug, 'full');
    const preview = await webCopy(input, slug, 'small'); // shown while the full picture loads
    let thumbInput = input;
    const own = thumbs.get(thumbKey(file));
    if (own) {
      const data = await fs.readFile(at(own));
      if (await sharp(data).metadata().catch(() => null)) thumbInput = data;
      else warn(`${own} could not be read as an image, so the whole work is used as its thumbnail`);
    }
    const thumb = {};
    for (const size of ['small', 'medium', 'strip']) thumb[size] = await webCopy(thumbInput, slug, size);
    slugs.add(slug);
    const work = {
      slug, order, full: full.src, preview: preview.src, w: full.w, h: full.h, thumb,
      title: r.title || titleFromFile(file), year: r.year || '', medium: r.medium || '',
      dimensions: r.dimensions || '', series: r.series || '', tags: splitTags(r.tags), notes: r.notes || '',
    };
    works.push(work);
    if (isMarked(r.instagram) && !ledger[file]) {
      const image = `instagram/${slug}-${fingerprint(input)}.jpg`;
      await fs.mkdir(at('dist/instagram'), { recursive: true });
      await instagramPicture(input, full.w / full.h, at('dist', image));
      queue.push({ file, image, title: work.title, year: work.year, medium: work.medium, dimensions: work.dimensions, notes: work.notes, tags: work.tags });
    }
  } catch (e) {
    warn(`${file} could not be read as an image and was skipped (${e.message})`);
  }
}
for (const f of await fs.readdir(at('dist/img'))) if (!keep.has(f)) await fs.rm(at('dist/img', f));

await fs.mkdir(path.dirname(QUEUE), { recursive: true });
await fs.writeFile(QUEUE, JSON.stringify(queue));

// 3. Write the page.
const site = JSON.parse(await fs.readFile(at('site.json'), 'utf8'));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const data = JSON.stringify({ site, works }).replaceAll('<', '\\u003c');
const html = (await fs.readFile(at('src/index.html'), 'utf8'))
  .replaceAll('{{title}}', () => esc(site.title))
  .replace('{{background}}', () => (site.background === 'white' ? 'white' : 'black'))
  .replaceAll('{{description}}', () => esc(site.description))
  .replace('{{instagram}}', () => (site.instagram ? `<a href="https://www.instagram.com/${encodeURIComponent(site.instagram)}/">Instagram</a>` : ''))
  .replace('{{data}}', () => data);
await fs.writeFile(at('dist/index.html'), html);
for (const f of ['style.css', 'gallery.js']) await fs.copyFile(at('src', f), at('dist', f));
console.log(`${works.length} works published, ${added} new row(s) added to artworks.csv, ${filled} updated from captions`);
