// High-DPI Artisan Goban Renderer (本榧云子 / 墨玉青岚 / 紫檀鎏金)
// Features: procedural Masame straight wood grain, 3D slab bevel, Yunnan Yunzi & Clam Shell stones,
// opening zone aura, forbidden move annotations & hover tooltips, RIF 5-N candidate letters,
// move numbers, stone impact ripples, and glowing winning five-in-a-row beam.

import { BOARD_SIZE, COL_LABELS, EMPTY, BLACK, WHITE, isCellInZone } from '../shared/renju.js';

const STAR_POINTS = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11],
];

export const THEMES = {
  kaya: {
    id: 'kaya',
    name: '本榧云子',
    woodLight: '#f0ca86',
    woodMid: '#dfae60',
    woodEdge: '#c58f40',
    slabLight: '#9c6827',
    slabDark: '#5b3610',
    grainDark: 'rgba(116, 68, 18, 0.08)',
    grainLight: 'rgba(255, 244, 214, 0.14)',
    rimHighlight: 'rgba(255, 242, 206, 0.55)',
    rimBorder: '#8c5a1e',
    gridLine: 'rgba(42, 24, 8, 0.82)',
    gridOuter: 'rgba(34, 18, 6, 0.92)',
    starDot: '#261406',
    coordText: 'rgba(66, 38, 12, 0.72)',
    zoneFill: 'rgba(255, 214, 92, 0.16)',
    zoneStroke: 'rgba(218, 146, 22, 0.75)',
    forbiddenColor: '#c92a2a',
    winBeam: '#ffd43b',
    dropShadow: 'rgba(18, 9, 2, 0.52)',
  },
  jade: {
    id: 'jade',
    name: '墨玉青岚',
    woodLight: '#e5efe8',
    woodMid: '#cdded3',
    woodEdge: '#aec7b8',
    slabLight: '#7b9787',
    slabDark: '#4d6458',
    grainDark: 'rgba(48, 78, 62, 0.045)',
    grainLight: 'rgba(255, 255, 255, 0.2)',
    rimHighlight: 'rgba(255, 255, 255, 0.72)',
    rimBorder: '#6f8b7b',
    gridLine: 'rgba(36, 56, 46, 0.72)',
    gridOuter: 'rgba(28, 46, 38, 0.88)',
    starDot: '#20332a',
    coordText: 'rgba(46, 68, 56, 0.74)',
    zoneFill: 'rgba(26, 166, 120, 0.14)',
    zoneStroke: 'rgba(18, 142, 102, 0.72)',
    forbiddenColor: '#d63346',
    winBeam: '#e09f24',
    dropShadow: 'rgba(24, 42, 34, 0.28)',
  },
  rosewood: {
    id: 'rosewood',
    name: '紫檀鎏金',
    woodLight: '#4e261f',
    woodMid: '#371813',
    woodEdge: '#230d0a',
    slabLight: '#1c0907',
    slabDark: '#0b0302',
    grainDark: 'rgba(10, 2, 1, 0.22)',
    grainLight: 'rgba(220, 142, 104, 0.065)',
    rimHighlight: 'rgba(232, 192, 118, 0.34)',
    rimBorder: '#c89e52',
    gridLine: 'rgba(224, 186, 114, 0.52)',
    gridOuter: 'rgba(236, 198, 124, 0.78)',
    starDot: '#e8c47a',
    coordText: 'rgba(228, 194, 132, 0.72)',
    zoneFill: 'rgba(238, 196, 108, 0.13)',
    zoneStroke: 'rgba(242, 200, 112, 0.75)',
    forbiddenColor: '#ff5c6c',
    winBeam: '#ffd86b',
    dropShadow: 'rgba(0, 0, 0, 0.7)',
  },
};

function stoneSeed(r, c) {
  let h = (r * 73856093) ^ (c * 19349663);
  h = ((h >>> 0) % 1000) / 1000;
  return h;
}

