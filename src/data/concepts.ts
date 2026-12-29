import deadlineDriftImg from '../assets/images/deadline_drift_sample_1798519697881.jpg';
import stackRushImg from '../assets/images/stack_rush_sample_1798519699034.jpg';
import inboxZeroImg from '../assets/images/inbox_zero_sample_1798519700422.jpg';
import safeCrackerImg from '../assets/images/safe_cracker_sample_1798519700620.jpg';
import ricochetBreachImg from '../assets/images/ricochet_breach_sample_1798519700869.jpg';

export type ConceptCategory = 'all' | 'reflex' | 'precision' | 'puzzle';

export interface GameConcept {
  id: string;
  index: string;
  title: string;
  subtitle: string;
  category: Exclude<ConceptCategory, 'all'>;
  categoryLabel: string;
  roundLength: string;
  controls: string;
  summary: string;
  hook: string;
  palette: string[];
  image: string;
  featured?: boolean;
  objectPosition?: string;
}

export const GAME_CONCEPTS: GameConcept[] = [
  {
    id: 'deadline-drift',
    index: '01',
    title: 'Deadline Drift',
    subtitle: 'One-Button Timing Runner',
    category: 'reflex',
    categoryLabel: 'Reflex',
    roundLength: '45–90 sec',
    controls: 'Hold Space or Click',
    summary:
      'Glide a textured paper plane through frosted-glass towers and warm concrete beams as pace steadily climbs.',
    hook: 'Graze near pillar edges to trigger close-call sparks, stack multipliers, and earn brief slow-motion bursts.',
    palette: ['#243447', '#F59E0B', '#D6D9DF'],
    image: deadlineDriftImg,
    featured: true,
    objectPosition: 'object-center',
  },
  {
    id: 'stack-rush',
    index: '02',
    title: 'Stack Rush: Espresso Tower',
    subtitle: 'Tactile Physics Precision',
    category: 'precision',
    categoryLabel: 'Precision',
    roundLength: '60 sec',
    controls: 'Tap Space or Click to Drop',
    summary:
      'Stack ceramic espresso cups, matte notebooks, and wooden coasters into the tallest wobbling tower before the timer ends.',
    hook: 'Perfect center drops snap flush with golden chime feedback and slightly widen your landing surface.',
    palette: ['#6F4E37', '#849A74', '#EAB308'],
    image: stackRushImg,
    objectPosition: 'object-[50%_68%]',
  },
  {
    id: 'inbox-zero',
    index: '03',
    title: 'Inbox Zero Blitz',
    subtitle: 'High-Tempo Reflex Sorter',
    category: 'reflex',
    categoryLabel: 'Reflex',
    roundLength: '60–120 sec',
    controls: 'Arrow Keys or Swipe',
    summary:
      'Flick envelopes, sticky memos, and stamped cards down Urgent, Approve, and Spam conveyor chutes before belts jam.',
    hook: 'Streak combos speed up the belt and spawn freeze-time pickups to rescue chaotic late waves.',
    palette: ['#D9735E', '#2A9D8F', '#5C6F82'],
    image: inboxZeroImg,
    objectPosition: 'object-center',
  },
  {
    id: 'safe-cracker',
    index: '04',
    title: 'Safe Cracker',
    subtitle: 'High-Stakes Dial Timing',
    category: 'precision',
    categoryLabel: 'Precision',
    roundLength: '30–90 sec',
    controls: 'Click or Space on Sweet Spot',
    summary:
      'Read the brushed-steel vault dial and stop the brass needle inside the glowing emerald arc before the fuse runs out.',
    hook: 'Every cracked tumbler raises the payout and tightens the ring—bank your haul safely or risk it all on the next lock.',
    palette: ['#3A3D42', '#10B981', '#C9A25E'],
    image: safeCrackerImg,
    objectPosition: 'object-center',
  },
  {
    id: 'ricochet-breach',
    index: '05',
    title: 'Ricochet Breach',
    subtitle: 'One-Shot Angle Puzzle',
    category: 'puzzle',
    categoryLabel: 'Puzzle',
    roundLength: '20–60 sec per room',
    controls: 'Aim Mouse and Fire',
    summary:
      'Line up a single pulse inside a concrete-and-glass diorama to shatter every diamond target using steel bumpers and gravity wells.',
    hook: 'Instant zero-latency resets and clean laser previews turn every bank shot into a crisp chain reaction.',
    palette: ['#8C96A3', '#22D3EE', '#E07A5F'],
    image: ricochetBreachImg,
    objectPosition: 'object-center',
  },
];
