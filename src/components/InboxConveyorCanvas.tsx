import { useEffect, useImperativeHandle, useRef, forwardRef } from 'react';
import {
  createCcBombItem,
  createSeededConveyorItem,
  type ConveyorItemSpec,
  type MailCategory,
} from '../game/inboxDeck';
import { inboxAudio } from '../game/inboxAudio';
import type { RaceMode } from '../shared/protocol';

export type InboxCanvasMode = 'attract' | 'countdown' | 'playing' | 'ended';

export interface InboxHudSnapshot {
  score: number;
  combo: number;
  streak: number;
  maxStreak: number;
  streakCharge: number; // 0–100 toward Freeze charge
  sorted: number;
  mistakes: number;
  lives: number;
  maxLives: number;
  timeLeftSec: number;
  freezeLeftSec: number;
  queueCount: number;
  alive: boolean;
}

export interface InboxCanvasHandle {
  sortActive: (category: MailCategory) => void;
  triggerFreeze: () => void;
  injectCcBomb: (fromName: string, amount: number) => void;
}

interface InboxConveyorCanvasProps {
  mode: InboxCanvasMode;
  raceMode: RaceMode;
  seed: number;
  runNonce: number;
  isMultiplayer: boolean;
  onHudUpdate: (snapshot: InboxHudSnapshot) => void;
  onRunEnd: (result: {
    score: number;
    sorted: number;
    mistakes: number;
    maxStreak: number;
    bestMultiplier: number;
  }) => void;
  onSendAttack: (amount: number) => void;
  onAttackToast: (msg: string) => void;
  onTelemetry: (payload: {
    score: number;
    sorted: number;
    combo: number;
    multiplier: number;
    mistakes: number;
    queueCount: number;
    boosting: boolean;
    alive: boolean;
  }) => void;
}

