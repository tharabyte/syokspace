<script lang="ts">
  import { Button } from '$components/actions/button';
  import { ButtonGroup } from '$components/actions/button-group';
  import { Assurances, Band, ClosingCta, SectionHead, SiteFooter, SiteHeader } from '../../components';
  import { Segmented } from '$components/forms/segmented';
  import { Table } from '$components/data/table';
  import { Accordion } from '$components/disclosure/accordion';
  import type { BillingCycle, Plan } from './cycle';
  import { appear } from '@/lib/motion';

  let cycle = $state<BillingCycle>('monthly');

  const personalPlans: Plan[] = [
    {
      name: 'Free',
      price: { monthly: '$0', annual: '$0' },
      cadence: { monthly: 'always', annual: 'always' },
      summary: 'Build the whole record and get it verified. Nothing expires.',
      action: { label: 'Get started for free', href: '/signup', variant: 'primary' },
    },
    {
      name: 'Pro',
      price: { monthly: '$10', annual: '$100' },
      cadence: { monthly: 'per month', annual: 'per year' },
      summary: 'Everything in Free, plus evidence, exports and analytics.',
      action: { label: 'Go Pro', href: '/signup', variant: 'secondary' },
    },
  ];

  // Plan names only. The feature column is added when the table is built, and these
  // double as the per-cell keys, so a cell is keyed by the plan it belongs to.
  const personalColumns = ['Free', 'Pro'];
  const organizationColumns = ['Free', 'Growth', 'Business'];

  const personalFeatures = [
    { feature: 'Achievements', cells: ['Unlimited', 'Unlimited'] },
    { feature: 'Verification requests', cells: ['Unlimited', 'Unlimited'] },
    { feature: 'Organizations you can create', cells: ['Unlimited', 'Unlimited'] },
    { feature: 'Attachments per achievement', cells: [false, 'Unlimited'] },
    { feature: 'Personal analytics', cells: [false, true] },
    { feature: 'Custom wall URL', cells: [false, true] },
    { feature: 'Export as PDF', cells: [false, true] },
    { feature: 'API tokens', cells: [false, true] },
    { feature: 'Priority support', cells: [false, true] },
  ];

  const organizationPlans: Plan[] = [
    {
      name: 'Free',
      price: { monthly: '$0', annual: '$0' },
      cadence: { monthly: 'always', annual: 'always' },
      summary: 'Verify your people and post three roles. No card needed.',
      action: { label: 'Create an organization', href: '/signup', variant: 'secondary' },
    },
    {
      name: 'Growth',
      price: { monthly: '$39', annual: '$390' },
      cadence: { monthly: 'per month', annual: 'per year' },
      summary: 'Search verified candidates and see how your brand performs.',
      action: { label: 'Start with Growth', href: '/signup', variant: 'primary' },
    },
    {
      name: 'Business',
      price: { monthly: '$99', annual: '$990' },
      cadence: { monthly: 'per month', annual: 'per year' },
      summary: 'Push roles from your ATS and sign in through your own provider.',
      action: { label: 'Start with Business', href: '/signup', variant: 'secondary' },
    },
  ];

  const organizationFeatures = [
    { feature: 'Members', cells: ['Unlimited', 'Unlimited', 'Unlimited'] },
    { feature: 'Teams', cells: ['Unlimited', 'Unlimited', 'Unlimited'] },
    { feature: 'Verification queue', cells: ['Unlimited', 'Unlimited', 'Unlimited'] },
    { feature: 'Public wall and verified badge', cells: [true, true, true] },
    { feature: 'Active job postings', cells: ['3', 'Unlimited', 'Unlimited'] },
    { feature: 'Talent search', cells: [false, true, true] },
    { feature: 'Organization analytics', cells: [false, true, true] },
    { feature: 'Custom branding', cells: [false, true, true] },
    { feature: 'Pinned achievements on your wall', cells: [false, 'Up to 3', 'Up to 3'] },
    { feature: 'Jobs Push API', cells: [false, false, true] },
    { feature: 'Outbound webhooks', cells: [false, false, true] },
    { feature: 'API access', cells: [false, false, true] },
    { feature: 'Single sign-on (OIDC)', cells: [false, false, true] },
  ];

  const neverPaid = [
    {
      capability: 'Members and teams',
      reason: 'Members are administrators, not customers. Most employees never join at all.',
    },
    {
      capability: 'Verification',
      reason: 'Every verification makes the whole record more credible. It is the point of the platform.',
    },
    {
      capability: 'Your public wall and badge',
      reason: 'Other organizations see it and want one. That is the best advertising there is.',
    },
    {
      capability: 'Three active job postings',
      reason: 'Each posting is a public page that brings people in.',
    },
  ];
  const faq = [
    {
      question: 'Is there a free trial?',
      answer:
        'No, and there never will be. The Free tier is the trial: it does not expire, it needs no card, and everything that builds your record stays free on it. A trial that runs out would just delete the reason to start.',
    },
    {
      question: 'Do you charge per member?',
      answer:
        'No, on any plan. A company of five and a company of five thousand pay the same, because what you buy is access to candidates, not the right to have staff here. Charging per member would tax the exact activity the platform depends on.',
    },
    {
      question: 'Is there a limit on how much I can add?',
      answer:
        'Not by plan. Creating achievements and requesting verification are rate limited to stop automation, at 30 an hour and 100 a day, and 20 verification requests a day. Those numbers are identical on every plan, because they exist to keep the record clean rather than to sell an upgrade. Nobody writing real achievements reaches them.',
    },
    {
      question: 'What happens to my work if I downgrade?',
      answer:
        'Nothing is deleted. Your achievements stay exactly as they are, because the free tier does not cap them. Attachments on unverified achievements are hidden until you upgrade again, and attachments on verified ones stay visible permanently, since someone vouched for that claim while the evidence was on display.',
    },
    {
      question: 'What do I save by paying annually?',
      answer:
        'Two months. Annual billing is ten months of the monthly price, so Pro is $100 a year instead of $120, Growth is $390 instead of $468, and Business is $990 instead of $1,188.',
    },
    {
      question: 'Is there a plan above Business?',
      answer:
        'No. Business is the highest plan and every price is on this page. An invoiced tier implies payment terms, an SLA and contract negotiation, none of which we can service properly today. If enough organizations ask for the same things, we will build it from those requests rather than guess at it now.',
    },
  ];
