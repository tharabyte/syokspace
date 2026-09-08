<script lang="ts">
  import { Accordion as Bits } from 'bits-ui';

  interface Item {
    /** Unique within the list. Two items may share a heading; they cannot share an id. */
    id: string;
    heading: string;
    body: string;
  }

  interface Props {
    items: Item[];
    /** `single` closes the open item when another opens. `multiple` leaves them open. */
    type?: 'single' | 'multiple';
    /** Heading level of each trigger, so the page keeps one outline. */
    level?: 2 | 3 | 4;
    /** `marketing` uses the apex type scale, which is larger than the product's. */
    scale?: 'app' | 'marketing';
  }

  const { items, type = 'single', level = 3, scale = 'app' }: Props = $props();
</script>

<Bits.Root {type}>
  {#each items as item (item.id)}
    <Bits.Item value={item.id}>
      {#snippet child({ props })}
        <div {...props} class="item {scale}">
          <Bits.Header {level}>
            {#snippet child({ props: headerProps })}
              <div {...headerProps} class="heading">
                <Bits.Trigger>
                  {#snippet child({ props: triggerProps })}
                    <button {...triggerProps} class="trigger">
                      <span>{item.heading}</span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <line x1="5" y1="12" x2="19" y2="12" />
                        <line class="upright" x1="12" y1="5" x2="12" y2="19" />
                      </svg>
                    </button>
                  {/snippet}
                </Bits.Trigger>
              </div>
            {/snippet}
          </Bits.Header>

          <!-- Force-mounted so every answer is in the server-rendered HTML and can be
               indexed. `inert` then keeps a closed answer out of the accessibility tree
               and out of the tab order, which force-mounting alone does not do. -->
          <Bits.Content forceMount>
            {#snippet child({ props: contentProps, open })}
              <div {...contentProps} class="panel" inert={!open}>
                <div class="clip">
                  <p>{item.body}</p>
                </div>
              </div>
            {/snippet}
          </Bits.Content>
        </div>
      {/snippet}
    </Bits.Item>
  {/each}
</Bits.Root>

<style lang="scss">
  @use '../../../../scss/typography' as type;
  @use '../../../../scss/typography-marketing' as marketing;

  .item {
    border-block-end: 1px solid var(--color-border-subtle);
  }

  .heading {
    margin: 0;
  }

  .marketing .trigger {
    @include marketing.marketing-h4;
  }

  .marketing .clip p {
    @include marketing.marketing-body;
  }

  .trigger {
    display: flex;
    gap: var(--space-4);
    align-items: center;
    justify-content: space-between;
    inline-size: 100%;
    padding-block: var(--space-5);
    color: var(--color-text);
    text-align: start;
    transition: color var(--duration-fast) var(--ease-fade);

    @include type.type-h3;
  }

  .trigger:hover {
    color: var(--color-action);
  }

  .trigger svg {
    flex-shrink: 0;
    inline-size: 20px;
    block-size: 20px;
    fill: none;
    stroke: currentcolor;
    stroke-linecap: round;
    stroke-width: 1.75;
  }

  // The upright stroke of the plus rotates away, leaving a minus once the panel opens.
  .trigger .upright {
    transform-origin: center;
    transition: transform var(--duration-slow) var(--ease-move);
  }

  .trigger[data-state='open'] .upright {
    transform: rotate(90deg);
  }

  // A grid row is the only way to animate to a height the content decides, and it keeps
  // the panel in the DOM while closed.
  //
  // The clipping element carries no padding of its own. With border-box sizing, padding
  // sets a floor the box cannot shrink below, so a padded element here would stay that
  // tall when the row collapses to zero.
  .panel {
    display: grid;
    grid-template-rows: 0fr;
    transition: grid-template-rows var(--duration-slow) var(--ease-move);
  }

  .panel[data-state='open'] {
    grid-template-rows: 1fr;
  }

  .clip {
    overflow: hidden;
  }

  .clip p {
    max-inline-size: 68ch;
    padding-block-end: var(--space-5);
    color: var(--color-text-secondary);

    @include type.type-body;
  }
</style>
