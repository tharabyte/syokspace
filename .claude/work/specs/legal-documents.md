# Legal Documents

What each public legal document must contain, how they are stored and served, and what is still blocked. Drafting happens later; this file is the brief for it.

Reviewed with the founder on 2026-09-09: storage and rendering (settled), and the privacy policy outline. Documents 2 through 7 below are outlines written from the docs, not yet reviewed.

## Storage and rendering (settled)

One Markdown file per document per version, in the app repo. Nothing in the database, nothing ever deleted, and no CMS: costed on 2026-09-12 and deferred until someone who cannot deploy needs to change public words.

```
resources/legal/
  privacy/2026-11-01.md
  service-agreements/2026-11-01.md
  acceptable-use/2026-11-01.md
```

- Current version = newest file whose date is not in the future.
- `/legal/privacy` renders the current file, `/legal/privacy/2026-11-01` renders that specific one, `/legal` lists every document with its version and effective date.
- Rendered server side with `league/commonmark`, which Laravel already ships. No new dependency.
- One shared Svelte layout receives title, version, effective date, rendered HTML and the version list. All design lives there; Markdown carries words only.
- Copy stays inline rather than going through translation files, the same exemption the marketing pages hold.
- Every version is a commit, so git is the trail and CI can prove an old version was never edited. That is the property a CMS would have cost, and it is why these documents stay in the repo even if the marketing pages later move to one.
- No separate public repo. A `syoksheet-legal` mirror would be a second copy needing a sync job, and it argues against the settled rule that a repository is created per self-hosted service when its first file exists.

**Hard requirement:** `agreement_acceptances.version` and `consent_records.policy_version` each name a version a user accepted, and the hub exists so they can read it. Old version files are therefore permanent and their URLs must keep working.

**Material changes get 30 days notice** before taking effect. Convention at GitHub and Basecamp, and closer to an obligation here because EU consumer rules expect advance notice before changing terms on a continuous contract.

## 1. Privacy policy (versioned, before the first public signup)

Sections, mostly fixed by GDPR Articles 13 and 14:

| # | Section | Contents |
|---|---------|----------|
| 1 | Who we are | The Sdn Bhd as controller, EU and UK representatives, contact addresses |
| 2 | Short summary | Plain-language table of what is collected and why, above the detail |
| 3 | What we collect | Account data, achievements, verification records, org membership, payment references, technical data |
| 4 | Why and on what basis | One row per purpose: contract, consent, or legitimate interest |
| 5 | Public content | What is visible to everyone and indexed by search engines |
| 6 | Who we share with | Processors, and DodoPayments separately as an independent controller |
| 7 | Where data goes | Hosted in the EEA, with transfers to US-established processors under Standard Contractual Clauses |
| 8 | Retention | The retention schedule in user-readable form |
| 9 | Your rights | All eight, plus consent withdrawal and complaining to a supervisory authority |
| 10 | Verification and other people's data | The Article 14 notice |
| 11 | Automated processing | What matching does and does not do |
| 12 | Children | Minimum age 18 |
| 13 | Cookies | Short section pointing at the cookie policy |
| 14 | Changes | Version archive and the 30-day notice |

Three things a template would get wrong:

- **External verifiers need an Article 14 notice.** Their name and email arrive from a user, not from them, so they must be told what is held, where it came from and their rights, at the latest on first contact. In practice a short notice plus a link inside the verification request email.
- **Automated processing needs a positive statement.** Match scores come from a fixed formula over skills, occupation, industry and location; no achievement or profile data reaches an AI provider; no decision with legal effect is made automatically because a person at the organization decides. Answers an Article 22 question, an AI Act question and a procurement questionnaire at once.
- **Restriction (Article 18) and objection (Article 21) are missing from the current rights table.** Objection matters because legitimate interests carry the audit log and in-product analytics. Neither needs a feature; both are handled by contacting us.

## 2. Service agreements (versioned, before the first public signup)

Three relationships under one page: individual users, organizations, API customers. Must state:

- DodoPayments is the legal seller. The purchase contract is with them, invoices come from them, refunds follow their process, and the published refund policy has to match what they will honor.
- Minimum age 18. It lives here rather than in a checkbox, so accepting the agreements is the attestation and no date of birth is stored.
- The acceptable use policy is incorporated by reference.
- What a verification is and is not. syoksheet does not warrant the truth of any claim; a verification is a statement by the verifier, not by us.
- Grounds for suspension and termination, and the appeal path.
- Limitation of liability, governing law (Malaysia), and the carve-outs consumer law does not let you disclaim.
- No SLA and no uptime commitment, consistent with the no-Enterprise-tier decision.
- API terms: rate limits, token security, permitted use of returned data, and that webhook delivery is best effort.

