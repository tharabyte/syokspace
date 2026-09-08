<script lang="ts">
  import { Button } from '$components/actions/button';
  import { ButtonGroup } from '$components/actions/button-group';
  import {
    Assurances,
    Band,
    ClosingCta,
    ImageSlot,
    SectionHead,
    SiteFooter,
    SiteHeader,
  } from '../../components';

  const steps = [
    {
      number: '1',
      heading: 'Add one DNS record',
      body: 'A single TXT record proves you control the domain. Nothing else about your DNS changes, and we re-check it twice a year so the badge always reflects the truth.',
    },
    {
      number: '2',
      heading: 'Your team confirms work',
      body: 'People who were there confirm what someone did. The confirmation carries your organization, not an individual opinion.',
    },
    {
      number: '3',
      heading: 'It stays true afterwards',
      body: 'A confirmation records who vouched and when. It survives the person leaving, and it cannot be edited into something else.',
    },
  ];

  const hiring = [
    {
      heading: 'Post roles',
      body: 'Publish openings that appear in a public, indexed directory. Three at a time on Free, unlimited on paid plans.',
      placeholder: 'Screenshot: publishing a role',
    },
    {
      heading: 'See why someone matches',
      body: 'Every match shows its reasoning: which confirmed achievements met which requirements. No opaque score.',
      placeholder: 'Screenshot: a match breakdown',
    },
    {
      heading: 'Search the open pool',
      body: 'Find people whose confirmed work fits a role, among those who chose to be found. Available on Growth and Business.',
      placeholder: 'Screenshot: talent search results',
    },
  ];

  const plans = [
    { tier: 'Free', price: '$0', body: 'Verification, your wall, and three active roles.' },
    { tier: 'Growth', price: '$39 / mo', body: 'Talent search, analytics and custom branding.' },
    { tier: 'Business', price: '$99 / mo', body: 'Jobs Push API, webhooks and single sign-on.' },
  ];
</script>

<svelte:head>
  <title>For organizations · syoksheet</title>
  <meta
    name="description"
    content="Confirm the work your people actually did, show it on a public wall nobody can fake, and hire from candidates whose achievements are already verified. Verification is free at every size."
  />
  <meta property="og:title" content="For organizations · syoksheet" />
  <meta
    property="og:description"
    content="Confirm the work your people actually did, and hire from candidates whose achievements are already verified."
  />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://syoksheet.com/for-organizations" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="https://syoksheet.com/for-organizations" />
</svelte:head>

<SiteHeader />

