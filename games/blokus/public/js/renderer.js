// High-DPI Stained-Acrylic & Carved Socket Renderer for Official Blokus (琉璃角斗士)
// Features: 3 curated board themes, recessed beveled cells, embossed start rings,
// cohesive translucent 3D acrylic polyomino tiles with piece-boundary awareness,
// smooth centered ghost preview with live validity outline + reason pill, corner anchor sparks.

import { COLOR_META, getModeConfig, getOrientedCells, validatePlacement } from '../shared/blokus.js';

export const THEMES = {
  ivory: {
    id: 'ivory',
    name: '象牙琉璃',
    frameLight: '#f6f2ea',
    frameMid: '#e8e0d2',
    frameDark: '#cfc4b0',
    slabDark: '#9e927d',
    frameRim: '#ffffff',
    frameBorder: '#bfb29c',
    socketBg: '#ddd4c4',
    socketTopShadow: 'rgba(92, 78, 56, 0.28)',
    socketBottomLight: 'rgba(255, 255, 255, 0.78)',
    gridGap: '#ece5d8',
    coordText: 'rgba(98, 86, 68, 0.65)',
    dropShadow: 'rgba(28, 22, 14, 0.24)',
    validStroke: '#15a86b',
    invalidStroke: '#e0314b',
  },
  walnut: {
    id: 'walnut',
    name: '胡桃宝石',
    frameLight: '#5a361e',
    frameMid: '#432613',
    frameDark: '#2c170a',
    slabDark: '#170a03',
    frameRim: 'rgba(232, 192, 126, 0.36)',
    frameBorder: '#b88948',
    socketBg: '#27150a',
    socketTopShadow: 'rgba(0, 0, 0, 0.62)',
    socketBottomLight: 'rgba(196, 146, 92, 0.22)',
    gridGap: '#3a200f',
    coordText: 'rgba(228, 192, 134, 0.66)',
    dropShadow: 'rgba(0, 0, 0, 0.65)',
    validStroke: '#4ef2a8',
    invalidStroke: '#ff5c72',
  },
  midnight: {
    id: 'midnight',
    name: '星夜水晶',
    frameLight: '#222b44',
    frameMid: '#182034',
    frameDark: '#101626',
    slabDark: '#060912',
    frameRim: 'rgba(182, 206, 255, 0.24)',
    frameBorder: '#506494',
    socketBg: '#0d1220',
    socketTopShadow: 'rgba(0, 0, 0, 0.72)',
    socketBottomLight: 'rgba(156, 186, 255, 0.16)',
    gridGap: '#182138',
    coordText: 'rgba(176, 196, 236, 0.62)',
    dropShadow: 'rgba(0, 0, 0, 0.72)',
    validStroke: '#5ef2c0',
    invalidStroke: '#ff647c',
  },
};

