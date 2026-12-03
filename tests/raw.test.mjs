import test from 'node:test';
import assert from 'node:assert/strict';

// 造一张最小可识别的 JPEG（只有 SOI/SOF/SOS/EOI 骨架，足够验证容器解析）
function jpeg(w, h, sof = 0xc0, filler = 8192) {
  const head = Buffer.from([0xff, 0xd8, 0xff, sof, 0x00, 0x11, 0x08, 0, 0, 0, 0, 0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01]);
  head.writeUInt16BE(h, 7);
  head.writeUInt16BE(w, 9);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x0c, 0x03, 0x01, 0x00, 0x02, 0x11, 0x03, 0x11, 0x00, 0x3f, 0x00]);
  return Buffer.concat([head, sos, Buffer.alloc(filler, 0x5a), Buffer.from([0xff, 0xd9])]);
}

// 造一个 TIFF/DNG 容器：IFD0 里放一张按 strip 存储的 JPEG 预览
function container({little = true, preview = jpeg(640, 480), compression = 7, photometric = 6} = {}) {
  const entries = 6;
  const ifdEnd = 8 + 2 + entries * 12 + 4;
  const dataOffset = ifdEnd;
  const buffer = Buffer.alloc(dataOffset + preview.length);
  buffer.write(little ? 'II' : 'MM', 0, 'latin1');
  if (little) { buffer.writeUInt16LE(42, 2); buffer.writeUInt32LE(8, 4); }
  else { buffer.writeUInt16BE(42, 2); buffer.writeUInt32BE(8, 4); }
  const u16 = (v, o) => (little ? buffer.writeUInt16LE(v, o) : buffer.writeUInt16BE(v, o));
  const u32 = (v, o) => (little ? buffer.writeUInt32LE(v, o) : buffer.writeUInt32BE(v, o));
  u16(entries, 8);
  let cursor = 10;
  const entry = (tag, type, value) => {
    u16(tag, cursor);
    u16(type, cursor + 2);
    u32(1, cursor + 4);
    if (type === 3) u16(value, cursor + 8);
    else u32(value, cursor + 8);
    cursor += 12;
  };
  entry(0x0100, 4, 640);
  entry(0x0101, 4, 480);
  entry(0x0103, 3, compression);
  entry(0x0106, 3, photometric);
  entry(0x0111, 4, dataOffset);
  entry(0x0117, 4, preview.length);
  u32(0, cursor);
  preview.copy(buffer, dataOffset);
  return buffer;
}

test('从 DNG/TIFF 容器中抽出内嵌 JPEG 预览', async () => {
  const {isTiffContainer, extractJpegPreview} = await import('../lib/raw.mjs');
  const preview = jpeg(4032, 3024);
  for (const little of [true, false]) {
    const file = container({little, preview});
    assert.equal(isTiffContainer(file), true);
    const out = extractJpegPreview(file);
    assert.ok(out, '应能取到预览图');
    assert.equal(out.width, 4032);
    assert.equal(out.height, 3024);
    assert.equal(out.buffer[0], 0xff);
    assert.equal(out.buffer[1], 0xd8);
    assert.equal(out.buffer.subarray(-2).toString('hex'), 'ffd9');
  }
});

test('取像素面积最大的一张预览，忽略无损 JPEG 与原始马赛克', async () => {
  const {extractJpegPreview} = await import('../lib/raw.mjs');
  const small = container({preview: jpeg(320, 240)});
  const big = container({preview: jpeg(1600, 1200), little: false});
  assert.equal(extractJpegPreview(small).width, 320);
  assert.equal(extractJpegPreview(big).width, 1600);
  // 无损 JPEG（SOF3）浏览器无法显示，必须拒绝
  assert.equal(extractJpegPreview(container({preview: jpeg(640, 480, 0xc3)})), null);
  // CFA 马赛克数据不是预览图
  assert.equal(extractJpegPreview(container({preview: jpeg(640, 480), photometric: 32803})), null);
});

test('非 TIFF 文件不会被误判', async () => {
  const {isTiffContainer, extractJpegPreview} = await import('../lib/raw.mjs');
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
  assert.equal(isTiffContainer(png), false);
  assert.equal(extractJpegPreview(png), null);
  assert.equal(extractJpegPreview(jpeg(640, 480)), null);
});
