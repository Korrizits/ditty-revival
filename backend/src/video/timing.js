import { toTiming } from '../timing.js';
import { singerCredit } from '../synth/index.js';

export function videoTiming(plan) {
  return { ...toTiming(plan), loop: plan.loop, credit: singerCredit(plan.score.voice), watermark: process.env.WATERMARK ?? 'ditty.it' };
}
