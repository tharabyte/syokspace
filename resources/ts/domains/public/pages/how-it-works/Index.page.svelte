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

  const paths = [
    {
      heading: 'Someone you name',
      body: 'You give a name and an email address. They get a link that works once and expires after thirty days, and they need no account to use it. They see the whole achievement, state how they knew about it, can leave a comment, and choose whether their name shows or they stay anonymous.',
      placeholder: 'Screenshot: the page a verifier sees',
    },
    {
      heading: 'The organization',
      body: 'The request joins the queue inside the organization, where a member of the team holding the approval permission confirms it, or turns it down and can say why. That confirmation carries the organization rather than one individual, so its badge is deliberately the more prominent of the two.',
      placeholder: 'Screenshot: an organization verification queue',
    },
  ];

  const domainSteps = [
    {
      number: '1',
      heading: 'Add one TXT record',
      body: 'The record proves the organization controls the domain. The check runs in the background rather than during a page load, and retries every four hours for up to seventy-two.',
    },
    {
      number: '2',
      heading: 'The badge, wall and queue unlock',
      body: 'Once the record is found the organization is activated: its badge appears, its public wall goes live, and its people can start confirming work done there.',
    },
    {
      number: '3',
      heading: 'It is checked again, twice a year',
      body: 'A failed check opens a fourteen-day grace period with daily retries, and the organization stays verified throughout. If the record never comes back, the badge, wall and queue are withdrawn until it does.',
    },
  ];

  const afterwards = [
    'The moment an achievement is confirmed, its core fields lock. A confirmed claim cannot be quietly edited into a different one.',
    'Unlocking is allowed, and it removes every confirmation on that achievement. There is no path that keeps the confirmation and changes what was confirmed.',
    'Attachments on a confirmed achievement stay visible for good, even if the owner later moves to a smaller plan. A verifier vouched while that evidence was on display.',
    'Somebody who confirmed your work before they had an account finds those confirmations already attached when they sign up with the same address.',
  ];

  const notThis = [
    {
      heading: 'Not a cryptographic signature',
      body: 'Nothing is signed and nothing is anchored anywhere. If a page tells you otherwise, that page is wrong.',
    },
    {
      heading: 'Not a blockchain',
      body: 'There is no ledger and no token. Records live in an ordinary database, and the trust comes from who vouched, not from where the row is stored.',
    },
    {
      heading: 'Not a scraped employment record',
      body: 'Nothing is pulled out of an applicant tracking system or an HR platform. Every confirmation exists because a person chose to give it.',
    },
  ];
</script>

<svelte:head>
  <title>How it works · syoksheet</title>
  <meta
    name="description"
    content="How a claim gets stood behind: a company proves it owns its domain, and a person who was there confirms the work. No signatures, no blockchain, no scraped records."
  />
  <meta property="og:title" content="How it works · syoksheet" />
  <meta
    property="og:description"
    content="A company proves it owns its domain, and a person who was there confirms the work happened. Here is the whole mechanism."
  />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://syoksheet.com/how-it-works" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="canonical" href="https://syoksheet.com/how-it-works" />
</svelte:head>

<SiteHeader />

