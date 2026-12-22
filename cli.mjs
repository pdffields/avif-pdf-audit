#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

export const MAX_SAFE_PIXELS = 40_000_000;
export const MAX_SAFE_SIDE = 16_384;

function readFourCC(buf, offset) {
  if (offset + 4 > buf.length) return '';
  return buf.subarray(offset, offset + 4).toString('latin1');
}

function walkBoxes(buf, start, end, depth, state) {
  if (depth > 8) return;
  let pos = start;
  let count = 0;
  while (pos + 8 <= end && count < 500) {
    count += 1;
    let size = buf.readUInt32BE(pos);
    const type = readFourCC(buf, pos + 4);
    let headerLen = 8;
    if (size === 1 && pos + 16 <= end) {
      const hi = buf.readUInt32BE(pos + 8);
      const lo = buf.readUInt32BE(pos + 12);
      size = hi * 0x100000000 + lo;
      headerLen = 16;
    } else if (size === 0) {
      size = end - pos;
    }
    if (size < headerLen || pos + size > end) break;
    const payloadStart = pos + headerLen;
    const boxEnd = pos + size;

    if (type === 'ftyp' && payloadStart + 8 <= boxEnd) {
      state.majorBrand = readFourCC(buf, payloadStart);
      for (let c = payloadStart + 8; c + 4 <= boxEnd; c += 4) {
        state.compatibleBrands.push(readFourCC(buf, c));
      }
    } else if (type === 'ispe' && payloadStart + 12 <= boxEnd) {
      const w = buf.readUInt32BE(payloadStart + 4);
      const h = buf.readUInt32BE(payloadStart + 8);
      if (w * h > state.width * state.height) {
        state.width = w;
        state.height = h;
      }
    } else if (type === 'colr') {
      state.hasColorProfile = true;
    } else if (type === 'Exif' || type === 'exif') {
      state.hasExif = true;
    } else if (type === 'pixi' && payloadStart + 5 <= boxEnd) {
      const ch = buf[payloadStart + 4];
      if (ch > 0 && payloadStart + 5 + ch <= boxEnd) {
        state.bitDepth = buf[payloadStart + 5];
      }
    } else if (type === 'meta' && payloadStart + 4 <= boxEnd) {
      walkBoxes(buf, payloadStart + 4, boxEnd, depth + 1, state);
    } else if (type === 'iprp' || type === 'ipco' || type === 'iinf') {
      walkBoxes(buf, payloadStart, boxEnd, depth + 1, state);
    }

    pos = boxEnd;
  }
}

export function auditAvifBuffer(buf, fileName = 'input.avif') {
  if (!Buffer.isBuffer(buf) || buf.length < 16) {
    return { ok: false, fileName, error: 'Buffer too small to be a valid AVIF container.' };
  }
  const state = {
    majorBrand: '',
    compatibleBrands: [],
    width: 0,
    height: 0,
    bitDepth: 0,
    hasColorProfile: false,
    hasExif: false
  };
  walkBoxes(buf, 0, buf.length, 0, state);

  const brands = new Set([state.majorBrand, ...state.compatibleBrands].filter(Boolean));
  const isAvif = brands.has('avif') || brands.has('avis') || brands.has('mif1');
  if (!isAvif) {
    return { ok: false, fileName, majorBrand: state.majorBrand, error: 'Not a recognized AVIF/HEIF ftyp container.' };
  }
  const totalPixels = state.width * state.height;
  const warnings = [];
  if (state.width > MAX_SAFE_SIDE || state.height > MAX_SAFE_SIDE || totalPixels > MAX_SAFE_PIXELS) {
    warnings.push(`Dimensions ${state.width}x${state.height} exceed safe PDF raster cap (${MAX_SAFE_PIXELS} px).`);
  }
  if (state.hasExif) {
    warnings.push('Embedded EXIF metadata detected; scrub before external PDF sharing.');
  }
  return {
    ok: true,
    fileName: path.basename(fileName),
    bytes: buf.length,
    majorBrand: state.majorBrand,
    compatibleBrands: [...brands],
    width: state.width,
    height: state.height,
    totalPixels,
    bitDepth: state.bitDepth || null,
    hasColorProfile: state.hasColorProfile,
    hasExif: state.hasExif,
    warnings,
    pdfReady: warnings.length === 0 && state.width > 0 && state.height > 0
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const asJson = args.includes('--json');
  const target = args.find((a) => !a.startsWith('--'));
  if (!target) {
    console.error('Usage: node cli.mjs <file.avif> [--json]');
    process.exit(1);
  }
  const report = auditAvifBuffer(fs.readFileSync(target), target);
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
  } else if (!report.ok) {
    console.error(`FAIL ${report.fileName}: ${report.error}`);
    process.exit(2);
  } else {
    console.log(`AVIF Audit: ${report.fileName} (${report.bytes} B)`);
    console.log(`  Brand: ${report.majorBrand} [${report.compatibleBrands.join(', ')}]`);
    console.log(`  Dimensions: ${report.width}x${report.height} (${report.totalPixels} px)`);
    console.log(`  PDF Ready: ${report.pdfReady ? 'YES' : 'CHECK WARNINGS'}`);
    for (const w of report.warnings) console.log(`  Warning: ${w}`);
  }
}
