<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /**
     * `row` sits the buttons side by side once there is room, and stacks them below
     * `sm`. `stack` keeps them stacked at every width.
     *
     * Either way every button is as wide as the widest one, so a pair never reads as a
     * primary action with a smaller afterthought beside it.
     *
     * `row` reads the viewport, not the container. In a narrow box on a wide screen, a
     * modal footer or a sidebar, use `stack`: a grid row does not wrap, so two buttons
     * would compress until their labels break out of the fixed control height.
     */
    direction?: 'row' | 'stack';
    children: Snippet;
  }

  const { direction = 'row', children }: Props = $props();
</script>

<div class="group" class:row={direction === 'row'}>
  {@render children()}
</div>

<style lang="scss">
  @use '../../../../scss/breakpoints' as bp;

  /*
   * An inline grid sizes itself to its content, and a `1fr` track in a content-sized
   * grid resolves to the largest item's contribution. So the buttons come out equal
   * without anything being measured.
   *
   * Stacked is the base case rather than the exception. A row of two long labels does
   * not fit a phone, and a grid row does not wrap the way a flex row would: it would
   * overflow instead. Alignment belongs to the parent, so this sets none.
   */
  .group {
    display: inline-grid;
    grid-auto-flow: row;
    // A flex or grid parent blockifies inline-grid, and would then stretch this to the
    // full row. fit-content keeps it shrink-wrapped whatever the parent is.
    inline-size: fit-content;
    max-inline-size: 100%;
    gap: var(--space-3);
  }

  .row {
    @include bp.at-least('sm') {
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
    }
  }
</style>
