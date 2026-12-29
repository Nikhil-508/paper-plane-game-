export type StackItemKind = 'mug' | 'coaster' | 'book';

export interface StackItemSpec {
  id: string;
  kind: StackItemKind;
  width: number;
  height: number;
  /** Primary surface glaze / wood / cover color */
  colorMain: string;
  colorDark: string;
  colorLight: string;
  accentColor: string;
  /** -1 = handle left, 1 = handle right (used by mugs) */
  handleSide: -1 | 1;
  isGolden: boolean;
}

const MUG_PALETTES = [
  { main: '#9e5b3a', dark: '#6d3920', light: '#c4835e', accent: '#f3e7d3' }, // terracotta
  { main: '#ece2cf', dark: '#c7b9a1', light: '#faf6ee', accent: '#9e8f77' }, // warm cream
  { main: '#82916c', dark: '#596647', light: '#a8b594', accent: '#eef2e6' }, // sage green
  { main: '#d28e33', dark: '#9e6418', light: '#e8b366', accent: '#fff4de' }, // ochre mustard
  { main: '#b8765c', dark: '#844e3a', light: '#d69d85', accent: '#fbf0ea' }, // soft clay
];

const COASTER_PALETTES = [
  { main: '#b58b61', dark: '#7c5938', light: '#d4ae84', accent: '#5d4127' }, // oak
  { main: '#9e7650', dark: '#694a2d', light: '#be9770', accent: '#4d351e' }, // walnut
  { main: '#c9a478', dark: '#8f6f4a', light: '#e2c59d', accent: '#6d5336' }, // warm birch
];

const BOOK_PALETTES = [
  { main: '#f2eadb', dark: '#cfc2ad', light: '#fdfaf3', accent: '#4c3f34' }, // espresso spine
  { main: '#efe5d2', dark: '#c6b89e', light: '#fcf8ef', accent: '#495843' }, // forest spine
  { main: '#f0e6d8', dark: '#c7b7a0', light: '#fcf8f2', accent: '#7c4936' }, // rust spine
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createSeededStackItem(seed: number, index: number): StackItemSpec {
  const rng = mulberry32(seed + index * 6971 + 419);

  // Base piece is always a sturdy oak coaster on the café table
  if (index === 0) {
    const p = COASTER_PALETTES[1];
    return {
      id: `st-${seed}-0`,
      kind: 'coaster',
      width: 108,
      height: 16,
      colorMain: p.main,
      colorDark: p.dark,
      colorLight: p.light,
      accentColor: p.accent,
      handleSide: 1,
      isGolden: false,
    };
  }

  // Natural alternating rhythm matching the Espresso Tower concept art!
  const roll = rng();
  let kind: StackItemKind;
  if (index % 3 === 1) {
    kind = 'mug';
  } else if (roll < 0.42) {
    kind = 'coaster';
  } else if (roll < 0.78) {
    kind = 'book';
  } else {
    kind = 'mug';
  }

  const isGolden = index >= 6 && rng() < 0.08;

  if (kind === 'mug') {
    const p = MUG_PALETTES[Math.floor(rng() * MUG_PALETTES.length)];
    return {
      id: `st-${seed}-${index}`,
      kind: 'mug',
      width: 82 + Math.round((rng() - 0.5) * 6),
      height: 56 + Math.round((rng() - 0.5) * 4),
      colorMain: isGolden ? '#dfad42' : p.main,
      colorDark: isGolden ? '#9f7219' : p.dark,
      colorLight: isGolden ? '#f7d98b' : p.light,
      accentColor: p.accent,
      handleSide: index % 2 === 0 ? -1 : 1,
      isGolden,
    };
  }

  if (kind === 'coaster') {
    const p = COASTER_PALETTES[Math.floor(rng() * COASTER_PALETTES.length)];
    return {
      id: `st-${seed}-${index}`,
      kind: 'coaster',
      width: 106 + Math.round((rng() - 0.5) * 14),
      height: 16,
      colorMain: isGolden ? '#dfad42' : p.main,
      colorDark: isGolden ? '#9f7219' : p.dark,
      colorLight: isGolden ? '#f7d98b' : p.light,
      accentColor: p.accent,
      handleSide: 1,
      isGolden,
    };
  }

  const p = BOOK_PALETTES[Math.floor(rng() * BOOK_PALETTES.length)];
  return {
    id: `st-${seed}-${index}`,
    kind: 'book',
    width: 122 + Math.round((rng() - 0.5) * 18),
    height: 22,
    colorMain: isGolden ? '#f6dfa4' : p.main,
    colorDark: isGolden ? '#c3973e' : p.dark,
    colorLight: isGolden ? '#fff7dc' : p.light,
    accentColor: isGolden ? '#9a6b16' : p.accent,
    handleSide: rng() < 0.5 ? -1 : 1,
    isGolden,
  };
}
