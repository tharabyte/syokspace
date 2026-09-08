<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /** Anchor target, for links such as /pricing#organizations. */
    id?: string;
    /** A recessed background, for alternating one section against its neighbors. */
    tone?: 'default' | 'sunken';
    /** `narrow` is for reading, `wide` for tables and grids. */
    width?: 'wide' | 'narrow';
    children: Snippet;
  }

  const { id, tone = 'default', width = 'wide', children }: Props = $props();
</script>

<section {id} class={tone}>
  <div class="container {width}">
    {@render children()}
  </div>
</section>

<style lang="scss">
  // One rhythm for every section on the marketing site. Letting each page set its own
  // padding is how five slightly different values ended up meaning "a section".
  section {
    padding-block: clamp(56px, 7vw, 96px);
  }

  .sunken {
    border-block: 1px solid var(--color-border);
    background: var(--color-surface-sunken);
  }

  // A section reached by an in-page link must clear the sticky header, or it lands
  // underneath it.
  section[id] {
    scroll-margin-block-start: calc(var(--layout-header-height) + var(--space-6));
  }

  .container {
    margin-inline: auto;
    padding-inline: var(--layout-gutter);
  }

  .wide {
    max-inline-size: calc(var(--layout-content-wide) + var(--layout-gutter) * 2);
  }

  .narrow {
    max-inline-size: calc(var(--layout-content) + var(--layout-gutter) * 2);
  }
</style>
