<script lang="ts">
  import { Logo } from '$components/layout/logo';

  const columns = [
    {
      heading: 'Product',
      links: [
        { label: 'How it works', href: '/how-it-works' },
        { label: 'For organizations', href: '/for-organizations' },
        { label: 'Pricing', href: '/pricing' },
      ],
    },
  ];
</script>

<footer class="footer">
  <div class="inner">
    <div class="top">
      <div class="brand-block">
        <a class="brand" href="/">
          <Logo size={26} tone="inverse" />
          <span>syoksheet</span>
        </a>
        <p class="tagline">
          A record of the work that got you here. Written by you, confirmed by the people who were
          there.
        </p>
      </div>

      <div class="columns">
        {#each columns as column (column.heading)}
          <div class="column">
            <h2>{column.heading}</h2>
            <ul>
              {#each column.links as link (link.href)}
                <li><a href={link.href}>{link.label}</a></li>
              {/each}
            </ul>
          </div>
        {/each}
      </div>
    </div>

    <div class="bottom">
      <span class="meta">© 2026 syoksheet Sdn Bhd</span>
    </div>
  </div>
</footer>

<style lang="scss">
  @use '../../../../scss/typography-marketing' as marketing;
  @use '../../../../scss/breakpoints' as bp;

  .footer {
    padding-block: clamp(44px, 6vw, 64px) 36px;
    background: var(--color-surface-inverse);
    color: var(--color-on-inverse);
  }

  .inner {
    max-inline-size: calc(var(--layout-content-wide) + var(--layout-gutter) * 2);
    margin-inline: auto;
    padding-inline: var(--layout-gutter);
  }

  .top {
    display: flex;
    flex-direction: column;
    gap: var(--space-8);
    margin-block-end: clamp(36px, 5vw, 56px);

    @include bp.at-least('md') {
      flex-direction: row;
      gap: clamp(28px, 4vw, 48px);
      justify-content: space-between;
    }
  }

  .brand-block {
    max-inline-size: 46ch;
  }

  .columns {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-8) clamp(32px, 5vw, 64px);
  }

  .brand {
    display: inline-flex;
    gap: 9px;
    align-items: center;
    color: var(--color-on-inverse);
    text-decoration: none;

    @include marketing.marketing-h4;
  }

  .tagline {
    max-inline-size: 38ch;
    margin-block-start: var(--space-4);
    color: var(--color-on-inverse-muted);
    text-wrap: pretty;

    @include marketing.marketing-small;
  }

  .column h2 {
    margin-block-end: var(--space-4);
    color: var(--color-on-inverse-muted);

    @include marketing.marketing-label;
  }

  .column ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    list-style: none;
  }

  .column a {
    color: var(--color-on-inverse-hover);
    text-decoration: none;
    transition: color var(--duration-fast) var(--ease-fade);

    @include marketing.marketing-small;
  }

  .column a:hover {
    color: var(--color-on-inverse);
  }

  .bottom {
    padding-block-start: var(--space-6);
    border-block-start: 1px solid color-mix(in srgb, var(--color-on-inverse-muted) 26%, transparent);
  }

  .meta {
    color: var(--color-on-inverse-muted);

    @include marketing.marketing-meta;
  }
</style>