<main>
  <section class="hero">
    <div class="container">
      <div class="hero-copy">
        <h1>How a claim gets stood behind.</h1>
        <p class="lead">
          A company proves it owns its domain, and a person who was there says the work happened.
          That is the whole mechanism, and it is smaller than what most products in this space
          claim. Here is every part of it.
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
              { lead: 'Free', text: 'forever tier' },
              { lead: 'No', text: 'credit card' },
            ]}
          />
        </div>
      </div>
      <div class="hero-visual">
        <ImageSlot label="Hero: a confirmed achievement showing who vouched and when" ratio="16 / 9" />
      </div>
    </div>
  </section>

  <Band>
    <SectionHead
      number="01"
      kicker="Confirmation"
      heading="Two ways a claim gets confirmed."
      subheading="One achievement can carry several confirmations, from both routes at once. More people standing behind a claim makes it harder to doubt, which is the point."
    />

    <div class="paths">
      {#each paths as path (path.heading)}
        <article>
          <h3>{path.heading}</h3>
          <p>{path.body}</p>
          <ImageSlot label={path.placeholder} ratio="4 / 3" />
        </article>
      {/each}
    </div>
  </Band>

  <Band tone="sunken">
    <SectionHead
      number="02"
      kicker="Domain proof"
      heading="Why an organization's word counts for more."
      subheading="Anyone can type a company name into a form. Proving you control that company's domain is a different thing, and it is what turns a confirmation into evidence."
    />

    <ol class="steps">
      {#each domainSteps as step (step.number)}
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
      kicker="The hard part"
      heading="You can never confirm your own work."
      subheading="This is the rule the rest of it rests on, and it has no exceptions."
    />

    <div class="split">
      <div class="split-copy">
        <p>
          Without it the attack is obvious. Buy a domain, create an organization, pass verification,
          then approve your own achievements all afternoon. So the approve action simply does not
          exist when the achievement belongs to the person approving, and there is no override, not
          even for the person who owns the organization.
        </p>
        <p>
          It has a cost we accept deliberately. Where one person is the only one who can approve,
          their own achievements stay unverified until somebody else is given the permission. That
          reads like a bug the first time it happens. It is the rule working.
        </p>
        <p>
          For the same reason, somebody credited as a collaborator on an achievement cannot send
          back a personal confirmation of it. They were a participant, not an independent witness.
        </p>
      </div>
      <ImageSlot label="The approve action, unavailable on your own achievement" ratio="4 / 3" />
    </div>
  </Band>

  <Band tone="sunken">
    <SectionHead
      number="04"
      kicker="Afterwards"
      heading="What holds once it is confirmed."
      subheading="A confirmation is worth nothing if the claim underneath it can change afterwards."
    />

    <ul class="holds">
      {#each afterwards as point (point)}
        <li>{point}</li>
      {/each}
    </ul>
  </Band>

  <Band>
    <SectionHead
      number="05"
      kicker="Plainly"
      heading="What this is not."
      subheading="A technical reader arrives assuming a mechanism that is not here, so it is worth saying what is absent."
    />

    <div class="nots">
      {#each notThis as item (item.heading)}
        <article>
          <h3>{item.heading}</h3>
          <p>{item.body}</p>
        </article>
      {/each}
    </div>

    <p class="closing-note">
      What is left is a company that proved it owns its domain and a person who was there confirming
      the claim. It is a smaller promise than a signature or a ledger, and it is the one that
      survives being checked.
    </p>
  </Band>

  <ClosingCta
    heading="Write it down, then ask the people who were there."
    body="Document the work while you still remember the detail, and let the people and companies who saw it stand behind the record."
    action={{ label: 'Get started for free', href: '/signup' }}
    meta={['Free forever tier', 'No credit card']}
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

  .paths,
  .nots {
    display: grid;
    grid-template-columns: 1fr;
    gap: clamp(28px, 4vw, 48px);
    margin-block-start: clamp(32px, 4vw, 48px);
  }

  .paths {
    @include bp.at-least('md') {
      grid-template-columns: 1fr 1fr;
    }
  }

  .nots {
    @include bp.at-least('md') {
      grid-template-columns: repeat(3, 1fr);
    }
  }

  .paths h3,
  .nots h3 {
    @include marketing.marketing-h4;
  }

  .paths p,
  .nots p {
    margin-block: var(--space-2) var(--space-5);
    color: var(--color-text-secondary);

    @include marketing.marketing-small;
  }

  .nots p {
    margin-block-end: 0;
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

  .split-copy p {
    max-inline-size: 52ch;
    color: var(--color-text-secondary);

    @include marketing.marketing-body;
  }

  .split-copy p + p {
    margin-block-start: var(--space-4);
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

  .holds {
    display: grid;
    gap: var(--space-5);
    margin-block-start: clamp(32px, 4vw, 48px);
  }

  .holds li {
    max-inline-size: 76ch;
    padding-inline-start: var(--space-5);
    border-inline-start: 2px solid var(--color-action);
    color: var(--color-text-secondary);

    @include marketing.marketing-body;
  }

  .closing-note {
    max-inline-size: 62ch;
    margin-block-start: clamp(32px, 4vw, 48px);
    color: var(--color-text);
    text-wrap: pretty;

    @include marketing.marketing-lead;
  }
</style>
