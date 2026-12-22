import assert from 'node:assert/strict';
import test from 'node:test';
import { auditAvifBuffer } from './cli.mjs';

function makeBox(type, payload) {
  const buf = Buffer.alloc(8 + payload.length);
  buf.writeUInt32BE(buf.length, 0);
  buf.write(type, 4, 4, 'latin1');
  payload.copy(buf, 8);
  return buf;
}

function makeAvif(w, h, includeExif = false) {
  const ftyp = makeBox('ftyp', Buffer.from('avif\x00\x00\x00\x00avifmif1', 'latin1'));
  const ispePayload = Buffer.alloc(12);
  ispePayload.writeUInt32BE(w, 4);
  ispePayload.writeUInt32BE(h, 8);
  const ispe = makeBox('ispe', ispePayload);
  const colr = makeBox('colr', Buffer.from('nclx\x00\x01\x00\x01\x00\x01\x00', 'latin1'));
  const ipco = makeBox('ipco', Buffer.concat([ispe, colr]));
  const iprp = makeBox('iprp', ipco);
  const parts = [Buffer.alloc(4), iprp];
  if (includeExif) parts.push(makeBox('Exif', Buffer.from('MM\x00*', 'latin1')));
  const meta = makeBox('meta', Buffer.concat(parts));
  return Buffer.concat([ftyp, meta]);
}

test('Test 1: valid AVIF reports dimensions, brand, color profile, and pdfReady', () => {
  const res = auditAvifBuffer(makeAvif(1920, 1080), 'site-photo.avif');
  assert.equal(res.ok, true);
  assert.equal(res.majorBrand, 'avif');
  assert.equal(res.width, 1920);
  assert.equal(res.height, 1080);
  assert.equal(res.hasColorProfile, true);
  assert.equal(res.pdfReady, true);
});

test('Test 2: oversized AVIF + EXIF flags decompression bomb and metadata warnings', () => {
  const res = auditAvifBuffer(makeAvif(12000, 10000, true), 'huge.avif');
  assert.equal(res.ok, true);
  assert.equal(res.hasExif, true);
  assert.equal(res.pdfReady, false);
  assert.equal(res.warnings.length, 2);
});

test('Test 3: non-AVIF PNG/garbage input fails cleanly', () => {
  const res = auditAvifBuffer(Buffer.from('not-an-avif-file-payload-123456'), 'bad.avif');
  assert.equal(res.ok, false);
});
