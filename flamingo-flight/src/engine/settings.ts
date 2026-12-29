import { Store, saved } from './store';

export interface Settings {
  sound: boolean;
  music: boolean;
  volume: number;
  /** Calmer scene: no particles, parallax or water ripple. */
  calm: boolean;
  haptics: boolean;
}
const prefersCalm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const settings = new Store<Settings>({
  sound: true, music: true, volume: 0.7, calm: prefersCalm, haptics: true, ...saved.get<Partial<Settings>>('settings', {}),
});
settings.subscribe(() => saved.set('settings', settings.get()));