interface ActiveItem extends ConveyorItemSpec {
  /** Normalized progress along belt: 0 = left entry, 1 = right overflow end */
  progress: number;
  state: 'belt' | 'flying' | 'falling';
  flyStartX: number;
  flyStartY: number;
  flyTargetX: number;
  flyTargetY: number;
  flyCat: MailCategory | 'freeze';
  flyT: number;
  flyWrong: boolean;
  fallVy: number;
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
  rot: number;
  vRot: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const MAX_LIVES = 3;
const BLITZ_DURATION_SEC = 60;
const FREEZE_DURATION_SEC = 3.8;

const CHUTE_COLORS: Record<
  MailCategory,
  { hood: string; hoodLight: string; side: string; cavity: string; tray: string; label: string }
> = {
  urgent: {
    hood: '#df7868',
    hoodLight: '#ed9586',
    side: '#b75749',
    cavity: '#5b2620',
    tray: '#883a30',
    label: 'URGENT',
  },
  approve: {
    hood: '#3db39c',
    hoodLight: '#63cdb7',
    side: '#2a8573',
    cavity: '#174f45',
    tray: '#237062',
    label: 'APPROVE',
  },
  spam: {
    hood: '#5c6c82',
    hoodLight: '#7a8ba3',
    side: '#3e4a5c',
    cavity: '#1d242e',
    tray: '#2d3745',
    label: 'SPAM',
  },
};

function getMultiplier(streak: number): number {
  if (streak >= 25) return 6;
  if (streak >= 16) return 5;
  if (streak >= 10) return 4;
  if (streak >= 6) return 3;
  if (streak >= 3) return 2;
  return 1;
}

export const InboxConveyorCanvas = forwardRef<InboxCanvasHandle, InboxConveyorCanvasProps>(
  function InboxConveyorCanvas(
    {
      mode,
      raceMode,
      seed,
      runNonce,
      isMultiplayer,
      onHudUpdate,
      onRunEnd,
      onSendAttack,
      onAttackToast,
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
      onAttackToast,
      onTelemetry,
    });
    propsRef.current = {
      mode,
      raceMode,
      isMultiplayer,
      onHudUpdate,
      onRunEnd,
      onSendAttack,
      onAttackToast,
      onTelemetry,
    };

    const actionRef = useRef<InboxCanvasHandle>({
      sortActive: () => {},
      triggerFreeze: () => {},
      injectCcBomb: () => {},
    });

    useImperativeHandle(ref, () => ({
      sortActive: (cat) => actionRef.current.sortActive(cat),
      triggerFreeze: () => actionRef.current.triggerFreeze(),
      injectCcBomb: (fromName, amount) => actionRef.current.injectCcBomb(fromName, amount),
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
        const maxDpr = isCoarsePointer ? 1.5 : 2;
        dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        canvas.width = Math.round(viewW * dpr);
        canvas.height = Math.round(viewH * dpr);
        canvas.style.width = `${viewW}px`;
        canvas.style.height = `${viewH}px`;
      };
      resize();

      // Dynamic geometry layout for both desktop wide & mobile portrait/landscape
      const getLayout = () => {
        const isPortrait = viewH > viewW;
        const beltH = Math.max(76, Math.min(isPortrait ? 98 : 132, viewH * 0.2));
        const beltY = isPortrait ? viewH * 0.62 : viewH * 0.66;
        const beltLeft = -24;
        const beltRight = viewW - (isPortrait ? 18 : Math.min(54, viewW * 0.04));

        const chuteW = Math.max(92, Math.min(isPortrait ? 108 : 162, viewW * (isPortrait ? 0.28 : 0.145)));
        const chuteH = Math.max(82, Math.min(isPortrait ? 96 : 126, viewH * 0.19));
        const chuteGap = Math.max(12, Math.min(isPortrait ? 16 : 44, viewW * 0.032));
        const totalChuteW = chuteW * 3 + chuteGap * 2;
        const chutesStartX = (viewW - totalChuteW) * 0.5;
        const chuteMouthY = beltY - beltH * 0.5 - (isPortrait ? 20 : 28);

        const chutes: Record<MailCategory, { x: number; y: number; w: number; h: number; cx: number; cy: number }> = {
          urgent: {
            x: chutesStartX,
            y: chuteMouthY - chuteH,
            w: chuteW,
            h: chuteH,
            cx: chutesStartX + chuteW * 0.5,
            cy: chuteMouthY - chuteH * 0.35,
          },
          approve: {
            x: chutesStartX + chuteW + chuteGap,
            y: chuteMouthY - chuteH,
            w: chuteW,
            h: chuteH,
            cx: chutesStartX + chuteW + chuteGap + chuteW * 0.5,
            cy: chuteMouthY - chuteH * 0.35,
          },
          spam: {
            x: chutesStartX + (chuteW + chuteGap) * 2,
            y: chuteMouthY - chuteH,
            w: chuteW,
            h: chuteH,
            cx: chutesStartX + (chuteW + chuteGap) * 2 + chuteW * 0.5,
            cy: chuteMouthY - chuteH * 0.35,
          },
        };

        return { beltH, beltY, beltLeft, beltRight, chuteW, chuteH, chutes, isPortrait };
      };

      // Simulation state
      let items: ActiveItem[] = [];
      let particles: Particle[] = [];
      let callouts: FloatingText[] = [];
      let nextIdx = 0;
      let ccSeq = 0;
      let beltOffset = 0;
      let spawnTimer = 0.25;
      let elapsedSec = 0;

      let score = 0;
      let streak = 0;
      let maxStreak = 0;
      let streakCharge = 35; // start partially charged for quick fun!
      let sorted = 0;
      let mistakes = 0;
      let lives = MAX_LIVES;
      let timeLeftSec = BLITZ_DURATION_SEC;
      let freezeLeftSec = 0;
      let alive = true;
      let shakeTime = 0;
      let shakeIntensity = 0;
      let flashRed = 0;
      let hudEmitTimer = 0;
      let telemetryTimer = 0;
      let attractTimer = 0.45;
      let endEmitted = false;

      const chuteBounce: Record<MailCategory, number> = {
        urgent: 0,
        approve: 0,
        spam: 0,
      };

      const itemWorldPos = (progress: number, item: ActiveItem, layout: ReturnType<typeof getLayout>) => {
        const span = layout.beltRight - layout.beltLeft - 46;
        const x = layout.beltLeft + 34 + progress * span;
        const y = layout.beltY + item.offsetY * (layout.beltH * 0.5);
        return { x, y };
      };

      const spawnItem = (spec?: ConveyorItemSpec, initialProgress = 0.02) => {
        const s = spec ?? createSeededConveyorItem(seed, nextIdx++);
        items.push({
          ...s,
          progress: initialProgress,
          state: 'belt',
          flyStartX: 0,
          flyStartY: 0,
          flyTargetX: 0,
          flyTargetY: 0,
          flyCat: s.category,
          flyT: 0,
          flyWrong: false,
          fallVy: 0,
        });
      };

      // Pre-populate belt nicely so action starts immediately with visual richness
      spawnItem(undefined, 0.46);
      spawnItem(undefined, 0.24);
      spawnItem(undefined, 0.04);

      const burst = (x: number, y: number, color: string, count = 12) => {
        for (let i = 0; i < count; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 80 + Math.random() * 210;
          particles.push({
            x,
            y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 45,
            life: 0,
            maxLife: 0.34 + Math.random() * 0.26,
            size: 3 + Math.random() * 4.5,
            color,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 10,
          });
        }
      };

      const addCallout = (x: number, y: number, text: string, color: string) => {
        callouts.push({ x, y, text, color, life: 0, maxLife: 0.72 });
      };

      const finishRun = () => {
        if (endEmitted) return;
        endEmitted = true;
        alive = false;
        inboxAudio.playBuzzer();
        propsRef.current.onRunEnd({
          score,
          sorted,
          mistakes,
          maxStreak,
          bestMultiplier: getMultiplier(maxStreak),
        });
      };

      const applyPenalty = (x: number, y: number, reason: string) => {
        mistakes += 1;
        streak = 0;
        shakeTime = 0.24;
        shakeIntensity = 9;
        flashRed = 0.45;
        inboxAudio.playError();
        addCallout(x, y - 24, reason, '#dc2626');
        burst(x, y, '#ef4444', 10);

        if (propsRef.current.raceMode === 'blitz') {
          timeLeftSec = Math.max(0, timeLeftSec - 2.0);
          if (timeLeftSec <= 0 && !propsRef.current.isMultiplayer) {
            finishRun();
          }
        } else {
          lives = Math.max(0, lives - 1);
          if (lives <= 0) {
            finishRun();
          }
        }
      };

      const triggerFreeze = () => {
        const currentMode = propsRef.current.mode;
        if (currentMode !== 'playing' || !alive) return;
        if (streakCharge < 100 && freezeLeftSec <= 0) {
          // Allow direct snowflake tap fallback to use free token handler
          return;
        }
        inboxAudio.unlock();
        inboxAudio.playFreeze();
        streakCharge = 0;
        freezeLeftSec = FREEZE_DURATION_SEC;
        const layout = getLayout();
        addCallout(viewW * 0.5, layout.beltY - layout.beltH * 0.9, 'BELT FROZEN!', '#0284c7');
        burst(viewW * 0.5, layout.beltY, '#38bdf8', 22);
      };

      const activateSnowflakeItem = (item: ActiveItem, layout: ReturnType<typeof getLayout>) => {
        const pos = itemWorldPos(item.progress, item, layout);
        item.state = 'flying';
        item.flyStartX = pos.x;
        item.flyStartY = pos.y;
        item.flyTargetX = pos.x;
        item.flyTargetY = Math.max(80, pos.y - 120);
        item.flyCat = 'freeze';
        item.flyT = 0;
        freezeLeftSec = FREEZE_DURATION_SEC;
        streakCharge = Math.min(100, streakCharge + 20);
        score += 120 * getMultiplier(streak);
        inboxAudio.unlock();
        inboxAudio.playFreeze();
        addCallout(pos.x, pos.y - 26, 'FREEZE!', '#0284c7');
        burst(pos.x, pos.y, '#7dd3fc', 20);
      };

      const sortActive = (category: MailCategory, isAttract = false) => {
        if (!isAttract && (propsRef.current.mode !== 'playing' || !alive)) return;
        if (!isAttract) inboxAudio.unlock();

        const layout = getLayout();
        // Always grab the leading (rightmost) belt item
        let leading: ActiveItem | null = null;
        for (const it of items) {
          if (it.state !== 'belt') continue;
          if (!leading || it.progress > leading.progress) {
            leading = it;
          }
        }
        if (!leading) return;

        // If a snowflake is leading and player presses any chute button, trigger freeze automatically!
        if (leading.category === 'freeze') {
          activateSnowflakeItem(leading, layout);
          return;
        }

        const pos = itemWorldPos(leading.progress, leading, layout);
        const chute = layout.chutes[category];
        const correct = leading.category === category;

        chuteBounce[category] = 1;
        leading.state = 'flying';
        leading.flyStartX = pos.x;
        leading.flyStartY = pos.y;
        leading.flyTargetX = chute.cx;
        leading.flyTargetY = chute.cy;
        leading.flyCat = category;
        leading.flyT = 0;
        leading.flyWrong = !correct;

        if (isAttract) return;

        if (correct) {
          streak += 1;
          if (streak > maxStreak) maxStreak = streak;
          sorted += 1;
          const mult = getMultiplier(streak);
          const goldMult = leading.isGolden ? 3 : leading.isCcBomb ? 2 : 1;
          const freezeBonus = freezeLeftSec > 0 ? 1.5 : 1;
          const pts = Math.round(50 * mult * goldMult * freezeBonus);
          score += pts;
          streakCharge = Math.min(100, streakCharge + (leading.isGolden ? 28 : 13));

          inboxAudio.playSort(streak, leading.isGolden || leading.isCcBomb);
          const color =
            leading.isGolden
              ? '#d97706'
              : category === 'urgent'
              ? '#dc2626'
              : category === 'approve'
              ? '#059669'
              : '#475569';
          addCallout(
            chute.cx,
            chute.y + 18,
            leading.isGolden ? `3× +${pts}` : leading.isCcBomb ? `CLEARED +${pts}` : `+${pts}`,
            color
          );
          burst(pos.x, pos.y, leading.isGolden ? '#fbbf24' : CHUTE_COLORS[category].hood, leading.isGolden ? 16 : 9);

          // Competitive multiplayer sabotage: every 8-streak sends CC Bombs to the leader!
          if (propsRef.current.isMultiplayer && streak > 0 && streak % 8 === 0) {
            propsRef.current.onSendAttack(2);
            propsRef.current.onAttackToast('CC Bomb sent to leader!');
            inboxAudio.playAttackSent();
          }
        } else {
          applyPenalty(pos.x, pos.y, `WRONG! → ${CHUTE_COLORS[leading.category].label}`);
        }
      };

      const injectCcBomb = (fromName: string, amount: number) => {
        if (propsRef.current.mode !== 'playing' || !alive) return;
        inboxAudio.playAttackIncoming();
        propsRef.current.onAttackToast(`${fromName} CC'd you ${amount} spam cards!`);
        shakeTime = 0.25;
        shakeIntensity = 7;
        for (let i = 0; i < amount; i++) {
          ccSeq += 1;
          spawnItem(createCcBombItem(fromName, ccSeq), 0.03 + i * 0.1);
        }
      };

      actionRef.current = {
        sortActive: (cat) => sortActive(cat, false),
        triggerFreeze,
        injectCcBomb,
      };

      // Keyboard input
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        if (e.repeat) return;
        if (propsRef.current.mode !== 'playing' || !alive) return;

        if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'Digit1') {
          e.preventDefault();
          sortActive('urgent');
        } else if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Digit2') {
          e.preventDefault();
          sortActive('approve');
        } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'Digit3') {
          e.preventDefault();
          sortActive('spam');
        } else if (e.code === 'Space') {
          e.preventDefault();
          // Also allow Space to collect a snowflake directly on the belt!
          const layout = getLayout();
          const snow = items.find((i) => i.state === 'belt' && i.category === 'freeze');
          if (snow && streakCharge < 100) {
            activateSnowflakeItem(snow, layout);
          } else {
            triggerFreeze();
          }
        }
      };

      // Pointer tap on chutes / snowflake tokens + swipe gesture
      let pointerStart: { id: number; x: number; y: number } | null = null;
      const onPointerDown = (e: PointerEvent) => {
        if (propsRef.current.mode !== 'playing' || !alive) return;
        inboxAudio.unlock();
        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;
        const layout = getLayout();

        // Check direct click/tap on a Snowflake token first
        for (const it of items) {
          if (it.state !== 'belt' || it.category !== 'freeze') continue;
          const pos = itemWorldPos(it.progress, it, layout);
          if (Math.hypot(px - pos.x, py - pos.y) < 42) {
            activateSnowflakeItem(it, layout);
            return;
          }
        }

        // Check direct click/tap on any of the 3 molded chute hoods
        (['urgent', 'approve', 'spam'] as MailCategory[]).forEach((cat) => {
          const c = layout.chutes[cat];
          if (px >= c.x - 10 && px <= c.x + c.w + 10 && py >= c.y - 12 && py <= c.y + c.h + 24) {
            sortActive(cat);
            pointerStart = null;
          }
        });

        pointerStart = { id: e.pointerId, x: e.clientX, y: e.clientY };
      };

      const onPointerUp = (e: PointerEvent) => {
        if (!pointerStart || pointerStart.id !== e.pointerId) return;
        const dx = e.clientX - pointerStart.x;
        const dy = e.clientY - pointerStart.y;
        pointerStart = null;
        if (Math.hypot(dx, dy) < 44) return;
        if (Math.abs(dx) >= Math.abs(dy)) {
          sortActive(dx < 0 ? 'urgent' : 'spam');
        } else if (dy < -28) {
          sortActive('approve');
        }
      };

      window.addEventListener('resize', resize);
      window.addEventListener('orientationchange', resize);
      window.visualViewport?.addEventListener('resize', resize);
      window.addEventListener('keydown', onKeyDown);
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);

      // Drawing helpers
      const drawStudioBackdrop = () => {
        const bg = ctx.createLinearGradient(0, 0, viewW, viewH);
        if (freezeLeftSec > 0) {
          bg.addColorStop(0, '#c8e3f5');
          bg.addColorStop(0.55, '#e0f2fe');
          bg.addColorStop(1, '#bae6fd');
        } else {
          bg.addColorStop(0, '#c5d1df');
          bg.addColorStop(0.52, '#e2e9f0');
          bg.addColorStop(1, '#ced8e4');
        }
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, viewW, viewH);

        // Soft studio light diagonal sheen
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(viewW * 0.44, 0);
        ctx.lineTo(viewW * 0.16, viewH);
        ctx.lineTo(0, viewH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };

      const drawChuteBase = (cat: MailCategory, layout: ReturnType<typeof getLayout>) => {
        const c = layout.chutes[cat];
        const col = CHUTE_COLORS[cat];
        const bounce = chuteBounce[cat] * 6;

        // Cast studio shadow to the right-bottom
        ctx.fillStyle = 'rgba(20, 32, 48, 0.14)';
        ctx.beginPath();
        ctx.roundRect(c.x + 10, c.y + 8, c.w, c.h + 18, 12);
        ctx.fill();

        // Rear feed tunnel exiting top of screen
        const tunGrad = ctx.createLinearGradient(c.x, 0, c.x + c.w, 0);
        tunGrad.addColorStop(0, '#e2e8f0');
        tunGrad.addColorStop(0.5, '#cbd5e1');
        tunGrad.addColorStop(1, '#94a3b8');
        ctx.fillStyle = tunGrad;
        ctx.fillRect(c.x + 8, 0, c.w - 16, c.y + 12);

        // Tray bottom lip (items slide onto this before disappearing under hood)
        ctx.fillStyle = col.tray;
        ctx.beginPath();
        ctx.roundRect(c.x + 4, c.y + c.h * 0.46 + bounce * 0.4, c.w - 8, c.h * 0.62, [0, 0, 12, 12]);
        ctx.fill();

        // Dark recessed mouth cavity
        ctx.fillStyle = col.cavity;
        ctx.beginPath();
        ctx.roundRect(c.x + 8, c.y + c.h * 0.42 + bounce * 0.4, c.w - 16, c.h * 0.42, 6);
        ctx.fill();

        // Side walls
        ctx.fillStyle = col.side;
        ctx.fillRect(c.x + 2, c.y + c.h * 0.44, 7, c.h * 0.56);
        ctx.fillRect(c.x + c.w - 9, c.y + c.h * 0.44, 7, c.h * 0.56);
      };

      const drawChuteHood = (cat: MailCategory, layout: ReturnType<typeof getLayout>, isTargeted: boolean) => {
        const c = layout.chutes[cat];
        const col = CHUTE_COLORS[cat];
        const bounce = chuteBounce[cat] * 6;
        const hoodY = c.y - bounce * 0.35;
        const hoodH = c.h * 0.56;

        // Top molded hood shell
        const hoodGrad = ctx.createLinearGradient(c.x, hoodY, c.x, hoodY + hoodH);
        hoodGrad.addColorStop(0, col.hoodLight);
        hoodGrad.addColorStop(1, col.hood);
        ctx.fillStyle = hoodGrad;
        ctx.beginPath();
        ctx.roundRect(c.x, hoodY, c.w, hoodH, [12, 12, 8, 8]);
        ctx.fill();

        // Highlight rim when targeted or pressed
        ctx.strokeStyle = isTargeted ? '#ffffff' : 'rgba(255,255,255,0.45)';
        ctx.lineWidth = isTargeted ? 3 : 1.5;
        ctx.beginPath();
        ctx.roundRect(c.x + 1, hoodY + 1, c.w - 2, hoodH - 2, [11, 11, 7, 7]);
        ctx.stroke();

        // Soft glossy bevel edge
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(c.x + 12, hoodY + 3, c.w - 24, 3);

        // Embossed white vector icon
        const iconCx = c.x + c.w * 0.5;
        const iconCy = hoodY + hoodH * 0.38;
        ctx.save();
        ctx.translate(iconCx, iconCy);
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        if (cat === 'urgent') {
          // Crisp flame glyph
          ctx.beginPath();
          ctx.moveTo(0, -11);
          ctx.bezierCurveTo(8, -4, 10, 4, 0, 10);
          ctx.bezierCurveTo(-10, 4, -8, -4, -3, -8);
          ctx.bezierCurveTo(-2, -3, 1, -2, 0, -11);
          ctx.fill();
        } else if (cat === 'approve') {
          // Crisp checkmark circle
          ctx.beginPath();
          ctx.arc(0, 0, 10, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = col.hood;
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(-4.5, 0.2);
          ctx.lineTo(-1.2, 3.6);
          ctx.lineTo(5, -3.2);
          ctx.stroke();
        } else {
          // Crisp trash bin glyph
          ctx.fillRect(-7, -4, 14, 2);
          ctx.fillRect(-3.5, -7.5, 7, 2.5);
          ctx.beginPath();
          ctx.roundRect(-5.5, -1, 11, 10, [1, 1, 2.5, 2.5]);
          ctx.fill();
        }
        ctx.restore();

        // Bold hood label + compact key hint
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 ${layout.isPortrait ? 11 : 13}px "Bricolage Grotesque", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(col.label, iconCx, hoodY + hoodH - 9);
      };

      const drawConveyorBelt = (layout: ReturnType<typeof getLayout>) => {
        const { beltH, beltY, beltLeft, beltRight } = layout;
        const top = beltY - beltH * 0.5;
        const width = beltRight - beltLeft;
        const railH = 11;

        // Soft heavy shadow cast onto studio table
        ctx.fillStyle = 'rgba(18, 28, 42, 0.2)';
        ctx.beginPath();
        ctx.roundRect(beltLeft, top + 14, width + 16, beltH + 14, 12);
        ctx.fill();

        // Right-end overflow warning chute edge
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.roundRect(beltRight - 6, top - 6, 18, beltH + 12, 5);
        ctx.fill();
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(beltRight + 1, top + 6, 4, beltH - 12);

        // Dark rubber belt surface
        const beltGrad = ctx.createLinearGradient(0, top, 0, top + beltH);
        if (freezeLeftSec > 0) {
          beltGrad.addColorStop(0, '#1e3a5f');
          beltGrad.addColorStop(0.5, '#254b75');
          beltGrad.addColorStop(1, '#152b47');
        } else {
          beltGrad.addColorStop(0, '#1b2029');
          beltGrad.addColorStop(0.5, '#262d39');
          beltGrad.addColorStop(1, '#171c24');
        }
        ctx.fillStyle = beltGrad;
        ctx.fillRect(beltLeft, top, width, beltH);

        // Moving ribbed conveyor slats
        const slatGap = 42;
        const shift = ((beltOffset % slatGap) + slatGap) % slatGap;
        for (let sx = beltLeft - slatGap + shift; sx < beltRight; sx += slatGap) {
          ctx.fillStyle = freezeLeftSec > 0 ? 'rgba(186, 230, 253, 0.16)' : 'rgba(255,255,255,0.06)';
          ctx.fillRect(sx, top + 2, 3, beltH - 4);
          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.fillRect(sx + 3, top + 2, 2, beltH - 4);
        }

        // Top & bottom brushed aluminum rails
        const drawRail = (ry: number) => {
          const rGrad = ctx.createLinearGradient(0, ry, 0, ry + railH);
          rGrad.addColorStop(0, '#f8fafc');
          rGrad.addColorStop(0.45, '#cbd5e1');
          rGrad.addColorStop(1, '#7c8ba0');
          ctx.fillStyle = rGrad;
          ctx.fillRect(beltLeft, ry, width + 6, railH);
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.fillRect(beltLeft, ry + 1, width + 6, 1.5);
        };
        drawRail(top - railH);
        drawRail(top + beltH);
      };

      const drawMailItem = (
        item: ActiveItem,
        x: number,
        y: number,
        scale: number,
        isLeading: boolean
      ) => {
        ctx.save();
        ctx.translate(x, y);
        const lift = isLeading ? 1.09 : 1;
        ctx.scale(scale * lift, scale * lift);
        ctx.rotate(item.tilt + (item.state === 'flying' ? item.flyT * (item.flyCat === 'urgent' ? -0.4 : 0.4) : 0));

        // Active target soft golden/white halo bracket (NO slow shadowBlur)
        if (isLeading && item.state === 'belt') {
          ctx.strokeStyle = item.isGolden ? '#f59e0b' : item.category === 'freeze' ? '#38bdf8' : '#ffffff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.roundRect(-48, -32, 96, 64, 10);
          ctx.stroke();
        }

        if (item.kind === 'snowflake') {
          // Icy glowing crystalline Snowflake token
          ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
          ctx.beginPath();
          ctx.arc(0, 0, 30, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(0, 0, 21, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 3;
          ctx.lineCap = 'round';
          for (let i = 0; i < 6; i++) {
            ctx.save();
            ctx.rotate((i * Math.PI) / 3);
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(0, -15);
            ctx.moveTo(0, -9);
            ctx.lineTo(-4.5, -13);
            ctx.moveTo(0, -9);
            ctx.lineTo(4.5, -13);
            ctx.stroke();
            ctx.restore();
          }
          ctx.restore();
          return;
        }

        // Cast drop shadow on belt
        ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
        ctx.beginPath();
        ctx.roundRect(-39, -22, 82, 48, 6);
        ctx.fill();

        if (item.kind === 'sticky') {
          // Iconic Yellow Sticky Note (URGENT)
          ctx.fillStyle = item.isGolden ? '#fde68a' : '#f7e37b';
          ctx.beginPath();
          ctx.roundRect(-38, -28, 76, 56, 5);
          ctx.fill();
          // Folded corner highlight
          ctx.fillStyle = '#e6c84a';
          ctx.fillRect(-38, -28, 76, 9);
          ctx.strokeStyle = item.isGolden ? '#d97706' : '#ca9f22';
          ctx.lineWidth = item.isGolden ? 2.5 : 1;
          ctx.beginPath();
          ctx.roundRect(-38, -28, 76, 56, 5);
          ctx.stroke();
          // Label
          ctx.fillStyle = '#451a03';
          ctx.font = '700 11px "Bricolage Grotesque", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(item.label, 0, -2);
          ctx.fillStyle = '#78350f';
          ctx.font = '500 9.5px "DM Sans", sans-serif';
          ctx.fillText(item.sublabel, 0, 12);
          // Mini flame dot
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.arc(28, -23.5, 3, 0, Math.PI * 2);
          ctx.fill();
        } else if (item.kind === 'envelope') {
          // Iconic White Windowed Envelope (APPROVE)
          ctx.fillStyle = item.isGolden ? '#fef9c3' : '#f8fafc';
          ctx.beginPath();
          ctx.roundRect(-42, -25, 84, 50, 5);
          ctx.fill();
          // Envelope flap lines
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-40, -23);
          ctx.lineTo(0, 1);
          ctx.lineTo(40, -23);
          ctx.stroke();
          // Address window strip
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.roundRect(-34, 4, 46, 13, 2);
          ctx.fill();
          // Teal postage stamp
          ctx.fillStyle = '#2dd4bf';
          ctx.fillRect(26, -18, 10, 12);
          ctx.strokeStyle = item.isGolden ? '#d97706' : '#94a3b8';
          ctx.lineWidth = item.isGolden ? 2.5 : 1.2;
          ctx.beginPath();
          ctx.roundRect(-42, -25, 84, 50, 5);
          ctx.stroke();
          // Text
          ctx.fillStyle = '#0f172a';
          ctx.font = '700 10.5px "Bricolage Grotesque", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(item.label, -31, 14);
          ctx.fillStyle = '#475569';
          ctx.font = '500 9px "DM Sans", sans-serif';
          ctx.fillText(item.sublabel, -31, -8);
        } else {
          // Stamped Red-Seal Spam / Phishing / CC Bomb Card (SPAM)
          ctx.fillStyle = item.isCcBomb ? '#ffe4e6' : '#f1f5f9';
          ctx.beginPath();
          ctx.roundRect(-42, -25, 84, 50, 5);
          ctx.fill();
          ctx.strokeStyle = item.isCcBomb ? '#e11d48' : '#b91c1c';
          ctx.lineWidth = item.isCcBomb ? 2.5 : 1.8;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.roundRect(-42, -25, 84, 50, 5);
          ctx.stroke();
          ctx.setLineDash([]);
          // Circular red spam rubber seal
          ctx.strokeStyle = '#dc2626';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(24, -6, 11, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#dc2626';
          ctx.font = '700 7px "DM Sans", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('SPAM', 24, -3.5);
          // Text
          ctx.fillStyle = '#7f1d1d';
          ctx.font = '700 10.5px "Bricolage Grotesque", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(item.label, -35, -3);
          ctx.fillStyle = '#64748b';
          ctx.font = '500 9px "DM Sans", sans-serif';
          ctx.fillText(item.sublabel, -35, 11);
        }

        ctx.restore();
      };

      // Main 60fps animation loop
      let rafId = 0;
      let lastTime = performance.now();

      const tick = (now: number) => {
        const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const currentMode = propsRef.current.mode;
        const layout = getLayout();

        // Update timers & belt speed
        if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - rawDt);
        if (flashRed > 0) flashRed = Math.max(0, flashRed - rawDt * 1.8);
        (['urgent', 'approve', 'spam'] as MailCategory[]).forEach((c) => {
          chuteBounce[c] = Math.max(0, chuteBounce[c] - rawDt * 6);
        });

        const isFreezeActive = freezeLeftSec > 0;
        if (isFreezeActive && currentMode === 'playing') {
          freezeLeftSec = Math.max(0, freezeLeftSec - rawDt);
        }
        const timeScale = isFreezeActive ? 0.2 : 1;

        if (currentMode === 'playing' && alive) {
          elapsedSec += rawDt;
          if (propsRef.current.raceMode === 'blitz') {
            timeLeftSec = Math.max(0, timeLeftSec - rawDt);
            if (timeLeftSec <= 0 && !propsRef.current.isMultiplayer) {
              finishRun();
            }
          }
        }

        // Belt speed ramps up exhilaratingly with time!
        const baseBeltSpeed =
          currentMode === 'attract' || currentMode === 'countdown'
            ? 0.14
            : Math.min(0.32, 0.13 + elapsedSec * 0.0036);
        const effBeltSpeed = currentMode === 'ended' ? 0 : baseBeltSpeed * timeScale;
        beltOffset += effBeltSpeed * (layout.beltRight - layout.beltLeft) * rawDt;

        // Spawn cadence scales with belt speed so adrenaline builds cleanly
        const spawnInterval =
          currentMode === 'attract'
            ? 0.95
            : Math.max(0.62, 1.38 - elapsedSec * 0.015);
        if (currentMode === 'playing' || currentMode === 'attract') {
          spawnTimer -= rawDt * timeScale;
          if (spawnTimer <= 0) {
            spawnTimer = spawnInterval;
            spawnItem(undefined, -0.02);
          }
        }

        // Live autonomous attract mode sorting so title screen looks alive!
        if (currentMode === 'attract') {
          attractTimer -= rawDt;
          if (attractTimer <= 0) {
            const lead = items.find((i) => i.state === 'belt' && i.progress > 0.56);
            if (lead) {
              if (lead.category === 'freeze') {
                lead.state = 'flying';
                lead.flyStartX = itemWorldPos(lead.progress, lead, layout).x;
                lead.flyStartY = itemWorldPos(lead.progress, lead, layout).y;
                lead.flyTargetX = lead.flyStartX;
                lead.flyTargetY = lead.flyStartY - 80;
                lead.flyCat = 'freeze';
                lead.flyT = 0;
              } else {
                sortActive(lead.category, true);
              }
              attractTimer = 0.55;
            }
          }
        }

        // Update items along belt / flying into chutes
        for (const it of items) {
          if (it.state === 'belt') {
            it.progress += effBeltSpeed * rawDt;
            if (it.progress >= 1.0) {
              if (currentMode === 'attract') {
                it.state = 'falling';
              } else if (it.category === 'freeze') {
                // Snowflake sliding off quietly just disappears
                it.state = 'falling';
              } else if (currentMode === 'playing' && alive) {
                const pos = itemWorldPos(1, it, layout);
                it.state = 'falling';
                applyPenalty(pos.x - 32, pos.y, 'MISSED!');
              }
            }
          } else if (it.state === 'flying') {
            it.flyT += rawDt * 4.2;
          } else if (it.state === 'falling') {
            it.progress += 0.25 * rawDt;
            it.fallVy += 680 * rawDt;
            it.offsetY += it.fallVy * 0.01 * rawDt;
          }
        }
        items = items.filter((it) => (it.state === 'flying' ? it.flyT < 1 : it.progress < 1.35 && it.offsetY < 4));

        // Particles & floating callouts
        for (const p of particles) {
          p.life += rawDt;
          p.x += p.vx * rawDt;
          p.y += p.vy * rawDt;
          p.vy += 320 * rawDt;
          p.rot += p.vRot * rawDt;
        }
        particles = particles.filter((p) => p.life < p.maxLife);

        for (const c of callouts) {
          c.life += rawDt;
          c.y -= 48 * rawDt;
        }
        callouts = callouts.filter((c) => c.life < c.maxLife);

        // Render frame
        ctx.save();
        ctx.scale(dpr, dpr);

        if (shakeTime > 0) {
          const sx = (Math.random() - 0.5) * shakeIntensity * 2;
          const sy = (Math.random() - 0.5) * shakeIntensity * 2;
          ctx.translate(sx, sy);
        }

        drawStudioBackdrop();

        // Draw rear chute bodies & trays BEFORE flying items enter under hoods
        (['urgent', 'approve', 'spam'] as MailCategory[]).forEach((cat) => drawChuteBase(cat, layout));

        drawConveyorBelt(layout);

        // Find rightmost leading item for crisp highlight
        let leadingItem: ActiveItem | null = null;
        for (const it of items) {
          if (it.state === 'belt' && (!leadingItem || it.progress > leadingItem.progress)) {
            leadingItem = it;
          }
        }

        const itemScale = layout.isPortrait ? 0.88 : Math.min(1.22, Math.max(0.95, viewW / 1220));

        // Draw items currently on the belt
        for (const it of items) {
          if (it.state === 'belt' || it.state === 'falling') {
            const pos = itemWorldPos(it.progress, it, layout);
            drawMailItem(it, pos.x, pos.y, itemScale, it === leadingItem && currentMode === 'playing');
          }
        }

        // Draw items flying into chutes (clipped smoothly so they slide underneath the hoods!)
        for (const it of items) {
          if (it.state === 'flying') {
            const t = it.flyT;
            const ease = 1 - Math.pow(1 - t, 3);
            const x = it.flyStartX + (it.flyTargetX - it.flyStartX) * ease;
            const y = it.flyStartY + (it.flyTargetY - it.flyStartY) * ease - Math.sin(t * Math.PI) * 32;
            ctx.save();
            ctx.globalAlpha = Math.max(0, 1 - Math.pow(t, 2.2));
            drawMailItem(it, x, y, itemScale * (1 - t * 0.34), false);
            ctx.restore();
          }
        }

        // Draw sculpted molded chute hoods OVER flying items so they look like real tunnels!
        (['urgent', 'approve', 'spam'] as MailCategory[]).forEach((cat) =>
          drawChuteHood(cat, layout, chuteBounce[cat] > 0.25)
        );

        // Particles
        for (const p of particles) {
          const alpha = 1 - p.life / p.maxLife;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size * 0.6, -p.size * 0.6, p.size * 1.2, p.size * 1.2);
          ctx.restore();
        }

        // Floating score pops
        for (const c of callouts) {
          const alpha = 1 - c.life / c.maxLife;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = `700 ${layout.isPortrait ? 15 : 18}px "Bricolage Grotesque", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.fillText(c.text, c.x + 1, c.y + 1);
          ctx.fillStyle = c.color;
          ctx.fillText(c.text, c.x, c.y);
          ctx.restore();
        }

        // Error vignette flash
        if (flashRed > 0) {
          ctx.fillStyle = `rgba(239, 68, 68, ${flashRed * 0.25})`;
          ctx.fillRect(0, 0, viewW, viewH);
        }

        // Freeze icy border sheen
        if (freezeLeftSec > 0) {
          const vig = ctx.createRadialGradient(
            viewW * 0.5,
            viewH * 0.5,
            Math.min(viewW, viewH) * 0.28,
            viewW * 0.5,
            viewH * 0.5,
            Math.max(viewW, viewH) * 0.72
          );
          vig.addColorStop(0, 'rgba(56, 189, 248, 0)');
          vig.addColorStop(1, 'rgba(14, 165, 233, 0.26)');
          ctx.fillStyle = vig;
          ctx.fillRect(0, 0, viewW, viewH);
        }

        ctx.restore();

        // Throttled HUD update (~18fps)
        hudEmitTimer += rawDt;
        if (hudEmitTimer >= 0.055) {
          hudEmitTimer = 0;
          const beltCount = items.filter((i) => i.state === 'belt').length;
          propsRef.current.onHudUpdate({
            score,
            combo: getMultiplier(streak),
            streak,
            maxStreak,
            streakCharge,
            sorted,
            mistakes,
            lives,
            maxLives: MAX_LIVES,
            timeLeftSec,
            freezeLeftSec,
            queueCount: beltCount,
            alive,
          });
        }

        // Throttled multiplayer telemetry
        if (propsRef.current.isMultiplayer && currentMode === 'playing') {
          telemetryTimer += rawDt;
          if (telemetryTimer >= 0.08) {
            telemetryTimer = 0;
            const beltCount = items.filter((i) => i.state === 'belt').length;
            propsRef.current.onTelemetry({
              score,
              sorted,
              combo: streak,
              multiplier: getMultiplier(streak),
              mistakes,
              queueCount: beltCount,
              boosting: freezeLeftSec > 0,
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
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      };
    }, [seed, runNonce]);

    return (
      <canvas
        ref={canvasRef}
        className="fixed inset-0 h-[100dvh] w-screen touch-none select-none"
        aria-label="Inbox Zero Blitz conveyor belt mailroom sorting canvas"
      />
    );
  }
);
