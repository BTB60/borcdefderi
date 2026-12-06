// node --test test/  (pure helpers of print.js; the Electron parts are checked on a real till)
const test = require("node:test");
const assert = require("node:assert");
const { paperWidthMm, printableDots, escposRaster } = require("../print");

test("paper width comes from the receipt's @page rule", () => {
  assert.strictEqual(paperWidthMm("<style>@page { size: 58mm auto; margin: 0 }</style>"), 58);
  assert.strictEqual(paperWidthMm("<style>@page{size:80mm auto;margin:0}</style>"), 80);
  assert.strictEqual(paperWidthMm("<p>no page rule</p>"), 80);
  assert.strictEqual(printableDots(58), 384);
  assert.strictEqual(printableDots(80), 576);
});

test("ESC/POS raster: reset, GS v 0 bands with the right sizes and bits, feed and cut", () => {
  const width = 16, height = 130; // two bands: 128 + 2 rows
  const bits = new Uint8Array(width * height);
  bits[0] = 1; // top-left dot
  bits[129 * width + 15] = 1; // last dot of the last row
  const out = escposRaster({ width, height, bits });
  assert.deepStrictEqual([...out.subarray(0, 2)], [0x1b, 0x40]);
  assert.deepStrictEqual([...out.subarray(2, 10)], [0x1d, 0x76, 0x30, 0x00, 2, 0, 128, 0]);
  assert.strictEqual(out[10], 0x80);
  const second = 10 + 2 * 128;
  assert.deepStrictEqual([...out.subarray(second, second + 8)], [0x1d, 0x76, 0x30, 0x00, 2, 0, 2, 0]);
  assert.strictEqual(out[second + 8 + 3], 0x01);
  assert.deepStrictEqual([...out.subarray(out.length - 7)], [0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00]);
});
