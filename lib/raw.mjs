// DNG / TIFF 容器解析：浏览器无法直接显示 DNG，但相机与手机（含 Apple ProRAW）
// 都会在 TIFF 结构里写入一张（通常是全分辨率）JPEG 预览图。
// 这里按 IFD 遍历把这些预览图找出来，取像素面积最大的一张交给前端显示。

const TYPE_SIZE = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8};
const TAG = {
  WIDTH: 0x0100, HEIGHT: 0x0101, COMPRESSION: 0x0103, PHOTOMETRIC: 0x0106,
  STRIP_OFFSETS: 0x0111, STRIP_COUNTS: 0x0117, SUB_IFDS: 0x014a,
  JPEG_OFFSET: 0x0201, JPEG_LENGTH: 0x0202, EXIF_IFD: 0x8769
};
const PHOTOMETRIC_CFA = 32803;
const MIN_PREVIEW_BYTES = 4096;
const MAX_PREVIEW_BYTES = 40 * 1024 * 1024;
const MAX_PIXELS = 60 * 1000 * 1000;

export function isTiffContainer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) return false;
  const order = String.fromCharCode(buffer[0], buffer[1]);
  if (order !== 'II' && order !== 'MM') return false;
  return readMagic(buffer) === 42 || readMagic(buffer) === 43;

  function readMagic(buf) {
    return order === 'II' ? buf.readUInt16LE(2) : buf.readUInt16BE(2);
  }
}

// 返回 {buffer: JPEG, width, height, source} 或 null
export function extractJpegPreview(buffer) {
  const ctx = openTiff(buffer);
  if (!ctx) return null;
  const candidates = [];
  walk(ctx, ctx.ifd0, 0, new Set(), candidates);
  let best = null;
  for (const candidate of candidates) {
    const jpeg = candidate.jpegs;
    if (!jpeg) continue;
    const info = jpegInfo(jpeg);
    if (!info) continue;
    const pixels = info.width * info.height;
    if (pixels > MAX_PIXELS) continue;
    if (!best || pixels > best.pixels || (pixels === best.pixels && jpeg.length > best.buffer.length)) {
      best = {pixels, buffer: jpeg, width: info.width, height: info.height, source: candidate.source};
    }
  }
  return best ? {buffer: best.buffer, width: best.width, height: best.height, source: best.source} : null;
}

function openTiff(buffer) {
  if (!isTiffContainer(buffer)) return null;
  const little = buffer[0] === 0x49;
  const u16 = offset => (little ? buffer.readUInt16LE(offset) : buffer.readUInt16BE(offset));
  const u32 = offset => (little ? buffer.readUInt32LE(offset) : buffer.readUInt32BE(offset));
  const u64 = offset => Number(little ? buffer.readBigUInt64LE(offset) : buffer.readBigUInt64BE(offset));
  const big = u16(2) === 43;
  return {
    buffer, little, u16, u32, u64, big,
    ifd0: big ? u64(8) : u32(4),
    entrySize: big ? 20 : 12,
    inlineSize: big ? 8 : 4
  };
}

