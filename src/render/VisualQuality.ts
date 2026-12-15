import type { PresetName } from '../config';

/** Low keeps plants static and skips decorative wind and airborne effects. */
export function decorativeMotion(preset:PresetName,motion:boolean):boolean {
  return motion && preset!=='low';
}
