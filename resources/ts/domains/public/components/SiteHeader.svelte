<script lang="ts">
  import { Collapsible } from 'bits-ui';
  import { collapse } from '@/lib/motion';
  import { Announcement } from '$components/feedback/announcement';
  import { Button } from '$components/actions/button';
  import { Logo } from '$components/layout/logo';

  const links = [
    { href: '/for-organizations', label: 'For organizations' },
    { href: '/pricing', label: 'Pricing' },
  ];

  let menuOpen = $state(false);
  let triggerElement = $state<HTMLButtonElement | null>(null);

  /*
   * This has to stay in step with the `md` breakpoint in the SCSS. A media query cannot
   * read a custom property, so the value lives in both places and nothing checks that.
   *
   * The menu closes when the viewport grows past it. Above this width the whole control
   * is hidden, so an open menu would leave the panel in the page with no way to reach
   * the button that closes it.
   */
  const MENU_BREAKPOINT = '(min-width: 840px)';

  $effect(() => {
    const query = window.matchMedia(MENU_BREAKPOINT);
    const close = () => {
      if (query.matches) {
        menuOpen = false;
      }
    };

    close();
    query.addEventListener('change', close);
    return () => query.removeEventListener('change', close);
  });

  /*
   * Escape closes the menu, and focus has to be put back by hand. The panel unmounts
   * when it closes, so a keyboard user standing on one of its links would otherwise be
   * dropped onto the body and have to tab from the top of the document again.
   *
   * The viewport handler above deliberately does not do this. Above the breakpoint the
   * button is display:none, and moving focus to a hidden element helps nobody.
   */
  function closeOnEscape(event: KeyboardEvent) {
    if (menuOpen && event.key === 'Escape') {
      menuOpen = false;
      triggerElement?.focus();
    }
  }
</script>

<svelte:window onkeydown={closeOnEscape} />

<Announcement href="/pricing" tag="Free">
  Unlimited achievements and verification, free forever
</Announcement>

<div class="header-bar">
  <nav class="nav" aria-label="Primary">
    <a class="brand" href="/">
      <Logo size={24} />
      <span>syoksheet</span>
    </a>

    <div class="actions">
      {#each links as link (link.href)}
        <a class="link" href={link.href}>{link.label}</a>
      {/each}
      <Button variant="ghost" size="md" href="/signin">Sign in</Button>
      <Button variant="primary" size="md" href="/signup">Get started</Button>
    </div>

    <Collapsible.Root bind:open={menuOpen}>
      {#snippet child({ props: rootProps })}
        <div {...rootProps} class="menu">
          <Collapsible.Trigger>
            {#snippet child({ props })}
              <!-- The label stays the same in both states. Collapsible sets aria-expanded,
                   which is what tells a screen reader whether the menu is open. -->
              <button {...props} bind:this={triggerElement} class="toggle" aria-label="Menu">
                {#if menuOpen}
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                {:else}
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <line x1="4" y1="9" x2="20" y2="9" />
                    <line x1="4" y1="15" x2="20" y2="15" />
                  </svg>
                {/if}
              </button>
            {/snippet}
          </Collapsible.Trigger>

          <!-- hiddenUntilFound has to be off: it defaults to on and overrides forceMount,
               which is what keeps the panel out of the page until it opens.

               The cost is that the trigger's aria-controls names an element that is not
               in the page while the menu is closed, which an accessibility audit will
               flag. It is accepted. Keeping the panel mounted would cost the open and
               close transition, and content hidden with `until-found` behaves differently
               again, because find-in-page can reach into it. -->
          <Collapsible.Content forceMount hiddenUntilFound={false}>
            {#snippet child({ props, open })}
              {#if open}
                <div {...props} class="panel" transition:collapse>
                  <ul class="panel-links">
                    {#each links as link (link.href)}
                      <li>
                        <a href={link.href} onclick={() => (menuOpen = false)}>{link.label}</a>
                      </li>
                    {/each}
                  </ul>

                  <div class="panel-actions">
                    <Button variant="secondary" size="lg" href="/signin" width="full">
                      Sign in
                    </Button>
                    <Button variant="primary" size="lg" href="/signup" width="full">
                      Get started
                    </Button>
                  </div>
                </div>
              {/if}
            {/snippet}
          </Collapsible.Content>
        </div>
      {/snippet}
    </Collapsible.Root>
  </nav>
</div>

<style lang="scss">
  @use '../../../../scss/typography-marketing' as marketing;
  @use '../../../../scss/breakpoints' as bp;

  .header-bar {
    position: sticky;
    inset-block-start: 0;
    z-index: 50;
    background: color-mix(in srgb, var(--color-canvas) 82%, transparent);
    box-shadow: 0 1px 0 var(--color-border);
    backdrop-filter: saturate(160%) blur(12px);
  }

  .nav {
    display: flex;
    gap: var(--space-4);
    align-items: center;
    justify-content: space-between;
    max-inline-size: calc(var(--layout-content-wide) + var(--layout-gutter) * 2);
    block-size: var(--layout-header-height);
    margin-inline: auto;
    padding-inline: var(--layout-gutter);
  }

  .brand {
    display: inline-flex;
    flex: none;
    gap: 9px;
    align-items: center;
    color: var(--color-text);
    text-decoration: none;

    @include marketing.marketing-h4;
  }

  .actions {
    display: none;
    flex: none;
    gap: var(--space-2);
    align-items: center;

    @include bp.at-least('md') {
      display: flex;
    }
  }

  .link {
    display: inline-flex;
    padding-inline: var(--space-3);
    color: var(--color-text-secondary);
    font-weight: 500;
    text-decoration: none;
    transition: color var(--duration-fast) var(--ease-fade);

    @include marketing.marketing-small;
  }

  .link:hover {
    color: var(--color-text);
  }

  // The whole control goes away above the breakpoint. Hiding only the button would leave
  // an empty flex item behind, and `justify-content: space-between` would space against
  // it as if it were still there.
  .menu {
    @include bp.at-least('md') {
      display: none;
    }
  }

  .toggle {
    display: grid;
    place-items: center;
    inline-size: 40px;
    block-size: 40px;
    padding: 0;
    border-radius: var(--radius-sm);
    color: var(--color-text);
    transition: background var(--duration-fast) var(--ease-fade);
  }

  .toggle:hover {
    background: var(--color-surface-sunken);
  }

  .toggle svg {
    inline-size: 22px;
    block-size: 22px;
    fill: none;
    stroke: currentcolor;
    stroke-linecap: round;
    stroke-width: 2;
  }

  // Absolute inside the sticky header, so it follows the header on scroll with nothing
  // to measure. No overlay: the panel is opaque and sits directly under the header.
  .panel {
    position: absolute;
    inset-block-start: 100%;
    inset-inline: 0;
    max-block-size: calc(100dvh - var(--layout-header-height));
    overflow-y: auto;
    border-block-end: 1px solid var(--color-border);
    background: var(--color-canvas);
    box-shadow: 0 12px 24px rgb(10 10 11 / 8%);
  }

  .panel-links {
    padding-inline: var(--layout-gutter);
  }

  .panel-links li + li {
    border-block-start: 1px solid var(--color-border-subtle);
  }

  .panel-links a {
    display: block;
    padding-block: var(--space-5);
    color: var(--color-text);
    font-weight: 500;
    text-decoration: none;

    @include marketing.marketing-h4;
  }

  .panel-actions {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--layout-gutter);
    padding-block-start: var(--space-6);
  }
</style>