</script>

<svelte:head>
  <title>Pricing · syoksheet</title>
  <meta
    name="description"
    content="Free to build your record and get it verified. You pay only to get more out of it. One published price per plan, no per-member charge and no trial."
  />
  <meta property="og:title" content="Pricing · syoksheet" />
  <meta
    property="og:description"
    content="Free to build your record and get it verified. You pay only to get more out of it."
  />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://syoksheet.com/pricing" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="https://syoksheet.com/pricing" />
</svelte:head>

{#snippet availability(cell: boolean | string)}
  {#if typeof cell === 'boolean'}
    <svg class="mark" class:yes={cell} viewBox="0 0 24 24" aria-hidden="true">
      {#if cell}
        <polyline points="20 6 9 17 4 12" />
      {:else}
        <line x1="18" y1="6" x2="6" y2="18" />
        <line x1="6" y1="6" x2="18" y2="18" />
      {/if}
    </svg>
    <span class="visually-hidden">{cell ? 'Included' : 'Not included'}</span>
  {:else}
    {cell}
  {/if}
{/snippet}

<SiteHeader />

<main>
  <section class="hero">
    <div class="container">
      <div class="hero-copy">
        <h1>Free to build. Paid to get more out of it.</h1>
        <p class="lead">
          Writing down your work and having it confirmed is free, on every plan, forever. You
          pay only when you want to take more out of the record than you put in.
        </p>
        <div class="hero-actions">
          <ButtonGroup>
            <Button variant="primary" size="lg" href="/signup">Get started for free</Button>
            <Button variant="secondary" size="lg" href="mailto:support@syoksheet.com">
              Talk to sales
            </Button>
          </ButtonGroup>
        </div>
        <div class="hero-assurances">
          <Assurances
            items={[
              { lead: 'No', text: 'per-member charge' },
              { lead: 'No', text: 'trial to expire' },
            ]}
          />
        </div>
      </div>
    </div>
  </section>

  <Band id="individuals">
    <SectionHead
      number="01"
      kicker="For people"
      heading="Your record, your plan"
      subheading="Everything that builds the record is free. Pro adds evidence, exports and the numbers behind your wall."
    />

    <div class="cycle">
      <Segmented
        label="Billing cycle"
        segments={[
          { value: 'monthly', label: 'Monthly' },
          { value: 'annual', label: 'Annual' },
        ]}
        value={cycle}
        onChange={(next) => (cycle = next)}
      />
      <p class="saving">Annual billing is two months free.</p>
    </div>

    <div class="plans plans-2">
      {#each personalPlans as plan (plan.name)}
        <article class="plan">
          <h3>{plan.name}</h3>
          <p class="price">
            {#key cycle}
              <span class="amount" in:appear>{plan.price[cycle]}</span>
              <span class="cadence" in:appear>{plan.cadence[cycle]}</span>
            {/key}
          </p>
          <p class="summary">{plan.summary}</p>
          <Button variant={plan.action.variant} size="lg" href={plan.action.href} width="full">
            {plan.action.label}
          </Button>
        </article>
      {/each}
    </div>

    <div class="compare">
      <Table
        label="Personal plans compared"
        rowHeaders
        columns={[{ label: 'Feature' }, ...personalColumns.map((label) => ({ label }))]}
      >
        {#each personalFeatures as row (row.feature)}
          <tr>
            <th scope="row">{row.feature}</th>
            {#each row.cells as cell, index (personalColumns[index])}
              <td>{@render availability(cell)}</td>
            {/each}
          </tr>
        {/each}
      </Table>
    </div>
  </Band>

  <Band id="organizations" tone="sunken">
    <SectionHead
      number="02"
      kicker="For organizations"
      heading="Confirm your people, find the next ones"
      subheading="Verifying and posting stay free at any size. You pay to search the graph, not to be in it."
    />

    <div class="cycle">
      <Segmented
        label="Billing cycle"
        segments={[
          { value: 'monthly', label: 'Monthly' },
          { value: 'annual', label: 'Annual' },
        ]}
        value={cycle}
        onChange={(next) => (cycle = next)}
      />
      <p class="saving">Annual billing is two months free.</p>
    </div>

    <div class="plans plans-3">
      {#each organizationPlans as plan (plan.name)}
        <article class="plan">
          <h3>{plan.name}</h3>
          <p class="price">
            {#key cycle}
              <span class="amount" in:appear>{plan.price[cycle]}</span>
              <span class="cadence" in:appear>{plan.cadence[cycle]}</span>
            {/key}
          </p>
          <p class="summary">{plan.summary}</p>
          <Button variant={plan.action.variant} size="lg" href={plan.action.href} width="full">
            {plan.action.label}
          </Button>
        </article>
      {/each}
    </div>

    <div class="compare">
      <Table
        label="Organization plans compared"
        rowHeaders
        columns={[{ label: 'Feature' }, ...organizationColumns.map((label) => ({ label }))]}
      >
        {#each organizationFeatures as row (row.feature)}
          <tr>
            <th scope="row">{row.feature}</th>
            {#each row.cells as cell, index (organizationColumns[index])}
              <td>{@render availability(cell)}</td>
            {/each}
          </tr>
        {/each}
      </Table>
    </div>
  </Band>

  <Band>
    <SectionHead
      number="03"
      kicker="Always free"
      heading="What organizations never pay for"
      subheading="These stay free at every size, permanently. They are not an introductory offer."
    />

    <dl class="never">
      {#each neverPaid as item (item.capability)}
        <div>
          <dt>{item.capability}</dt>
          <dd>{item.reason}</dd>
        </div>
      {/each}
    </dl>
  </Band>

  <Band tone="sunken">
    <SectionHead number="04" kicker="Questions" heading="Before you pick a plan" />
    <Accordion
      scale="marketing"
      items={faq.map((entry) => ({ id: entry.question, heading: entry.question, body: entry.answer }))}
    />
  </Band>

  <ClosingCta
    heading="Start with free. It stays useful."
    body="Document what you did, ask the people who were there to confirm it, and share a record anyone can check."
    meta={['No per-member charge', 'No trial to expire', 'Verification never capped']}
  />
</main>

<SiteFooter />

<style lang="scss">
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

  .hero-actions {
    margin-block-start: var(--space-8);
  }

  .hero-assurances {
    margin-block-start: var(--space-6);
  }

  .lead {
    max-inline-size: 56ch;
    margin-block-start: var(--space-5);
    color: var(--color-text-secondary);
    text-wrap: pretty;

    @include marketing.marketing-lead;
  }

  .plans {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-5);
    margin-block-start: clamp(32px, 4vw, 48px);
  }

  .plans-2 {
    @include bp.at-least('md') {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  .plans-3 {
    @include bp.at-least('md') {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  .plan {
    display: flex;
    flex-direction: column;
    padding: var(--space-6);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-surface);
  }

  .plan h3 {
    @include marketing.marketing-h4;
  }

  .price {
    margin-block-start: var(--space-3);
  }

  .amount {
    color: var(--color-text);

    @include marketing.marketing-h2;
  }

  .cadence {
    color: var(--color-text-muted);

    @include marketing.marketing-small;
  }

  // The summary takes the slack so every button sits on the same line across the row.
  .summary {
    flex: 1;
    margin-block: var(--space-4) var(--space-6);
    color: var(--color-text-secondary);

    @include marketing.marketing-small;
  }

  .cycle {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2) var(--space-4);
    align-items: center;
    margin-block-start: clamp(28px, 3vw, 40px);
  }

  .saving {
    color: var(--color-success);

    @include marketing.marketing-meta;
  }

  .compare {
    margin-block-start: var(--space-6);
  }

  .mark {
    display: inline-block;
    inline-size: 20px;
    block-size: 20px;
    fill: none;
    stroke: var(--color-text-muted);
    stroke-linecap: round;
    stroke-width: 1.75;
    vertical-align: middle;
  }

  .mark.yes {
    stroke: var(--color-success);
  }

  .never {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-5);
    margin-block-start: clamp(32px, 4vw, 48px);

    @include bp.at-least('md') {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  .never div {
    padding: var(--space-5);
    border-inline-start: 2px solid var(--color-success);
  }

  .never dt {
    color: var(--color-text);

    @include marketing.marketing-h4;
  }

  .never dd {
    margin-block-start: var(--space-2);
    color: var(--color-text-secondary);

    @include marketing.marketing-small;
  }
</style>
