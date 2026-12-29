import { useEffect, useRef } from 'react';
import {
  GRAZE_RADIUS,
  PLANE_HITBOX_RADIUS,
  PLANE_SCREEN_X_RATIO,
  VIRTUAL_HEIGHT,
  createWorld,
  extendWorld,
  getFlightSpeed,
  type GeneratedWorld,
  type Obstacle,
} from '../game/worldGen';
import { driftAudio } from '../game/audio';
import type { BackgroundTheme } from '../game/themes';
import type { PlayerSummary, RaceMode, TelemetryPayload } from '../shared/protocol';

export interface LiveHudSnapshot {
  score: number;
  distance: number;
  multiplier: number;
  focus: number; // 0..100
  grazes: number;
  crashes: number;
  speedKph: number;
  slowMoActive: boolean;
  alive: boolean;
  respawning: boolean;
  calloutText: string | null;
}

export type CanvasRunMode = 'attract' | 'solo' | 'multi-countdown' | 'multi-race' | 'multi-spectate';

interface DeadlineDriftCanvasProps {
  mode: CanvasRunMode;
  raceMode: RaceMode;
  seed: number;
  runNonce: number;
  selfId: string | null;
  theme: BackgroundTheme;
  pausedForRotate?: boolean;
  peersRef: React.MutableRefObject<Map<string, PlayerSummary>>;
  focusRequestedRef: React.MutableRefObject<boolean>;
  climbRequestedRef: React.MutableRefObject<boolean>;
  onHudUpdate: (hud: LiveHudSnapshot) => void;
  onSoloCrash: (result: {
    score: number;
    distance: number;
    grazes: number;
    bestMultiplier: number;
  }) => void;
  onTelemetry: (state: TelemetryPayload) => void;
  onMultiCrash: (payload: {
    finalScore: number;
    finalDistance: number;
    grazes: number;
    bestMultiplier: number;
    crashes: number;
  }) => void;
}

interface TrailPoint {
  x: number;
  y: number;
  alpha: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  rotation: number;
  vRot: number;
  kind: 'spark' | 'paper' | 'ring';
}

interface FloatingCallout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface BuildingDef {
  offsetX: number;
  width: number;
  height: number;
  layer: 0 | 1;
  litRows: number;
  windowSeed: number;
}

function buildSkylineLayer(count: number, layer: 0 | 1): BuildingDef[] {
  const buildings: BuildingDef[] = [];
  let cursor = 0;
  let s = layer === 0 ? 1337 : 4242;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const width = layer === 0 ? 90 + rand() * 140 : 120 + rand() * 165;
    const height = layer === 0 ? 210 + rand() * 290 : 170 + rand() * 340;
    buildings.push({
      offsetX: cursor,
      width,
      height,
      layer,
      litRows: Math.floor(4 + rand() * 8),
      windowSeed: rand(),
    });
    cursor += width + (layer === 0 ? 10 + rand() * 26 : 22 + rand() * 48);
  }
  return buildings;
}

const FAR_BUILDINGS = buildSkylineLayer(18, 0);
const MID_BUILDINGS = buildSkylineLayer(14, 1);
const FAR_LOOP_W =
  FAR_BUILDINGS[FAR_BUILDINGS.length - 1].offsetX +
  FAR_BUILDINGS[FAR_BUILDINGS.length - 1].width +
  24;
const MID_LOOP_W =
  MID_BUILDINGS[MID_BUILDINGS.length - 1].offsetX +
  MID_BUILDINGS[MID_BUILDINGS.length - 1].width +
  44;

const DUST_MOTES = Array.from({ length: 42 }, (_, i) => ({
  x: (i * 197) % 1600,
  y: (i * 83) % VIRTUAL_HEIGHT,
  r: 1 + (i % 3) * 0.7,
  speed: 18 + (i % 5) * 9,
  alpha: 0.14 + (i % 4) * 0.06,
}));

const RAIN_DROPS = Array.from({ length: 72 }, (_, i) => ({
  x: (i * 173) % 1600,
  y: (i * 97) % VIRTUAL_HEIGHT,
  len: 18 + (i % 4) * 10,
  speed: 620 + (i % 5) * 110,
  alpha: 0.22 + (i % 3) * 0.12,
}));

