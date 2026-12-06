<script lang="ts">
  // Popover content placed next to its trigger, built on Bits UI's Popover: it handles
  // positioning, staying on screen, focus, Escape and closing on a click elsewhere.
  // Use inside a Popover.Root, next to its Popover.Trigger.
  import { Popover } from 'bits-ui';
  import { fly } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import type { Snippet } from 'svelte';

  let {
    side = 'top',
    align = 'start',
    sideOffset = 10,
    label,
    keepOpenFor,
    trapFocus = false,
    children,
  }: {
    side?: 'top' | 'bottom' | 'left' | 'right';
    align?: 'start' | 'center' | 'end';
    sideOffset?: number;
    label: string;
    /** clicks on elements matching this selector do not close it (other buttons that toggle it) */
    keepOpenFor?: string;
    trapFocus?: boolean;
    children: Snippet;
  } = $props();

  function outside(e: PointerEvent) {
    const t = e.target as Element | null;
    if (keepOpenFor && t?.closest?.(keepOpenFor)) e.preventDefault();
  }
</script>

<Popover.Portal>
  <Popover.Content forceMount {side} {align} {sideOffset} {trapFocus} collisionPadding={12} aria-label={label} onInteractOutside={outside}>
    {#snippet child({ wrapperProps, props, open })}
      {#if open}
        <div {...wrapperProps} style:z-index="35">
          <div {...props} class="floating" transition:fly={{ y: side === 'top' ? 8 : side === 'bottom' ? -8 : 0, duration: 200, easing: cubicOut }}>
            {@render children()}
          </div>
        </div>
      {/if}
    {/snippet}
  </Popover.Content>
</Popover.Portal>

<style>
  .floating { outline: none; }
</style>
