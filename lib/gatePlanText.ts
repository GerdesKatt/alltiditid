import type { GatePlan } from './gateTime.mjs';
import { GATE_BUFFER } from './gateTime.mjs';

type T = (sv: string, en: string) => string;

/**
 * Raden under "Var vid security senast": vad tiden bygger på. Kötiden (nu, som den brukar
 * vara, eller inte känd än), gångtiden, passkontrollen utanför Schengen och marginalen
 * innan gaten stänger.
 */
export function securityExplanation(plan: GatePlan, usingTypical: boolean, t: T, laterQueue: string): string {
  const walk = `${plan.walkMin}–${plan.walkMax}`;
  const passSv = plan.passport ? `, ca ${plan.passport} min i passkontrollen (utanför Schengen)` : '';
  const passEn = plan.passport ? `, about ${plan.passport} min at passport control (outside Schengen)` : '';
  const endSv = ` och framme ${GATE_BUFFER} min innan gaten stänger ca ${plan.gateCloses}. Uppskattat.`;
  const endEn = ` and arriving ${GATE_BUFFER} min before the gate closes around ${plan.gateCloses}. Estimated.`;
  if (plan.queue !== null && usingTypical) {
    return t(
      `Med ${plan.queue} min kötid, som det brukar vara då, ${walk} min till gaten${passSv}${endSv}`,
      `With ${plan.queue} min at security, as it usually is then, ${walk} min to the gate${passEn}${endEn}`
    );
  }
  if (plan.queue !== null) {
    return t(
      `Med ${plan.queue} min kötid just nu, ${walk} min till gaten${passSv}${endSv}`,
      `With ${plan.queue} min at security now, ${walk} min to the gate${passEn}${endEn}`
    );
  }
  return t(`Med ${walk} min till gaten${passSv}${endSv} ${laterQueue}`, `With ${walk} min to the gate${passEn}${endEn} ${laterQueue}`).trim();
}
