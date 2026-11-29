// Generates build/icon.png (1024×1024), which electron-builder converts into
// .icns / .ico / Linux icon sets, and the MSIX logos in build/appx. Run with: npm run icon
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const N = 1024; // design size of the artwork
const SS = 3; // supersamples per axis for anti-aliasing

const inRoundRect = (x, y, x0, y0, x1, y1, r) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
// The artwork: a running figure carrying a document, on a dark rounded tile.
// Outlines are polygons in the 1024-unit design space (the same ones as src/logo.svg).
const TILE = [35, 42, 57];
const FIGURE = [211, 192, 167];
const PAGE = [247, 83, 83];
const HEAD = [517, 230, 59, 68]; // ellipse: cx, cy, rx, ry
const BODY = [
  [[450, 317], [564, 317], [584, 322], [607, 339], [671, 423], [763, 393], [763, 447], [668, 482], [654, 482], [645, 479], [595, 423], [581, 412], [561, 554], [709, 626], [719, 635], [724, 646], [724, 730], [719, 742], [600, 862], [583, 840], [563, 808], [651, 707], [651, 677], [535, 641], [529, 643], [493, 743], [338, 857], [328, 862], [261, 828], [418, 707], [444, 597], [503, 568], [507, 558], [532, 481], [480, 380], [394, 422], [419, 548], [365, 547], [332, 415], [332, 400], [338, 388], [422, 325]],
];
const SHEET = [
  [[477, 380], [484, 386], [532, 481], [505, 563], [503, 568], [350, 643], [271, 489], [271, 485], [336, 451], [342, 451], [344, 464], [291, 489], [290, 494], [356, 625], [489, 559], [491, 555], [474, 524], [472, 510], [477, 503], [515, 485], [515, 481], [475, 400], [469, 399], [400, 435], [396, 435], [394, 426], [396, 420]],
];

// Even-odd point-in-polygon over a set of closed loops, after a bounding-box check.
function shape(loops) {
  const xs = loops.flat().map((p) => p[0]);
  const ys = loops.flat().map((p) => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return (x, y) => {
    if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) return false;
    let inside = false;
    for (const loop of loops) {
      for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
        const [xi, yi] = loop[i];
        const [xj, yj] = loop[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
    return inside;
  };
}
const inBody = shape(BODY);
const inSheet = shape(SHEET);
const inHead = (x, y) => ((x - HEAD[0]) / HEAD[2]) ** 2 + ((y - HEAD[1]) / HEAD[3]) ** 2 <= 1;

function sample(x, y) {
  if (!inRoundRect(x, y, 64, 64, 960, 960, 200)) return null;
  if (inHead(x, y) || inBody(x, y)) return FIGURE;
  if (inSheet(x, y)) return PAGE;
  return TILE;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
};

// Draw the artwork `size` pixels square, centered on a width×height transparent canvas.
function render(width, height, size) {
  const px = Buffer.alloc(width * height * 4);
  const left = (width - size) / 2;
  const top = (height - size) / 2;
  const scale = N / size;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample((x + (sx + 0.5) / SS - left) * scale, (y + (sy + 0.5) / SS - top) * scale);
          if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
        }
      }
      const i = (y * width + x) * 4;
      if (a) { px[i] = r / a; px[i + 1] = g / a; px[i + 2] = b / a; px[i + 3] = (a / (SS * SS)) * 255; }
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) px.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const build = path.join(__dirname, '..', 'build');
fs.writeFileSync(path.join(build, 'icon.png'), render(N, N, N));

// MSIX logos at 100% and 200% display scaling. Tiles keep Windows' recommended
// margin around the artwork; the small logos fill their square.
const appx = path.join(build, 'appx');
fs.mkdirSync(appx, { recursive: true });
const logos = [['StoreLogo', 50, 50, 50], ['Square44x44Logo', 44, 44, 44], ['Square150x150Logo', 150, 150, 100], ['Wide310x150Logo', 310, 150, 100]];
for (const [name, w, h, size] of logos) {
  for (const scale of [100, 200]) {
    fs.writeFileSync(path.join(appx, `${name}.scale-${scale}.png`), render((w * scale) / 100, (h * scale) / 100, (size * scale) / 100));
  }
}
console.log(`Wrote ${build}/icon.png and ${logos.length * 2} MSIX logos`);
