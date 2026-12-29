import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { createSeededStackItem, type StackItemSpec } from '../game/stackItems';
import { stackAudio } from '../game/stackAudio';
import type { RaceMode } from '../shared/protocol';

export type StackCanvasMode = 'attract' | 'countdown' | 'playing' | 'ended';

export interface StackHudSnapshot {
  score: number;
  height: number;
  combo: number;
  perfectStreak: number;
  maxCombo: number;
  lives: number;
  maxLives: number;
  timeLeftSec: number;
  windLeftSec: number;
  alive: boolean;
}

export interface StackCanvasHandle {
  dropPiece: () => void;
  triggerWindGust: (fromName: string) => void;
}

interface StackRushCanvasProps {
  mode: StackCanvasMode;
  raceMode: RaceMode;
  seed: number;
  runNonce: number;
  isMultiplayer: boolean;
  onHudUpdate: (hud: StackHudSnapshot) => void;
  onRunEnd: (result: {
    score: number;
    height: number;
    maxCombo: number;
    perfects: number;
    misses: number;
  }) => void;
  onSendAttack: (amount: number) => void;
  onToast: (msg: string) => void;
  onTelemetry: (payload: {
    score: number;
    height: number;
    combo: number;
    multiplier: number;
    misses: number;
    boosting: boolean;
    alive: boolean;
  }) => void;
}

interface PlacedPiece extends StackItemSpec {
  /** Horizontal offset relative to the center table axis */
  xOffset: number;
  /** Bottom Y coordinate measured upward from the table surface (0 = on table) */
  yBottom: number;
  /** Slight charming lean angle in radians */
  tilt: number;
}

interface FallingPiece extends StackItemSpec {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  alpha: number;
}

interface Sparkle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

interface Callout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const MAX_LIVES = 3;
const BLITZ_DURATION_SEC = 60;
const PERFECT_TOLERANCE_PX = 12;

