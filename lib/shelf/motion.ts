/** A value that eases towards a target, so a change of mind halfway never causes a jump. */
export interface Spring {
  at: number;
  speed: number;
}

export const spring = (at = 0): Spring => ({ at, speed: 0 });

export function settle(value: Spring, at: number): void {
  value.at = at;
  value.speed = 0;
}

/** Moves a spring on by `seconds`. True while it's still moving. */
export function advance(value: Spring, target: number, stiffness: number, seconds: number, closeEnough: number): boolean {
  const offset = value.at - target;
  const decay = Math.exp(-stiffness * seconds);
  const push = value.speed + stiffness * offset;
  value.at = target + (offset + push * seconds) * decay;
  value.speed = (value.speed - stiffness * push * seconds) * decay;
  if (Math.abs(value.at - target) < closeEnough && Math.abs(value.speed) < closeEnough * 4) settle(value, target);
  return value.at !== target || value.speed !== 0;
}

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
export const mix = (from: number, to: number, amount: number) => from + (to - from) * amount;
export const ease = (amount: number) => amount * amount * (3 - 2 * amount);
export const RADIANS = Math.PI / 180;
