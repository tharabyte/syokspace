import { cubicOut } from 'svelte/easing';
import { fade, fly, slide } from 'svelte/transition';
import type { FadeParams, FlyParams, SlideParams } from 'svelte/transition';
import type { TransitionConfig } from 'svelte/transition';

/**
 * These mirror the --duration-* custom properties in _semantic.scss. A Svelte transition
 * cannot read a custom property, so the values live in both places. MotionTokensTest
 * asserts the two lists agree, key for key.
 */
export const DURATION = {
  fast: 120,
  base: 160,
  slow: 320,
  reveal: 700,
} as const;

/**
 * Svelte transitions run in JavaScript, so the prefers-reduced-motion block in
 * _base.scss never reaches them. Without this check a visitor who asked for less motion
 * still gets every panel sliding, which is the exact thing they turned off.
 *
 * There is no window during server rendering, so motion is assumed on and the first
 * client render corrects it.
 */
function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function timing(preferred: number): number {
  return reducedMotion() ? 0 : preferred;
}

/** Expand and collapse, for an accordion panel or anything that grows in place. */
export function collapse(node: Element, params: SlideParams = {}): TransitionConfig {
  // An explicit duration in params would spread over timing() and take the
  // reduced-motion guard with it, so a caller's value is passed back through it.
  const duration = timing(params.duration ?? DURATION.slow);

  return slide(node, { easing: cubicOut, ...params, duration });
}

/** A panel arriving over the page, such as the mobile menu. */
export function panel(node: Element, params: FlyParams = {}): TransitionConfig {
  return fly(node, { y: -8, duration: timing(DURATION.slow), easing: cubicOut, ...params });
}

/** Plain opacity, for anything that should appear without moving. */
export function appear(node: Element, params: FadeParams = {}): TransitionConfig {
  return fade(node, { duration: timing(DURATION.base), ...params });
}
