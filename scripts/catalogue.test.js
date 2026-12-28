import test from 'node:test';
import assert from 'node:assert/strict';
import { readCsv, writeCsv, newRow, slugify, isThumbName, thumbKey } from './catalogue.js';

test('round trip keeps quotes, commas, accents, line breaks and extra columns', () => {
  const row = { file: 'a.jpg', title: 'Été, "blue"', notes: 'one\ntwo', price: '5' };
  const [back] = readCsv(Buffer.from(writeCsv([row])));
  for (const k in row) assert.equal(back[k], row[k]);
});
test('reads Excel files saved with semicolons in Windows-1252', () => {
  const [r] = readCsv(Buffer.from('File;Title\r\na.jpg;\u00c9t\u00e9\r\n', 'latin1'));
  assert.deepEqual({ ...r }, { file: 'a.jpg', title: 'Été' });
});
test('new rows use embedded details, then the file and folder names', () => {
  assert.equal(newRow('sea_study-2.jpg').title, 'Sea study 2');
  assert.equal(newRow('coast/x.jpg').series, 'Coast');
  assert.equal(newRow('x.jpg', { XPTitle: 'Tide', XPKeywords: 'Blue;Sea' }).tags, 'blue; sea');
});
test('slugs are plain ASCII', () => {
  assert.equal(slugify('Été 1.jpg'), 'ete-1');
  assert.equal(slugify('海.jpg'), 'work');
});
test('mixed line endings do not merge rows', () => {
  assert.equal(readCsv(Buffer.from('file,title\r\na.jpg,A\nb.jpg,B\r\n')).length, 2);
});
test('thumbnails match works by name, with or without an ending', () => {
  for (const f of ['Red Room.png', 'red room_thmb.jpg', 'Red room-thumb.JPG']) assert.equal(thumbKey(f), thumbKey('Red room.jpg'));
  assert.deepEqual(['a_thmb.jpg', 'a.jpg', 'thumb.jpg'].map(isThumbName), [true, false, false]);
});
