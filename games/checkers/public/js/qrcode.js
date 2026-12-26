// Self-contained Standards-Compliant QR Code Generator (Versions 1..6, ECC Level L, Byte Mode)
// Renders crisp SVG for offline LAN room invite scanning on phones & tablets.

// GF(256) tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsCompute(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Array(ecCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0];
    rem.shift();
    rem.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecCount; i++) {
        rem[i] ^= gfMul(gen[i + 1], factor);
      }
    }
  }
  return rem;
}

// Version specs for ECC Level L (single block for V1..V5, 2 blocks for V6)
const VERSION_SPECS = [
  null,
  { size: 21, totalCodewords: 26, ecPerBlock: 7, blocks: 1, align: [] },
  { size: 25, totalCodewords: 44, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { size: 29, totalCodewords: 70, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { size: 33, totalCodewords: 100, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { size: 37, totalCodewords: 134, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { size: 41, totalCodewords: 172, ecPerBlock: 18, blocks: 2, align: [6, 34] },
];

function computeFormatBits(eccBits, maskIndex) {
  const data = (eccBits << 3) | maskIndex;
  let rem = data << 10;
  const gen = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >> i) & 1) rem ^= gen << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= 6) {
    const spec = VERSION_SPECS[version];
    const dataCapacity = spec.totalCodewords - spec.ecPerBlock * spec.blocks;
    // Byte mode: 4-bit mode + 8-bit length + data bytes
    if (bytes.length + 2 <= dataCapacity) break;
    version++;
  }
  if (version > 6) throw new Error('URL too long for QR');

  const spec = VERSION_SPECS[version];
  const dataCap = spec.totalCodewords - spec.ecPerBlock * spec.blocks;

  // Build bit buffer
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  // Terminator + byte alignment
  const maxBits = dataCap * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    dataBytes.push(val);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < dataCap) {
    dataBytes.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  // Split into blocks, compute RS, interleave
  const blockDataLen = Math.floor(dataCap / spec.blocks);
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = dataBytes.slice(b * blockDataLen, (b + 1) * blockDataLen);
    dataBlocks.push(slice);
    ecBlocks.push(rsCompute(slice, spec.ecPerBlock));
  }

  const finalBytes = [];
  for (let i = 0; i < blockDataLen; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalBytes.push(ecBlocks[b][i]);
  }

  // Initialize matrix
  const size = spec.size;
  const grid = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setModule = (r, c, val, func = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    grid[r][c] = val ? 1 : 0;
    if (func) isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setModule(r, c, inOuter && (onBorder || inCenter), true);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }

  // Alignment patterns
  for (const ar of spec.align) {
    for (const ac of spec.align) {
      if (isFunc[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const val = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(ar + dr, ac + dc, val, true);
        }
      }
    }
  }

  // Dark module
  setModule(size - 8, 8, 1, true);

  // Reserve format info cells
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      isFunc[8][i] = 1;
      isFunc[i][8] = 1;
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8][size - 1 - i] = 1;
    isFunc[size - 1 - i][8] = 1;
  }

  // Place data bits (zigzag)
  const finalBits = [];
  for (const byte of finalBytes) {
    for (let i = 7; i >= 0; i--) finalBits.push((byte >> i) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = right - dx;
        if (!isFunc[r][c]) {
          const bit = bitIdx < finalBits.length ? finalBits[bitIdx++] : 0;
          // Apply Mask 0: (r + c) % 2 === 0
          const masked = ((r + c) & 1) === 0 ? bit ^ 1 : bit;
          grid[r][c] = masked;
        }
      }
    }
    upward = !upward;
  }

  // Write format info bits (ECC Level L = 0b01, Mask = 0)
  const fmt = computeFormatBits(0b01, 0);
  const fmtBit = (i) => (fmt >> i) & 1;

  // Around top-left finder
  const tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const [r, c] = tlCoords[i];
    grid[r][c] = fmtBit(14 - i);
  }
  // Split across bottom-left and top-right
  for (let i = 0; i < 7; i++) grid[size - 1 - i][8] = fmtBit(14 - i);
  for (let i = 0; i < 8; i++) grid[8][size - 8 + i] = fmtBit(7 - i);

  return grid;
}

export function renderQrSvg(text, { fg = '#23170e', bg = '#fffaf0', size = 148 } = {}) {
  const matrix = generateQrMatrix(text);
  const n = matrix.length;
  const quiet = 3;
  const total = n + quiet * 2;
  let paths = '';

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}" rx="2"/><path d="${paths}" fill="${fg}"/></svg>`;
}
