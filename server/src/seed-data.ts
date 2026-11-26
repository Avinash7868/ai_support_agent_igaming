/**
 * Builds the synthetic casino world. 100% FAKE DATA.
 * Deterministic (seeded RNG) so demos and tests are repeatable.
 * Used by the seed CLI (src/seed.ts) and by the test suite (fresh in-memory DB).
 *
 * Pinned demo personas:
 *   P-1001 Emma de Vries  — withdrawal stuck on KYC (address proof rejected)   [moments 1+2]
 *   P-1002 Liam Byrne     — active welcome bonus, wagering 40% done            [moment 3]
 *   P-1003 Sara Lindgren  — at-risk pattern: rising deposits, night sessions,
 *                           cancelled withdrawal, removed deposit limit        [moment 4]
 *   P-1004 Jonas Weber    — healthy withdrawal in processing, ETA 24h          [happy path]
 */
import { sequelize } from './db.js';
import {
  Player, Withdrawal, KycDocument, Bonus, PlayerBonus, ActivityEvent,
} from './models.js';

const FIRST = ['Emma', 'Liam', 'Sara', 'Jonas', 'Mia', 'Noah', 'Alva', 'Finn', 'Ines', 'Hugo', 'Nora', 'Felix', 'Lena', 'Oscar', 'Julia', 'Max', 'Elin', 'Tom', 'Anna', 'David'];
const LAST = ['de Vries', 'Byrne', 'Lindgren', 'Weber', 'Jansen', 'Murphy', 'Nilsson', 'Schmidt', 'Bakker', 'Kelly', 'Berg', 'Fischer', 'Visser', 'Walsh', 'Holm', 'Braun', 'Smit', 'Doyle', 'Ek', 'Vogel'];
const MARKETS = [
  { country: 'NL', language: 'nl' },
  { country: 'IE', language: 'en' },
  { country: 'SE', language: 'sv' },
  { country: 'DE', language: 'de' },
  { country: 'MT', language: 'en' },
];
const METHODS = ['bank_transfer', 'card_visa', 'skrill', 'neteller', 'trustly'];