export function DeadlineDriftCanvas({
  mode,
  raceMode,
  seed,
  runNonce,
  selfId,
  theme,
  pausedForRotate = false,
  peersRef,
  focusRequestedRef,
  climbRequestedRef,
  onHudUpdate,
  onSoloCrash,
  onTelemetry,
  onMultiCrash,
}: DeadlineDriftCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const propsRef = useRef({
    mode,
    raceMode,
    seed,
    selfId,
    theme,
    pausedForRotate,
    onHudUpdate,
    onSoloCrash,
    onTelemetry,
    onMultiCrash,
  });

  useEffect(() => {
    propsRef.current = {
      mode,
      raceMode,
      seed,
      selfId,
      theme,
      pausedForRotate,
      onHudUpdate,
      onSoloCrash,
      onTelemetry,
      onMultiCrash,
    };
  }, [
    mode,
    raceMode,
    seed,
    selfId,
    theme,
    pausedForRotate,
    onHudUpdate,
    onSoloCrash,
    onTelemetry,
    onMultiCrash,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isCoarsePointer =
      window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    let rafId = 0;
    let lastTime = performance.now();
    let dpr = Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2);
    let viewW = window.innerWidth;
    let viewH = window.visualViewport?.height ?? window.innerHeight;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, isCoarsePointer ? 1.5 : 2);
      viewW = window.innerWidth;
      viewH = window.visualViewport?.height ?? window.innerHeight;
      canvas.width = Math.max(1, Math.floor(viewW * dpr));
      canvas.height = Math.max(1, Math.floor(viewH * dpr));
      canvas.style.width = `${viewW}px`;
      canvas.style.height = `${viewH}px`;
    };
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', resize);
    window.visualViewport?.addEventListener('resize', resize);

    // Input state — always clear stale refs on every new run
    climbRequestedRef.current = false;
    focusRequestedRef.current = false;
    let holdingClimb = false;
    let wasHolding = false;
    const activePointers = new Set<number>();
    let shiftHeld = false;
    let userHasSteeredThisRun = false;

    const resetAllInputs = () => {
      holdingClimb = false;
      shiftHeld = false;
      activePointers.clear();
      climbRequestedRef.current = false;
      focusRequestedRef.current = false;
    };

    // Flight state
    let world: GeneratedWorld = createWorld(seed);
    let planeX = 0;
    let planeY = VIRTUAL_HEIGHT * 0.5;
    let planeVy = 0;
    let planeAngle = 0;
    let score = 0;
    let multiplier = 1;
    let bestMultiplier = 1;
    let multiplierTimer = 0;
    let grazes = 0;
    let crashes = 0;
    let focus = 40; // start partially charged so player can try focus quickly after a graze
    let slowMoActive = false;
    let alive = true;
    let launchGraceTimer = 0.75;
    let respawnTimer = 0;
    let invulnTimer = 0;
    let hitstopTimer = 0;
    let shakePower = 0;
    let calloutTimer = 0;
    let calloutText: string | null = null;
    let hudEmitTimer = 0;
    let spectateTargetX = 0;

    const trail: TrailPoint[] = [];
    const peerTrails = new Map<string, TrailPoint[]>();
    const peerSmooth = new Map<string, { x: number; y: number; angle: number }>();
    const particles: Particle[] = [];
    const callouts: FloatingCallout[] = [];

    const spawnSparks = (x: number, y: number, count: number, color = '#FBBF24') => {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 85 + Math.random() * 240;
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd - 60,
          vy: Math.sin(ang) * spd,
          life: 0,
          maxLife: 0.25 + Math.random() * 0.3,
          size: 1.5 + Math.random() * 2.5,
          color,
          rotation: ang,
          vRot: 0,
          kind: 'spark',
        });
      }
    };

    const spawnPaperBurst = (x: number, y: number) => {
      for (let i = 0; i < 24; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 90 + Math.random() * 320;
        particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 50,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.6,
          size: 5 + Math.random() * 8,
          color: i % 4 === 0 ? '#F59E0B' : i % 2 === 0 ? '#F8FAFC' : '#CBD5E1',
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 14,
          kind: 'paper',
        });
      }
    };

    const addCallout = (x: number, y: number, text: string, color: string) => {
      callouts.push({ x, y, text, color, life: 0, maxLife: 0.95 });
      calloutText = text;
      calloutTimer = 1.0;
    };

    const triggerCrash = (worldX: number, worldY: number) => {
      crashes += 1;
      shakePower = 15;
      hitstopTimer = 0.085;
      spawnPaperBurst(worldX, worldY);
      driftAudio.playCrash();

      const current = propsRef.current;
      if (current.mode === 'solo') {
        alive = false;
        resetAllInputs();
        current.onSoloCrash({
          score: Math.floor(score),
          distance: Math.floor(planeX / 12),
          grazes,
          bestMultiplier,
        });
      } else if (current.mode === 'multi-race') {
        if (current.raceMode === 'blitz') {
          resetAllInputs();
          respawnTimer = 1.15;
          invulnTimer = 1.65;
          multiplier = 1;
          multiplierTimer = 0;
          addCallout(worldX, worldY - 26, 'CLIPPED · RESPAWN', '#FB7185');
          current.onMultiCrash({
            finalScore: Math.floor(score),
            finalDistance: Math.floor(planeX / 12),
            grazes,
            bestMultiplier,
            crashes,
          });
        } else {
          alive = false;
          resetAllInputs();
          current.onMultiCrash({
            finalScore: Math.floor(score),
            finalDistance: Math.floor(planeX / 12),
            grazes,
            bestMultiplier,
            crashes,
          });
        }
      }
    };

    // Keyboard & Pointer Listeners
    const isPlayableMode = () =>
      propsRef.current.mode === 'solo' || propsRef.current.mode === 'multi-race';

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        driftAudio.unlock();
        if (isPlayableMode()) {
          holdingClimb = true;
          userHasSteeredThisRun = true;
        }
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        shiftHeld = true;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        holdingClimb = false;
      }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        shiftHeld = false;
        focusRequestedRef.current = false;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!isPlayableMode()) return;
      if (e.button === 2) {
        shiftHeld = true;
        return;
      }
      driftAudio.unlock();
      activePointers.add(e.pointerId);
      holdingClimb = true;
      userHasSteeredThisRun = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button === 2) {
        shiftHeld = false;
        return;
      }
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        holdingClimb = false;
      }
    };

    const onTouchEndSafety = (e: TouchEvent) => {
      // Safety net for mobile Safari/Chrome if a pointerup event is dropped
      if (e.touches.length === 0) {
        activePointers.clear();
        holdingClimb = false;
        if (!(e.target instanceof Element) || !e.target.closest('button')) {
          climbRequestedRef.current = false;
          focusRequestedRef.current = false;
        }
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (isPlayableMode()) {
        e.preventDefault();
      }
    };

    const onWindowBlur = () => {
      resetAllInputs();
    };

    const onVisibilityChange = () => {
      resetAllInputs();
      lastTime = performance.now();
    };

    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('touchend', onTouchEndSafety, { passive: true });
    window.addEventListener('touchcancel', onTouchEndSafety, { passive: true });
    canvas.addEventListener('contextmenu', onContextMenu);

    const drawPaperPlane = (
      x: number,
      y: number,
      angle: number,
      scale: number,
      colorAccent: string,
      opacity: number,
      glowPower: number,
      isSelf: boolean
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.globalAlpha = opacity;
      ctx.scale(scale, scale);

      // Fast layered soft wing halo instead of expensive software shadowBlur
      if (glowPower > 0.08) {
        ctx.save();
        ctx.globalAlpha = opacity * (0.14 + glowPower * 0.18);
        ctx.fillStyle = colorAccent;
        ctx.beginPath();
        ctx.ellipse(2, 0, 32, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const t = propsRef.current.theme;

      // Main upper sunlit wing
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(-24, -15);
      ctx.lineTo(-14, -2);
      ctx.closePath();
      ctx.fillStyle = isSelf ? t.planeTop : colorAccent;
      ctx.fill();

      // Inner crease / valley fold
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(-14, -2);
      ctx.lineTo(-12, 8);
      ctx.closePath();
      ctx.fillStyle = isSelf ? t.planeValley : '#0F172A';
      ctx.fill();

      // Lower wing flap
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(-12, 8);
      ctx.lineTo(-24, 13);
      ctx.closePath();
      ctx.fillStyle = isSelf ? t.planeBottom : colorAccent;
      ctx.fill();

      // Subtle paper fiber highlight line
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(-24, -15);
      ctx.strokeStyle = isSelf ? colorAccent : '#FFFFFF';
      ctx.lineWidth = isSelf ? 1.8 + glowPower * 1.4 : 1.3;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(-24, 13);
      ctx.strokeStyle = isSelf ? t.planeOutline : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.restore();
    };

    const drawSkylineBackground = (camX: number, scale: number, nowMs: number) => {
      const t = propsRef.current.theme;

      // Sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, viewW * 0.85, viewH);
      skyGrad.addColorStop(0, t.skyStops[0]);
      skyGrad.addColorStop(0.45, t.skyStops[1]);
      skyGrad.addColorStop(0.78, t.skyStops[2]);
      skyGrad.addColorStop(1, t.skyStops[3]);
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Atmospheric horizon glow off right horizon
      const sunGrad = ctx.createRadialGradient(
        viewW * 0.88,
        viewH * 0.42,
        10,
        viewW * 0.88,
        viewH * 0.42,
        Math.max(viewW, viewH) * 0.68
      );
      sunGrad.addColorStop(0, t.sunGlow[0]);
      sunGrad.addColorStop(0.45, t.sunGlow[1]);
      sunGrad.addColorStop(1, t.sunGlow[2]);
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, viewW, viewH);

      // Subtle diagonal architectural light beam
      ctx.save();
      ctx.globalAlpha = t.sunBeamAlpha;
      ctx.fillStyle = t.sunBeam;
      ctx.beginPath();
      ctx.moveTo(viewW * 0.55, 0);
      ctx.lineTo(viewW * 0.76, 0);
      ctx.lineTo(viewW * 0.4, viewH);
      ctx.lineTo(viewW * 0.19, viewH);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Far parallax buildings
      const farShift = ((camX * 0.11) % FAR_LOOP_W + FAR_LOOP_W) % FAR_LOOP_W;
      for (let repeat = -1; repeat <= Math.ceil(viewW / (FAR_LOOP_W * scale)) + 1; repeat++) {
        for (const b of FAR_BUILDINGS) {
          const bx = (b.offsetX - farShift + repeat * FAR_LOOP_W) * scale;
          const bw = b.width * scale;
          if (bx + bw < -20 || bx > viewW + 20) continue;
          const bh = b.height * scale;
          const by = viewH - bh;
          ctx.fillStyle = t.farBuilding;
          ctx.fillRect(bx, by, bw, bh);
          ctx.fillStyle = t.farRim;
          ctx.fillRect(bx + bw - 2 * scale, by, 2 * scale, bh);
        }
      }

      // Midground glass skyscrapers with soft lit windows
      const midShift = ((camX * 0.24) % MID_LOOP_W + MID_LOOP_W) % MID_LOOP_W;
      for (let repeat = -1; repeat <= Math.ceil(viewW / (MID_LOOP_W * scale)) + 1; repeat++) {
        for (const b of MID_BUILDINGS) {
          const bx = (b.offsetX - midShift + repeat * MID_LOOP_W) * scale;
          const bw = b.width * scale;
          if (bx + bw < -20 || bx > viewW + 20) continue;
          const bh = b.height * scale;
          const by = viewH - bh;

          const grad = ctx.createLinearGradient(bx, by, bx + bw, viewH);
          grad.addColorStop(0, t.midBuildingTop);
          grad.addColorStop(1, t.midBuildingBottom);
          ctx.fillStyle = grad;
          ctx.fillRect(bx, by, bw, bh);

          // Window bands
          ctx.fillStyle = t.midWindow;
          const rowH = Math.max(8, 22 * scale);
          const colW = Math.max(10, 26 * scale);
          for (let ry = 1; ry < b.litRows; ry++) {
            const wy = by + ry * rowH * 1.45;
            if (wy > viewH - 12) break;
            for (let cx = 0; cx < Math.floor((bw - 12) / colW); cx++) {
              const hash = Math.sin(b.windowSeed * 91.7 + ry * 13.3 + cx * 4.9);
              if (hash > 0.35) {
                ctx.fillRect(bx + 8 * scale + cx * colW, wy, colW * 0.56, 3 * scale);
              }
            }
          }

          // Vertical steel rim highlight
          ctx.fillStyle = t.midRim;
          ctx.fillRect(bx + bw - 2 * scale, by, 2 * scale, bh);
        }
      }

      // Soft horizon fog mist
      const fogGrad = ctx.createLinearGradient(0, viewH * 0.72, 0, viewH);
      fogGrad.addColorStop(0, t.fogTop);
      fogGrad.addColorStop(1, t.fogBottom);
      ctx.fillStyle = fogGrad;
      ctx.fillRect(0, viewH * 0.72, viewW, viewH * 0.28);

      // Ambient drifting dust motes
      for (const mote of DUST_MOTES) {
        const mx = (((mote.x - camX * 0.45) % viewW) + viewW) % viewW;
        const my = mote.y * scale;
        ctx.fillStyle = `rgba(${t.dustRgb}, ${mote.alpha})`;
        ctx.beginPath();
        ctx.arc(mx, my, mote.r * scale, 0, Math.PI * 2);
        ctx.fill();
      }

      // Atmospheric slanted rain streaks (Midnight Rain theme)
      if (t.rainEnabled) {
        const sec = nowMs / 1000;
        ctx.save();
        ctx.strokeStyle = t.rainColor;
        ctx.lineWidth = Math.max(1, 1.15 * scale);
        ctx.beginPath();
        for (const drop of RAIN_DROPS) {
          const rx = (((drop.x - sec * 240 - camX * 0.55) % viewW) + viewW) % viewW;
          const ry = (((drop.y + sec * drop.speed) % viewH) + viewH) % viewH;
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx - drop.len * 0.34 * scale, ry + drop.len * scale);
        }
        ctx.stroke();
        ctx.restore();
      }
    };

    const drawObstacle = (obs: Obstacle, screenX: number, scale: number) => {
      const t = propsRef.current.theme;

      if (obs.kind === 'pillar') {
        const w = obs.width * scale;
        const depth = obs.depthOffset * scale;
        const gapTop = (obs.gapCenterY - obs.gapHeight * 0.5) * scale;
        const gapBottom = (obs.gapCenterY + obs.gapHeight * 0.5) * scale;

        const drawGlassSpan = (yTop: number, height: number, isTop: boolean) => {
          if (height <= 0) return;

          // Architectural dark glass depth return on the right side
          ctx.fillStyle = t.pillarSide;
          ctx.fillRect(screenX + w, yTop, depth, height);

          // Main frosted glass panel
          const glassGrad = ctx.createLinearGradient(screenX, yTop, screenX + w, yTop);
          glassGrad.addColorStop(0, t.pillarGlass[0]);
          glassGrad.addColorStop(0.28, t.pillarGlass[1]);
          glassGrad.addColorStop(0.65, t.pillarGlass[2]);
          glassGrad.addColorStop(1, t.pillarGlass[3]);
          ctx.fillStyle = glassGrad;
          ctx.fillRect(screenX, yTop, w, height);

          // Subtle internal mullion grid
          ctx.strokeStyle = t.pillarMullion;
          ctx.lineWidth = Math.max(1, scale * 1.1);
          const mullionStep = 44 * scale;
          for (let my = yTop + mullionStep; my < yTop + height - 6; my += mullionStep) {
            ctx.beginPath();
            ctx.moveTo(screenX + 2, my);
            ctx.lineTo(screenX + w - 2, my);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.moveTo(screenX + w * 0.5, yTop);
          ctx.lineTo(screenX + w * 0.5, yTop + height);
          ctx.stroke();

          // Warm catchlight edge on leading face
          ctx.fillStyle = obs.grazed ? t.pillarEdgeGrazed : t.pillarEdge;
          ctx.fillRect(screenX, yTop, Math.max(2, 2.5 * scale), height);

          // Architectural steel cap facing the passable gap
          const capY = isTop ? yTop + height - 7 * scale : yTop;
          ctx.fillStyle = t.pillarCap;
          ctx.fillRect(screenX - 3 * scale, capY, w + depth + 4 * scale, 7 * scale);
          ctx.fillStyle = obs.grazed ? t.pillarEdgeGrazed : t.pillarCapAccent;
          ctx.fillRect(
            screenX - 3 * scale,
            isTop ? capY + 5.5 * scale : capY,
            w + depth + 4 * scale,
            2 * scale
          );
        };

        drawGlassSpan(0, gapTop, true);
        drawGlassSpan(gapBottom, viewH - gapBottom, false);
      } else {
        // Horizontal architectural cantilever beam
        const w = obs.width * scale;
        const h = obs.height * scale;
        const y = obs.y * scale;
        const depth = 11 * scale;

        // Soft cast drop shadow
        ctx.fillStyle = t.beamShadow;
        ctx.fillRect(screenX + 12 * scale, y + 14 * scale, w, h);

        // Right-side beveled face
        ctx.fillStyle = t.beamSide;
        ctx.fillRect(screenX + w, y - depth * 0.35, depth * 0.85, h);

        // Main concrete girder face
        const beamGrad = ctx.createLinearGradient(screenX, y, screenX, y + h);
        beamGrad.addColorStop(0, t.beamStops[0]);
        beamGrad.addColorStop(0.22, t.beamStops[1]);
        beamGrad.addColorStop(0.82, t.beamStops[2]);
        beamGrad.addColorStop(1, t.beamStops[3]);
        ctx.fillStyle = beamGrad;
        ctx.fillRect(screenX, y, w, h);

        // Top lit sun edge
        ctx.fillStyle = obs.grazed ? t.pillarEdgeGrazed : t.beamTopEdge;
        ctx.fillRect(screenX, y, w, Math.max(2, 2.5 * scale));

        // Subtle vertical concrete expansion seams
        ctx.strokeStyle = t.beamSeam;
        ctx.lineWidth = Math.max(1, scale);
        for (let sx = screenX + 68 * scale; sx < screenX + w - 18 * scale; sx += 68 * scale) {
          ctx.beginPath();
          ctx.moveTo(sx, y);
          ctx.lineTo(sx, y + h);
          ctx.stroke();
        }
      }
    };

    const collidesWithObstacle = (obs: Obstacle, px: number, py: number, radius: number): boolean => {
      if (obs.kind === 'pillar') {
        const withinX = px + radius > obs.x && px - radius < obs.x + obs.width;
        if (!withinX) return false;
        const gapTop = obs.gapCenterY - obs.gapHeight * 0.5;
        const gapBottom = obs.gapCenterY + obs.gapHeight * 0.5;
        return py - radius < gapTop || py + radius > gapBottom;
      } else {
        return (
          px + radius > obs.x &&
          px - radius < obs.x + obs.width &&
          py + radius > obs.y &&
          py - radius < obs.y + obs.height
        );
      }
    };

    const isInsideGrazeBand = (obs: Obstacle, px: number, py: number): boolean => {
      if (obs.kind === 'pillar') {
        const withinX = px > obs.x - 16 && px < obs.x + obs.width + 16;
        if (!withinX) return false;
        const gapTop = obs.gapCenterY - obs.gapHeight * 0.5;
        const gapBottom = obs.gapCenterY + obs.gapHeight * 0.5;
        return py - gapTop < GRAZE_RADIUS || gapBottom - py < GRAZE_RADIUS;
      } else {
        const withinX = px > obs.x - 10 && px < obs.x + obs.width + 10;
        if (!withinX) return false;
        const distAbove = Math.abs(py - obs.y);
        const distBelow = Math.abs(py - (obs.y + obs.height));
        return distAbove < GRAZE_RADIUS + 8 || distBelow < GRAZE_RADIUS + 8;
      }
    };

    const tick = (now: number) => {
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const current = propsRef.current;
      const scale = viewH / VIRTUAL_HEIGHT;
      const planeScreenX = viewW * PLANE_SCREEN_X_RATIO;

      // Hitstop freeze or portrait-rotation pause for solo fairness
      if (current.pausedForRotate && current.mode === 'solo') {
        holdingClimb = false;
        climbRequestedRef.current = false;
        focusRequestedRef.current = false;
      } else if (hitstopTimer > 0) {
        hitstopTimer = Math.max(0, hitstopTimer - rawDt);
      } else {
        // Focus Slow-Mo
        const wantsSlow =
          (current.mode === 'solo' || current.mode === 'multi-race') &&
          alive &&
          respawnTimer <= 0 &&
          (shiftHeld || focusRequestedRef.current) &&
          focus > (slowMoActive ? 4 : 20);

        if (wantsSlow && !slowMoActive) {
          driftAudio.playFocusActivate();
        }
        slowMoActive = wantsSlow;
        if (slowMoActive) {
          focus = Math.max(0, focus - rawDt * 34);
        } else if (current.mode === 'solo' || current.mode === 'multi-race') {
          focus = Math.min(100, focus + rawDt * 4.5);
        }

        const timeScale = slowMoActive ? 0.52 : 1.0;
        const dt = rawDt * timeScale;

        if (current.mode === 'attract' || current.mode === 'multi-countdown') {
          // Live autopilot gliding smoothly through the dusk skyline
          const speed = 260;
          planeX += speed * dt;
          extendWorld(world, planeX + viewW / scale + 900);

          let targetY = VIRTUAL_HEIGHT * 0.5 + Math.sin(planeX * 0.0024) * 58;
          for (const obs of world.obstacles) {
            if (obs.x + (obs.kind === 'beam' ? obs.width : obs.width) > planeX - 20 && obs.x < planeX + 420) {
              if (obs.kind === 'pillar') {
                targetY = obs.gapCenterY;
              } else {
                targetY = obs.y > VIRTUAL_HEIGHT * 0.5 ? obs.y - 98 : obs.y + obs.height + 98;
              }
              break;
            }
          }
          planeVy += (targetY - planeY) * 7.5 * dt - planeVy * 4.2 * dt;
          planeY = Math.max(85, Math.min(VIRTUAL_HEIGHT - 85, planeY + planeVy * dt));
          planeAngle = Math.max(-0.42, Math.min(0.42, planeVy * 0.0014));
          trail.push({ x: planeX, y: planeY, alpha: 1 });
          if (trail.length > 34) trail.shift();
        } else if (current.mode === 'multi-spectate') {
          // Track furthest alive peer smoothly
          let leadPeer: PlayerSummary | null = null;
          for (const peer of peersRef.current.values()) {
            if (peer.id !== current.selfId && peer.alive) {
              if (!leadPeer || peer.x > leadPeer.x) leadPeer = peer;
            }
          }
          if (leadPeer) {
            spectateTargetX += (leadPeer.x - spectateTargetX) * Math.min(1, rawDt * 6);
            planeX = spectateTargetX;
          }
          extendWorld(world, planeX + viewW / scale + 900);
        } else {
          // Active play (Solo or Multiplayer Race)
          const flightSpeed = getFlightSpeed(planeX);

          if (alive) {
            if (respawnTimer > 0) {
              respawnTimer = Math.max(0, respawnTimer - rawDt);
              planeX += flightSpeed * 0.65 * dt;
              const recenter = (VIRTUAL_HEIGHT * 0.5 - planeY) * 6 * dt;
              planeY += recenter;
              planeVy = 0;
              planeAngle *= 0.85;
            } else {
              if (invulnTimer > 0) invulnTimer = Math.max(0, invulnTimer - rawDt);

              // Satisfying responsive climb/dive physics (keyboard, canvas tap, or dedicated touch button)
              const isClimbing = holdingClimb || climbRequestedRef.current;
              if (isClimbing) {
                userHasSteeredThisRun = true;
              }
              if (launchGraceTimer > 0) {
                launchGraceTimer = Math.max(0, launchGraceTimer - rawDt);
              }

              // Brief forgiving hover on launch until player deliberately climbs or grace expires
              if (!userHasSteeredThisRun && launchGraceTimer > 0) {
                planeVy += (VIRTUAL_HEIGHT * 0.5 - planeY) * 8 * dt - planeVy * 5 * dt;
              } else {
                const accel = isClimbing ? -1080 : 880;
                if (isClimbing && !wasHolding) {
                  driftAudio.playClimbTick();
                }
                planeVy += accel * dt;
                planeVy = Math.max(-440, Math.min(460, planeVy));
                // Slight air damping for silky control
                planeVy *= isClimbing ? 0.992 : 0.995;
              }
              wasHolding = isClimbing;

              planeX += flightSpeed * dt;
              planeY += planeVy * dt;
              planeAngle = Math.max(-0.52, Math.min(0.56, planeVy * 0.00118));

              // Distance points
              score += (flightSpeed * dt) * 0.08 * multiplier;

              if (multiplierTimer > 0) {
                multiplierTimer = Math.max(0, multiplierTimer - rawDt);
                if (multiplierTimer === 0 && multiplier > 1) {
                  multiplier = Math.max(1, multiplier - 1);
                  if (multiplier > 1) multiplierTimer = 3.2;
                }
              }

              // Trail
              trail.push({ x: planeX, y: planeY, alpha: 1 });
              if (trail.length > 38) trail.shift();

              // Boundary check
              if (invulnTimer <= 0 && (planeY < 16 || planeY > VIRTUAL_HEIGHT - 16)) {
                planeY = Math.max(16, Math.min(VIRTUAL_HEIGHT - 16, planeY));
                triggerCrash(planeX, planeY);
              }

              // Obstacles & close-call grazes
              if (alive && respawnTimer <= 0) {
                for (const obs of world.obstacles) {
                  if (obs.x + (obs.kind === 'beam' ? obs.width : obs.width) < planeX - 180) {
                    continue;
                  }
                  if (obs.x > planeX + 180) break;

                  if (invulnTimer <= 0 && collidesWithObstacle(obs, planeX, planeY, PLANE_HITBOX_RADIUS)) {
                    triggerCrash(planeX, planeY);
                    break;
                  }

                  if (!obs.grazed && isInsideGrazeBand(obs, planeX, planeY)) {
                    obs.grazed = true;
                    grazes += 1;
                    multiplier = Math.min(8, multiplier + 1);
                    bestMultiplier = Math.max(bestMultiplier, multiplier);
                    multiplierTimer = 4.6;
                    focus = Math.min(100, focus + 26);
                    score += 120 * multiplier;
                    shakePower = Math.max(shakePower, 4.5);
                    spawnSparks(planeX + 20, planeY, 16, current.theme.sparkDefault);
                    driftAudio.playGraze(multiplier);
                    addCallout(planeX, planeY - 34, `CLOSE CALL · ×${multiplier}`, current.theme.calloutDefault);
                  }

                  const exitX = obs.kind === 'beam' ? obs.x + obs.width : obs.x + obs.width;
                  if (!obs.passed && planeX > exitX) {
                    obs.passed = true;
                    score += 50 * multiplier;
                    if (!obs.grazed) {
                      driftAudio.playPass();
                    }
                  }
                }

                // Amber draft rings
                for (const ring of world.rings) {
                  if (ring.collected) continue;
                  const dx = planeX - ring.x;
                  const dy = planeY - ring.y;
                  if (dx * dx + dy * dy < (ring.radius + 20) * (ring.radius + 20)) {
                    ring.collected = true;
                    multiplier = Math.min(8, multiplier + 1);
                    bestMultiplier = Math.max(bestMultiplier, multiplier);
                    multiplierTimer = 5.0;
                    focus = Math.min(100, focus + 22);
                    score += 180 * multiplier;
                    spawnSparks(ring.x, ring.y, 18, '#FDE68A');
                    driftAudio.playRing();
                    addCallout(ring.x, ring.y - 32, `+${180 * multiplier}`, '#FDE68A');
                  }
                }
              }
            }

            if (current.mode === 'multi-race') {
              current.onTelemetry({
                x: planeX,
                y: planeY / VIRTUAL_HEIGHT,
                angle: planeAngle,
                score: Math.floor(score),
                distance: Math.floor(planeX / 12),
                multiplier,
                grazes,
                crashes,
                boosting: slowMoActive,
                alive,
              });
            }
          }

          extendWorld(world, planeX + viewW / scale + 1000);

          // Prune far-behind obstacles and rings so mobile frame times stay constant
          const pruneX = planeX - 900;
          if (world.obstacles.length > 24 && world.obstacles[0].x + 380 < pruneX) {
            let cut = 0;
            while (
              cut < world.obstacles.length &&
              world.obstacles[cut].x + (world.obstacles[cut].kind === 'beam' ? world.obstacles[cut].width : 120) < pruneX
            ) {
              cut++;
            }
            if (cut > 0) world.obstacles.splice(0, cut);
          }
          if (world.rings.length > 20 && world.rings[0].x < pruneX) {
            let cut = 0;
            while (cut < world.rings.length && world.rings[cut].x < pruneX) {
              cut++;
            }
            if (cut > 0) world.rings.splice(0, cut);
          }
        }

        // Update particles
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.life += rawDt;
          if (p.life >= p.maxLife) {
            particles.splice(i, 1);
            continue;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rotation += p.vRot * dt;
          if (p.kind === 'paper') {
            p.vy += 260 * dt;
            p.vx *= 0.985;
          }
        }

        // Update callouts
        for (let i = callouts.length - 1; i >= 0; i--) {
          const c = callouts[i];
          c.life += rawDt;
          c.y -= 32 * rawDt;
          if (c.life >= c.maxLife) {
            callouts.splice(i, 1);
          }
        }

        if (calloutTimer > 0) {
          calloutTimer = Math.max(0, calloutTimer - rawDt);
          if (calloutTimer === 0) calloutText = null;
        }
      }

      if (shakePower > 0.1) {
        shakePower *= 0.86;
      } else {
        shakePower = 0;
      }

      // --- RENDER ---
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.save();
      if (shakePower > 0) {
        const sx = (Math.random() - 0.5) * shakePower;
        const sy = (Math.random() - 0.5) * shakePower;
        ctx.translate(sx, sy);
      }

      const camX = planeX - planeScreenX / scale;
      const activeTheme = current.theme;
      drawSkylineBackground(camX, scale, now);

      // Speed lines at high velocity
      const currentSpeed = getFlightSpeed(planeX);
      if (currentSpeed > 400 && (current.mode === 'solo' || current.mode === 'multi-race')) {
        const intensity = Math.min(0.22, ((currentSpeed - 400) / 300) * 0.22);
        ctx.strokeStyle = `rgba(${activeTheme.speedLineRgb}, ${intensity})`;
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 6; i++) {
          const ly = ((i * 131 + now * 0.08) % viewH);
          const lx = viewW - (((now * 1.4 + i * 280) % (viewW + 220)));
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + 75 + intensity * 180, ly);
          ctx.stroke();
        }
      }

      // Draw Obstacles
      for (const obs of world.obstacles) {
        const sx = (obs.x - camX) * scale;
        const w = (obs.kind === 'beam' ? obs.width : obs.width + obs.depthOffset) * scale;
        if (sx + w < -60 || sx > viewW + 60) continue;
        drawObstacle(obs, sx, scale);
      }

      // Draw Draft Rings
      for (const ring of world.rings) {
        if (ring.collected) continue;
        const rx = (ring.x - camX) * scale;
        if (rx < -80 || rx > viewW + 80) continue;
        const ry = ring.y * scale;
        const rr = ring.radius * scale;
        const pulse = 1 + Math.sin(now * 0.006 + ring.id) * 0.08;

        ctx.save();
        ctx.translate(rx, ry);
        ctx.scale(0.56 * pulse, pulse);
        // Outer glow stroke (fast GPU alternative to shadowBlur)
        ctx.strokeStyle = activeTheme.ringGlow;
        ctx.globalAlpha = 0.28;
        ctx.lineWidth = Math.max(8, 12 * scale);
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.strokeStyle = activeTheme.ringOuter;
        ctx.lineWidth = Math.max(2.5, 4 * scale);
        ctx.beginPath();
        ctx.arc(0, 0, rr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = activeTheme.ringInner;
        ctx.lineWidth = Math.max(1.2, 1.5 * scale);
        ctx.beginPath();
        ctx.arc(0, 0, rr * 0.72, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Multiplayer Ghost Peers
      if (current.mode === 'multi-race' || current.mode === 'multi-countdown' || current.mode === 'multi-spectate') {
        for (const peer of peersRef.current.values()) {
          if (peer.id === current.selfId || !peer.alive) continue;

          const prev = peerSmooth.get(peer.id) ?? { x: peer.x, y: peer.y * VIRTUAL_HEIGHT, angle: peer.angle };
          const smoothX = prev.x + (peer.x - prev.x) * Math.min(1, rawDt * 12);
          const smoothY = prev.y + (peer.y * VIRTUAL_HEIGHT - prev.y) * Math.min(1, rawDt * 12);
          const smoothAngle = prev.angle + (peer.angle - prev.angle) * Math.min(1, rawDt * 12);
          peerSmooth.set(peer.id, { x: smoothX, y: smoothY, angle: smoothAngle });

          const pTrail = peerTrails.get(peer.id) ?? [];
          pTrail.push({ x: smoothX, y: smoothY, alpha: 1 });
          if (pTrail.length > 22) pTrail.shift();
          peerTrails.set(peer.id, pTrail);

          const gx = (smoothX - camX) * scale;
          const gy = smoothY * scale;

          // Ghost slipstream
          if (pTrail.length > 2) {
            ctx.save();
            ctx.beginPath();
            pTrail.forEach((pt, idx) => {
              const tx = (pt.x - camX) * scale;
              const ty = pt.y * scale;
              if (idx === 0) ctx.moveTo(tx, ty);
              else ctx.lineTo(tx, ty);
            });
            ctx.strokeStyle = peer.color;
            ctx.globalAlpha = 0.28;
            ctx.lineWidth = Math.max(2, 3 * scale);
            ctx.setLineDash([6 * scale, 5 * scale]);
            ctx.stroke();
            ctx.restore();
          }

          if (gx > -40 && gx < viewW + 40) {
            drawPaperPlane(gx, gy, smoothAngle, scale * 0.94, peer.color, 0.72, 0.4, false);

            // Clean name label above ghost plane
            ctx.save();
            ctx.font = `600 ${Math.max(11, 12 * scale)}px "DM Sans", sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(10, 14, 22, 0.7)';
            const labelW = ctx.measureText(peer.name).width + 12;
            ctx.fillRect(gx - labelW / 2, gy - 32 * scale, labelW, 18 * scale);
            ctx.fillStyle = peer.color;
            ctx.fillText(peer.name, gx, gy - 19 * scale);
            ctx.restore();
          } else {
            // Off-screen peer directional badge
            const onRight = gx >= viewW + 40;
            const deltaM = Math.round((peer.x - planeX) / 12);
            const badgeX = onRight ? viewW - 56 : 56;
            const badgeY = Math.max(92, Math.min(viewH - 60, gy));
            ctx.save();
            ctx.fillStyle = 'rgba(10, 14, 22, 0.78)';
            ctx.strokeStyle = peer.color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(badgeX - 42, badgeY - 13, 84, 26, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = peer.color;
            ctx.font = '600 11px "DM Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(
              onRight ? `${peer.name.slice(0, 6)} +${deltaM}m ›` : `‹ ${peer.name.slice(0, 6)} ${deltaM}m`,
              badgeX,
              badgeY + 4
            );
            ctx.restore();
          }
        }
      }

      // Draw Player Slipstream Ribbon & Plane
      if (alive && current.mode !== 'multi-spectate') {
        if (trail.length > 2) {
          for (let i = 1; i < trail.length; i++) {
            const p0 = trail[i - 1];
            const p1 = trail[i];
            const t = i / trail.length;
            const x0 = (p0.x - camX) * scale;
            const y0 = p0.y * scale;
            const x1 = (p1.x - camX) * scale;
            const y1 = p1.y * scale;

            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo(x1, y1);
            ctx.strokeStyle = slowMoActive
              ? `rgba(${activeTheme.trailFocusRgb}, ${t * 0.65})`
              : `rgba(${activeTheme.trailRgb}, ${t * (0.42 + Math.min(0.45, multiplier * 0.05))})`;
            ctx.lineWidth = Math.max(1.5, (2 + t * 8) * scale);
            ctx.lineCap = 'round';
            ctx.stroke();
          }
        }

        const blinkHide = invulnTimer > 0 && Math.floor(now / 85) % 2 === 0;
        if (!blinkHide) {
          const glow = Math.min(1, (multiplier - 1) / 5 + (slowMoActive ? 0.55 : 0));
          drawPaperPlane(
            (planeX - camX) * scale,
            planeY * scale,
            planeAngle,
            scale * 1.05,
            slowMoActive ? activeTheme.planeFocusAccent : activeTheme.planeAccent,
            1,
            glow,
            true
          );
        }
      }

      // Draw Particles
      for (const p of particles) {
        const px = (p.x - camX) * scale;
        const py = p.y * scale;
        const alpha = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.translate(px, py);
        ctx.rotate(p.rotation);
        if (p.kind === 'spark') {
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size * 2.2 * scale, -p.size * 0.45 * scale, p.size * 4.4 * scale, p.size * 0.9 * scale);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -p.size * scale);
          ctx.lineTo(p.size * 0.8 * scale, p.size * 0.7 * scale);
          ctx.lineTo(-p.size * 0.8 * scale, p.size * 0.5 * scale);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Draw Floating Callouts
      for (const c of callouts) {
        const cx = (c.x - camX) * scale;
        const cy = c.y * scale;
        const alpha = Math.max(0, 1 - c.life / c.maxLife);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `700 ${Math.max(13, 15 * scale)}px "Bricolage Grotesque", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillText(c.text, cx + 1, cy + 1.5);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, cx, cy);
        ctx.restore();
      }

      // Focus Slow-Mo subtle vignette border
      if (slowMoActive) {
        const vig = ctx.createRadialGradient(
          viewW * 0.5,
          viewH * 0.5,
          viewH * 0.3,
          viewW * 0.5,
          viewH * 0.5,
          Math.max(viewW, viewH) * 0.72
        );
        vig.addColorStop(0, 'rgba(56, 189, 248, 0)');
        vig.addColorStop(1, 'rgba(14, 165, 233, 0.22)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, viewW, viewH);
      }

      ctx.restore();

      // Throttle HUD updates to React state (~20fps)
      hudEmitTimer += rawDt;
      if (hudEmitTimer >= 0.05) {
        hudEmitTimer = 0;
        current.onHudUpdate({
          score: Math.floor(score),
          distance: Math.floor(planeX / 12),
          multiplier,
          focus: Math.round(focus),
          grazes,
          crashes,
          speedKph: Math.round(getFlightSpeed(planeX) * 0.36),
          slowMoActive,
          alive,
          respawning: respawnTimer > 0,
          calloutText,
        });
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
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('touchend', onTouchEndSafety);
      window.removeEventListener('touchcancel', onTouchEndSafety);
      canvas.removeEventListener('contextmenu', onContextMenu);
      resetAllInputs();
    };
  }, [runNonce, seed, peersRef, focusRequestedRef, climbRequestedRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 h-[100dvh] w-screen touch-none select-none"
      aria-label="Deadline Drift skyline flight game canvas"
    />
  );
}
