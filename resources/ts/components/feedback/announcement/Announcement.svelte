<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    /** Where the bar links to. The whole message is the link. */
    href: string;
    /** Short mono label before the message, for example "Free". */
    tag?: string;
    children: Snippet;
  }

  const { href, tag, children }: Props = $props();
</script>

<div class="announcement">
  <div class="inner">
    {#if tag}<span class="tag">{tag}</span>{/if}
    <a class="message" {href}>
      <span class="label">{@render children()}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <line x1="5" y1="12" x2="19" y2="12" />
        <polyline points="12 5 19 12 12 19" />
      </svg>
    </a>
  </div>
</div>

<style lang="scss">
  @use '../../../../scss/typography' as type;
  @use '../../../../scss/breakpoints' as bp;

  .announcement {
    background: var(--color-surface-inverse);
    color: var(--color-on-inverse);
  }

  // Mobile first. Centered text has nowhere to go on a narrow screen, so the bar
  // starts left-aligned and centers from `sm` up.
  .inner {
    display: flex;
    gap: var(--space-2);
    align-items: center;
    max-inline-size: calc(var(--layout-content-wide) + var(--layout-gutter) * 2);
    margin-inline: auto;
    padding-block: 9px;
    padding-inline: var(--space-5);
    text-align: start;

    @include bp.at-least('sm') {
      justify-content: center;
      text-align: center;
    }
  }

  // Hidden on the narrowest screens, where the message itself needs every pixel it can
  // get before it starts truncating.
  .tag {
    display: none;
    flex-shrink: 0;
    padding-block: 2px;
    padding-inline: 7px;
    border: 1px solid color-mix(in srgb, var(--color-on-inverse-muted) 34%, transparent);
    border-radius: 999px;
    color: var(--color-on-inverse-muted);
    font-family: var(--font-mono);
    text-transform: uppercase;

    @include type.type-chip;

    letter-spacing: 0.08em;

    @include bp.at-least('sm') {
      display: inline-block;
    }
  }

  // The bar is one line at every width: a message long enough to wrap would push the
  // page down on a phone, so it truncates and the arrow stays put as the affordance.
  .message {
    display: inline-flex;
    gap: var(--space-2);
    align-items: center;
    min-inline-size: 0;
    color: var(--color-on-inverse);
    text-decoration: none;

    @include type.type-body;

    font-weight: 500;
    letter-spacing: -0.005em;
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .message:hover {
    color: var(--color-on-inverse-hover);
  }

  .message svg {
    flex-shrink: 0;
    inline-size: 13px;
    block-size: 13px;
    fill: none;
    stroke: currentcolor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2;
    transition: transform var(--duration-fast) var(--ease-move);
  }

  .message:hover svg {
    transform: translateX(2px);
  }
</style>
