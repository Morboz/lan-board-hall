// High-DPI Canvas 2D Artisan Renderer for Chinese Checkers (琉璃星盘)
// Features: offscreen wood-grain & bevel caching, 3 curated themes, 6 translucent glass marble styles,
// parabolic multi-hop animations with dynamic shadows, curved path previews, ripple & sparkle particles.

import { BOARD, DIRS, keyOf, parseKey } from '../shared/rules.js';

export const MARBLE_STYLES = {
  ruby: {
    id: 'ruby',
    label: '胭脂红',
    deep: '#5c0814',
    mid: '#c81d37',
    bright: '#ff5268',
    caustic: '#ffadb8',
    swirl: 'rgba(255, 224, 210, 0.36)',
    tint: 'rgba(216, 46, 72, 0.24)',
    ring: '#ff6b81',
    dot: '#e63950',
  },
  sapphire: {
    id: 'sapphire',
    label: '青瓷蓝',
    deep: '#072a54',
    mid: '#1462b8',
    bright: '#38a6ff',
    caustic: '#a8e4ff',
    swirl: 'rgba(205, 244, 255, 0.38)',
    tint: 'rgba(30, 128, 224, 0.22)',
    ring: '#5bc0ff',
    dot: '#2185e5',
  },
  emerald: {
    id: 'emerald',
    label: '翡翠绿',
    deep: '#073b27',
    mid: '#128a5c',
    bright: '#33d192',
    caustic: '#aefce0',
    swirl: 'rgba(220, 255, 238, 0.36)',
    tint: 'rgba(24, 162, 108, 0.22)',
    ring: '#4ee6a8',
    dot: '#18a870',
  },
  amber: {
    id: 'amber',
    label: '琥珀金',
    deep: '#693204',
    mid: '#d47c13',
    bright: '#ffc13b',
    caustic: '#fff0a8',
    swirl: 'rgba(255, 246, 200, 0.42)',
    tint: 'rgba(224, 148, 26, 0.24)',
    ring: '#ffd166',
    dot: '#e6951a',
  },
  amethyst: {
    id: 'amethyst',
    label: '紫晶璃',
    deep: '#310d57',
    mid: '#7a2ec2',
    bright: '#be75ff',
    caustic: '#ecd0ff',
    swirl: 'rgba(244, 224, 255, 0.38)',
    tint: 'rgba(138, 62, 208, 0.22)',
    ring: '#d094ff',
    dot: '#9344db',
  },
  pearl: {
    id: 'pearl',
    label: '月白珠',
    deep: '#6a7482',
    mid: '#bcc7d6',
    bright: '#f2f6fc',
    caustic: '#ffffff',
    swirl: 'rgba(255, 255, 255, 0.55)',
    tint: 'rgba(216, 226, 240, 0.22)',
    ring: '#eef4ff',
    dot: '#dce4f0',
  },
};

