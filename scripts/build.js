// Turns artworks/ + artworks.csv into a ready-to-publish website in dist/.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import exifr from 'exifr';
import { readCsv, writeCsv, newRow, fileKey, slugify, splitTags, titleFromFile } from './catalogue.js';
import { isMarked, readLedger, QUEUE } from './instagram.js';

const root = path.resolve(import.meta.dirname, '..');
const at = (...p) => path.join(root, ...p);
const IMAGE = /\.(jpe?g|png|webp|tiff?|gif|avif)$/i;
const SIZES = { small: 320, medium: 960, full: 2560 };
// "::warning::" lines show up as warnings on the GitHub Actions page.
const warn = m => console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'Warning: '}${m}`);

// Instagram accepts JPEGs between 4:5 and 1.91:1. Other shapes get white margins, never a crop.
async function instagramPicture(input, ratio, out) {
  const width = 1440, height = Math.round(width / Math.min(1.9, Math.max(0.8, ratio)));
  await sharp(input).rotate().resize(width, height, { fit: 'contain', background: '#fff' })
    .flatten({ background: '#fff' }).jpeg({ quality: 92 }).toFile(out);
}

const files = (await fs.readdir(at('artworks'), { recursive: true, withFileTypes: true }))
  .filter(e => e.isFile() && !e.name.startsWith('.'))
  .map(e => path.relative(at('artworks'), path.join(e.parentPath, e.name)).replaceAll('\\', '/'))
  .sort();
for (const f of files) if (!IMAGE.test(f)) warn(`${f} was skipped: please save it as JPG or PNG`);

// 1. Give every new image a row in the spreadsheet.
const rows = await fs.readFile(at('artworks.csv')).then(readCsv, e => { if (e.code === 'ENOENT') return []; throw e; });
const byFile = new Map(rows.map(r => [fileKey(r.file), r]));
let added = 0;
for (const file of files.filter(f => IMAGE.test(f))) {
  if (byFile.has(fileKey(file))) continue;
  const meta = await exifr.parse(at('artworks', file), { xmp: true, iptc: true }).catch(() => ({}));
  const row = newRow(file, meta ?? {});
  rows.push(row);
  byFile.set(fileKey(file), row);
  added++;
}
if (added) await fs.writeFile(at('artworks.csv'), writeCsv(rows));

// 2. Make web-sized copies. Camera details and GPS location are left out of them.
await fs.mkdir(at('dist/img'), { recursive: true });
const onDisk = new Map(files.map(f => [fileKey(f), f]));
await fs.rm(at('dist/instagram'), { recursive: true, force: true });
const ledger = await readLedger(), queue = [];
const works = [], slugs = new Set(), keep = new Set(), done = new Set();
for (const [order, r] of rows.entries()) {
  const file = onDisk.get(fileKey(r.file));
  if (!file || !IMAGE.test(file)) { warn(`artworks.csv lists "${r.file}" but there is no such image in artworks/`); continue; }
  if (done.has(file)) { warn(`artworks.csv lists "${r.file}" twice; the first row is used`); continue; }
  done.add(file);
  try {
    const input = await fs.readFile(at('artworks', file));
    const hash = createHash('sha1').update(input).digest('hex').slice(0, 8);
    let slug = slugify(file);
    for (let n = 2, base = slug; slugs.has(slug); n++) slug = `${base}-${n}`;
    const img = {};
    let full;
    for (const [name, size] of Object.entries(SIZES)) {
      const out = `img/${slug}-${hash}-${size}.webp`;
      const exists = await fs.access(at('dist', out)).then(() => true, () => false);
      if (!exists) {
        await sharp(input).rotate().resize(size, size, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: name === 'full' ? 90 : 82 }).toFile(at('dist', out));
      }
      const m = await sharp(at('dist', out)).metadata();
      img[name] = { src: out, w: m.width };
      full = m;
      keep.add(path.basename(out));
    }
    slugs.add(slug);
    const work = {
      slug, order, img, w: full.width, h: full.height,
      title: r.title || titleFromFile(file), year: r.year || '', medium: r.medium || '',
      dimensions: r.dimensions || '', series: r.series || '', tags: splitTags(r.tags), notes: r.notes || '',
    };
    works.push(work);
    if (isMarked(r.instagram) && !ledger[file]) {
      const image = `instagram/${slug}-${hash}.jpg`;
      await fs.mkdir(at('dist/instagram'), { recursive: true });
      await instagramPicture(input, full.width / full.height, at('dist', image));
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
  .replaceAll('{{description}}', () => esc(site.description))
  .replace('{{instagram}}', () => (site.instagram ? `<a href="https://www.instagram.com/${encodeURIComponent(site.instagram)}/">Instagram</a>` : ''))
  .replace('{{data}}', () => data);
await fs.writeFile(at('dist/index.html'), html);
for (const f of ['style.css', 'gallery.js']) await fs.copyFile(at('src', f), at('dist', f));
console.log(`${works.length} works published, ${added} new row(s) added to artworks.csv`);
