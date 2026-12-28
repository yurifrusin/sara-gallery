import test from 'node:test';
import assert from 'node:assert/strict';
import { readCaption, blankCaption, captionKey } from './captions.js';
const read = (s, enc = 'utf8') => readCaption(Buffer.from(s, enc));

test('labels, other names for them, and notes over several lines', () => {
  assert.deepEqual(read('TITLE: Harbour\r\nyear : 2024\r\nSize: 60 x 90 cm\r\nSeries:\r\nInstagram: yes\r\nNotes: One\r\n\r\nTime: dusk\r\n'),
    { title: 'Harbour', year: '2024', dimensions: '60 x 90 cm', instagram: 'yes', notes: 'One\n\nTime: dusk' });
});
test('text without labels is kept apart', () => assert.deepEqual(read('the boat one\nYear: 2024'), { loose: 'the boat one', year: '2024' }));
test('Notepad encodings', () => {
  assert.equal(read('\uFEFFTitle: Été', 'utf16le').title, 'Été');
  assert.equal(read('Title: Été', 'latin1').title, 'Été');
});
test('an untouched template adds nothing new', () => {
  const row = { title: 'Harbour', year: '', medium: '', dimensions: '', series: '', tags: '', notes: '' };
  assert.deepEqual(read(blankCaption(row)), { title: 'Harbour' });
});
test('file names', () => { for (const f of ['Harbour.txt', 'harbour.jpg.txt', 'harbour.txt.txt', 'harbour.JPG']) assert.equal(captionKey(f), 'harbour'); });
