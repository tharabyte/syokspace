// Small transitions for notes, replies and links coming and going. A list that has just
// opened (or switched to another place) stays still: only real changes move.
import { cubicOut, cubicIn } from 'svelte/easing';

let quietUntil = 0;
/** Hold animations for a moment, e.g. while a panel opens. */
export function hush(ms = 450) { quietUntil = performance.now() + ms; }
const quiet = () => performance.now() < quietUntil || matchMedia('(prefers-reduced-motion: reduce)').matches;

function box(node: HTMLElement) {
  const s = getComputedStyle(node);
  return { h: node.offsetHeight, pt: parseFloat(s.paddingTop), pb: parseFloat(s.paddingBottom), mt: parseFloat(s.marginTop), mb: parseFloat(s.marginBottom) };
}

/** A note arriving: the space opens, the card rises in and glows for a moment. */
export function arrive(node: HTMLElement, { glow = true }: { glow?: boolean } = {}) {
  if (quiet()) return { duration: 0 };
  const b = box(node);
  if (glow) {
    const target = (node.querySelector('article') as HTMLElement | null) ?? node;
    target.classList.add('arrived');
    setTimeout(() => target.classList.remove('arrived'), 2200);
  }
  return {
    duration: 560,
    easing: cubicOut,
    css: (t: number) => {
      const open = Math.min(1, t * 1.6);
      const show = Math.max(0, (t - 0.25) / 0.75);
      return `overflow:hidden; height:${open * b.h}px; padding-top:${open * b.pt}px; padding-bottom:${open * b.pb}px;
        margin-top:${open * b.mt}px; margin-bottom:${open * b.mb}px; opacity:${show};
        transform: translateY(${(1 - show) * 10}px) scale(${0.97 + 0.03 * show});`;
    },
  };
}

/** A note leaving: it dims and shrinks a little, then the space closes up. */
export function leave(node: HTMLElement) {
  if (quiet()) return { duration: 0 };
  const b = box(node);
  return {
    duration: 520,
    easing: cubicIn,
    css: (t: number) => {
      // t runs 1 -> 0 on the way out
      const fade = Math.max(0, (t - 0.45) / 0.55);
      const close = Math.min(1, t / 0.55);
      return `overflow:hidden; opacity:${fade}; filter: blur(${(1 - fade) * 3}px); transform: scale(${0.96 + 0.04 * fade});
        height:${close * b.h}px; padding-top:${close * b.pt}px; padding-bottom:${close * b.pb}px;
        margin-top:${close * b.mt}px; margin-bottom:${close * b.mb}px;`;
    },
  };
}

/** Small things like link chips: pop in, shrink away. */
export function pop(_node: HTMLElement) {
  if (quiet()) return { duration: 0 };
  return {
    duration: 380,
    easing: cubicOut,
    css: (t: number) => `opacity:${t}; transform: scale(${0.7 + 0.3 * t}); filter: brightness(${1 + (1 - t) * 1.5});`,
  };
}
