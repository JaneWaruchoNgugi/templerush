/** Public URLs of the explorer art (served from /public). */
export const SPRITES_URL = '/assets/sprites/explorer/';
export const REFERENCES_URL = '/assets/characters/explorer/references/';
export const BACKGROUND_URL = '/assets/backgrounds/temple.jpg';

export const REFERENCES = [
  { file: '01_front.png', label: 'Front' },
  { file: '02_three_quarter.png', label: 'Three-quarter' },
  { file: '03_side.png', label: 'Side' },
  { file: '04_back.png', label: 'Back' },
  { file: '05_jumping.png', label: 'Jumping' },
  { file: '06_landing.png', label: 'Landing' },
  { file: '07_falling.png', label: 'Falling' },
  { file: '08_victory.png', label: 'Victory' },
] as const;