export const StackRushCanvas = forwardRef<StackCanvasHandle, StackRushCanvasProps>(
  function StackRushCanvas(
    {
      mode,
      raceMode,
      seed,
      runNonce,
      isMultiplayer,
      onHudUpdate,
      onRunEnd,
      onSendAttack,
      onToast,
      onTelemetry,
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const propsRef = useRef({
      mode,
      raceMode,
      isMultiplayer,
      onHudUpdate,
      onRunEnd,
      onSendAttack,
      onToast,
      onTelemetry,
    });
    propsRef.current = {
      mode,
      raceMode,
      isMultiplayer,
      onHudUpdate,
      onRunEnd,
      onSendAttack,
      onToast,
      onTelemetry,
    };

    const actionRef = useRef<StackCanvasHandle>({
      dropPiece: () => {},
      triggerWindGust: () => {},
    });

    useImperativeHandle(ref, () => ({
      dropPiece: () => actionRef.current.dropPiece(),
      triggerWindGust: (fromName) => actionRef.current.triggerWindGust(fromName),
    }));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d', { alpha: false });
      if (!ctx) return;

      const isCoarsePointer =
        typeof window !== 'undefined' &&
        window.matchMedia('(pointer: coarse)').matches;

      let viewW = window.innerWidth;
      let viewH = window.innerHeight;
      let dpr = 1;

      const resize = () => {
        viewW = window.visualViewport?.width ?? window.innerWidth;
        viewH = window.visualViewport?.height ?? window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2);
        canvas.width = Math.round(viewW * dpr);
        canvas.height = Math.round(viewH * dpr);
        canvas.style.width = `${viewW}px`;
        canvas.style.height = `${viewH}px`;
      };
      resize();

      // Tower & simulation state
      let stack: PlacedPiece[] = [];
      let falling: FallingPiece[] = [];
      let sparkles: Sparkle[] = [];
      let callouts: Callout[] = [];
      let nextIdx = 0;

      const pushBase = () => {
        const base = createSeededStackItem(seed, nextIdx++);
        stack.push({ ...base, xOffset: 0, yBottom: 0, tilt: 0 });
      };
      pushBase();

      let activeSpec: StackItemSpec = createSeededStackItem(seed, nextIdx++);
      let activeX = 0;
      let activePhase = 0;
      let activeState: 'sliding' | 'dropping' = 'sliding';
      let activeDropY = 0; // height above table surface
      let activeDropVy = 0;

      let cameraHeight = 0;
      let targetCameraHeight = 0;
      let towerSway = 0;
      let towerSwayVel = 0;
      let wobbleAmp = 0.008;

      let score = 0;
      let perfectStreak = 0;
      let maxCombo = 1;
      let totalPerfects = 0;
      let misses = 0;
      let lives = MAX_LIVES;
      let timeLeftSec = BLITZ_DURATION_SEC;
      let windLeftSec = 0;
      let alive = true;
      let endEmitted = false;
      let shakeTime = 0;
      let hudTimer = 0;
      let telemetryTimer = 0;
      let attractTimer = 0.85;

      const getScale = () => {
        const isPortrait = viewH > viewW;
        return isPortrait
          ? Math.max(0.86, Math.min(1.08, viewW / 420))
          : Math.max(0.92, Math.min(1.22, viewH / 760));
      };

      const getTableY = () => viewH * 0.85;

      const getTopSurfaceHeight = () => {
        const top = stack[stack.length - 1];
        return top ? top.yBottom + top.height : 0;
      };

      const getRailHeightAboveTop = () => 126;

      const getSwayAtHeight = (yBottom: number) => {
        const hRatio = Math.max(0, yBottom / 420);
        return Math.sin(towerSway) * hRatio * (18 + wobbleAmp * 260);
      };

      const spawnSparkles = (x: number, y: number, count: number, golden: boolean) => {
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 45 + Math.random() * 190;
          sparkles.push({
            x: x + (Math.random() - 0.5) * 32,
            y: y + (Math.random() - 0.5) * 14,
            vx: Math.cos(ang) * spd - (golden ? 40 : 0),
            vy: Math.sin(ang) * spd - 65,
            size: 2.2 + Math.random() * 4.2,
            life: 0,
            maxLife: 0.45 + Math.random() * 0.45,
            color: golden
              ? i % 3 === 0
                ? '#fff8dc'
                : i % 2 === 0
                ? '#fbbf24'
                : '#f59e0b'
              : '#e2d5be',
          });
        }
      };

      const addCallout = (x: number, y: number, text: string, color: string) => {
        callouts.push({ x, y, text, color, life: 0, maxLife: 0.92 });
      };

      const finishRun = () => {
        if (endEmitted) return;
        endEmitted = true;
        alive = false;
        propsRef.current.onRunEnd({
          score,
          height: stack.length - 1,
          maxCombo,
          perfects: totalPerfects,
          misses,
        });
      };

      const getComboMultiplier = () => Math.min(8, 1 + Math.floor(perfectStreak / 1));

      const prepareNextPiece = () => {
        activeSpec = createSeededStackItem(seed, nextIdx++);
        activeState = 'sliding';
        activeX = 0;
        activeDropVy = 0;
        const topH = getTopSurfaceHeight();
        targetCameraHeight = Math.max(0, topH - 190);
      };

      const dropPiece = (isAttract = false) => {
        if (!isAttract && (propsRef.current.mode !== 'playing' || !alive)) return;
        if (activeState !== 'sliding') return;
        if (!isAttract) stackAudio.unlock();

        activeState = 'dropping';
        activeDropY = getTopSurfaceHeight() + getRailHeightAboveTop();
        activeDropVy = 0;
        if (!isAttract) stackAudio.playDrop();
      };

      const triggerWindGust = (fromName: string) => {
        if (propsRef.current.mode !== 'playing' || !alive) return;
        windLeftSec = 4.0;
        wobbleAmp = Math.min(0.11, wobbleAmp + 0.045);
        stackAudio.playWindGust();
        propsRef.current.onToast(`${fromName} sent a wind gust!`);
        shakeTime = 0.2;
      };

      actionRef.current = {
        dropPiece: () => dropPiece(false),
        triggerWindGust,
      };

      const resolveLanding = (isAttract: boolean) => {
        const top = stack[stack.length - 1];
        const scale = getScale();
        const tableY = getTableY();
        const topSurface = getTopSurfaceHeight();
        const swayOffset = getSwayAtHeight(topSurface);
        const topCenterX = top.xOffset + swayOffset;
        const delta = activeX - topCenterX;
        const maxAllowable = top.width * 0.48 + activeSpec.width * 0.2;

        const screenX = viewW * 0.5 + activeX * scale;
        const screenY = tableY - (topSurface - cameraHeight) * scale;

        if (Math.abs(delta) > maxAllowable) {
          // Missed the tower! Piece tumbles realistically off the stack
          falling.push({
            ...activeSpec,
            x: activeX,
            y: topSurface,
            vx: delta > 0 ? 110 + delta * 1.4 : -110 + delta * 1.4,
            vy: -95,
            rot: 0,
            vRot: delta > 0 ? 3.8 : -3.8,
            alpha: 1,
          });

          if (!isAttract) {
            misses += 1;
            perfectStreak = 0;
            shakeTime = 0.26;
            stackAudio.playMiss();
            addCallout(screenX, screenY - 38, 'SLIPPED!', '#b91c1c');
            spawnSparkles(screenX, screenY, 8, false);

            if (propsRef.current.raceMode === 'survival') {
              lives = Math.max(0, lives - 1);
              if (lives <= 0) {
                finishRun();
                return;
              }
            } else {
              timeLeftSec = Math.max(0, timeLeftSec - 2.0);
              if (timeLeftSec <= 0 && !propsRef.current.isMultiplayer) {
                finishRun();
                return;
              }
            }
          }
          prepareNextPiece();
          return;
        }

        // Landed on the tower!
        const isPerfect = Math.abs(delta) <= PERFECT_TOLERANCE_PX;
        const snappedX = isPerfect ? top.xOffset : activeX - swayOffset * 0.65;
        const tilt = isPerfect ? 0 : Math.max(-0.08, Math.min(0.08, delta * 0.0014));

        stack.push({
          ...activeSpec,
          xOffset: snappedX,
          yBottom: topSurface,
          tilt,
        });

        if (isAttract) {
          // Keep attract tower looping gracefully around height 14
          if (stack.length > 13) {
            stack = stack.slice(0, 1);
            nextIdx = 1;
            cameraHeight = 0;
            targetCameraHeight = 0;
          }
          if (isPerfect) {
            spawnSparkles(screenX - 40, screenY - 12, 18, true);
            addCallout(screenX - 88, screenY - 26, 'PERFECT!', '#5a3a1e');
          }
          prepareNextPiece();
          return;
        }

        if (isPerfect) {
          perfectStreak += 1;
          totalPerfects += 1;
          wobbleAmp = Math.max(0.008, wobbleAmp * 0.72);
          const mult = getComboMultiplier();
          if (mult > maxCombo) maxCombo = mult;
          const pts = (activeSpec.isGolden ? 400 : 200) * mult;
          score += pts;

          stackAudio.playLand(activeSpec.kind, true, perfectStreak);
          spawnSparkles(screenX - 18, screenY - 12, 26, true);
          addCallout(
            screenX - (stack.length % 2 === 0 ? 96 : -96),
            screenY - 26,
            activeSpec.isGolden ? `GOLDEN +${pts}` : 'PERFECT!',
            '#5b3818'
          );

          // Multiplayer wind-gust attack every 3 consecutive PERFECT drops!
          if (propsRef.current.isMultiplayer && perfectStreak > 0 && perfectStreak % 3 === 0) {
            propsRef.current.onSendAttack(1);
            propsRef.current.onToast('Wind gust sent to leader!');
            stackAudio.playWindGust();
          }
        } else {
          perfectStreak = 0;
          wobbleAmp = Math.min(0.095, wobbleAmp + Math.abs(delta) * 0.00055);
          const pts = activeSpec.isGolden ? 180 : 100;
          score += pts;
          stackAudio.playLand(activeSpec.kind, false, 0);
          spawnSparkles(screenX, screenY, 7, false);
          addCallout(screenX + (delta > 0 ? 64 : -64), screenY - 16, `+${pts}`, '#5a4532');
        }

        prepareNextPiece();
      };

      // Input handlers
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        if (e.repeat) return;
        if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'Enter') {
          if (propsRef.current.mode === 'playing' && alive) {
            e.preventDefault();
            dropPiece(false);
          }
        }
      };

      const onPointerDown = (e: PointerEvent) => {
        if (propsRef.current.mode !== 'playing' || !alive) return;
        if (e.button === 2) return;
        dropPiece(false);
      };

      window.addEventListener('resize', resize);
      window.addEventListener('orientationchange', resize);
      window.visualViewport?.addEventListener('resize', resize);
      window.addEventListener('keydown', onKeyDown);
      canvas.addEventListener('pointerdown', onPointerDown);

      // Drawing Helpers matching the warm sunlit Espresso Tower concept art!
      const drawCafeBackground = (scale: number) => {
        const parallaxY = cameraHeight * scale * 0.24;

        // Warm sunlit plaster wall
        const wallGrad = ctx.createLinearGradient(0, 0, viewW, viewH);
        wallGrad.addColorStop(0, '#eee5d5');
        wallGrad.addColorStop(0.55, '#e2d4be');
        wallGrad.addColorStop(1, '#cfc0a8');
        ctx.fillStyle = wallGrad;
        ctx.fillRect(0, 0, viewW, viewH);

        // Subtle warm plaster noise sheen
        ctx.save();
        ctx.fillStyle = 'rgba(255, 248, 232, 0.34)';
        ctx.beginPath();
        ctx.moveTo(viewW * 0.92, 0);
        ctx.lineTo(viewW, 0);
        ctx.lineTo(viewW * 0.48, viewH);
        ctx.lineTo(viewW * 0.18, viewH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Upper-left floating café wall shelf with muted mugs
        const shelfY = viewH * 0.34 + parallaxY * 0.45;
        if (shelfY < viewH + 40 && viewW > 620) {
          ctx.fillStyle = 'rgba(130, 108, 86, 0.14)';
          ctx.fillRect(0, shelfY + 12, viewW * 0.23, 8);
          ctx.fillStyle = '#ddd2c1';
          ctx.fillRect(0, shelfY, viewW * 0.23, 12);
          // Silhouetted shelf mugs
          ctx.fillStyle = 'rgba(164, 138, 114, 0.45)';
          ctx.beginPath();
          ctx.roundRect(viewW * 0.04, shelfY - 30, 26, 30, [2, 2, 7, 7]);
          ctx.fill();
          ctx.fillStyle = 'rgba(128, 92, 68, 0.48)';
          ctx.beginPath();
          ctx.roundRect(viewW * 0.12, shelfY - 38, 34, 38, [2, 2, 9, 9]);
          ctx.fill();
          ctx.fillStyle = 'rgba(220, 206, 185, 0.58)';
          ctx.beginPath();
          ctx.roundRect(viewW * 0.125, shelfY - 58, 24, 20, [2, 2, 6, 6]);
          ctx.fill();
        }

        // Right-side sunlit wooden café window frame
        if (viewW > 560) {
          const winX = viewW * 0.89;
          const winTop = -20 + parallaxY * 0.35;
          const winBottom = viewH * 0.72 + parallaxY * 0.35;
          ctx.fillStyle = '#fff9ec';
          ctx.fillRect(winX, winTop, viewW - winX + 10, winBottom - winTop);
          // Wooden mullion & sill
          ctx.fillStyle = '#8b6848';
          ctx.fillRect(winX - 10, winTop, 14, winBottom - winTop);
          ctx.fillRect(winX - 16, winBottom - 8, viewW - winX + 26, 16);
          ctx.fillRect(winX, (winTop + winBottom) * 0.48, viewW - winX + 10, 10);
        }

        // Soft potted café plant left background
        const tableY = getTableY() + cameraHeight * scale * 0.65;
        if (tableY < viewH + 220) {
          const drawPlant = (px: number, py: number, pScale: number, leafColor: string) => {
            ctx.save();
            ctx.translate(px, py);
            ctx.scale(pScale, pScale);
            // Pot
            ctx.fillStyle = '#cdc3b3';
            ctx.beginPath();
            ctx.roundRect(-28, -42, 56, 42, [4, 4, 14, 14]);
            ctx.fill();
            ctx.fillStyle = '#6e4e35';
            ctx.fillRect(-26, -38, 52, 8);
            // Lush leaves
            const angles = [-0.95, -0.45, 0, 0.5, 0.95];
            angles.forEach((a, idx) => {
              ctx.save();
              ctx.rotate(a);
              ctx.strokeStyle = '#3f5a36';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.moveTo(0, -38);
              ctx.lineTo(0, -78 - (idx % 2) * 18);
              ctx.stroke();
              ctx.fillStyle = leafColor;
              ctx.beginPath();
              ctx.ellipse(0, -86 - (idx % 2) * 18, 16, 22, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            });
            ctx.restore();
          };

          if (viewW > 640) {
            drawPlant(viewW * 0.14, tableY - 6, 1.05 * scale, '#557544');
            drawPlant(viewW * 0.77, tableY - 4, 0.78 * scale, '#658550');
          }
        }

        // Weathered Walnut Café Table (recedes naturally as camera climbs!)
        const actualTableY = getTableY() + cameraHeight * scale;
        if (actualTableY < viewH + 40) {
          const tableGrad = ctx.createLinearGradient(0, actualTableY - 12, 0, viewH + 40);
          tableGrad.addColorStop(0, '#9c7853');
          tableGrad.addColorStop(0.18, '#7c5938');
          tableGrad.addColorStop(1, '#4c3420');
          ctx.fillStyle = tableGrad;
          ctx.fillRect(0, actualTableY - 6, viewW, viewH - actualTableY + 80);

          // Subtle table surface woodgrain lines
          ctx.strokeStyle = 'rgba(52, 34, 18, 0.16)';
          ctx.lineWidth = 1.5;
          for (let i = 0; i < 6; i++) {
            const gy = actualTableY + 12 + i * 18;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(viewW, gy + (i % 2 === 0 ? 3 : -2));
            ctx.stroke();
          }

          // Resting ambient props on table (extra coaster left, saucer right)
          const leftPropX = viewW * 0.5 - 165 * scale;
          const rightPropX = viewW * 0.5 + 175 * scale;
          if (viewW > 520) {
            ctx.fillStyle = 'rgba(40, 26, 14, 0.25)';
            ctx.beginPath();
            ctx.ellipse(leftPropX, actualTableY + 10, 40 * scale, 9 * scale, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#a67d54';
            ctx.beginPath();
            ctx.roundRect(leftPropX - 38 * scale, actualTableY - 4 * scale, 76 * scale, 12 * scale, 5);
            ctx.fill();

            ctx.fillStyle = 'rgba(40, 26, 14, 0.24)';
            ctx.beginPath();
            ctx.ellipse(rightPropX, actualTableY + 10, 48 * scale, 9 * scale, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#e7dfd0';
            ctx.beginPath();
            ctx.ellipse(rightPropX, actualTableY + 2 * scale, 48 * scale, 10 * scale, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#cec3ae';
            ctx.beginPath();
            ctx.ellipse(rightPropX, actualTableY + 1 * scale, 28 * scale, 5 * scale, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // Base contact shadow under tower
          ctx.fillStyle = 'rgba(35, 22, 12, 0.34)';
          ctx.beginPath();
          ctx.ellipse(viewW * 0.5, actualTableY + 4, 62 * scale, 10 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      };

      const drawStackItem = (
        item: StackItemSpec,
        cx: number,
        yBottomPx: number,
        scale: number,
        tilt = 0
      ) => {
        const w = item.width * scale;
        const h = item.height * scale;

        ctx.save();
        ctx.translate(cx, yBottomPx);
        ctx.rotate(tilt);

        if (item.kind === 'mug') {
          // Curved ceramic C-handle
          const hx = item.handleSide * (w * 0.44);
          ctx.strokeStyle = item.colorMain;
          ctx.lineWidth = Math.max(5, 8.5 * scale);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.ellipse(hx, -h * 0.5, 13 * scale, 14 * scale, 0, item.handleSide > 0 ? -1.4 : Math.PI - 1.75, item.handleSide > 0 ? 1.4 : Math.PI + 1.75);
          ctx.stroke();

          ctx.strokeStyle = item.colorDark;
          ctx.lineWidth = Math.max(1.5, 2.2 * scale);
          ctx.stroke();

          // Slightly tapered rounded porcelain cup body
          const mugGrad = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
          mugGrad.addColorStop(0, item.colorDark);
          mugGrad.addColorStop(0.28, item.colorMain);
          mugGrad.addColorStop(0.68, item.colorLight);
          mugGrad.addColorStop(1, item.colorDark);
          ctx.fillStyle = mugGrad;
          ctx.beginPath();
          ctx.moveTo(-w * 0.48, -h);
          ctx.lineTo(w * 0.48, -h);
          ctx.bezierCurveTo(w * 0.46, -h * 0.22, w * 0.36, -2, w * 0.24, 0);
          ctx.lineTo(-w * 0.24, 0);
          ctx.bezierCurveTo(-w * 0.36, -2, -w * 0.46, -h * 0.22, -w * 0.48, -h);
          ctx.closePath();
          ctx.fill();

          // Glossy rim ellipse (cup opening)
          ctx.fillStyle = item.colorDark;
          ctx.beginPath();
          ctx.ellipse(0, -h, w * 0.48, 5.5 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = item.accentColor;
          ctx.lineWidth = 1.5 * scale;
          ctx.stroke();

          // Porcelain specular gleam
          ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
          ctx.beginPath();
          ctx.roundRect(-w * 0.28, -h * 0.85, 7 * scale, h * 0.58, 4);
          ctx.fill();
        } else if (item.kind === 'coaster') {
          // Carved wooden disk coaster
          const cGrad = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
          cGrad.addColorStop(0, item.colorDark);
          cGrad.addColorStop(0.32, item.colorLight);
          cGrad.addColorStop(0.75, item.colorMain);
          cGrad.addColorStop(1, item.colorDark);
          ctx.fillStyle = cGrad;
          ctx.beginPath();
          ctx.roundRect(-w * 0.5, -h, w, h, 5 * scale);
          ctx.fill();

          // Top recessed rim shadow
          ctx.fillStyle = item.accentColor;
          ctx.globalAlpha = 0.26;
          ctx.fillRect(-w * 0.42, -h + 2 * scale, w * 0.84, 3 * scale);
          ctx.globalAlpha = 1;

          // Warm top bevel highlight
          ctx.fillStyle = 'rgba(255, 248, 224, 0.36)';
          ctx.fillRect(-w * 0.46, -h, w * 0.92, 2.5 * scale);
        } else {
          // Hardcover café journal / book
          // Bottom cover
          ctx.fillStyle = item.accentColor;
          ctx.beginPath();
          ctx.roundRect(-w * 0.5, -4 * scale, w, 4 * scale, 2);
          ctx.fill();
          // Cream page block
          const pGrad = ctx.createLinearGradient(-w * 0.47, 0, w * 0.47, 0);
          pGrad.addColorStop(0, item.colorDark);
          pGrad.addColorStop(0.3, item.colorLight);
          pGrad.addColorStop(0.75, item.colorMain);
          pGrad.addColorStop(1, item.colorDark);
          ctx.fillStyle = pGrad;
          ctx.fillRect(-w * 0.47, -h + 4 * scale, w * 0.94, h - 8 * scale);
          // Fine page lines
          ctx.strokeStyle = 'rgba(92, 72, 52, 0.22)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-w * 0.45, -h * 0.55);
          ctx.lineTo(w * 0.45, -h * 0.55);
          ctx.moveTo(-w * 0.45, -h * 0.35);
          ctx.lineTo(w * 0.45, -h * 0.35);
          ctx.stroke();
          // Top cover overhanging lip
          ctx.fillStyle = item.accentColor;
          ctx.beginPath();
          ctx.roundRect(-w * 0.5, -h, w, 5 * scale, 2);
          ctx.fill();
          // Spine clasp band
          ctx.fillStyle = item.isGolden ? '#fbbf24' : '#d6c8b0';
          ctx.fillRect(item.handleSide * w * 0.22, -h, 8 * scale, h);
        }

        // Subtle contact AO shadow band underneath
        ctx.fillStyle = 'rgba(28, 18, 10, 0.14)';
        ctx.fillRect(-w * 0.36, -1.5 * scale, w * 0.72, 2.5 * scale);

        ctx.restore();
      };

      const drawSlidingGuideRail = (railScreenY: number, itemScreenX: number, scale: number) => {
        const halfRail = Math.min(viewW * 0.34, 240 * scale);
        const railCenter = viewW * 0.5;

        ctx.save();
        // Crisp white horizontal track line matching concept art
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = Math.max(2, 3 * scale);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(railCenter - halfRail, railScreenY);
        ctx.lineTo(railCenter + halfRail, railScreenY);
        ctx.stroke();

        // Subtle dark drop shadow beneath rail
        ctx.strokeStyle = 'rgba(65, 48, 32, 0.18)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(railCenter - halfRail, railScreenY + 2.5);
        ctx.lineTo(railCenter + halfRail, railScreenY + 2.5);
        ctx.stroke();

        // Twin directional chevrons (◀◀ / ▶▶) flanking the swaying piece!
        const gap = (activeSpec.width * 0.5 + 22) * scale;
        const drawChevron = (x: number, dir: -1 | 1) => {
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#6c5844';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(x + dir * 10 * scale, railScreenY);
          ctx.lineTo(x, railScreenY - 7 * scale);
          ctx.lineTo(x, railScreenY + 7 * scale);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        };
        drawChevron(itemScreenX - gap, -1);
        drawChevron(itemScreenX - gap - 11 * scale, -1);
        drawChevron(itemScreenX + gap, 1);
        drawChevron(itemScreenX + gap + 11 * scale, 1);
        ctx.restore();
      };

      // Main 60fps loop
      let rafId = 0;
      let lastTime = performance.now();

      const tick = (now: number) => {
        const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const currentMode = propsRef.current.mode;
        const scale = getScale();
        const tableY = getTableY();

        if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - rawDt);
        if (windLeftSec > 0) windLeftSec = Math.max(0, windLeftSec - rawDt);

        if (currentMode === 'playing' && alive && propsRef.current.raceMode === 'blitz') {
          timeLeftSec = Math.max(0, timeLeftSec - rawDt);
          if (timeLeftSec <= 0 && !propsRef.current.isMultiplayer) {
            finishRun();
          }
        }

        // Smooth camera tracking upward as tower grows
        cameraHeight += (targetCameraHeight - cameraHeight) * Math.min(1, rawDt * 4.5);

        // Harmonic gentle tower sway
        const swayFreq = windLeftSec > 0 ? 3.2 : 1.7;
        towerSwayVel += rawDt * swayFreq;
        towerSway = towerSwayVel;

        // Sliding piece oscillation (speed escalates smoothly with height + wind gusts!)
        if (activeState === 'sliding' && (currentMode === 'playing' || currentMode === 'attract')) {
          const baseFreq = Math.min(3.4, 1.45 + (stack.length - 1) * 0.055);
          const windBoost = windLeftSec > 0 ? 1.42 : 1.0;
          activePhase += rawDt * baseFreq * windBoost;
          const travel = Math.min(165, Math.max(105, viewW * 0.16 / scale));
          activeX = Math.sin(activePhase) * travel;
        }

        // Attract mode auto-drop right near center so title screen looks alive!
        if (currentMode === 'attract' && activeState === 'sliding') {
          attractTimer -= rawDt;
          if (attractTimer <= 0 && Math.abs(activeX) < 18) {
            dropPiece(true);
            attractTimer = 0.72;
          }
        }

        // Dropping piece gravity
        if (activeState === 'dropping') {
          activeDropVy += 1750 * rawDt;
          activeDropY -= activeDropVy * rawDt;
          const topSurface = getTopSurfaceHeight();
          if (activeDropY <= topSurface) {
            activeDropY = topSurface;
            resolveLanding(currentMode === 'attract');
          }
        }

        // Falling missed pieces
        for (const f of falling) {
          f.vy += 1100 * rawDt;
          f.x += f.vx * rawDt;
          f.y -= f.vy * rawDt;
          f.rot += f.vRot * rawDt;
          f.alpha = Math.max(0, f.alpha - rawDt * 1.15);
        }
        falling = falling.filter((f) => f.alpha > 0.05);

        // Sparkles & floating callouts
        for (const s of sparkles) {
          s.life += rawDt;
          s.x += s.vx * rawDt;
          s.y += s.vy * rawDt;
          s.vy += 140 * rawDt;
        }
        sparkles = sparkles.filter((s) => s.life < s.maxLife);

        for (const c of callouts) {
          c.life += rawDt;
          c.y -= 38 * rawDt;
        }
        callouts = callouts.filter((c) => c.life < c.maxLife);

        // Render scene
        ctx.save();
        ctx.scale(dpr, dpr);

        if (shakeTime > 0) {
          ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 8);
        }

        drawCafeBackground(scale);

        // Render stacked tower pieces from bottom to top
        for (const piece of stack) {
          const sway = getSwayAtHeight(piece.yBottom);
          const cx = viewW * 0.5 + (piece.xOffset + sway) * scale;
          const yb = tableY - (piece.yBottom - cameraHeight) * scale;
          if (yb > -120 && yb < viewH + 140) {
            drawStackItem(piece, cx, yb, scale, piece.tilt);
          }
        }

        // Render falling missed pieces
        for (const f of falling) {
          ctx.save();
          ctx.globalAlpha = f.alpha;
          const cx = viewW * 0.5 + f.x * scale;
          const yb = tableY - (f.y - cameraHeight) * scale;
          drawStackItem(f, cx, yb, scale, f.rot);
          ctx.restore();
        }

        // Render active sliding / dropping piece + crisp white horizontal guide track
        if (currentMode === 'playing' || currentMode === 'attract') {
          const topSurface = getTopSurfaceHeight();
          const railHeight = topSurface + getRailHeightAboveTop();
          const railY = tableY - (railHeight - cameraHeight) * scale - activeSpec.height * scale * 0.5;
          const itemScreenX = viewW * 0.5 + activeX * scale;
          const activeBottomY =
            activeState === 'sliding'
              ? tableY - (railHeight - cameraHeight) * scale
              : tableY - (activeDropY - cameraHeight) * scale;

          if (activeState === 'sliding') {
            drawSlidingGuideRail(railY, itemScreenX, scale);
          }
          drawStackItem(activeSpec, itemScreenX, activeBottomY, scale, 0);
        }

        // Wind gust streaks during multiplayer attack!
        if (windLeftSec > 0) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 252, 240, 0.58)';
          ctx.lineWidth = 2.5;
          ctx.lineCap = 'round';
          for (let i = 0; i < 6; i++) {
            const wy = viewH * (0.2 + i * 0.12);
            const wx = (((now * 0.9 + i * 240) % (viewW + 220)) - 120);
            ctx.beginPath();
            ctx.moveTo(wx, wy);
            ctx.lineTo(wx + 95, wy - 6);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Golden sparkles
        for (const s of sparkles) {
          const alpha = 1 - s.life / s.maxLife;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.size * scale * alpha, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Warm outlined callouts (`PERFECT!`, `+100`)
        for (const c of callouts) {
          const alpha = 1 - c.life / c.maxLife;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = `700 ${Math.round(22 * scale)}px "Bricolage Grotesque", sans-serif`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 4.5;
          ctx.strokeStyle = '#fff9ec';
          ctx.strokeText(c.text, c.x, c.y);
          ctx.fillStyle = c.color;
          ctx.fillText(c.text, c.x, c.y);
          ctx.restore();
        }

        ctx.restore();

        // Throttled HUD updates
        hudTimer += rawDt;
        if (hudTimer >= 0.06) {
          hudTimer = 0;
          propsRef.current.onHudUpdate({
            score,
            height: stack.length - 1,
            combo: getComboMultiplier(),
            perfectStreak,
            maxCombo,
            lives,
            maxLives: MAX_LIVES,
            timeLeftSec,
            windLeftSec,
            alive,
          });
        }

        // Throttled multiplayer telemetry
        if (propsRef.current.isMultiplayer && currentMode === 'playing') {
          telemetryTimer += rawDt;
          if (telemetryTimer >= 0.08) {
            telemetryTimer = 0;
            propsRef.current.onTelemetry({
              score,
              height: stack.length - 1,
              combo: perfectStreak,
              multiplier: getComboMultiplier(),
              misses,
              boosting: windLeftSec > 0,
              alive,
            });
          }
        }

        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);

      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resize);
        window.removeEventListener('orientationchange', resize);
        window.visualViewport?.removeEventListener('resize', resize);
        window.removeEventListener('keydown', onKeyDown);
        canvas.removeEventListener('pointerdown', onPointerDown);
      };
    }, [seed, runNonce]);

    return (
      <canvas
        ref={canvasRef}
        className="fixed inset-0 h-[100dvh] w-screen touch-none select-none cursor-pointer"
        aria-label="Stack Rush espresso tower game canvas. Tap or press Space to drop."
      />
    );
  }
);
