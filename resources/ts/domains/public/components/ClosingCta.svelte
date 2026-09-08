<script lang="ts">
  import { Button } from '$components/actions/button';
  import { ButtonGroup } from '$components/actions/button-group';
  import Assurances from './Assurances.svelte';

  interface Props {
    heading: string;
    body: string;
    /** Short reassurances under the button. Each must be verifiable. */
    meta?: string[];
    /** The primary action, when the page closes on something other than personal signup. */
    action?: { label: string; href: string };
  }

  const {
    heading,
    body,
    meta = [],
    action = { label: 'Get started for free', href: '/signup' },
  }: Props = $props();
</script>

<section class="cta">
  <div class="inner">
    <h2>{heading}</h2>
    <p>{body}</p>
    <ButtonGroup>
      <Button variant="primary" size="lg" href={action.href}>{action.label}</Button>
      <Button variant="secondary" size="lg" href="mailto:support@syoksheet.com">
        Talk to sales
      </Button>
    </ButtonGroup>
    {#if meta.length}
      <Assurances items={meta.map((text) => ({ text }))} align="center" />
    {/if}
  </div>
</section>

<style lang="scss">
  @use '../../../../scss/typography-marketing' as marketing;

  .cta {
    padding-block: clamp(72px, 10vw, 124px);
    border-block-start: 1px solid var(--color-border);
    background: var(--color-surface-sunken);
  }

  .inner {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    align-items: center;
    max-inline-size: calc(var(--layout-content) + var(--layout-gutter) * 2);
    margin-inline: auto;
    padding-inline: var(--layout-gutter);
    text-align: center;
  }

  h2 {
    text-wrap: balance;

    @include marketing.marketing-h1;
  }

  p {
    max-inline-size: 52ch;
    color: var(--color-text-secondary);
    text-wrap: pretty;

    @include marketing.marketing-lead;
  }

</style>
