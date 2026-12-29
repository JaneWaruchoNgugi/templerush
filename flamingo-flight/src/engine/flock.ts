/** Simulated players for the demo's live cash-out list. A real game shows real bets from its server. */
export interface FlockPlayer {
  name: string;
  stake: number;
  target: number;
  out: boolean;
}
const NAMES = [
  'Achieng', 'Akinyi', 'Barasa', 'Chebet', 'Cherono', 'Fatuma', 'Gathoni', 'Halima', 'Jeptoo', 'Kamau', 'Kiprop', 'Kipchumba', 'Lekishon', 'Makena',
  'Mumbi', 'Musyoka', 'Mutua', 'Mwende', 'Naliaka', 'Nasieku', 'Njeri', 'Nyambura', 'Ochieng', 'Omondi', 'Otieno', 'Rashid', 'Wafula', 'Wairimu', 'Wambui', 'Zawadi',
];
const STAKES = [20, 50, 50, 100, 100, 150, 200, 250, 500, 1000];

export function makeFlock(rand: () => number = Math.random): FlockPlayer[] {
  const pool = [...NAMES];
  return Array.from({ length: 12 + Math.floor(rand() * 7) }, () => ({
    name: pool.splice(Math.floor(rand() * pool.length), 1)[0],
    stake: STAKES[Math.floor(rand() * STAKES.length)],
    target: Math.max(1.05, Math.floor(100 * (1.1 + 0.55 / (1 - rand() * 0.985))) / 100 - 0.4),
    out: false,
  })).sort((a, b) => b.stake - a.stake);
}