## 3. Acceptable use policy (unversioned, before the first public signup)

Enforcement cannot begin before the rules are published, and the enforcement ladder cites them.

- Prohibited content and conduct, in plain terms.
- Product-specific abuse: false claims, soliciting verifications from strangers, coordinated verification, gaming the trust graph.
- Identifier rules, matching the blocklist that gates usernames, org slugs and wall URLs but never free text.
- Spam, scraping and automated access.
- The enforcement ladder and the appeal path.
- Interacts with the DSA duty to give the affected user a statement of reasons and to tell the reporter the outcome.

## 4. Sub-processors (unversioned, before the first public signup)

Publishing job rather than a drafting job; procurement asks for it.

- One row per processor: purpose, company, country, transfer mechanism.
- DodoPayments listed separately as an independent controller, not a sub-processor.
- A commitment to notice before adding a sub-processor, 30 days being the usual figure. The DPA will reference it.

## 5. Cookie policy (unversioned, with the analytics stack)

Ships with the consent banner, before any non-essential tag fires.

- Essential, analytics and marketing categories, with the actual cookie names.
- Google Consent Mode v2 behavior.
- How to change or withdraw consent.
- A US opt-out mechanism and Global Privacy Control handling become relevant at the state-law thresholds, roughly 100,000 users. Not launch work.

## 6. Vulnerability disclosure policy (unversioned, before the first public signup)

This is what `security.txt` points at; the file omits the `Policy` field until the page exists.

- Scope, and what is out of scope.
- Safe harbor for good-faith research.
- No bounty, and say so plainly.
- Response and triage timelines.
- Prohibited testing: denial of service, social engineering, and accessing other people's data.

## 7. Data processing agreement (unversioned, on demand)

Written when an organization buyer asks, not before. A DPA drafted with no counterparty is a template nobody negotiated.

- Processor terms for org customer data, with the relevant Standard Contractual Clauses module.
- Sub-processor list and the change-notice commitment.
- Security measures, audit rights, breach notification to the org, deletion or return on termination.

## Blocked on facts that do not exist yet

Company name, registration number, registered address, the EU representative, the UK representative, and the named privacy contact. Drafts carry clearly marked placeholders so everything else can be finished and reviewed.

## Who writes these

A lawyer, engaged to write all eight. Decided 2026-09-10. Two drafts existed briefly and were deleted: they only had value as a deliverable, and this file plus the internal records already carry every fact a drafter needs.

What stays in-house regardless: the records of processing and the retention schedule. Those require knowing which table holds what and which job deletes it, so a lawyer will ask for them rather than write them. Both exist.

Placeholders the documents will need, all from block D: company name, registration number, registered address, DPO name, EU representative, UK representative, a liability cap for accounts that never paid, and the effective date.

## Positions to carry into the engagement

A template will not contain these, and they are what actually limit exposure:

- **syoksheet does not verify anything.** A verification is a statement by the person or organization that gave it, recorded by us. We do not check it and do not stand behind it.
- **A match score is arithmetic, not an assessment of a person.** Employment decisions, and the employment and discrimination law around them, belong to the organization.
- **DodoPayments is the seller of record.** The purchase contract for a subscription is with them, invoices come from them, and refunds follow what they can process.
- **No uptime commitment and no service level agreement**, consistent with the decision not to have an Enterprise tier.
- **Consumer protections are never excluded**, and EU and UK consumers keep their local courts.

## Preferences to state, which the lawyer may overrule

- The privacy policy opens with a plain-language summary table above the full text. Article 12 asks for concise and intelligible, and most readers get no further.
- The service agreements are one document in four parts (everyone, paid, organizations, API) rather than three documents, so account, content and liability terms are written once.
- A refund policy is its own page at `/legal/refunds`, since pricing and checkout link straight to it.
- Every document carries YAML frontmatter with `title`, `version`, `effective_date` and `summary`, which the renderer and the `/legal` hub read instead of parsing the body.

## Open questions

- The founder has a UI in mind for these pages. Not captured yet.