export class GobanRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = 640;
    this.height = 640;
    this.boardSizePx = 560;
    this.boardX = 40;
    this.boardY = 40;
    this.margin = 44;
    this.cell = 34;

    this.themeId = 'kaya';
    this.boardCache = document.createElement('canvas');
    this.cacheDirty = true;

    // Render state
    this.board = Array.from({ length: BOARD_SIZE }, () => new Array(BOARD_SIZE).fill(EMPTY));
    this.moves = [];
    this.candidates = [];
    this.forbiddenMap = new Map();
    this.openingZone = null;
    this.winLine = null;
    this.forbiddenMoveAt = null;
    this.hoverCell = null;
    this.canInteract = false;
    this.previewColor = BLACK;
    this.isCandidatePhase = false;
    this.isChoosePhase = false;

    // Visual preferences
    this.showNumbers = false;
    this.showForbidden = true;
    this.showCoords = true;

    // Stone placement animation & ripples
    this.ripples = [];
    this.dropAnim = null; // { r, c, start }

    this._raf = null;
    this._startLoop();
  }

  resize(cssWidth, cssHeight) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(300, Math.floor(cssWidth));
    this.height = Math.max(300, Math.floor(cssHeight));

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    const pad = 18;
    const avail = Math.min(this.width - pad * 2, this.height - pad * 2 - 12);
    this.boardSizePx = Math.max(260, Math.floor(avail));
    this.boardX = Math.floor((this.width - this.boardSizePx) / 2);
    this.boardY = Math.floor((this.height - this.boardSizePx) / 2) - 4;

    // 14 intervals + 2 outer margins (~1.05 cell each)
    this.cell = this.boardSizePx / 16.1;
    this.margin = (this.boardSizePx - this.cell * (BOARD_SIZE - 1)) / 2;

    this.cacheDirty = true;
  }

  setTheme(themeId) {
    if (THEMES[themeId] && this.themeId !== themeId) {
      this.themeId = themeId;
      this.cacheDirty = true;
    }
  }

  setPreferences({ showNumbers, showForbidden, showCoords }) {
    if (showNumbers !== undefined) this.showNumbers = Boolean(showNumbers);
    if (showForbidden !== undefined) this.showForbidden = Boolean(showForbidden);
    if (showCoords !== undefined && this.showCoords !== Boolean(showCoords)) {
      this.showCoords = Boolean(showCoords);
      this.cacheDirty = true;
    }
  }

  setState(state) {
    this.board = state.board;
    this.moves = state.moves || [];
    this.candidates = state.candidates || [];
    this.forbiddenMap = state.forbiddenMap || new Map();
    this.openingZone = state.openingZone || null;
    this.winLine = state.winLine || null;
    this.forbiddenMoveAt = state.forbiddenMoveAt || null;
    this.canInteract = Boolean(state.canInteract);
    this.previewColor = state.previewColor || BLACK;
    this.isCandidatePhase = Boolean(state.isCandidatePhase);
    this.isChoosePhase = Boolean(state.isChoosePhase);
  }

  setHoverCell(cell) {
    this.hoverCell = cell;
  }

  triggerDropEffect(r, c, color) {
    const pos = this.cellToPixel(r, c);
    const now = performance.now();
    this.dropAnim = { r, c, start: now };
    this.ripples.push({
      x: pos.x,
      y: pos.y,
      start: now,
      dur: 420,
      color: color === BLACK ? 'rgba(232, 192, 108, 0.72)' : 'rgba(255, 248, 226, 0.85)',
    });
  }

  cellToPixel(r, c) {
    return {
      x: this.boardX + this.margin + c * this.cell,
      y: this.boardY + this.margin + r * this.cell,
    };
  }

  hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    const c = Math.round((px - (this.boardX + this.margin)) / this.cell);
    const r = Math.round((py - (this.boardY + this.margin)) / this.cell);
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return null;

    const pos = this.cellToPixel(r, c);
    if (Math.hypot(px - pos.x, py - pos.y) > this.cell * 0.49) return null;
    return { r, c };
  }

  // ============================================================
  // Cached Offscreen Goban Rendering (Masame Wood Grain + Bevel)
  // ============================================================
  _rebuildBoardCache() {
    this.cacheDirty = false;
    const cache = this.boardCache;
    cache.width = Math.floor(this.width * this.dpr);
    cache.height = Math.floor(this.height * this.dpr);
    const ctx = cache.getContext('2d');
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const theme = THEMES[this.themeId];
    const x = this.boardX;
    const y = this.boardY;
    const sz = this.boardSizePx;
    const radius = Math.max(8, sz * 0.018);
    const slabDepth = Math.max(8, sz * 0.02);

    // 1. Deep soft tabletop shadow
    ctx.save();
    ctx.shadowColor = theme.dropShadow;
    ctx.shadowBlur = 36;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 18;
    ctx.beginPath();
    ctx.roundRect(x, y + slabDepth * 0.5, sz, sz, radius);
    ctx.fillStyle = theme.slabDark;
    ctx.fill();
    ctx.restore();

    // 2. Thick 3D Wooden Goban Slab Side
    ctx.save();
    const slabGrad = ctx.createLinearGradient(x, y + sz - 10, x, y + sz + slabDepth);
    slabGrad.addColorStop(0, theme.slabLight);
    slabGrad.addColorStop(1, theme.slabDark);
    ctx.fillStyle = slabGrad;
    ctx.beginPath();
    ctx.roundRect(x, y + slabDepth, sz, sz, radius);
    ctx.fill();
    ctx.restore();

    // 3. Main Kaya / Jade / Rosewood Top Surface
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, sz, sz, radius);
    ctx.clip();

    const woodGrad = ctx.createRadialGradient(
      x + sz * 0.3,
      y + sz * 0.22,
      sz * 0.06,
      x + sz * 0.5,
      y + sz * 0.5,
      sz * 0.85
    );
    woodGrad.addColorStop(0, theme.woodLight);
    woodGrad.addColorStop(0.58, theme.woodMid);
    woodGrad.addColorStop(1, theme.woodEdge);
    ctx.fillStyle = woodGrad;
    ctx.fillRect(x, y, sz, sz);

    // Procedural Masame straight vertical wood grain
    const lines = Math.floor(sz / 2.6);
    for (let i = 0; i < lines; i++) {
      const gx = x + (i / lines) * sz;
      const sway = Math.sin(i * 0.17) * 5 + Math.cos(i * 0.06) * 4;
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.bezierCurveTo(gx + sway, y + sz * 0.35, gx - sway * 0.8, y + sz * 0.7, gx + sway * 0.3, y + sz);
      ctx.strokeStyle = i % 5 === 0 ? theme.grainLight : theme.grainDark;
      ctx.lineWidth = i % 7 === 0 ? 1.8 : 0.9;
      ctx.stroke();
    }

    // Subtle top-edge chamfer highlight
    ctx.strokeStyle = theme.rimHighlight;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, sz - 2, sz - 2, radius);
    ctx.stroke();

    ctx.restore();

    // Outer frame border
    ctx.save();
    ctx.strokeStyle = theme.rimBorder;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(x, y, sz, sz, radius);
    ctx.stroke();
    ctx.restore();

    // 4. Crisp 15x15 Grid Lines
    const gStart = x + this.margin;
    const gTop = y + this.margin;
    const gSpan = this.cell * (BOARD_SIZE - 1);

    ctx.save();
    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1.05;
    ctx.beginPath();
    for (let i = 1; i < BOARD_SIZE - 1; i++) {
      const pos = Math.round(gStart + i * this.cell) + 0.5;
      ctx.moveTo(pos, gTop);
      ctx.lineTo(pos, gTop + gSpan);

      const posY = Math.round(gTop + i * this.cell) + 0.5;
      ctx.moveTo(gStart, posY);
      ctx.lineTo(gStart + gSpan, posY);
    }
    ctx.stroke();

    // Bold outer square frame (traditional Goban lacquer border)
    ctx.strokeStyle = theme.gridOuter;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(
      Math.round(gStart) + 0.5,
      Math.round(gTop) + 0.5,
      Math.round(gSpan),
      Math.round(gSpan)
    );
    ctx.restore();

    // 5. Five Star Points (天元 + 四星)
    ctx.save();
    ctx.fillStyle = theme.starDot;
    const starR = Math.max(2.8, this.cell * 0.115);
    for (const [sr, sc] of STAR_POINTS) {
      const pt = this.cellToPixel(sr, sc);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, sr === 7 && sc === 7 ? starR * 1.15 : starR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 6. Coordinates (A-O, 1-15)
    if (this.showCoords) {
      ctx.save();
      const fontSize = Math.max(9.5, Math.min(12, this.cell * 0.31));
      ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, "PingFang SC", sans-serif`;
      ctx.fillStyle = theme.coordText;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const offset = Math.max(12, this.margin * 0.52);
      for (let i = 0; i < BOARD_SIZE; i++) {
        const px = gStart + i * this.cell;
        const py = gTop + i * this.cell;
        ctx.fillText(COL_LABELS[i], px, gTop + gSpan + offset);
        ctx.fillText(String(BOARD_SIZE - i), gStart - offset, py);
      }
      ctx.restore();
    }
  }

  // ============================================================
  // Authentic Yunzi Black & Clam Shell White Stone Drawing
  // ============================================================
  _drawStone(ctx, x, y, color, { alpha = 1, scale = 1, seed = 0.5 } = {}) {
    const r = this.cell * 0.455 * scale;
    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Soft directional drop shadow on Kaya wood
    if (alpha > 0.6) {
      const sGrad = ctx.createRadialGradient(
        x + r * 0.18,
        y + r * 0.24,
        r * 0.25,
        x + r * 0.18,
        y + r * 0.24,
        r * 1.12
      );
      sGrad.addColorStop(0, 'rgba(14, 7, 2, 0.48)');
      sGrad.addColorStop(0.75, 'rgba(14, 7, 2, 0.18)');
      sGrad.addColorStop(1, 'rgba(14, 7, 2, 0)');
      ctx.fillStyle = sGrad;
      ctx.beginPath();
      ctx.arc(x + r * 0.18, y + r * 0.24, r * 1.12, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Stone Sphere
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.clip();

    if (color === BLACK) {
      // Yunnan Yunzi (云南云子): deep obsidian matte-satin with ultra-subtle dark emerald rim translucency
      const grad = ctx.createRadialGradient(
        x - r * 0.34,
        y - r * 0.34,
        r * 0.05,
        x,
        y,
        r * 1.06
      );
      grad.addColorStop(0, '#545c63');
      grad.addColorStop(0.28, '#262b2f');
      grad.addColorStop(0.72, '#111416');
      grad.addColorStop(0.94, '#0c1814'); // subtle Yunzi emerald-dark rim
      grad.addColorStop(1, '#080a0b');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);

      // Soft satin specular highlight
      const spec = ctx.createRadialGradient(
        x - r * 0.34,
        y - r * 0.36,
        0,
        x - r * 0.34,
        y - r * 0.36,
        r * 0.44
      );
      spec.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
      spec.addColorStop(0.5, 'rgba(220, 235, 230, 0.1)');
      spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = spec;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);

      // Warm rim bounce light along bottom-right edge (especially gorgeous on rosewood!)
      ctx.strokeStyle = this.themeId === 'rosewood'
        ? 'rgba(232, 196, 126, 0.28)'
        : 'rgba(130, 170, 152, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(x, y, r - 0.6, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Clam Shell Go Stone (蛤碁石 / 羊脂白玉): warm ivory pearlescence + delicate parallel shell striations
      const grad = ctx.createRadialGradient(
        x - r * 0.32,
        y - r * 0.34,
        r * 0.06,
        x + r * 0.08,
        y + r * 0.08,
        r * 1.08
      );
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.45, '#f8f5ed');
      grad.addColorStop(0.78, '#e3ddd0');
      grad.addColorStop(1, '#beb5a4');
      ctx.fillStyle = grad;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);

      // Ultra-subtle natural clam shell striations
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(seed * Math.PI);
      ctx.strokeStyle = 'rgba(176, 164, 144, 0.17)';
      ctx.lineWidth = 0.85;
      for (let sy = -r * 0.72; sy <= r * 0.72; sy += r * 0.22) {
        ctx.beginPath();
        ctx.moveTo(-r, sy);
        ctx.quadraticCurveTo(0, sy + r * 0.07, r, sy);
        ctx.stroke();
      }
      ctx.restore();

      // Pearlescent upper-left sheen
      const spec = ctx.createRadialGradient(
        x - r * 0.34,
        y - r * 0.36,
        0,
        x - r * 0.34,
        y - r * 0.36,
        r * 0.42
      );
      spec.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = spec;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);

      // Clean delicate outline
      ctx.strokeStyle = 'rgba(120, 108, 90, 0.28)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, r - 0.45, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  // ============================================================
  // 60FPS Render Loop
  // ============================================================
  _startLoop() {
    const tick = (now) => {
      this._render(now);
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  destroy() {
    if (this._raf) cancelAnimationFrame(this._raf);
  }

  _render(now) {
    if (this.cacheDirty) this._rebuildBoardCache();

    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const theme = THEMES[this.themeId];

    // 1. Blit cached Kaya Goban
    ctx.drawImage(this.boardCache, 0, 0, this.width, this.height);

    // 2. Opening Zone Highlight (e.g., Tian Yuan, 3x3, or 5x5 during Swap1 / RIF 5-N)
    if (this.openingZone && this.canInteract) {
      const z = this.openingZone;
      const pMin = this.cellToPixel(z.minR, z.minC);
      const pMax = this.cellToPixel(z.maxR, z.maxC);
      const pad = this.cell * 0.48;
      const pulse = 0.65 + 0.35 * Math.sin(now * 0.005);

      ctx.save();
      ctx.fillStyle = theme.zoneFill;
      ctx.strokeStyle = theme.zoneStroke;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.roundRect(
        pMin.x - pad,
        pMin.y - pad,
        pMax.x - pMin.x + pad * 2,
        pMax.y - pMin.y + pad * 2,
        8
      );
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // 3. Forbidden Move Markers (when showForbidden is ON and Black is placing)
    let hoveredForbidden = null;
    if (this.showForbidden && this.forbiddenMap.size > 0) {
      const xr = this.cell * 0.22;
      ctx.save();
      ctx.strokeStyle = theme.forbiddenColor;
      ctx.lineWidth = Math.max(1.8, this.cell * 0.065);
      ctx.lineCap = 'round';

      for (const [key, info] of this.forbiddenMap.entries()) {
        const [fr, fc] = key.split(',').map(Number);
        if (this.board[fr][fc] !== EMPTY) continue;
        const pos = this.cellToPixel(fr, fc);
        const isHov = this.hoverCell && this.hoverCell.r === fr && this.hoverCell.c === fc;
        if (isHov) hoveredForbidden = { pos, label: info.label };

        ctx.globalAlpha = isHov ? 0.98 : 0.72;
        const rad = isHov ? xr * 1.2 : xr;
        ctx.beginPath();
        ctx.moveTo(pos.x - rad, pos.y - rad);
        ctx.lineTo(pos.x + rad, pos.y + rad);
        ctx.moveTo(pos.x + rad, pos.y - rad);
        ctx.lineTo(pos.x - rad, pos.y + rad);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. Hover Ghost Stone Preview (only on legal empty cell when interacting)
    if (this.hoverCell && this.canInteract && !this.isChoosePhase) {
      const { r, c } = this.hoverCell;
      const inZone = isCellInZone(r, c, this.openingZone);
      const isForbiddenBlocked = this.showForbidden && this.forbiddenMap.has(`${r},${c}`);
      const isCandidateDup = this.candidates.some((pt) => pt.r === r && pt.c === c);

      if (this.board[r][c] === EMPTY && inZone && !isForbiddenBlocked && !isCandidateDup) {
        const pos = this.cellToPixel(r, c);
        this._drawStone(ctx, pos.x, pos.y, this.previewColor, { alpha: 0.42, scale: 0.96 });

        // Crisp subtle targeting bracket
        ctx.save();
        ctx.strokeStyle = this.isCandidatePhase ? '#f5b942' : theme.zoneStroke;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, this.cell * 0.47, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 5. Stone Landing Ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      const rawT = (now - rp.start) / rp.dur;
      if (rawT < 0) continue;
      if (rawT >= 1) {
        this.ripples.splice(i, 1);
        continue;
      }
      const t = Math.min(1, rawT);
      const ease = 1 - Math.pow(1 - t, 3);
      ctx.save();
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = (1 - t) * 0.75;
      ctx.lineWidth = Math.max(1, 2.5 * (1 - t));
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, Math.max(1, this.cell * (0.45 + ease * 0.55)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Placed Stones
    const moveNumMap = new Map();
    this.moves.forEach((m, idx) => moveNumMap.set(`${m.r},${m.c}`, idx + 1));
    const lastMove = this.moves.length > 0 ? this.moves[this.moves.length - 1] : null;

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const stone = this.board[r][c];
        if (stone === EMPTY) continue;
        const pos = this.cellToPixel(r, c);

        let scale = 1;
        if (this.dropAnim && this.dropAnim.r === r && this.dropAnim.c === c) {
          const dt = (now - this.dropAnim.start) / 140;
          if (dt < 1) {
            scale = 1.14 - 0.14 * (1 - Math.pow(1 - dt, 3));
          } else {
            this.dropAnim = null;
          }
        }

        this._drawStone(ctx, pos.x, pos.y, stone, { scale, seed: stoneSeed(r, c) });

        // Move Number OR Last Move Marker
        const isLast = lastMove && lastMove.r === r && lastMove.c === c;
        if (this.showNumbers) {
          const num = moveNumMap.get(`${r},${c}`);
          if (num) {
            ctx.save();
            const fSize = Math.max(9.5, Math.min(13.5, this.cell * (num >= 100 ? 0.3 : 0.36)));
            ctx.font = `700 ${fSize}px ui-monospace, SFMono-Regular, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            if (isLast) {
              ctx.fillStyle = stone === BLACK ? '#ffd86b' : '#c92a2a';
            } else {
              ctx.fillStyle = stone === BLACK ? 'rgba(246, 240, 224, 0.9)' : 'rgba(28, 22, 16, 0.88)';
            }
            ctx.fillText(String(num), pos.x, pos.y + 0.5);
            ctx.restore();
          }
        } else if (isLast) {
          ctx.save();
          ctx.fillStyle = stone === BLACK ? '#f2c15a' : '#d63346';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, Math.max(3, this.cell * 0.125), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 7. RIF 5-N Candidate Stones (A, B, C)
    if (this.candidates.length > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.007);
      for (const pt of this.candidates) {
        const pos = this.cellToPixel(pt.r, pt.c);
        const isHov = this.isChoosePhase && this.hoverCell && this.hoverCell.r === pt.r && this.hoverCell.c === pt.c;

        this._drawStone(ctx, pos.x, pos.y, BLACK, {
          alpha: isHov ? 0.94 : 0.78,
          scale: isHov ? 1.04 : 0.98,
          seed: stoneSeed(pt.r, pt.c),
        });

        ctx.save();
        ctx.strokeStyle = isHov ? '#fff0a8' : '#f2c15a';
        ctx.lineWidth = isHov ? 3 : 2.2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, this.cell * (0.49 + pulse * 0.04), 0, Math.PI * 2);
        ctx.stroke();

        ctx.font = `800 ${Math.max(12, Math.round(this.cell * 0.42))}px "PingFang SC", sans-serif`;
        ctx.fillStyle = '#ffe58f';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pt.label, pos.x, pos.y + 0.5);
        ctx.restore();
      }
    }

    // 8. Forbidden Loss Dramatic Ring (Strict 抓禁判负 mode)
    if (this.forbiddenMoveAt) {
      const pos = this.cellToPixel(this.forbiddenMoveAt.r, this.forbiddenMoveAt.c);
      const pulse = 0.55 + 0.45 * Math.sin(now * 0.008);
      ctx.save();
      ctx.strokeStyle = '#ff4d5e';
      ctx.lineWidth = 3;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, this.cell * 0.55, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Winning Five-in-a-Row Golden Beam & Halos
    if (this.winLine && this.winLine.length >= 5) {
      const p1 = this.cellToPixel(this.winLine[0][0], this.winLine[0][1]);
      const p2 = this.cellToPixel(
        this.winLine[this.winLine.length - 1][0],
        this.winLine[this.winLine.length - 1][1]
      );
      const pulse = 0.6 + 0.4 * Math.sin(now * 0.006);

      ctx.save();
      ctx.strokeStyle = theme.winBeam;
      ctx.lineWidth = Math.max(4, this.cell * 0.14);
      ctx.lineCap = 'round';
      ctx.shadowColor = theme.winBeam;
      ctx.shadowBlur = 16;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      for (const [wr, wc] of this.winLine) {
        const pt = this.cellToPixel(wr, wc);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, this.cell * (0.48 + pulse * 0.04), 0, Math.PI * 2);
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      ctx.restore();
    }

    // 10. Floating Tooltip on Hovered Forbidden Point
    if (hoveredForbidden) {
      const { pos, label } = hoveredForbidden;
      ctx.save();
      ctx.font = `600 12px "PingFang SC", "Microsoft YaHei", sans-serif`;
      const tw = ctx.measureText(label).width;
      const bw = tw + 16;
      const bh = 24;
      const bx = Math.max(8, Math.min(this.width - bw - 8, pos.x - bw / 2));
      const by = Math.max(8, pos.y - this.cell * 0.82 - bh);

      ctx.fillStyle = 'rgba(28, 10, 12, 0.92)';
      ctx.strokeStyle = theme.forbiddenColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffd6da';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + bw / 2, by + bh / 2 + 0.5);
      ctx.restore();
    }
  }
}