export const THEMES = {
  walnut: {
    id: 'walnut',
    name: '胡桃木琉璃',
    boardBaseTop: '#deb37e',
    boardBaseMid: '#c48d52',
    boardBaseEdge: '#9e6833',
    boardSlabDark: '#4a2912',
    boardSlabLight: '#6e3f1d',
    grainColor: 'rgba(72, 36, 12, 0.085)',
    grainHighlight: 'rgba(255, 232, 195, 0.07)',
    outerRim: '#e6be7a',
    outerRimShadow: 'rgba(30, 14, 4, 0.55)',
    innerInlay: 'rgba(244, 206, 138, 0.65)',
    lattice: 'rgba(76, 42, 16, 0.23)',
    sideCampFill: 'rgba(116, 68, 30, 0.14)',
    holeFillTop: '#5e3416',
    holeFillBottom: '#8f592c',
    holeRimLight: 'rgba(255, 226, 178, 0.48)',
    holeRimDark: 'rgba(38, 18, 6, 0.55)',
    centerAccent: 'rgba(245, 208, 138, 0.52)',
    validStep: '#ffe082',
    validJump: '#64ffda',
    hoverPath: '#ffd54f',
    ambientDust: 'rgba(255, 218, 155, 0.26)',
  },
  celadon: {
    id: 'celadon',
    name: '青玉白瓷',
    boardBaseTop: '#e7f0e8',
    boardBaseMid: '#cfe0d4',
    boardBaseEdge: '#afc6b8',
    boardSlabDark: '#5b7266',
    boardSlabLight: '#809b8c',
    grainColor: 'rgba(62, 92, 78, 0.045)',
    grainHighlight: 'rgba(255, 255, 255, 0.18)',
    outerRim: '#d4af68',
    outerRimShadow: 'rgba(40, 56, 48, 0.25)',
    innerInlay: 'rgba(196, 158, 84, 0.62)',
    lattice: 'rgba(72, 102, 88, 0.2)',
    sideCampFill: 'rgba(120, 154, 136, 0.15)',
    holeFillTop: '#7f998a',
    holeFillBottom: '#b4c9bc',
    holeRimLight: 'rgba(255, 255, 255, 0.78)',
    holeRimDark: 'rgba(54, 76, 65, 0.36)',
    centerAccent: 'rgba(196, 158, 84, 0.55)',
    validStep: '#d49a2a',
    validJump: '#0fa678',
    hoverPath: '#e08e1b',
    ambientDust: 'rgba(198, 168, 104, 0.22)',
  },
  obsidian: {
    id: 'obsidian',
    name: '星夜鎏金',
    boardBaseTop: '#242e48',
    boardBaseMid: '#192136',
    boardBaseEdge: '#101627',
    boardSlabDark: '#060912',
    boardSlabLight: '#141c30',
    grainColor: 'rgba(255, 255, 255, 0.028)',
    grainHighlight: 'rgba(160, 198, 255, 0.04)',
    outerRim: '#d8b467',
    outerRimShadow: 'rgba(0, 0, 0, 0.72)',
    innerInlay: 'rgba(222, 184, 102, 0.52)',
    lattice: 'rgba(198, 174, 122, 0.19)',
    sideCampFill: 'rgba(255, 255, 255, 0.04)',
    holeFillTop: '#080c17',
    holeFillBottom: '#1c2640',
    holeRimLight: 'rgba(168, 196, 255, 0.26)',
    holeRimDark: 'rgba(0, 0, 0, 0.72)',
    centerAccent: 'rgba(226, 190, 108, 0.48)',
    validStep: '#ffd166',
    validJump: '#5eead4',
    hoverPath: '#f8d26a',
    ambientDust: 'rgba(220, 200, 150, 0.28)',
  },
};

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

// Draw a rounded polygon path from vertices
function traceRoundedPolygon(ctx, pts, radius) {
  const n = pts.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = prev.x - curr.x;
    const v1y = prev.y - curr.y;
    const v2x = next.x - curr.x;
    const v2y = next.y - curr.y;
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    const r = Math.min(radius, len1 * 0.35, len2 * 0.35);

    const p1x = curr.x + (v1x / len1) * r;
    const p1y = curr.y + (v1y / len1) * r;
    const p2x = curr.x + (v2x / len2) * r;
    const p2y = curr.y + (v2y / len2) * r;

    if (i === 0) ctx.moveTo(p1x, p1y);
    else ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(curr.x, curr.y, p2x, p2y);
  }
  ctx.closePath();
}

