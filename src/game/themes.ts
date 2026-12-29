export type ThemeId = 'dusk' | 'morning' | 'rain' | 'canyon';

export interface BackgroundTheme {
  id: ThemeId;
  name: string;
  swatch: [string, string, string];
  isLight: boolean;
  skyStops: [string, string, string, string];
  sunGlow: [string, string, string];
  sunBeam: string;
  sunBeamAlpha: number;
  farBuilding: string;
  farRim: string;
  midBuildingTop: string;
  midBuildingBottom: string;
  midWindow: string;
  midRim: string;
  fogTop: string;
  fogBottom: string;
  dustRgb: string;
  speedLineRgb: string;
  pillarSide: string;
  pillarGlass: [string, string, string, string];
  pillarMullion: string;
  pillarEdge: string;
  pillarEdgeGrazed: string;
  pillarCap: string;
  pillarCapAccent: string;
  beamShadow: string;
  beamSide: string;
  beamStops: [string, string, string, string];
  beamTopEdge: string;
  beamSeam: string;
  ringOuter: string;
  ringGlow: string;
  ringInner: string;
  planeTop: string;
  planeValley: string;
  planeBottom: string;
  planeOutline: string;
  planeAccent: string;
  planeFocusAccent: string;
  trailRgb: string;
  trailFocusRgb: string;
  calloutDefault: string;
  sparkDefault: string;
  rainEnabled: boolean;
  rainColor: string;
  hudTextClass: string;
  hudMutedClass: string;
}

