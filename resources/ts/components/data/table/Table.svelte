<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Column {
    label: string;
  }

  interface Props {
    /** Names the table for assistive technology, since it carries no visible caption. */
    label: string;
    columns: Column[];
    /** One snippet per row, rendering its own cells. */
    children: Snippet;
    /** Whether the first cell of each row is that row's heading. */
    rowHeaders?: boolean;
    /** Shown in place of the rows when there are none. The header stays. */
    empty?: Snippet;
    /** Whether there are no rows to show. */
    isEmpty?: boolean;
  }

  const { label, columns, children, rowHeaders = false, empty, isEmpty = false }: Props = $props();
</script>

<!-- Wider tables scroll inside their own box, so the page never scrolls sideways. -->
<div class="scroller">
  <table aria-label={label} class:row-headers={rowHeaders}>
    <thead>
      <tr>
        {#each columns as column (column.label)}
          <th scope="col">{column.label}</th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#if isEmpty}
        <tr>
          <td colspan={columns.length} class="empty">{@render empty?.()}</td>
        </tr>
      {:else}
        {@render children()}
      {/if}
    </tbody>
  </table>
</div>

<style lang="scss">
  @use '../../../../scss/typography' as type;

  .scroller {
    overflow-x: auto;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }

  table {
    inline-size: 100%;
    border-collapse: collapse;
  }

  thead th {
    padding: var(--space-3) var(--space-5);
    border-block-end: 1px solid var(--color-border);
    color: var(--color-text-muted);
    text-align: start;
    white-space: nowrap;

    @include type.type-label;

    font-family: var(--font-mono);
  }

  // Rows are styled from here rather than by each caller, so every table in the product
  // hovers and separates the same way.
  .scroller :global(tbody tr) {
    border-block-end: 1px solid var(--color-border-subtle);
    transition: background var(--duration-fast) var(--ease-fade);
  }

  .scroller :global(tbody tr:last-child) {
    border-block-end: none;
  }

  .scroller :global(tbody tr:hover) {
    background: var(--color-surface-sunken);
  }

  .scroller :global(tbody td),
  .scroller :global(tbody th) {
    padding: var(--space-4) var(--space-5);
    color: var(--color-text-secondary);
    text-align: start;

    @include type.type-body;
  }

  .scroller :global(tbody td.empty) {
    padding-block: var(--space-8);
    text-align: center;
  }

  // The row heading stays legible while the rest of a wide table scrolls past it.
  .row-headers :global(tbody th) {
    min-inline-size: 22ch;
    color: var(--color-text);
    font-weight: 500;
  }
</style>