function walk(ctx, offset, depth, seen, out) {
  const {buffer} = ctx;
  if (!Number.isFinite(offset) || depth > 6 || seen.has(offset) || offset < 8 || offset + 2 > buffer.length) return;
  seen.add(offset);
  const count = ctx.big ? ctx.u64(offset) : ctx.u16(offset);
  if (!count || count > 4096 || offset + (ctx.big ? 8 : 2) + count * ctx.entrySize > buffer.length) return;
  const base = offset + (ctx.big ? 8 : 2);
  const tags = new Map();
  for (let i = 0; i < count; i++) {
    const entry = base + i * ctx.entrySize;
    const tag = ctx.u16(entry);
    const type = ctx.u16(entry + 2);
    const items = ctx.big ? ctx.u64(entry + 4) : ctx.u32(entry + 4);
    const unit = TYPE_SIZE[type];
    if (!unit || !items) continue;
    const total = unit * items;
    const valueField = entry + (ctx.big ? 12 : 8);
    const start = total <= ctx.inlineSize ? valueField : (ctx.big ? ctx.u64(valueField) : ctx.u32(valueField));
    if (!Number.isFinite(start) || start < 8 || start + total > buffer.length) continue;
    tags.set(tag, {type, items, start, total});
  }
  const numbers = tag => {
    const hit = tags.get(tag);
    if (!hit) return [];
    const {type, items, start} = hit;
    const limit = Math.min(items, 512);
    const values = [];
    for (let i = 0; i < limit; i++) {
      if (type === 3) values.push(ctx.u16(start + i * 2));
      else if (type === 4) values.push(ctx.u32(start + i * 4));
      else if (type === 1 || type === 6) values.push(buffer[start + i]);
      else values.push(Number.NaN);
    }
    return values.filter(value => Number.isFinite(value));
  };
  const first = tag => numbers(tag)[0];

  const compression = first(TAG.COMPRESSION);
  const photometric = first(TAG.PHOTOMETRIC);
  const isRawMosaic = photometric === PHOTOMETRIC_CFA || photometric === 34892;
  if (!isRawMosaic) {
    const single = {offset: first(TAG.JPEG_OFFSET), length: first(TAG.JPEG_LENGTH)};
    if (single.offset > 8 && single.length > MIN_PREVIEW_BYTES) {
      const jpeg = sliceJpeg(ctx.buffer, single.offset, single.length);
      if (jpeg) out.push({jpegs: jpeg, source: 'jpeg-interchange'});
    }
  }
  if (compression === 7 && !isRawMosaic) {
    const offsets = numbers(TAG.STRIP_OFFSETS);
    const lengths = numbers(TAG.STRIP_COUNTS);
    if (offsets.length && offsets.length === lengths.length) {
      const jpeg = concatStrips(ctx.buffer, offsets, lengths);
      if (jpeg) out.push({jpegs: jpeg, source: 'strips'});
    }
  }

  const subIfds = numbers(TAG.SUB_IFDS);
  for (const sub of subIfds.slice(0, 16)) walk(ctx, sub, depth + 1, seen, out);
  const exif = first(TAG.EXIF_IFD);
  if (exif) walk(ctx, exif, depth + 1, seen, out);
  const next = ctx.big ? ctx.u64(base + count * ctx.entrySize) : ctx.u32(base + count * ctx.entrySize);
  if (next) walk(ctx, next, depth, seen, out);
}

function sliceJpeg(buffer, offset, length) {
  if (offset < 0 || length < MIN_PREVIEW_BYTES || offset + length > buffer.length) return null;
  const chunk = buffer.subarray(offset, offset + Math.min(length, MAX_PREVIEW_BYTES));
  if (chunk[0] !== 0xff || chunk[1] !== 0xd8) return null;
  const end = chunk.lastIndexOf(Buffer.from([0xff, 0xd9]));
  return end > 0 ? chunk.subarray(0, end + 2) : chunk;
}

function concatStrips(buffer, offsets, lengths) {
  const total = lengths.reduce((sum, n) => sum + n, 0);
  if (total < MIN_PREVIEW_BYTES || total > MAX_PREVIEW_BYTES) return null;
  const parts = [];
  for (let i = 0; i < offsets.length; i++) {
    const start = offsets[i], size = lengths[i];
    if (start < 0 || size <= 0 || start + size > buffer.length) return null;
    parts.push(buffer.subarray(start, start + size));
  }
  return sliceJpeg(Buffer.concat(parts), 0, total);
}

// 只接受浏览器能显示的 baseline / progressive JPEG（SOF0/1/2）。
// 无损 JPEG（SOF3，DNG 原始马赛克数据常用）会被排除。
function jpegInfo(jpeg) {
  if (!jpeg || jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < jpeg.length) {
    if (jpeg[i] !== 0xff) { i++; continue; }
    const marker = jpeg[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0xff) { i += marker === 0xff ? 1 : 2; continue; }
    if (marker === 0xd9 || marker === 0xda) return null;
    const length = jpeg.readUInt16BE(i + 2);
    if (length < 2) return null;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = jpeg.readUInt16BE(i + 5);
      const width = jpeg.readUInt16BE(i + 7);
      if (!width || !height) return null;
      return {width, height};
    }
    i += 2 + length;
  }
  return null;
}