export const BACKGROUND_THEMES: BackgroundTheme[] = [
  {
    id: 'dusk',
    name: 'Dusk',
    swatch: ['#142134', '#374d68', '#c98845'],
    isLight: false,
    skyStops: ['#142134', '#253953', '#464d60', '#795b49'],
    sunGlow: ['rgba(245, 158, 11, 0.24)', 'rgba(217, 119, 6, 0.08)', 'rgba(15, 23, 42, 0)'],
    sunBeam: '#FDE68A',
    sunBeamAlpha: 0.06,
    farBuilding: 'rgba(24, 37, 56, 0.56)',
    farRim: 'rgba(245, 189, 120, 0.06)',
    midBuildingTop: 'rgba(34, 49, 71, 0.72)',
    midBuildingBottom: 'rgba(17, 26, 40, 0.86)',
    midWindow: 'rgba(255, 224, 178, 0.08)',
    midRim: 'rgba(251, 191, 36, 0.1)',
    fogTop: 'rgba(15, 23, 42, 0)',
    fogBottom: 'rgba(15, 23, 42, 0.42)',
    dustRgb: '253, 230, 138',
    speedLineRgb: '253, 230, 138',
    pillarSide: 'rgba(12, 22, 36, 0.62)',
    pillarGlass: [
      'rgba(148, 179, 206, 0.26)',
      'rgba(206, 226, 240, 0.42)',
      'rgba(84, 114, 145, 0.34)',
      'rgba(46, 68, 94, 0.56)',
    ],
    pillarMullion: 'rgba(226, 232, 240, 0.16)',
    pillarEdge: 'rgba(248, 212, 162, 0.65)',
    pillarEdgeGrazed: 'rgba(251, 191, 36, 0.92)',
    pillarCap: '#1E293B',
    pillarCapAccent: 'rgba(251, 191, 36, 0.85)',
    beamShadow: 'rgba(7, 11, 20, 0.34)',
    beamSide: '#3B302A',
    beamStops: ['#A8896E', '#7D6756', '#514239', '#342A24'],
    beamTopEdge: 'rgba(253, 224, 171, 0.72)',
    beamSeam: 'rgba(28, 22, 18, 0.25)',
    ringOuter: '#FBBF24',
    ringGlow: '#F59E0B',
    ringInner: 'rgba(255, 251, 235, 0.8)',
    planeTop: '#F7F4EE',
    planeValley: '#93A2B6',
    planeBottom: '#CFD7E2',
    planeOutline: 'rgba(245, 158, 11, 0.72)',
    planeAccent: '#F59E0B',
    planeFocusAccent: '#38BDF8',
    trailRgb: '251, 191, 36',
    trailFocusRgb: '125, 211, 252',
    calloutDefault: '#FBBF24',
    sparkDefault: '#FBBF24',
    rainEnabled: false,
    rainColor: 'rgba(186, 230, 253, 0)',
    hudTextClass: 'text-white',
    hudMutedClass: 'text-slate-200/85',
  },
  {
    id: 'morning',
    name: 'Morning',
    swatch: ['#7aa0c0', '#cadbe6', '#f2e4cc'],
    isLight: true,
    skyStops: ['#8fb1cc', '#b8cddc', '#d9e3ea', '#f0e2cc'],
    sunGlow: ['rgba(255, 244, 214, 0.62)', 'rgba(251, 191, 36, 0.14)', 'rgba(219, 234, 254, 0)'],
    sunBeam: '#FFFBEB',
    sunBeamAlpha: 0.16,
    farBuilding: 'rgba(100, 126, 150, 0.32)',
    farRim: 'rgba(255, 255, 255, 0.28)',
    midBuildingTop: 'rgba(84, 112, 138, 0.56)',
    midBuildingBottom: 'rgba(54, 76, 98, 0.68)',
    midWindow: 'rgba(255, 250, 235, 0.18)',
    midRim: 'rgba(255, 251, 235, 0.35)',
    fogTop: 'rgba(235, 240, 244, 0)',
    fogBottom: 'rgba(235, 240, 244, 0.52)',
    dustRgb: '255, 250, 235',
    speedLineRgb: '30, 58, 86',
    pillarSide: 'rgba(30, 48, 66, 0.55)',
    pillarGlass: [
      'rgba(46, 78, 108, 0.56)',
      'rgba(78, 116, 148, 0.62)',
      'rgba(44, 72, 98, 0.68)',
      'rgba(28, 49, 70, 0.78)',
    ],
    pillarMullion: 'rgba(226, 238, 247, 0.24)',
    pillarEdge: 'rgba(255, 247, 224, 0.85)',
    pillarEdgeGrazed: 'rgba(217, 119, 6, 0.95)',
    pillarCap: '#1E3144',
    pillarCapAccent: 'rgba(217, 119, 6, 0.92)',
    beamShadow: 'rgba(30, 41, 59, 0.24)',
    beamSide: '#42362E',
    beamStops: ['#9C7B5E', '#785D47', '#544133', '#382B22'],
    beamTopEdge: 'rgba(255, 246, 220, 0.85)',
    beamSeam: 'rgba(30, 24, 18, 0.25)',
    ringOuter: '#D97706',
    ringGlow: '#F59E0B',
    ringInner: 'rgba(255, 251, 235, 0.92)',
    planeTop: '#FFFFFF',
    planeValley: '#64788F',
    planeBottom: '#BCC8D6',
    planeOutline: 'rgba(30, 58, 86, 0.5)',
    planeAccent: '#D97706',
    planeFocusAccent: '#0284C7',
    trailRgb: '217, 119, 6',
    trailFocusRgb: '2, 132, 199',
    calloutDefault: '#B45309',
    sparkDefault: '#D97706',
    rainEnabled: false,
    rainColor: 'rgba(186, 230, 253, 0)',
    hudTextClass: 'text-slate-900',
    hudMutedClass: 'text-slate-700',
  },
  {
    id: 'rain',
    name: 'Midnight Rain',
    swatch: ['#090e1a', '#17253b', '#38bdf8'],
    isLight: false,
    skyStops: ['#080d18', '#101b2d', '#182840', '#20324c'],
    sunGlow: ['rgba(56, 189, 248, 0.16)', 'rgba(14, 116, 144, 0.06)', 'rgba(8, 13, 24, 0)'],
    sunBeam: '#BAE6FD',
    sunBeamAlpha: 0.04,
    farBuilding: 'rgba(9, 15, 27, 0.7)',
    farRim: 'rgba(125, 211, 252, 0.08)',
    midBuildingTop: 'rgba(18, 29, 46, 0.84)',
    midBuildingBottom: 'rgba(8, 13, 24, 0.94)',
    midWindow: 'rgba(186, 230, 253, 0.11)',
    midRim: 'rgba(56, 189, 248, 0.16)',
    fogTop: 'rgba(8, 13, 24, 0)',
    fogBottom: 'rgba(8, 13, 24, 0.56)',
    dustRgb: '186, 230, 253',
    speedLineRgb: '186, 230, 253',
    pillarSide: 'rgba(4, 9, 18, 0.78)',
    pillarGlass: [
      'rgba(100, 140, 175, 0.24)',
      'rgba(154, 194, 224, 0.36)',
      'rgba(48, 76, 108, 0.36)',
      'rgba(22, 39, 61, 0.62)',
    ],
    pillarMullion: 'rgba(186, 230, 253, 0.16)',
    pillarEdge: 'rgba(125, 211, 252, 0.68)',
    pillarEdgeGrazed: 'rgba(56, 189, 248, 0.98)',
    pillarCap: '#0F172A',
    pillarCapAccent: 'rgba(56, 189, 248, 0.86)',
    beamShadow: 'rgba(2, 6, 16, 0.48)',
    beamSide: '#1C2634',
    beamStops: ['#55657A', '#3B485A', '#26303E', '#161D28'],
    beamTopEdge: 'rgba(186, 230, 253, 0.62)',
    beamSeam: 'rgba(8, 13, 24, 0.4)',
    ringOuter: '#38BDF8',
    ringGlow: '#0EA5E9',
    ringInner: 'rgba(224, 242, 254, 0.88)',
    planeTop: '#F1F5F9',
    planeValley: '#64748B',
    planeBottom: '#CBD5E1',
    planeOutline: 'rgba(56, 189, 248, 0.75)',
    planeAccent: '#38BDF8',
    planeFocusAccent: '#FBBF24',
    trailRgb: '56, 189, 248',
    trailFocusRgb: '251, 191, 36',
    calloutDefault: '#7DD3FC',
    sparkDefault: '#7DD3FC',
    rainEnabled: true,
    rainColor: 'rgba(186, 230, 253, 0.22)',
    hudTextClass: 'text-white',
    hudMutedClass: 'text-slate-200/85',
  },
  {
    id: 'canyon',
    name: 'Golden Canyon',
    swatch: ['#2d1f30', '#964b46', '#e6a460'],
    isLight: false,
    skyStops: ['#241b2c', '#543342', '#9b5548', '#d48d59'],
    sunGlow: ['rgba(253, 186, 116, 0.34)', 'rgba(234, 88, 12, 0.12)', 'rgba(36, 27, 44, 0)'],
    sunBeam: '#FED7AA',
    sunBeamAlpha: 0.08,
    farBuilding: 'rgba(56, 30, 42, 0.54)',
    farRim: 'rgba(253, 186, 116, 0.12)',
    midBuildingTop: 'rgba(68, 39, 46, 0.72)',
    midBuildingBottom: 'rgba(32, 20, 28, 0.88)',
    midWindow: 'rgba(254, 215, 170, 0.1)',
    midRim: 'rgba(251, 146, 60, 0.18)',
    fogTop: 'rgba(42, 23, 30, 0)',
    fogBottom: 'rgba(42, 23, 30, 0.44)',
    dustRgb: '254, 215, 170',
    speedLineRgb: '254, 215, 170',
    pillarSide: 'rgba(28, 16, 22, 0.66)',
    pillarGlass: [
      'rgba(218, 160, 128, 0.28)',
      'rgba(244, 198, 162, 0.42)',
      'rgba(132, 80, 68, 0.38)',
      'rgba(66, 40, 42, 0.62)',
    ],
    pillarMullion: 'rgba(254, 215, 170, 0.18)',
    pillarEdge: 'rgba(254, 215, 170, 0.74)',
    pillarEdgeGrazed: 'rgba(251, 191, 36, 0.96)',
    pillarCap: '#2A1B20',
    pillarCapAccent: 'rgba(251, 146, 60, 0.9)',
    beamShadow: 'rgba(20, 10, 14, 0.38)',
    beamSide: '#2E1E1D',
    beamStops: ['#8F5D4B', '#6A4438', '#4A2F28', '#2E1D1B'],
    beamTopEdge: 'rgba(254, 215, 170, 0.76)',
    beamSeam: 'rgba(24, 12, 12, 0.3)',
    ringOuter: '#FDBA74',
    ringGlow: '#F97316',
    ringInner: 'rgba(255, 247, 237, 0.88)',
    planeTop: '#FFF7ED',
    planeValley: '#9F7E7B',
    planeBottom: '#E7CFC2',
    planeOutline: 'rgba(251, 146, 60, 0.78)',
    planeAccent: '#FB923C',
    planeFocusAccent: '#38BDF8',
    trailRgb: '251, 146, 60',
    trailFocusRgb: '125, 211, 252',
    calloutDefault: '#FDBA74',
    sparkDefault: '#FDBA74',
    rainEnabled: false,
    rainColor: 'rgba(254, 215, 170, 0)',
    hudTextClass: 'text-white',
    hudMutedClass: 'text-amber-100/85',
  },
];

export const THEME_BY_ID: Record<ThemeId, BackgroundTheme> = BACKGROUND_THEMES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ThemeId, BackgroundTheme>
);

export const THEME_STORAGE_KEY = 'deadline-drift-theme';
