<script lang="ts" generics="Value extends string">
  import { ToggleGroup } from 'bits-ui';

  interface Segment {
    value: Value;
    label: string;
    /**
     * Optional count chip beside the label. The number is decorative to a screen
     * reader, so `label` has to carry it in full, as in "2 pending".
     */
    count?: { value: number; tone?: 'default' | 'attention'; label?: string };
  }

  interface Props {
    /** Two to four segments. More than that, or long labels, wants a select instead. */
    segments: Segment[];
    value: Value;
    onChange: (value: Value) => void;
    /** Names the group for assistive technology. */
    label: string;
  }

  const { segments, value, onChange, label }: Props = $props();

  // -1 when the value matches no segment, which hides the pill rather than parking it
  // on the first one and hiding a caller's bug.
  const activeIndex = $derived(segments.findIndex((segment) => segment.value === value));

  // Bits sets its own value to an empty string when the selected segment is pressed
  // again. One segment is always selected here, so that is written straight back.
  let current = $state() as Value;

  $effect.pre(() => {
    current = value;
  });
</script>

<ToggleGroup.Root
  type="single"
  bind:value={current}
  onValueChange={(next) => (next ? onChange(next as Value) : (current = value))}
  aria-label={label}
>
  {#snippet child({ props })}
    <div
      {...props}
      role="radiogroup"
      class="track"
      style:--segment-count={segments.length}
      style:--active-index={activeIndex}
    >
      <span class="pill" aria-hidden="true"></span>
      {#each segments as segment (segment.value)}
        <ToggleGroup.Item value={segment.value}>
          {#snippet child({ props: itemProps })}
            <button {...itemProps} class="segment">
              {segment.label}
              {#if segment.count}
                <span
                  class="count"
                  class:attention={segment.count.tone === 'attention'}
                  aria-hidden="true"
                >
                  {segment.count.value}
                </span>
                {#if segment.count.label}
                  <span class="visually-hidden">{segment.count.label}</span>
                {/if}
              {/if}
            </button>
          {/snippet}
        </ToggleGroup.Item>
      {/each}
    </div>
  {/snippet}
</ToggleGroup.Root>

<style lang="scss">
  @use '../../../../scss/typography' as type;

  // Segments are equal width, which is what lets the pill slide in CSS alone. Its width
  // is one column and it travels by whole columns, so nothing is ever measured.
  .track {
    --gap: 2px;
    --inset: 3px;

    position: relative;
    display: inline-grid;
    grid-auto-columns: minmax(0, 1fr);
    grid-auto-flow: column;
    gap: var(--gap);
    padding: var(--inset);
    border: 1px solid var(--color-border);
    border-radius: 999px;
    background: var(--color-surface-sunken);
  }

  .pill {
    --segment-width: calc(
      (100% - var(--inset) * 2 - (var(--segment-count) - 1) * var(--gap)) / var(--segment-count)
    );

    position: absolute;
    inset-block: var(--inset);
    inset-inline-start: var(--inset);
    inline-size: var(--segment-width);
    // A percentage in `translate` resolves against this element, not the track. The pill
    // is exactly one segment wide, so 100% of itself is one segment of travel.
    translate: calc(max(var(--active-index), 0) * (100% + var(--gap))) 0;
    opacity: calc(min(var(--active-index) + 1, 1));
    border-radius: 999px;
    background: var(--color-surface);
    box-shadow: var(--shadow-xs);
    transition: translate var(--duration-slow) var(--ease-move);
  }

  .segment {
    position: relative;
    z-index: 1;
    display: inline-flex;
    gap: var(--space-2);
    align-items: center;
    justify-content: center;
    padding-block: 7px;
    padding-inline: var(--space-5);
    border-radius: 999px;
    color: var(--color-text-secondary);
    white-space: nowrap;
    transition: color var(--duration-fast) var(--ease-fade);

    @include type.type-small;

    font-weight: 500;
  }

  .segment:hover {
    color: var(--color-text);
  }

  .segment[data-state='on'] {
    color: var(--color-text);
  }

  .count {
    padding-block: 1px;
    padding-inline: 5px;
    border-radius: 999px;
    background: var(--color-surface-sunken);
    color: var(--color-text-muted);
    font-family: var(--font-mono);

    @include type.type-chip;
  }

  .count.attention {
    background: var(--color-warning-subtle);
    color: var(--color-warning-text);
  }

  .segment[data-state='on'] .count {
    background: var(--color-surface-sunken);
  }
</style>
