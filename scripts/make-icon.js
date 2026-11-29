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
// The shapes are those of src/logo.svg, in its 512-unit space; ART places them
// on the 1024-unit tile.
const TILE = [0x11, 0x18, 0x27];
const FIGURE = [0xc9, 0xb7, 0x9c];
const INK = [0xf0, 0x44, 0x38];
const ART = { scale: 1.64, offset: 92 };
const HEAD = [256, 96, 34, 39]; // ellipse: cx, cy, rx, ry
const BODY = 'M216,148 L276,148 Q294,148 306,162 L348,214 L406,192 L406,224 L348,246 Q334,251 324,240 L296,204 L284,284 L370,326 Q382,332 382,346 L382,374 Q382,386 373,395 L304,462 L284,432 L338,376 L338,354 L266,330 L244,394 Q240,404 231,411 L150,464 L110,444 L202,374 L218,302 L224,194 Z';
const ARM = 'M238,148 L216,148 Q204,148 194,156 L154,188 Q142,197 146,212 L166,284 L198,284 L184,200 L236,174 Z';
// The sheet of paper is drawn in its own frame: moved to SHEET.at and turned by SHEET.turn.
const SHEET = { at: [196, 250], turn: -26, outline: [[-60, -48], [60, -48], [60, 14], [28, 48], [-60, 48]], stroke: 11 };
const FOLD = 'M60,14 L32,14 Q26,14 26,20 L26,48 Z';

// An SVG path of M, L, Q and Z commands as one polygon, curves flattened.
function polygon(d) {
  const t = d.match(/[MLQZ]|-?\d+(?:\.\d+)?/g);
  const pts = [];
  for (let i = 0; i < t.length;) {
    const cmd = t[i++];
    if (cmd === 'M' || cmd === 'L') pts.push([+t[i++], +t[i++]]);
    else if (cmd === 'Q') {
      const [x0, y0] = pts[pts.length - 1];
      const [cx, cy, x1, y1] = [+t[i++], +t[i++], +t[i++], +t[i++]];
      for (let k = 1; k <= 12; k++) {
        const u = k / 12;
        pts.push([(1 - u) ** 2 * x0 + 2 * u * (1 - u) * cx + u * u * x1, (1 - u) ** 2 * y0 + 2 * u * (1 - u) * cy + u * u * y1]);
      }
    }
  }
  return pts;
}
function inPolygon(pts) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return (x, y) => {
    if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) return false;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
}
const inBody = inPolygon(polygon(BODY));
const inArm = inPolygon(polygon(ARM));
const inFold = inPolygon(polygon(FOLD));
const inHead = (x, y) => ((x - HEAD[0]) / HEAD[2]) ** 2 + ((y - HEAD[1]) / HEAD[3]) ** 2 <= 1;
// How far outside the sheet's outline a point is (negative inside). The outline is
// convex and runs clockwise, so this is the largest distance past any edge, which
// also gives the mitred corners of its stroke.
function sheetDistance(x, y) {
  let far = -Infinity;
  const o = SHEET.outline;
  for (let i = 0; i < o.length; i++) {
    const [ax, ay] = o[i];
    const [bx, by] = o[(i + 1) % o.length];
    const len = Math.hypot(bx - ax, by - ay);
    far = Math.max(far, ((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / len);
  }
  return far;
}
const turn = (-SHEET.turn * Math.PI) / 180;

function sample(X, Y) {
  if (!inRoundRect(X, Y, 64, 64, 960, 960, 200)) return null;
  const x = (X - ART.offset) / ART.scale;
  const y = (Y - ART.offset) / ART.scale;
  if (inArm(x, y)) return FIGURE; // the near arm is in front of the sheet
  const dx = x - SHEET.at[0];
  const dy = y - SHEET.at[1];
  const sx = dx * Math.cos(turn) - dy * Math.sin(turn);
  const sy = dx * Math.sin(turn) + dy * Math.cos(turn);
  const d = sheetDistance(sx, sy);
  if (Math.abs(d) <= SHEET.stroke / 2 || inFold(sx, sy)) return INK;
  if (d < 0) return TILE; // the sheet is in front of the body
  if (inHead(x, y) || inBody(x, y)) return FIGURE;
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
