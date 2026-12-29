import { toTiming } from '../timing.js';
import { singerCredit, singerName } from '../synth/index.js';

export function videoTiming(plan) {
  // The built-in singer is credited in the file tags and the picker.
  // Preserve on-screen attribution for optional recorded singers.
  const voice = plan.score.voice;
  return { ...toTiming(plan), loop:plan.loop, credit:singerCredit(voice),
    showCredit:singerName(voice)!=='classic', watermark:process.env.WATERMARK ?? 'ditty.it' };
}