export class BoardRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = 600;
    this.height = 600;
    this.cx = 300;
    this.cy = 300;
    this.spacing = 32;

    this.themeId = 'walnut';
    this.rotationDeg = 0; // Supports 0, 60, 120, 180, 240, 300 so ANY of the 6 players plays from the bottom!
    this.playerColors = { 1: 'ruby', 2: 'sapphire', 3: 'emerald', 4: 'amber', 5: 'amethyst', 6: 'pearl' };
    this.campColors = { bottom: 'ruby', top: 'sapphire' };

    // Cached static board layer
    this.boardCache = document.createElement('canvas');
    this.cacheDirty = true;

    // Interactive state
    this.pieces = {};
    this.selectedKey = null;
    this.validMoves = new Map();
    this.hoverKey = null;
    this.lastMove = null;
    this.activeTurn = 1;
    this.canInteract = false;
    this.showHints = true;

    // Animation state
    this.anim = null; // { fromKey, toKey, player, path, hopIndex, hopStart, hopDur, onHop, onDone }
    this.ripples = [];
    this.particles = [];
    this.motes = this._createAmbientMotes();

    this._rafId = null;
    this._startLoop();
  }

  _createAmbientMotes() {
    const list = [];
    for (let i = 0; i < 24; i++) {
      list.push({
        x: Math.random(),
        y: Math.random(),
        r: 0.8 + Math.random() * 1.8,
        vx: (Math.random() - 0.5) * 0.008,
        vy: -0.004 - Math.random() * 0.009,
        phase: Math.random() * Math.PI * 2,
      });
    }
    return list;
  }

  resize(cssWidth, cssHeight) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(280, Math.floor(cssWidth));
    this.height = Math.max(280, Math.floor(cssHeight));

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.cx = this.width / 2;
    this.cy = this.height / 2;

    // The 6-pointed star spans ~17.6 * spacing vertically and ~15.4 * spacing horizontally including bevel
    const maxSpacingH = this.height / 18.4;
    const maxSpacingW = this.width / 16.0;
    this.spacing = Math.max(15, Math.min(maxSpacingH, maxSpacingW));

    this.cacheDirty = true;
  }

  setTheme(themeId) {
    if (THEMES[themeId] && this.themeId !== themeId) {
      this.themeId = themeId;
      this.cacheDirty = true;
    }
  }

  setRotation(deg) {
    const norm = ((Number(deg) || 0) % 360 + 360) % 360;
    if (this.rotationDeg !== norm) {
      this.rotationDeg = norm;
      this.cacheDirty = true;
    }
  }

  setPlayerColors(colorMap, campColorMap = null) {
    const nextPlayers = { ...this.playerColors };
    let changed = false;
    for (const [slot, cid] of Object.entries(colorMap || {})) {
      const valid = MARBLE_STYLES[cid] ? cid : 'ruby';
      if (nextPlayers[slot] !== valid) {
        nextPlayers[slot] = valid;
        changed = true;
      }
    }
    if (campColorMap) {
      const prevSig = JSON.stringify(this.campColors);
      const nextSig = JSON.stringify(campColorMap);
      if (prevSig !== nextSig) {
        this.campColors = { ...campColorMap };
        changed = true;
      }
    }
    if (changed) {
      this.playerColors = nextPlayers;
      this.cacheDirty = true;
    }
  }

  setState({ pieces, selectedKey, validMoves, lastMove, activeTurn, canInteract, showHints = true }) {
    this.pieces = pieces || {};
    this.selectedKey = selectedKey ?? null;
    this.validMoves = validMoves || new Map();
    this.lastMove = lastMove || null;
    this.activeTurn = activeTurn || 1;
    this.canInteract = Boolean(canInteract);
    this.showHints = Boolean(showHints);
  }

  setHoverKey(key) {
    this.hoverKey = key;
  }

  // Convert axial (q, r) to pixel (x, y) with 60°-step board perspective rotation
  cellToPixel(q, r) {
    const lx0 = this.spacing * (q + r * 0.5);
    const ly0 = this.spacing * (r * Math.sqrt(3) * 0.5);
    if (this.rotationDeg === 0) {
      return { x: this.cx + lx0, y: this.cy + ly0 };
    }
    const rad = (this.rotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return {
      x: this.cx + (lx0 * cos - ly0 * sin),
      y: this.cy + (lx0 * sin + ly0 * cos),
    };
  }

  keyToPixel(key) {
    const { q, r } = parseKey(key);
    return this.cellToPixel(q, r);
  }

  // Hit-test a pointer coordinate against all 121 cells
  hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    let bestKey = null;
    let bestDist = this.spacing * 0.56;
    for (const cell of BOARD.cells) {
      const pos = this.cellToPixel(cell.q, cell.r);
      const d = Math.hypot(px - pos.x, py - pos.y);
      if (d < bestDist) {
        bestDist = d;
        bestKey = cell.key;
      }
    }
    return bestKey;
  }

  // Launch parabolic multi-hop marble animation
  animateMove({ path, player, isJump, onHop, onDone }) {
    if (!path || path.length < 2) {
      if (onDone) onDone();
      return;
    }
    const hops = path.length - 1;
    const hopDur = isJump ? Math.max(165, 240 - hops * 12) : 200;

    this.anim = {
      path,
      player,
      isJump,
      fromKey: path[0],
      toKey: path[path.length - 1],
      hopIndex: 0,
      hopStart: performance.now(),
      hopDur,
      onHop,
      onDone,
    };
  }

  spawnLandingFX(key, colorId, isMultiHop = false) {
    const pos = this.keyToPixel(key);
    const style = MARBLE_STYLES[colorId] || MARBLE_STYLES.ruby;
    const now = performance.now();

    this.ripples.push({
      x: pos.x,
      y: pos.y,
      start: now,
      dur: isMultiHop ? 520 : 380,
      maxR: this.spacing * (isMultiHop ? 1.05 : 0.72),
      color: style.ring,
    });

    const count = isMultiHop ? 12 : 6;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const speed = (isMultiHop ? 48 : 28) + Math.random() * 44;
      this.particles.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 1.5 + Math.random() * 2.2,
        start: now,
        dur: 340 + Math.random() * 240,
        color: i % 2 === 0 ? style.caustic : '#ffe082',
      });
    }
  }

  // ============================================================
  // Offscreen Cached Star Board Rendering
  // ============================================================
  _getStarVertices(margin) {
    const s = this.spacing;
    const tipR = 4 * Math.sqrt(3) * s + margin * 2.02;
    const valleyR = 4 * s + margin * 1.15;
    const pts = [];
    for (let i = 0; i < 12; i++) {
      // Angles start at -90° (top tip) every 30°
      const deg = -90 + i * 30;
      const rad = (deg * Math.PI) / 180;
      const r = i % 2 === 0 ? tipR : valleyR;
      pts.push({
        x: this.cx + Math.cos(rad) * r,
        y: this.cy + Math.sin(rad) * r,
      });
    }
    return pts;
  }

  _rebuildBoardCache() {
    this.cacheDirty = false;
    const cache = this.boardCache;
    cache.width = Math.floor(this.width * this.dpr);
    cache.height = Math.floor(this.height * this.dpr);

    const ctx = cache.getContext('2d');
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const theme = THEMES[this.themeId];
    const s = this.spacing;
    const outerPts = this._getStarVertices(s * 0.92);
    const innerPts = this._getStarVertices(s * 0.56);
    const cornerR = s * 0.42;

    // 1. Deep drop shadow on tabletop
    ctx.save();
    ctx.shadowColor = theme.outerRimShadow;
    ctx.shadowBlur = s * 1.4;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = s * 0.48;
    traceRoundedPolygon(ctx, outerPts, cornerR);
    ctx.fillStyle = theme.boardSlabDark;
    ctx.fill();
    ctx.restore();

    // 2. 3D Wooden Slab Thickness (extruded base shifted downward)
    const slabDepth = Math.max(5, s * 0.28);
    ctx.save();
    ctx.translate(0, slabDepth);
    traceRoundedPolygon(ctx, outerPts, cornerR);
    const slabGrad = ctx.createLinearGradient(0, this.cy - s * 8, 0, this.cy + s * 8);
    slabGrad.addColorStop(0, theme.boardSlabLight);
    slabGrad.addColorStop(1, theme.boardSlabDark);
    ctx.fillStyle = slabGrad;
    ctx.fill();
    ctx.restore();

    // 3. Main Star Surface clipped to hexagram
    ctx.save();
    traceRoundedPolygon(ctx, outerPts, cornerR);
    ctx.clip();

    const surfGrad = ctx.createRadialGradient(
      this.cx - s * 2.5,
      this.cy - s * 3.0,
      s * 0.5,
      this.cx,
      this.cy,
      s * 10.5
    );
    surfGrad.addColorStop(0, theme.boardBaseTop);
    surfGrad.addColorStop(0.58, theme.boardBaseMid);
    surfGrad.addColorStop(1, theme.boardBaseEdge);
    ctx.fillStyle = surfGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Procedural wood-grain / mineral striations
    ctx.save();
    ctx.translate(this.cx, this.cy);
    ctx.rotate(-0.18);
    for (let i = -240; i <= 240; i += 3) {
      const y = (i / 240) * s * 10.5;
      const wave = Math.sin(i * 0.14) * s * 0.35 + Math.cos(i * 0.05) * s * 0.25;
      ctx.beginPath();
      ctx.moveTo(-s * 11, y);
      ctx.bezierCurveTo(-s * 4, y + wave, s * 4, y - wave * 0.7, s * 11, y + wave * 0.4);
      ctx.strokeStyle = i % 9 === 0 ? theme.grainHighlight : theme.grainColor;
      ctx.lineWidth = i % 6 === 0 ? 1.8 : 0.9;
      ctx.stroke();
    }
    ctx.restore();

    // Soft bevel sheen on outer edge
    ctx.save();
    traceRoundedPolygon(ctx, outerPts, cornerR);
    ctx.strokeStyle = 'rgba(255, 245, 224, 0.28)';
    ctx.lineWidth = Math.max(2, s * 0.12);
    ctx.stroke();
    ctx.restore();

    ctx.restore(); // end clip

    // 4. Outer brass/gold trim line & inner inlaid star contour
    ctx.save();
    traceRoundedPolygon(ctx, outerPts, cornerR);
    ctx.strokeStyle = theme.outerRim;
    ctx.lineWidth = Math.max(1.4, s * 0.065);
    ctx.stroke();

    traceRoundedPolygon(ctx, innerPts, cornerR * 0.65);
    ctx.strokeStyle = theme.innerInlay;
    ctx.lineWidth = Math.max(1, s * 0.042);
    ctx.stroke();
    ctx.restore();

    // 5. Colored Home Triangles (6 triangles: top & bottom tinted for the 2 players, sides subtle)
    this._drawCampTriangles(ctx, theme);

    // 6. Central Medallion Ornament
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, s * 4.02, 0, Math.PI * 2);
    ctx.strokeStyle = theme.centerAccent;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small engraved compass rosette around center hole (0,0)
    ctx.beginPath();
    ctx.arc(this.cx, this.cy, s * 0.56, 0, Math.PI * 2);
    ctx.strokeStyle = theme.centerAccent;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    // 7. Delicate Lattice Lines connecting all adjacent holes
    ctx.save();
    ctx.strokeStyle = theme.lattice;
    ctx.lineWidth = Math.max(0.85, s * 0.036);
    const drawnEdges = new Set();
    ctx.beginPath();
    for (const cell of BOARD.cells) {
      const p1 = this.cellToPixel(cell.q, cell.r);
      for (const [dq, dr] of DIRS) {
        const nk = keyOf(cell.q + dq, cell.r + dr);
        if (!BOARD.cellMap.has(nk)) continue;
        const edgeId = cell.key < nk ? `${cell.key}|${nk}` : `${nk}|${cell.key}`;
        if (drawnEdges.has(edgeId)) continue;
        drawnEdges.add(edgeId);
        const p2 = this.keyToPixel(nk);
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
      }
    }
    ctx.stroke();
    ctx.restore();

    // 8. Carved Concave Dimples for all 121 holes
    const holeR = s * 0.27;
    for (const cell of BOARD.cells) {
      const { x, y } = this.cellToPixel(cell.q, cell.r);

      // Bottom-right highlight rim (concave catch-light)
      ctx.beginPath();
      ctx.arc(x + holeR * 0.14, y + holeR * 0.16, holeR * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = theme.holeRimLight;
      ctx.fill();

      // Recessed cavity gradient
      const hGrad = ctx.createLinearGradient(x - holeR, y - holeR, x + holeR, y + holeR);
      hGrad.addColorStop(0, theme.holeFillTop);
      hGrad.addColorStop(1, theme.holeFillBottom);
      ctx.beginPath();
      ctx.arc(x, y, holeR, 0, Math.PI * 2);
      ctx.fillStyle = hGrad;
      ctx.fill();

      // Top-left inner shadow crescent
      ctx.beginPath();
      ctx.arc(x, y, holeR * 0.94, Math.PI * 0.95, Math.PI * 1.9);
      ctx.strokeStyle = theme.holeRimDark;
      ctx.lineWidth = Math.max(1, s * 0.045);
      ctx.stroke();
    }
  }

  _drawCampTriangles(ctx, theme) {
    const campGeoms = [
      { camp: 'bottom',      corners: [{ q: -4, r:  8 }, { q: -4, r:  5 }, { q: -1, r:  5 }] },
      { camp: 'top',         corners: [{ q:  4, r: -8 }, { q:  4, r: -5 }, { q:  1, r: -5 }] },
      { camp: 'topRight',    corners: [{ q:  8, r: -4 }, { q:  5, r: -4 }, { q:  5, r: -1 }] },
      { camp: 'bottomLeft',  corners: [{ q: -8, r:  4 }, { q: -5, r:  4 }, { q: -5, r:  1 }] },
      { camp: 'topLeft',     corners: [{ q: -4, r: -4 }, { q: -1, r: -4 }, { q: -4, r: -1 }] },
      { camp: 'bottomRight', corners: [{ q:  4, r:  4 }, { q:  1, r:  4 }, { q:  4, r:  1 }] },
    ];

    for (const geom of campGeoms) {
      const colorId = this.campColors[geom.camp];
      const style = colorId ? MARBLE_STYLES[colorId] : null;
      const pts = geom.corners.map((c) => this.cellToPixel(c.q, c.r));
      const mx = (pts[0].x + pts[1].x + pts[2].x) / 3;
      const my = (pts[0].y + pts[1].y + pts[2].y) / 3;
      const expanded = pts.map((p) => {
        const dx = p.x - mx;
        const dy = p.y - my;
        const d = Math.hypot(dx, dy) || 1;
        return {
          x: p.x + (dx / d) * this.spacing * 0.54,
          y: p.y + (dy / d) * this.spacing * 0.54,
        };
      });

      ctx.save();
      traceRoundedPolygon(ctx, expanded, this.spacing * 0.34);
      ctx.fillStyle = style ? style.tint : theme.sideCampFill;
      ctx.fill();
      if (style) {
        ctx.strokeStyle = style.ring;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = Math.max(1.2, this.spacing * 0.048);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ============================================================
  // Artisan Glass Marble Drawing
  // ============================================================
  _drawMarble(ctx, x, y, colorId, { lift = 0, selected = false, seed = 0.5, scale = 1 } = {}) {
    const style = MARBLE_STYLES[colorId] || MARBLE_STYLES.ruby;
    const baseR = this.spacing * 0.385;
    const r = baseR * (1 + lift * 0.16) * scale;
    const drawY = y - lift * this.spacing * 0.62;

    // 1. Dynamic contact / drop shadow
    ctx.save();
    const shadowOffsetY = baseR * (0.24 + lift * 0.55);
    const shadowOffsetX = baseR * (0.14 + lift * 0.25);
    const shadowRx = baseR * (0.96 + lift * 0.14) * scale;
    const shadowRy = baseR * (0.78 + lift * 0.1) * scale;
    const shadowAlpha = Math.max(0.14, 0.46 - lift * 0.24);

    const sGrad = ctx.createRadialGradient(
      x + shadowOffsetX,
      y + shadowOffsetY,
      shadowRx * 0.15,
      x + shadowOffsetX,
      y + shadowOffsetY,
      shadowRx * 1.15
    );
    sGrad.addColorStop(0, `rgba(12, 6, 2, ${shadowAlpha})`);
    sGrad.addColorStop(1, 'rgba(12, 6, 2, 0)');
    ctx.fillStyle = sGrad;
    ctx.beginPath();
    ctx.ellipse(x + shadowOffsetX, y + shadowOffsetY, shadowRx * 1.15, shadowRy * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Selected breathing golden aura
    if (selected) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.007);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, baseR * (1.26 + pulse * 0.16), 0, Math.PI * 2);
      ctx.strokeStyle = '#ffd978';
      ctx.globalAlpha = 0.55 + pulse * 0.35;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }

    // 3. Translucent Glass Body
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, drawY, r, 0, Math.PI * 2);
    ctx.clip();

    const bodyGrad = ctx.createRadialGradient(
      x - r * 0.32,
      drawY - r * 0.36,
      r * 0.08,
      x,
      drawY,
      r * 1.08
    );
    bodyGrad.addColorStop(0, style.bright);
    bodyGrad.addColorStop(0.54, style.mid);
    bodyGrad.addColorStop(1, style.deep);
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(x - r, drawY - r, r * 2, r * 2);

    // 4. Internal Glass Caustic Glow (light passing through glass & concentrating at bottom-right!)
    const causticGrad = ctx.createRadialGradient(
      x + r * 0.28,
      drawY + r * 0.34,
      r * 0.04,
      x + r * 0.25,
      drawY + r * 0.3,
      r * 0.65
    );
    causticGrad.addColorStop(0, style.caustic);
    causticGrad.addColorStop(0.55, style.bright);
    causticGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = causticGrad;
    ctx.beginPath();
    ctx.arc(x + r * 0.25, drawY + r * 0.3, r * 0.65, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // 5. Internal Artisan Swirl Ribbon (subtle handcrafted cat's-eye marble detail)
    ctx.save();
    ctx.translate(x, drawY);
    ctx.rotate(seed * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(-r * 0.65, -r * 0.1);
    ctx.bezierCurveTo(-r * 0.15, -r * 0.55, r * 0.25, r * 0.45, r * 0.65, r * 0.05);
    ctx.strokeStyle = style.swirl;
    ctx.lineWidth = r * 0.26;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();

    // 6. Upper-Left Specular Glass Crescent Highlight
    ctx.save();
    ctx.translate(x - r * 0.32, drawY - r * 0.34);
    ctx.rotate(-0.62);
    const specGrad = ctx.createLinearGradient(0, -r * 0.28, 0, r * 0.28);
    specGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    specGrad.addColorStop(1, 'rgba(255, 255, 255, 0.08)');
    ctx.fillStyle = specGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.34, r * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Pinpoint sparkle dot
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(x - r * 0.48, drawY - r * 0.14, r * 0.075, 0, Math.PI * 2);
    ctx.fill();

    // Subtle glass rim outline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, drawY, r - 0.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  // ============================================================
  // Main 60FPS Render Loop
  // ============================================================
  _startLoop() {
    const tick = (now) => {
      this._render(now);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  destroy() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
  }

  _render(now) {
    if (this.cacheDirty) this._rebuildBoardCache();

    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const theme = THEMES[this.themeId];

    // 1. Subtle floating ambient motes behind board
    ctx.save();
    for (const m of this.motes) {
      m.x += m.vx * 0.016;
      m.y += m.vy * 0.016;
      if (m.y < -0.05) {
        m.y = 1.05;
        m.x = Math.random();
      }
      if (m.x < -0.05) m.x = 1.05;
      if (m.x > 1.05) m.x = -0.05;

      const alpha = 0.35 + 0.65 * Math.sin(now * 0.0018 + m.phase);
      ctx.globalAlpha = Math.max(0.05, alpha);
      ctx.fillStyle = theme.ambientDust;
      ctx.beginPath();
      ctx.arc(m.x * this.width, m.y * this.height, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. Blit cached wooden star board
    ctx.drawImage(this.boardCache, 0, 0, this.width, this.height);

    // 3. Last move subtle trail
    if (this.lastMove && !this.anim && this.lastMove.path && this.lastMove.path.length >= 2) {
      const pStyle = MARBLE_STYLES[this.playerColors[this.lastMove.player]] || MARBLE_STYLES.ruby;
      ctx.save();
      ctx.strokeStyle = pStyle.ring;
      ctx.globalAlpha = 0.38;
      ctx.lineWidth = Math.max(1.8, this.spacing * 0.075);
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      this.lastMove.path.forEach((k, idx) => {
        const pt = this.keyToPixel(k);
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);

      // Origin ghost ring
      const orig = this.keyToPixel(this.lastMove.from);
      ctx.beginPath();
      ctx.arc(orig.x, orig.y, this.spacing * 0.25, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Valid move indicators when a marble is selected (only when hints are enabled)
    if (this.showHints && this.selectedKey && this.validMoves.size > 0 && !this.anim) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
      for (const [destKey, info] of this.validMoves.entries()) {
        const pos = this.keyToPixel(destKey);
        const isHovered = destKey === this.hoverKey;
        const color = info.isJump ? theme.validJump : theme.validStep;

        ctx.save();
        // Outer glow ring
        ctx.beginPath();
        ctx.arc(
          pos.x,
          pos.y,
          this.spacing * (isHovered ? 0.38 : 0.29 + pulse * 0.05),
          0,
          Math.PI * 2
        );
        ctx.strokeStyle = isHovered ? theme.hoverPath : color;
        ctx.lineWidth = isHovered ? 2.6 : 1.8;
        ctx.globalAlpha = isHovered ? 0.96 : 0.62 + pulse * 0.28;
        ctx.stroke();

        // Inner luminous bead
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, this.spacing * (info.isJump ? 0.14 : 0.11), 0, Math.PI * 2);
        ctx.fillStyle = isHovered ? theme.hoverPath : color;
        ctx.globalAlpha = isHovered ? 0.95 : 0.72;
        ctx.fill();
        ctx.restore();
      }

      // 5. Curved jump trajectory preview on hover
      if (this.hoverKey && this.validMoves.has(this.hoverKey)) {
        const info = this.validMoves.get(this.hoverKey);
        this._drawHoverPathPreview(ctx, info, theme, now);
      }
    }

    // 6. Landing ripples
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
      const rad = Math.max(0.5, rp.maxR * ease);
      ctx.save();
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = (1 - t) * 0.75;
      ctx.lineWidth = Math.max(1, 2.8 * (1 - t));
      ctx.stroke();
      ctx.restore();
    }

    // 7. Static Marbles (sorted top-to-bottom by Y for natural overlapping shadows)
    const animHideKey = this.anim ? this.anim.toKey : null;
    const animHideFrom = this.anim ? this.anim.fromKey : null;

    const marbleEntries = [];
    for (const [key, owner] of Object.entries(this.pieces)) {
      if (key === animHideKey || key === animHideFrom) continue;
      const pos = this.keyToPixel(key);
      marbleEntries.push({ key, owner, x: pos.x, y: pos.y });
    }
    marbleEntries.sort((a, b) => a.y - b.y);

    for (const m of marbleEntries) {
      const isSelected = m.key === this.selectedKey && !this.anim;
      const isHoveredOwn =
        !this.anim &&
        this.canInteract &&
        m.key === this.hoverKey &&
        m.owner === this.activeTurn &&
        !isSelected;

      const lift = isSelected
        ? 0.24 + 0.06 * Math.sin(now * 0.006)
        : isHoveredOwn
          ? 0.1
          : 0;

      this._drawMarble(ctx, m.x, m.y, this.playerColors[m.owner], {
        lift,
        selected: isSelected,
        seed: hashSeed(m.key),
      });
    }

    // 8. Active Animated Hopping Marble (drawn on top of all static marbles)
    if (this.anim) {
      this._renderAnimation(ctx, now);
    }

    // 9. Sparkle Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      const rawT = (now - pt.start) / pt.dur;
      if (rawT < 0) continue;
      if (rawT >= 1) {
        this.particles.splice(i, 1);
        continue;
      }
      const t = Math.min(1, rawT);
      const dt = Math.max(0, (now - pt.start) / 1000);
      const px = pt.x + pt.vx * dt * (1 - t * 0.35);
      const py = pt.y + pt.vy * dt * (1 - t * 0.35) + 18 * dt * dt;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.5, pt.size * (1 - t * 0.4)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawHoverPathPreview(ctx, info, theme, now) {
    const path = info.path;
    if (!path || path.length < 2) return;

    ctx.save();
    ctx.strokeStyle = theme.hoverPath;
    ctx.lineWidth = Math.max(2.2, this.spacing * 0.085);
    ctx.lineCap = 'round';
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -(now * 0.04);

    for (let i = 0; i < path.length - 1; i++) {
      const p1 = this.keyToPixel(path[i]);
      const p2 = this.keyToPixel(path[i + 1]);
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2 - (info.isJump ? this.spacing * 0.48 : 0);

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.quadraticCurveTo(mx, my, p2.x, p2.y);
      ctx.stroke();

      // Intermediate bounce waypoint marker
      if (i > 0) {
        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = theme.hoverPath;
        ctx.beginPath();
        ctx.arc(p1.x, p1.y, this.spacing * 0.13, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.setLineDash([]);

    // Show multi-jump badge above destination!
    if (info.hops >= 2) {
      const dest = this.keyToPixel(path[path.length - 1]);
      const label = `${info.hops}连跳`;
      ctx.font = `600 ${Math.max(11, Math.round(this.spacing * 0.38))}px "PingFang SC", "Microsoft YaHei", sans-serif`;
      const tw = ctx.measureText(label).width;
      const bw = tw + 14;
      const bh = Math.max(20, this.spacing * 0.64);
      const bx = dest.x - bw / 2;
      const by = dest.y - this.spacing * 0.92 - bh / 2;

      ctx.fillStyle = 'rgba(22, 14, 8, 0.86)';
      ctx.strokeStyle = theme.hoverPath;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, bh / 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fff5d6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, dest.x, by + bh / 2 + 0.5);
    }

    ctx.restore();
  }

  _renderAnimation(ctx, now) {
    const a = this.anim;
    const elapsed = now - a.hopStart;
    let t = elapsed / a.hopDur;

    while (t >= 1 && a.hopIndex < a.path.length - 1) {
      const landedKey = a.path[a.hopIndex + 1];
      const colorId = this.playerColors[a.player];
      this.spawnLandingFX(landedKey, colorId, a.isJump && a.path.length > 2);
      if (a.onHop) a.onHop(a.hopIndex, a.isJump);

      a.hopIndex += 1;
      a.hopStart += a.hopDur;
      t = (now - a.hopStart) / a.hopDur;

      if (a.hopIndex >= a.path.length - 1) {
        const doneCb = a.onDone;
        this.anim = null;
        if (doneCb) doneCb();
        return;
      }
    }

    const p1 = this.keyToPixel(a.path[a.hopIndex]);
    const p2 = this.keyToPixel(a.path[a.hopIndex + 1]);
    const clamped = Math.max(0, Math.min(1, t));
    // Smooth ease in-out cubic for horizontal flight
    const ease = clamped < 0.5
      ? 4 * clamped * clamped * clamped
      : 1 - Math.pow(-2 * clamped + 2, 3) / 2;

    const x = p1.x + (p2.x - p1.x) * ease;
    const y = p1.y + (p2.y - p1.y) * ease;
    const hopHeight = a.isJump ? 1.05 : 0.35;
    const lift = Math.sin(clamped * Math.PI) * hopHeight;

    this._drawMarble(ctx, x, y, this.playerColors[a.player], {
      lift,
      selected: false,
      seed: hashSeed(a.toKey),
    });
  }
}
