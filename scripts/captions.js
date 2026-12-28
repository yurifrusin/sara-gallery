// Reads the plain text files in captions/, one per work, written in Notepad or similar.
const FIELDS = {
  title: 'title', name: 'title', year: 'year', date: 'year', medium: 'medium', media: 'medium', technique: 'medium', materials: 'medium',
  size: 'dimensions', dimensions: 'dimensions', series: 'series', collection: 'series', tags: 'tags', tag: 'tags',
  notes: 'notes', note: 'notes', description: 'notes', caption: 'notes', instagram: 'instagram',
};

// harbour.txt, harbour.jpg.txt and harbour.txt.txt (Windows hides endings) all belong to harbour.jpg.
export const captionKey = f => f.replaceAll('\\', '/').normalize('NFC').toLowerCase().replace(/(\.(txt|jpe?g|png|webp|tiff?|gif|avif))+$/, '');

function decode(buffer) {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); } catch { return new TextDecoder('windows-1252').decode(buffer); }
}

// Returns only what was filled in. Text without a label comes back as "loose" and is never published as it stands.
export function readCaption(buffer) {
  const found = {}, loose = [];
  let notes = false;
  for (const line of decode(buffer).replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const [, label, value] = line.match(/^\s*([a-z]+)\s*:(.*)$/i) ?? [];
    const field = Object.hasOwn(FIELDS, label?.toLowerCase() ?? '') && FIELDS[label.toLowerCase()];
    if (field) {
      notes = field === 'notes';
      if (value.trim()) found[field] = value.trim();
    } else if (notes) found.notes = `${found.notes ?? ''}\n${line.trimEnd()}`;
    else loose.push(line.trim());
  }
  found.loose = loose.join('\n').trim();
  if (found.notes !== undefined) found.notes = found.notes.trim();
  return Object.fromEntries(Object.entries(found).filter(([, v]) => v));
}

export const blankCaption = row => `\uFEFF${[
  `Title: ${row.title}`, `Year: ${row.year}`, `Medium: ${row.medium}`, `Size: ${row.dimensions}`,
  `Series: ${row.series}`, `Tags: ${row.tags}`, 'Instagram: ', `Notes: ${row.notes}`,
].join('\r\n')}\r\n`;
