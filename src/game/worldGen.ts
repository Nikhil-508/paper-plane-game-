export const VIRTUAL_HEIGHT = 720;
export const PLANE_SCREEN_X_RATIO = 0.27;
export const PLANE_HITBOX_RADIUS = 10;
export const GRAZE_RADIUS = 40;

export interface PillarObstacle {
  id: number;
  kind: 'pillar';
  x: number;
  width: number;
  gapCenterY: number;
  gapHeight: number;
  depthOffset: number;
  hasWindowBands: boolean;
  grazed: boolean;
  passed: boolean;
}

export interface BeamObstacle {
  id: number;
  kind: 'beam';
  x: number;
  width: number;
  y: number;
  height: number;
  grazed: boolean;
  passed: boolean;
}

export type Obstacle = PillarObstacle | BeamObstacle;

export interface DraftRing {
  id: number;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
}

export interface GeneratedWorld {
  seed: number;
  obstacles: Obstacle[];
  rings: DraftRing[];
  generatedUpToX: number;
  nextId: number;
  rngState: number;
  prevGapY: number;
}

function nextRandom(state: { value: number }): number {
  let t = (state.value += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function createWorld(seed: number): GeneratedWorld {
  const world: GeneratedWorld = {
    seed,
    obstacles: [],
    rings: [],
    generatedUpToX: 620,
    nextId: 1,
    rngState: seed | 0,
    prevGapY: VIRTUAL_HEIGHT * 0.5,
  };
  extendWorld(world, 3400);
  return world;
}

export function getFlightSpeed(distanceX: number): number {
  const meters = Math.max(0, distanceX / 12);
  const ramp = Math.min(1, meters / 1400);
  // Smooth curve: brisk start, intense late-game flow
  return 315 + ramp * 340 + Math.sin(ramp * Math.PI * 0.5) * 35;
}

export function extendWorld(world: GeneratedWorld, targetX: number): void {
  const rng = { value: world.rngState };

  while (world.generatedUpToX < targetX) {
    const progress = Math.min(1, world.generatedUpToX / 22000);
    const spacing = Math.max(335, 455 - progress * 95) + (nextRandom(rng) - 0.5) * 48;
    const x = world.generatedUpToX + spacing;
    const roll = nextRandom(rng);

    const isEarly = world.nextId <= 3;

    if (!isEarly && roll > 0.72) {
      // Horizontal warm-concrete cantilever beam floating in midair
      const width = 200 + nextRandom(rng) * 140;
      const height = 44 + nextRandom(rng) * 18;
      const marginTop = 148;
      const marginBottom = 152;
      const rawY = marginTop + nextRandom(rng) * (VIRTUAL_HEIGHT - marginTop - marginBottom);

      world.obstacles.push({
        id: world.nextId++,
        kind: 'beam',
        x,
        width,
        y: rawY,
        height,
        grazed: false,
        passed: false,
      });

      // Place a tempting draft ring hugging above or below the beam
      if (nextRandom(rng) > 0.28) {
        const above = rawY > VIRTUAL_HEIGHT * 0.5;
        world.rings.push({
          id: world.nextId++,
          x: x + width * 0.5,
          y: above ? Math.max(104, rawY - 82) : Math.min(VIRTUAL_HEIGHT - 104, rawY + height + 82),
          radius: 30,
          collected: false,
        });
      }

      world.prevGapY = rawY > VIRTUAL_HEIGHT * 0.5 ? rawY - 120 : rawY + height + 120;
      world.generatedUpToX = x + width * 0.65;
    } else {
      // Frosted-glass architectural pillar with clean passable gap
      const baseGap = isEarly ? 236 : 210 - progress * 52;
      const gapHeight = Math.max(146, baseGap + (nextRandom(rng) - 0.5) * 20);
      const halfGap = gapHeight * 0.5;
      const minCenter = halfGap + 78;
      const maxCenter = VIRTUAL_HEIGHT - halfGap - 78;

      const maxDelta = isEarly ? 120 : 195;
      const shift = (nextRandom(rng) * 2 - 1) * maxDelta;
      let gapCenterY = world.prevGapY + shift;
      if (gapCenterY < minCenter) gapCenterY = minCenter + nextRandom(rng) * 45;
      if (gapCenterY > maxCenter) gapCenterY = maxCenter - nextRandom(rng) * 45;

      const width = 58 + nextRandom(rng) * 26;

      world.obstacles.push({
        id: world.nextId++,
        kind: 'pillar',
        x,
        width,
        gapCenterY,
        gapHeight,
        depthOffset: 14 + nextRandom(rng) * 14,
        hasWindowBands: nextRandom(rng) > 0.35,
        grazed: false,
        passed: false,
      });

      if (nextRandom(rng) > 0.42) {
        const bias = (nextRandom(rng) - 0.5) * (gapHeight * 0.38);
        world.rings.push({
          id: world.nextId++,
          x: x + width * 0.5,
          y: gapCenterY + bias,
          radius: 28,
          collected: false,
        });
      }

      world.prevGapY = gapCenterY;
      world.generatedUpToX = x;
    }
  }

  world.rngState = rng.value;
}
