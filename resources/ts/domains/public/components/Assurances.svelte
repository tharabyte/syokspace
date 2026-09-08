<script lang="ts">
  interface Props {
    /**
     * Short reassurances. Each must be verifiable: this strip sits next to a call to
     * action, so an unmeasured claim here is the one a visitor tests and remembers.
     *
     * `lead` is emphasized before the rest, as in "**Free** forever tier".
     */
    items: { lead?: string; text: string }[];
    align?: 'start' | 'center';
  }

  const { items, align = 'start' }: Props = $props();
</script>

<ul class={align}>
  {#each items as item (item.text)}
    <li>
      {#if item.lead}<b>{item.lead}</b>{/if}
      {item.text}
    </li>
  {/each}
</ul>

<style lang="scss">
  @use '../../../../scss/typography-marketing' as marketing;

  ul {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-5);
    color: var(--color-text-muted);

    @include marketing.marketing-meta;
  }

  .center {
    justify-content: center;
  }


  b {
    color: var(--color-text);
    font-weight: 500;
  }
</style>