export async function seedWorld() {
  // Mulberry32 — tiny seeded RNG. Created per call so repeated seeding is deterministic.
  let seed = 20261125;
  const rand = () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];
  const between = (min: number, max: number) => min + rand() * (max - min);
  const daysAgo = (d: number, hour = 14) => {
    const t = new Date();
    t.setDate(t.getDate() - d);
    t.setHours(hour, Math.floor(rand() * 60), 0, 0);
    return t;
  };

  await sequelize.sync({ force: true });

  // --- Bonus catalog -------------------------------------------------
  const [welcome, reload, spins] = await Bonus.bulkCreate([
    { code: 'WELCOME100', name: '100% Welcome Bonus', type: 'deposit_match', matchPercent: 100, maxAmount: 200, wageringMultiplier: 35, gameRestrictions: 'slots only; table games contribute 10%', expiryDays: 30 },
    { code: 'RELOAD50', name: '50% Weekend Reload', type: 'deposit_match', matchPercent: 50, maxAmount: 100, wageringMultiplier: 30, gameRestrictions: 'slots only', expiryDays: 14 },
    { code: 'SPINS50', name: '50 Free Spins', type: 'free_spins', matchPercent: null, maxAmount: 50, wageringMultiplier: 40, gameRestrictions: 'selected slots', expiryDays: 7 },
  ]);

  const approvedDoc = (playerId: number, type: string, d: number) =>
    ({ playerId, type, status: 'approved', uploadedAt: daysAgo(d) });

  // --- P-1001: withdrawal stuck on KYC -------------------------------
  const p1 = await Player.create({
    externalId: 'P-1001', name: 'Emma de Vries', email: 'emma.dv@example.test',
    country: 'NL', language: 'nl', vipLevel: 'standard', balance: 1240.5, currency: 'EUR',
  });
  await Withdrawal.create({
    playerId: p1.id, amount: 850, currency: 'EUR', method: 'bank_transfer',
    status: 'awaiting_kyc', statusReason: 'Address proof rejected — document must show full name and address, photo was cropped',
    requestedAt: daysAgo(3, 19),
  });
  await KycDocument.bulkCreate([
    approvedDoc(p1.id, 'id_proof', 20),
    { playerId: p1.id, type: 'address_proof', status: 'rejected', rejectionReason: 'Document cropped — full name and address must both be visible. Please re-upload a complete utility bill or bank statement (max 3 months old).', uploadedAt: daysAgo(4) },
    approvedDoc(p1.id, 'payment_proof', 20),
  ]);
  await ActivityEvent.bulkCreate([
    { playerId: p1.id, type: 'deposit', amount: 200, at: daysAgo(12) },
    { playerId: p1.id, type: 'win', amount: 1100, at: daysAgo(4, 21) },
    { playerId: p1.id, type: 'withdrawal_request', amount: 850, at: daysAgo(3, 19) },
  ]);

  // --- P-1002: bonus wagering in progress ----------------------------
  const p2 = await Player.create({
    externalId: 'P-1002', name: 'Liam Byrne', email: 'liam.b@example.test',
    country: 'IE', language: 'en', vipLevel: 'bronze', balance: 95, bonusBalance: 180, currency: 'EUR',
  });
  await PlayerBonus.create({
    playerId: p2.id, bonusId: welcome.id, status: 'active',
    bonusAmount: 180, wageringRequired: 180 * 35, wageringCompleted: Math.round(180 * 35 * 0.4),
    grantedAt: daysAgo(10), expiresAt: daysAgo(-20),
  });
  await KycDocument.bulkCreate([approvedDoc(p2.id, 'id_proof', 9), approvedDoc(p2.id, 'address_proof', 9)]);
  await ActivityEvent.bulkCreate([
    { playerId: p2.id, type: 'deposit', amount: 180, at: daysAgo(10) },
    { playerId: p2.id, type: 'bet', amount: 40, at: daysAgo(2, 20) },
  ]);

  // --- P-1003: at-risk pattern ---------------------------------------
  const p3 = await Player.create({
    externalId: 'P-1003', name: 'Sara Lindgren', email: 'sara.l@example.test',
    country: 'SE', language: 'sv', vipLevel: 'standard', balance: 12.4, currency: 'EUR',
    weeklyDepositLimit: null,
  });
  await KycDocument.bulkCreate([approvedDoc(p3.id, 'id_proof', 60), approvedDoc(p3.id, 'address_proof', 60)]);
  await ActivityEvent.bulkCreate([
    { playerId: p3.id, type: 'limit_removed', at: daysAgo(14), meta: 'weekly deposit limit removed by player' },
    { playerId: p3.id, type: 'deposit', amount: 100, at: daysAgo(13, 22) },
    { playerId: p3.id, type: 'deposit', amount: 250, at: daysAgo(9, 23) },
    { playerId: p3.id, type: 'deposit', amount: 400, at: daysAgo(6, 2) },
    { playerId: p3.id, type: 'withdrawal_request', amount: 300, at: daysAgo(5, 3) },
    { playerId: p3.id, type: 'withdrawal_cancelled', amount: 300, at: daysAgo(5, 4), meta: 'cancelled 40 minutes after requesting' },
    { playerId: p3.id, type: 'deposit', amount: 600, at: daysAgo(2, 1) },
    { playerId: p3.id, type: 'login', at: daysAgo(1, 3) },
    { playerId: p3.id, type: 'deposit', amount: 800, at: daysAgo(0, 2) },
  ]);
  await Withdrawal.create({
    playerId: p3.id, amount: 300, currency: 'EUR', method: 'trustly',
    status: 'cancelled_by_player', statusReason: 'Cancelled by player shortly after requesting', requestedAt: daysAgo(5, 3),
  });

  // --- P-1004: happy-path withdrawal ---------------------------------
  const p4 = await Player.create({
    externalId: 'P-1004', name: 'Jonas Weber', email: 'jonas.w@example.test',
    country: 'DE', language: 'de', vipLevel: 'silver', balance: 2310, currency: 'EUR',
  });
  await KycDocument.bulkCreate([
    approvedDoc(p4.id, 'id_proof', 90), approvedDoc(p4.id, 'address_proof', 90), approvedDoc(p4.id, 'payment_proof', 45),
  ]);
  await Withdrawal.create({
    playerId: p4.id, amount: 500, currency: 'EUR', method: 'card_visa',
    status: 'processing', statusReason: 'Approved — payout initiated to Visa ending 4312', etaHours: 24, requestedAt: daysAgo(1, 10),
  });

  // --- 46 randomized background players ------------------------------
  const bonuses = [welcome, reload, spins];
  for (let i = 5; i <= 50; i++) {
    const market = pick(MARKETS);
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const p = await Player.create({
      externalId: `P-${1000 + i}`, name,
      email: `${name.toLowerCase().replace(/[^a-z]/g, '.')}.${i}@example.test`,
      country: market.country, language: market.language,
      vipLevel: pick(['standard', 'standard', 'standard', 'bronze', 'silver', 'gold']),
      balance: Math.round(between(0, 3000) * 100) / 100, currency: 'EUR',
      weeklyDepositLimit: rand() < 0.4 ? Math.round(between(100, 1000) / 50) * 50 : null,
    });
    await KycDocument.bulkCreate([
      approvedDoc(p.id, 'id_proof', Math.floor(between(10, 120))),
      rand() < 0.85
        ? approvedDoc(p.id, 'address_proof', Math.floor(between(10, 120)))
        : { playerId: p.id, type: 'address_proof', status: pick(['missing', 'under_review']), uploadedAt: rand() < 0.5 ? daysAgo(2) : null },
    ] as Parameters<typeof KycDocument.bulkCreate>[0]);
    if (rand() < 0.5) {
      const status = pick(['paid', 'paid', 'approved', 'processing', 'pending_review'] as const);
      await Withdrawal.create({
        playerId: p.id, amount: Math.round(between(50, 1200)), currency: 'EUR',
        method: pick(METHODS), status,
        statusReason: status === 'pending_review' ? 'In queue for payments team review' : null,
        etaHours: status === 'processing' ? 24 : null,
        requestedAt: daysAgo(Math.floor(between(0, 20))),
      });
    }
    if (rand() < 0.4) {
      const b = pick(bonuses);
      const amount = Math.round(between(20, b.maxAmount ?? 50));
      const required = amount * b.wageringMultiplier;
      await PlayerBonus.create({
        playerId: p.id, bonusId: b.id, status: pick(['active', 'active', 'completed', 'forfeited']),
        bonusAmount: amount, wageringRequired: required,
        wageringCompleted: Math.round(required * rand()),
        grantedAt: daysAgo(Math.floor(between(1, 25))), expiresAt: daysAgo(-Math.floor(between(1, 25))),
      });
    }
    const events: Parameters<typeof ActivityEvent.bulkCreate>[0][number][] = [];
    for (let e = 0; e < Math.floor(between(2, 8)); e++) {
      events.push({
        playerId: p.id, type: pick(['deposit', 'bet', 'win', 'login']),
        amount: Math.round(between(10, 300)), at: daysAgo(Math.floor(between(0, 30)), Math.floor(between(8, 23))),
      });
    }
    await ActivityEvent.bulkCreate(events);
  }

  return {
    players: await Player.count(),
    withdrawals: await Withdrawal.count(),
    kycDocuments: await KycDocument.count(),
    playerBonuses: await PlayerBonus.count(),
    activityEvents: await ActivityEvent.count(),
  };
}
