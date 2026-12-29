export type MailCategory = 'urgent' | 'approve' | 'spam';
export type ConveyorItemKind = 'sticky' | 'envelope' | 'spamcard' | 'snowflake';

export interface ConveyorItemSpec {
  id: string;
  category: MailCategory | 'freeze';
  kind: ConveyorItemKind;
  label: string;
  sublabel: string;
  isGolden: boolean;
  isCcBomb: boolean;
  isTrap: boolean;
  tilt: number;
  offsetY: number;
}

const URGENT_NOTES = [
  { label: 'PROD DOWN', sublabel: '502 spike' },
  { label: 'ASAP!', sublabel: 'CEO ping' },
  { label: '5 MIN', sublabel: 'Demo link' },
  { label: 'HOTFIX', sublabel: 'iOS crash' },
  { label: 'DEADLINE', sublabel: 'Legal 5pm' },
  { label: 'HOLD SEND', sublabel: 'Typo alert' },
  { label: 'PAYROLL', sublabel: 'Locks now' },
  { label: 'PAGER', sublabel: 'CPU 99%' },
  { label: 'CALL NOW', sublabel: 'Key client' },
  { label: 'ROTATE KEY', sublabel: 'Sec ops' },
];

const APPROVE_ENVELOPES = [
  { label: 'INVOICE', sublabel: 'Q4 · Paid' },
  { label: 'SIGN-OFF', sublabel: 'Vendor OK' },
  { label: 'PR #802', sublabel: 'All green' },
  { label: 'CONTRACT', sublabel: 'Verified' },
  { label: 'RECEIPT', sublabel: 'Lunch $64' },
  { label: 'BUDGET', sublabel: 'Approved' },
  { label: 'TRAVEL', sublabel: 'Flight OK' },
  { label: 'TIME OFF', sublabel: '3 days' },
  { label: 'REPORT', sublabel: 'Monthly' },
  { label: 'AUDIT', sublabel: 'SOC2 pass' },
];

const SPAM_CARDS = [
  { label: 'FREE $$$', sublabel: 'Wire scam', isTrap: false },
  { label: 'GIFT CARD', sublabel: 'Fake CEO', isTrap: true },
  { label: '100x COIN', sublabel: 'Crypto spam', isTrap: false },
  { label: 'WIN MOUSE', sublabel: 'Pay $39', isTrap: false },
  { label: 'RESET PW', sublabel: 'Phish link', isTrap: true },
  { label: 'REPLY ALL', sublabel: '142 emails', isTrap: false },
  { label: '80% OFF', sublabel: 'Expired ad', isTrap: false },
  { label: 'SEO NINJA', sublabel: 'Cold pitch', isTrap: false },
  { label: 'SIGN .ZIP', sublabel: 'Malware!', isTrap: true },
  { label: 'SPOT BONUS', sublabel: 'Spoof HR', isTrap: true },
];

const CC_BOMB_LABELS = [
  { label: 'CC BOMB', sublabel: 'FW: FW: junk' },
  { label: 'REPLY ALL', sublabel: 'Rival spam' },
  { label: 'FWD ×8', sublabel: 'Bad thread' },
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

export function createSeededConveyorItem(seed: number, index: number): ConveyorItemSpec {
  const rng = mulberry32(seed + index * 7919 + 313);
  const tilt = (rng() - 0.5) * 0.24;
  const offsetY = (rng() - 0.5) * 0.26;

  // Periodic snowflake freeze power-up on the belt (roughly every 12–16 items)
  if (index >= 8 && rng() < 0.085) {
    return {
      id: `snow-${seed}-${index}`,
      category: 'freeze',
      kind: 'snowflake',
      label: 'FREEZE',
      sublabel: 'Tap / Space',
      isGolden: false,
      isCcBomb: false,
      isTrap: false,
      tilt: 0,
      offsetY: 0,
    };
  }

  const pick = rng();
  const isGolden = index >= 4 && rng() < 0.09;

  if (pick < 0.34) {
    const t = URGENT_NOTES[Math.floor(rng() * URGENT_NOTES.length)];
    return {
      id: `u-${seed}-${index}`,
      category: 'urgent',
      kind: 'sticky',
      label: t.label,
      sublabel: t.sublabel,
      isGolden,
      isCcBomb: false,
      isTrap: false,
      tilt,
      offsetY,
    };
  }

  if (pick < 0.68) {
    const t = APPROVE_ENVELOPES[Math.floor(rng() * APPROVE_ENVELOPES.length)];
    return {
      id: `a-${seed}-${index}`,
      category: 'approve',
      kind: 'envelope',
      label: t.label,
      sublabel: t.sublabel,
      isGolden,
      isCcBomb: false,
      isTrap: false,
      tilt: tilt * 0.55,
      offsetY,
    };
  }

  const t = SPAM_CARDS[Math.floor(rng() * SPAM_CARDS.length)];
  return {
    id: `s-${seed}-${index}`,
    category: 'spam',
    kind: 'spamcard',
    label: t.label,
    sublabel: t.sublabel,
    isGolden,
    isCcBomb: false,
    isTrap: t.isTrap,
    tilt,
    offsetY,
  };
}

export function createCcBombItem(fromName: string, seq: number): ConveyorItemSpec {
  const t = CC_BOMB_LABELS[seq % CC_BOMB_LABELS.length];
  return {
    id: `cc-${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 5)}`,
    category: 'spam',
    kind: 'spamcard',
    label: t.label,
    sublabel: `From ${fromName.slice(0, 8)}`,
    isGolden: false,
    isCcBomb: true,
    isTrap: false,
    tilt: (Math.random() - 0.5) * 0.25,
    offsetY: (Math.random() - 0.5) * 0.24,
  };
}
