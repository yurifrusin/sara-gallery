// Reading and writing artworks.csv, the spreadsheet that describes each work.
import { parse } from 'csv-parse/sync';

export const COLUMNS = ['file', 'title', 'year', 'medium', 'dimensions', 'series', 'tags', 'notes', 'instagram'];

// Excel may save as UTF-8 or as Windows-1252, with commas, semicolons or tabs.
export function readCsv(buffer) {
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    text = new TextDecoder('windows-1252').decode(buffer);
  }
  text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'); // different editors may leave mixed line endings
  const header = text.split('\n', 1)[0];
  const delimiter = [',', ';', '\t'].sort((a, b) => header.split(b).length - header.split(a).length)[0];
  const rows = parse(text, {
    delimiter,
    columns: names => names.map(n => n.trim().toLowerCase()),
    skip_empty_lines: true,
    relax_column_count: true,
    trim: true,
  });
  if (!header.toLowerCase().includes('file')) throw new Error('artworks.csv needs a "file" column in its first line');
  return rows.filter(r => r.file);
}

export function writeCsv(rows) {
  const columns = [...new Set([...COLUMNS, ...rows.flatMap(Object.keys)])];
  const cell = v => (/[",;\t\r\n]/.test(v ?? '') ? `"${v.replaceAll('"', '""')}"` : (v ?? ''));
  // The byte-order mark makes Excel read accented letters correctly.
  return '\uFEFF' + [columns, ...rows.map(r => columns.map(c => r[c]))].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export const fileKey = f => f.replaceAll('\\', '/').normalize('NFC').toLowerCase();

export function titleFromFile(file) {
  const t = file.split('/').pop().replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Sara's own thumbnails share the work's name, optionally ending in _thmb.
const THUMB = /[ _-]+(thmb|thumb|thumbnail)$/i;
export const isThumbName = f => THUMB.test(f.replace(/\.[^.]+$/, ''));
export const thumbKey = f => fileKey(f).replace(/\.[^.]+$/, '').replace(THUMB, '');

export const splitTags = s => [...new Set((s ?? '').split(/[;,]/).map(t => t.trim().toLowerCase()).filter(Boolean))];

export function slugify(file) {
  return file.replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'work';
}

// A starting row for a new image, using details typed into Windows' Properties > Details, if any.
export function newRow(file, meta = {}) {
  const text = v => (Array.isArray(v) ? v.map(text).join('; ') : String(v?.value ?? v ?? '').replaceAll('\0', '').trim());
  const first = (...keys) => keys.map(k => text(meta[k])).find(Boolean) ?? '';
  return {
    file,
    title: first('XPTitle', 'title', 'ObjectName') || titleFromFile(file),
    year: '',
    medium: '',
    dimensions: '',
    series: file.includes('/') ? titleFromFile(file.split('/').slice(0, -1).pop()) : '',
    tags: splitTags(first('XPKeywords', 'subject', 'Keywords')).join('; '),
    notes: first('XPComment'),
  };
}