export class BlokusRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.width = 620;
    this.height = 620;
    this.boardSize = 14;
    this.framePx = 560;
    this.frameX = 30;
    this.frameY = 30;
    this.pad = 22;
    this.cell = 36;

    this.themeId = 'ivory';
    this.boardCache = document.createElement('canvas');
    this.cacheDirty = true;

    // Render state
    this.gameState = null;
    this.activeColor = 1;
    this.canInteract = false;
    this.showAnchors = true;
    this.anchors = [];

    // Selected piece preview state
    this.selectedPieceId = null;
    this.rot = 0;
    this.flip = false;
    this.hoverCell = null; // { r, c } cell under pointer
    this.lastPlacedMoveNum = 0;
    this.flashMoveNum = 0;
    this.flashStart = 0;

    this._raf = null;
    this._startLoop();
  }

  resize(cssWidth, cssHeight) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(280, Math.floor(cssWidth));
    this.height = Math.max(280, Math.floor(cssHeight));
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this._recomputeMetrics();
  }

  _recomputeMetrics() {
    const outerMargin = 14;
    const avail = Math.min(this.width - outerMargin * 2, this.height - outerMargin * 2 - 10);
    this.framePx = Math.max(260, Math.floor(avail));
    this.frameX = Math.floor((this.width - this.framePx) / 2);
    this.frameY = Math.floor((this.height - this.framePx) / 2) - 4;
    this.pad = Math.max(14, Math.floor(this.framePx * 0.042));
    this.cell = (this.framePx - this.pad * 2) / this.boardSize;
    this.cacheDirty = true;
  }

  setTheme(themeId) {
    if (THEMES[themeId] && this.themeId !== themeId) {
      this.themeId = themeId;
      this.cacheDirty = true;
    }
  }

  setShowAnchors(flag) {
    this.showAnchors = Boolean(flag);
  }

  setState({ gameState, activeColor, canInteract, anchors, selectedPieceId, rot, flip }) {
    const prevSize = this.boardSize;
    const prevStartKey = this.gameState ? `${this.gameState.modeId}:${this.gameState.duoStart}` : '';
    this.gameState = gameState;
    this.boardSize = gameState ? gameState.boardSize : 14;
    this.activeColor = activeColor || 1;
    this.canInteract = Boolean(canInteract);
    this.anchors = anchors || [];
    this.selectedPieceId = selectedPieceId || null;
    this.rot = rot || 0;
    this.flip = Boolean(flip);

    const nextStartKey = gameState ? `${gameState.modeId}:${gameState.duoStart}` : '';
    if (prevSize !== this.boardSize) {
      this._recomputeMetrics();
    } else if (prevStartKey !== nextStartKey) {
      this.cacheDirty = true;
    }

    // Trigger shimmer on newest move
    if (gameState && gameState.moves.length > 0) {
      const latest = gameState.moves[gameState.moves.length - 1].moveNum;
      if (latest > this.lastPlacedMoveNum) {
        this.lastPlacedMoveNum = latest;
        this.flashMoveNum = latest;
        this.flashStart = performance.now();
      } else if (latest < this.lastPlacedMoveNum) {
        this.lastPlacedMoveNum = latest;
      }
    } else {
      this.lastPlacedMoveNum = 0;
    }
  }

  setHoverCell(cell) {
    this.hoverCell = cell;
  }

  cellToPixel(r, c) {
    return {
      x: this.frameX + this.pad + c * this.cell,
      y: this.frameY + this.pad + r * this.cell,
    };
  }

  hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const c = Math.floor((px - (this.frameX + this.pad)) / this.cell);
    const r = Math.floor((py - (this.frameY + this.pad)) / this.cell);
    if (r < 0 || r >= this.boardSize || c < 0 || c >= this.boardSize) return null;
    return { r, c };
  }

  // Compute top-left anchor (anchorR, anchorC) so the piece stays smoothly centered under hoverCell!
  getAnchorForHover(hoverCell) {
    if (!hoverCell || !this.selectedPieceId) return null;
    const local = getOrientedCells(this.selectedPieceId, this.rot, this.flip);
    let maxR = 0;
    let maxC = 0;
    for (const [dr, dc] of local) {
      if (dr > maxR) maxR = dr;
      if (dc > maxC) maxC = dc;
    }
    const anchorR = hoverCell.r - Math.floor(maxR / 2);
    const anchorC = hoverCell.c - Math.floor(maxC / 2);
    return { anchorR, anchorC, local };
  }

  // ============================================================
  // Cached Carved Board Frame & Recessed Sockets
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
    const x = this.frameX;
    const y = this.frameY;
    const sz = this.framePx;
    const radius = Math.max(10, sz * 0.025);
    const slab = Math.max(7, sz * 0.018);

    // 1. Tabletop shadow
    ctx.save();
    ctx.shadowColor = theme.dropShadow;
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 14;
    ctx.beginPath();
    ctx.roundRect(x, y + slab * 0.5, sz, sz, radius);
    ctx.fillStyle = theme.slabDark;
    ctx.fill();
    ctx.restore();

    // 2. 3D Slab Side
    ctx.save();
    ctx.fillStyle = theme.slabDark;
    ctx.beginPath();
    ctx.roundRect(x, y + slab, sz, sz, radius);
    ctx.fill();
    ctx.restore();

    // 3. Main Frame Surface
    ctx.save();
    const grad = ctx.createLinearGradient(x, y, x + sz, y + sz);
    grad.addColorStop(0, theme.frameLight);
    grad.addColorStop(0.55, theme.frameMid);
    grad.addColorStop(1, theme.frameDark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, sz, sz, radius);
    ctx.fill();

    ctx.strokeStyle = theme.frameRim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, sz - 2, sz - 2, radius);
    ctx.stroke();

    ctx.strokeStyle = theme.frameBorder;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(x, y, sz, sz, radius);
    ctx.stroke();
    ctx.restore();

    // 4. Inner Recessed Grid Tray
    const gx = x + this.pad;
    const gy = y + this.pad;
    const gsz = this.cell * this.boardSize;

    ctx.save();
    ctx.fillStyle = theme.gridGap;
    ctx.beginPath();
    ctx.roundRect(gx - 3, gy - 3, gsz + 6, gsz + 6, 7);
    ctx.fill();

    // Draw every individual carved square socket
    const gap = Math.max(1.2, this.cell * 0.06);
    const sqR = Math.max(2, this.cell * 0.14);
    for (let r = 0; r < this.boardSize; r++) {
      for (let c = 0; c < this.boardSize; c++) {
        const cx = gx + c * this.cell + gap * 0.5;
        const cy = gy + r * this.cell + gap * 0.5;
        const cw = this.cell - gap;

        ctx.fillStyle = theme.socketBg;
        ctx.beginPath();
        ctx.roundRect(cx, cy, cw, cw, sqR);
        ctx.fill();

        // Top-left recessed bevel shadow
        ctx.strokeStyle = theme.socketTopShadow;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx + sqR, cy + 0.5);
        ctx.lineTo(cx + cw - sqR, cy + 0.5);
        ctx.moveTo(cx + 0.5, cy + sqR);
        ctx.lineTo(cx + 0.5, cy + cw - sqR);
        ctx.stroke();

        // Bottom-right catch light
        ctx.strokeStyle = theme.socketBottomLight;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(cx + sqR, cy + cw - 0.4);
        ctx.lineTo(cx + cw - sqR, cy + cw - 0.4);
        ctx.moveTo(cx + cw - 0.4, cy + sqR);
        ctx.lineTo(cx + cw - 0.4, cy + cw - sqR);
        ctx.stroke();
      }
    }
    ctx.restore();

    // 5. Embossed Starting Square Rings (Duo Star / Duo Corners / Classic 4 Corners)
    if (this.gameState) {
      const starts = this.gameState.starts || getModeConfig(this.gameState.modeId).starts;
      for (const [colStr, [sr, sc]] of Object.entries(starts)) {
        const meta = COLOR_META[Number(colStr)];
        const pos = this.cellToPixel(sr, sc);
        const cx = pos.x + this.cell * 0.5;
        const cy = pos.y + this.cell * 0.5;
        const r = this.cell * 0.28;

        ctx.save();
        ctx.strokeStyle = meta.hex;
        ctx.lineWidth = Math.max(1.8, this.cell * 0.07);
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = meta.hex;
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // ============================================================
  // Translucent 3D Acrylic Jewel Tile Rendering
  // ============================================================
  _drawJewelCell(ctx, r, c, colorId, { alpha = 1, tileId = 0, tileBoard = null, shimmer = 0 } = {}) {
    const meta = COLOR_META[colorId];
    if (!meta) return;

    const pos = this.cellToPixel(r, c);
    const pad = Math.max(1, this.cell * 0.045);
    const x = pos.x + pad;
    const y = pos.y + pad;
    const w = this.cell - pad * 2;
    const rad = Math.max(2.5, this.cell * 0.16);

    ctx.save();
    ctx.globalAlpha = alpha;

    // 1. Base jewel gradient
    const g = ctx.createLinearGradient(x, y, x + w, y + w);
    g.addColorStop(0, meta.light);
    g.addColorStop(0.45, meta.hex);
    g.addColorStop(1, meta.deep);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, y, w, w, rad);
    ctx.fill();

    // 2. Connect adjacent cells of the SAME placed piece so polyomino silhouettes read crisply!
    if (tileBoard && tileId > 0) {
      const sz = this.boardSize;
      ctx.fillStyle = meta.hex;
      if (c + 1 < sz && tileBoard[r][c + 1] === tileId) {
        ctx.fillRect(x + w - rad, y + 1.5, pad * 2 + rad, w - 3);
      }
      if (r + 1 < sz && tileBoard[r + 1][c] === tileId) {
        ctx.fillRect(x + 1.5, y + w - rad, w - 3, pad * 2 + rad);
      }
    }

    // 3. Inner acrylic facet (raised jewel plateau)
    const inset = Math.max(2, w * 0.16);
    const innerG = ctx.createLinearGradient(x + inset, y + inset, x + w - inset, y + w - inset);
    innerG.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    innerG.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
    innerG.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
    ctx.fillStyle = innerG;
    ctx.beginPath();
    ctx.roundRect(x + inset, y + inset, w - inset * 2, w - inset * 2, Math.max(1.5, rad * 0.6));
    ctx.fill();

    // 4. Crisp glossy upper-left specular highlight edge
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + rad, y + 0.8);
    ctx.lineTo(x + w - rad, y + 0.8);
    ctx.moveTo(x + 0.8, y + rad);
    ctx.lineTo(x + 0.8, y + w - rad);
    ctx.stroke();

    // 5. Shimmer burst on freshly placed tile
    if (shimmer > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${shimmer * 0.52})`;
      ctx.beginPath();
      ctx.roundRect(x, y, w, w, rad);
      ctx.fill();
    }

    ctx.restore();
  }

  // ============================================================
  // Main 60FPS Loop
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
    ctx.drawImage(this.boardCache, 0, 0, this.width, this.height);

    if (!this.gameState) return;

    // 1. Optional Valid Diagonal Corner Hints (subtle glowing jewel diamonds)
    if (this.showAnchors && this.canInteract && this.anchors.length > 0) {
      const meta = COLOR_META[this.activeColor];
      const pulse = 0.55 + 0.45 * Math.sin(now * 0.006);
      const d = this.cell * 0.17;
      ctx.save();
      ctx.fillStyle = meta.light;
      ctx.strokeStyle = meta.hex;
      ctx.globalAlpha = 0.42 + pulse * 0.36;
      ctx.lineWidth = 1.2;

      for (const [ar, ac] of this.anchors) {
        const pos = this.cellToPixel(ar, ac);
        const cx = pos.x + this.cell * 0.5;
        const cy = pos.y + this.cell * 0.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy - d);
        ctx.lineTo(cx + d, cy);
        ctx.lineTo(cx, cy + d);
        ctx.lineTo(cx - d, cy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Placed Acrylic Polyomino Tiles
    const flashElapsed = now - this.flashStart;
    const flashRatio = flashElapsed < 480 ? 1 - flashElapsed / 480 : 0;
    const board = this.gameState.board;
    const tileBoard = this.gameState.tileBoard;

    for (let r = 0; r < this.boardSize; r++) {
      for (let c = 0; c < this.boardSize; c++) {
        const col = board[r][c];
        if (col === 0) continue;
        const tid = tileBoard[r][c];
        const shimmer = tid === this.flashMoveNum ? flashRatio : 0;
        this._drawJewelCell(ctx, r, c, col, { tileId: tid, tileBoard, shimmer });
      }
    }

    // 3. Hover Ghost Piece Preview with Live Legality Check
    if (this.canInteract && this.selectedPieceId && this.hoverCell) {
      const info = this.getAnchorForHover(this.hoverCell);
      if (info) {
        const check = validatePlacement(
          this.gameState,
          this.activeColor,
          this.selectedPieceId,
          this.rot,
          this.flip,
          info.anchorR,
          info.anchorC
        );

        const cells = check.absCells;
        const strokeCol = check.ok ? theme.validStroke : theme.invalidStroke;

        // Draw translucent ghost tiles
        for (const [r, c] of cells) {
          if (r < 0 || r >= this.boardSize || c < 0 || c >= this.boardSize) continue;
          this._drawJewelCell(ctx, r, c, this.activeColor, { alpha: check.ok ? 0.72 : 0.34 });

          const pos = this.cellToPixel(r, c);
          ctx.save();
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = check.ok ? 2.2 : 1.8;
          ctx.beginPath();
          ctx.roundRect(pos.x + 1.5, pos.y + 1.5, this.cell - 3, this.cell - 3, Math.max(2.5, this.cell * 0.16));
          ctx.stroke();
          if (!check.ok) {
            ctx.fillStyle = 'rgba(224, 49, 75, 0.25)';
            ctx.fill();
          }
          ctx.restore();
        }

        // If invalid, draw crisp floating reason pill above the hovered piece
        if (!check.ok && check.reason) {
          const anchorPos = this.cellToPixel(this.hoverCell.r, this.hoverCell.c);
          ctx.save();
          ctx.font = `600 11.5px "PingFang SC", "Microsoft YaHei", sans-serif`;
          const tw = ctx.measureText(check.reason).width;
          const bw = tw + 16;
          const bh = 23;
          const bx = Math.max(8, Math.min(this.width - bw - 8, anchorPos.x + this.cell * 0.5 - bw / 2));
          const by = Math.max(8, anchorPos.y - this.cell * 0.65 - bh);

          ctx.fillStyle = 'rgba(28, 10, 14, 0.9)';
          ctx.strokeStyle = theme.invalidStroke;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 11.5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = '#ffd8de';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(check.reason, bx + bw / 2, by + bh / 2 + 0.5);
          ctx.restore();
        }
      }
    }
  }
}