<main>
  <section class="hero">
    <div class="container">
      <div class="hero-copy">
        <h1>Put your name behind the work your people did.</h1>
        <p class="lead">
          Confirm the work your team actually did, show it publicly where candidates and customers
          can see it, and hire from people whose achievements someone has already stood behind.
        </p>
        <div class="hero-actions">
          <ButtonGroup>
            <Button variant="primary" size="lg" href="/signup">Create an organization</Button>
            <Button variant="secondary" size="lg" href="mailto:support@syoksheet.com">
              Talk to sales
            </Button>
          </ButtonGroup>
        </div>
        <div class="hero-assurances">
          <Assurances
            items={[
              { lead: 'Never', text: 'charged per member' },
              { lead: 'Free', text: 'verification, at any size' },
            ]}
          />
        </div>
      </div>
      <div class="hero-visual">
        <ImageSlot label="Hero: an organization wall of verified achievements" ratio="16 / 9" />
      </div>
    </div>
  </section>

  <Band>
    <SectionHead
      number="01"
      kicker="Why it matters"
      heading="A claim you confirm is worth more than a claim on a CV."
      subheading="Anyone can write that they rebuilt your billing system. Only you can say whether they did."
    />

    <div class="split">
      <div class="split-copy">
        <p>
          Hiring runs on claims nobody checks. References are slow, thin, and arrive too late to
          change a decision. Meanwhile the strongest evidence about someone's work already exists,
          held by the organizations they did it for.
        </p>
        <p>
          Confirming it costs you a minute and makes the record permanently more useful, to the
          person who earned it and to everyone who later has to assess them.
        </p>
      </div>
      <ImageSlot label="A confirmed achievement showing the confirming organization" ratio="4 / 3" />
    </div>
  </Band>

  <Band tone="sunken">
    <SectionHead
      number="02"
      kicker="Verify your domain"
      heading="One DNS record, then your confirmations carry your name."
      subheading="Verification is free on every plan, including Free, and it is never capped. It is the part of this that makes everything else worth anything."
    />

    <ol class="steps">
      {#each steps as step (step.number)}
        <li>
          <span class="step-number">{step.number}</span>
          <h3>{step.heading}</h3>
          <p>{step.body}</p>
        </li>
      {/each}
    </ol>
  </Band>

  <Band>
    <SectionHead
      number="03"
      kicker="Showcase the work"
      heading="Recruitment marketing that cannot be invented."
      subheading="A page of real achievements by real people, each one confirmed. It says more about working somewhere than any careers page."
    />

    <div class="split">
      <div class="split-copy">
        <p>
          Your wall is public, indexed, and free at every tier. Candidates read what your team
          actually shipped rather than what a copywriter said about the culture.
        </p>
        <p>
          Paid plans add your branding and let you pin the achievements you most want seen. The
          wall itself is never behind a plan.
        </p>
      </div>
      <ImageSlot label="An organization wall with branding and pinned achievements" ratio="4 / 3" />
    </div>
  </Band>

  <Band tone="sunken">
    <SectionHead
      number="04"
      kicker="Hiring"
      heading="Start from confirmed work, not from a stack of claims."
      subheading="Post a role and see candidates whose achievements already carry someone else's name against them."
    />

    <div class="hiring">
      {#each hiring as item (item.heading)}
        <article>
          <h3>{item.heading}</h3>
          <p>{item.body}</p>
          <ImageSlot label={item.placeholder} ratio="4 / 3" />
        </article>
      {/each}
    </div>
  </Band>

  <Band>
    <SectionHead
      number="05"
      kicker="Plans"
      heading="Flat pricing, whatever your size."
      subheading="You are never charged per member. A company of five and a company of five thousand pay the same, because what you buy is access to candidates."
    />

    <dl class="plans">
      {#each plans as plan (plan.tier)}
        <div>
          <dt>{plan.tier}<small>{plan.body}</small></dt>
          <dd>{plan.price}</dd>
        </div>
      {/each}
    </dl>

    <a class="more" href="/pricing#organizations">Compare organization plans</a>
  </Band>

  <ClosingCta
    heading="Confirm the work your people did."
    body="Verify your domain, confirm what your team achieved, and let that record do the hiring argument for you."
    action={{ label: 'Create an organization', href: '/signup' }}
    meta={['No per-member charge', 'Verification never capped', 'No trial to expire']}
  />
</main>

<SiteFooter />

<style lang="scss">
  @use '../../../../../scss/typography' as type;
  @use '../../../../../scss/typography-marketing' as marketing;
  @use '../../../../../scss/breakpoints' as bp;

  .hero {
    padding-block: clamp(48px, 6vw, 80px) clamp(56px, 7vw, 96px);
  }

  .container {
    max-inline-size: calc(var(--layout-content-wide) + var(--layout-gutter) * 2);
    margin-inline: auto;
    padding-inline: var(--layout-gutter);
  }

  h1 {
    max-inline-size: 18ch;
    text-wrap: balance;

    @include marketing.marketing-display;
  }

  .lead {
    max-inline-size: 56ch;
    margin-block-start: var(--space-5);
    color: var(--color-text-secondary);
    text-wrap: pretty;

    @include marketing.marketing-lead;
  }

  .hero-actions {
    margin-block-start: var(--space-8);
  }

  .hero-assurances {
    margin-block-start: var(--space-6);
  }

  .hero-visual {
    margin-block-start: clamp(40px, 5vw, 64px);
  }

  .split {
    display: grid;
    grid-template-columns: 1fr;
    gap: clamp(28px, 4vw, 56px);
    align-items: center;
    margin-block-start: clamp(32px, 4vw, 48px);

    @include bp.at-least('md') {
      grid-template-columns: 1fr 1fr;
    }
  }

  .split-copy p + p {
    margin-block-start: var(--space-4);
  }

  .split-copy p {
    max-inline-size: 52ch;
    color: var(--color-text-secondary);

    @include marketing.marketing-body;
  }

  .steps {
    display: grid;
    grid-template-columns: 1fr;
    gap: clamp(28px, 4vw, 48px);
    margin-block-start: clamp(32px, 4vw, 48px);

    @include bp.at-least('md') {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  .step-number {
    display: grid;
    place-items: center;
    inline-size: 26px;
    block-size: 26px;
    border-radius: 999px;
    background: var(--color-action);
    color: var(--color-on-action);
    font-family: var(--font-mono);

    @include type.type-chip;

    font-weight: 600;
  }

  .steps h3 {
    margin-block-start: var(--space-4);

    @include marketing.marketing-h4;
  }

  .steps p {
    margin-block-start: var(--space-2);
    color: var(--color-text-secondary);

    @include marketing.marketing-small;
  }

  .hiring {
    display: grid;
    grid-template-columns: 1fr;
    gap: clamp(28px, 4vw, 48px);
    margin-block-start: clamp(32px, 4vw, 48px);

    @include bp.at-least('md') {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  .hiring article {
    display: flex;
    flex-direction: column;
  }

  .hiring h3 {
    @include marketing.marketing-h4;
  }

  .hiring p {
    flex: 1;
    margin-block: var(--space-2) var(--space-5);
    color: var(--color-text-secondary);

    @include marketing.marketing-small;
  }

  .plans {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-5);
    margin-block-start: clamp(32px, 4vw, 48px);

    @include bp.at-least('md') {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  .plans div {
    padding: var(--space-5);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }

  .plans dt {
    color: var(--color-text);

    @include marketing.marketing-h4;
  }

  .plans dt small {
    display: block;
    margin-block-start: var(--space-2);
    color: var(--color-text-secondary);

    @include marketing.marketing-small;
  }

  .plans dd {
    margin-block-start: var(--space-4);
    color: var(--color-text-muted);

    @include marketing.marketing-meta;
  }

  .more {
    display: inline-block;
    margin-block-start: var(--space-6);
    color: var(--color-action);
    font-weight: 500;
    text-decoration: none;

    @include marketing.marketing-small;
  }

  .more:hover {
    text-decoration: underline;
  }
</style>
