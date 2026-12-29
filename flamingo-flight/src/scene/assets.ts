import away from '../assets/away.webp';
import cloud1 from '../assets/cloud1.webp';
import cloud2 from '../assets/cloud2.webp';
import cloud3 from '../assets/cloud3.webp';
import cloud4 from '../assets/cloud4.webp';
import coin from '../assets/coin.webp';
import feather from '../assets/feather.webp';
import flock from '../assets/flock.webp';
import fly from '../assets/fly.webp';
import glide from '../assets/glide.webp';
import idle from '../assets/idle.webp';
import land from '../assets/land.webp';
import lift from '../assets/lift.webp';
import lake from '../assets/lake.webp';
import moon from '../assets/moon.webp';
import peak from '../assets/peak.webp';
import ready from '../assets/ready.webp';
import run from '../assets/run.webp';
import meta from '../assets/sprites.json';
import wader from '../assets/wader.webp';

const urls = { away, cloud1, cloud2, cloud3, cloud4, coin, feather, flock, fly, glide, idle, lake, land, lift, moon, peak, ready, run, wader };
export type ImageName = keyof typeof urls;
export type AnimName = keyof typeof meta;
export type Images = Record<ImageName, HTMLImageElement>;
/** w,h frame size; ox,oy body centre inside the frame; ppu pixels per model unit. */
export const SPRITES = meta;

export async function loadImages(): Promise<Images> {
  const entries = await Promise.all(
    (Object.keys(urls) as ImageName[]).map(async (name) => {
      const img = new Image();
      img.src = urls[name];
      await img.decode();
      return [name, img] as const;
    }),
  );
  return Object.fromEntries(entries) as Images;
}
