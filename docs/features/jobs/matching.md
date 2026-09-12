# Matching: Implementation

How a user is scored against a job posting, in both directions, with every factor visible. Nothing is precomputed and no scores are stored: matching is retrieval followed by ranking, run when someone asks.

## 🧭 Why nothing is stored

The earlier design kept a row per meaningful (user, posting) pair, recomputed by background jobs. It was replaced because four problems followed from storing the answer:

| Problem | Detail |
|---------|--------|
| Nothing bounded the table | The relevance threshold filters for quality, not quantity, so the row count was set by how similar the data happened to be rather than by anything countable |
| A change cost the same whatever it was | Fixing a typo in an achievement recomputed that user against every published posting, identically to changing careers |
| Most of the table was an explanation | The `factors` blob dwarfed the score it explained, was read only for rows on screen, and went stale on its own when `taxonomy:sync` renamed a skill |
| The repair sweep could not find what was broken | Absence meant "no match", so a user who newly qualified for 200 postings had no stale rows to detect. Finding them meant scanning the full product it existed to avoid |

All four came from one choice. A score depends on the user, the posting and the taxonomy, so keeping stored scores true means chasing three moving inputs forever.

The pattern that replaces it: **precompute inputs, which are bounded by one dimension. Never precompute answers, which are bounded by the product of two.**

This is also the standard architecture for matching at scale, known as retrieve-then-rank, and it is what LinkedIn describes for job matching: a cheap retrieval layer narrows the catalog, then expensive scoring runs on what survives.

## 1️⃣ The match profile

Scoring starts from what the user knows. That is gathered once and kept on the user as `match_skill_ids`, `match_occupation_ids` and `match_industry_ids`, rebuilt whenever their achievements or the skills on them change. One row, one update, no fan-out.

A GIN index makes those arrays queryable from both directions, which is what lets the same column serve "does this user hold skill X" and "which users hold skill X".

See [database/users.md](../../database/users.md).

## 2️⃣ Retrieval

Narrow thousands of postings to a few hundred plausible ones, cheaply. Precision is not the goal here; not discarding good candidates is.

```sql
SELECT posting_id, sum(1 - f.posting_share) AS signal
FROM job_posting_skills jps
JOIN skill_frequencies f ON f.skill_id = jps.skill_id
WHERE jps.skill_id = ANY($expanded_skill_ids)
  AND jps.posting_id IN (published postings matching the user's filters)
GROUP BY posting_id
ORDER BY signal DESC
LIMIT 300
```

Three things make this work:

- **Rarity, not count.** A shared skill held by 3% of postings is evidence; one held by 74% is noise. Summing rarity rather than counting matches is what stops a user with three common skills retrieving everything. `skill_frequencies` holds one number per skill per direction, recomputed nightly by `matching:refresh-frequencies`.
- **Filters go here, not later.** Location, remote, industry and anything else the user chose is applied before retrieval, so the three hundred candidates are all eligible. Filtering after ranking would draw a short list from the wrong pool, which is exactly how a precomputed per-user cap fails.
- **The skill list is expanded first.** Each of the user's skills contributes its approved neighbors from `skill_neighbors`, so a posting asking for "Kubernetes" is retrieved for someone who tagged "container orchestration". An expanded hit carries its `similarity` as a multiplier, so it counts for less than an exact one.

## 3️⃣ Ranking

The full formula, applied to those few hundred, **in PHP**.

| Factor | Signal |
|--------|--------|
| Skill overlap | Required skills weigh more than nice-to-have; skills from verified achievements weigh more than unverified |
| Occupation | The user's achievement occupations against the posting's, expanded through `occupation_skills` |
| Industry history | The user's achievement industries against the posting's |
| Location | User location against posting location, or anywhere when the posting is remote |

Three hundred items is small enough that the language is irrelevant to speed, so the choice is made on what matters instead: these are business rules that will change and need tests. A hundred-line SQL expression encoding weightings is the thing nobody wants to touch.

Ranking reorders freely. A posting retrieved 200th can finish third, because retrieval only weighed skill rarity while ranking weighs verification, occupation and location too. That disagreement is the point of having two stages.

**"Why you match" is a byproduct.** Producing the score means computing which skills matched and how each factor contributed. Those values are the explanation. They are kept for the length of the request and never stored.

## 4️⃣ Caching

Paging through results should not re-run the pipeline. The **ordered list** is cached, not the scores and not the postings.

| Aspect | Value |
|--------|-------|
| Key | User, plus a signature of the filters and sort |
| Value | Up to 300 posting IDs with their scores, roughly 5 KB |
| Lifetime | A few minutes |
| Invalidated explicitly | When that user edits an achievement, because it was their own action |
| Invalidated by expiry | Everything else, including newly published postings |

A new posting is missing from someone's cached list for at most a few minutes, which nobody notices. Flushing every user's cache whenever any posting changes would discard everyone's work to fix a problem nobody has.

This is why staleness stopped being a correctness problem: a cache is stale for a bounded, chosen period and repairs itself, where `match_scores` could be stale indefinitely with no way to detect it.

The keys carry a TTL, so they are evictable under the `volatile-lru` policy and Redis discards them before touching anything queued.

## 5️⃣ The mirror direction

Organizations and alerts ask the opposite question: given this posting, which users match?

Same two stages, sides swapped. Retrieval reads `users.match_skill_ids` through its GIN index, weighted by `skill_frequencies.user_share`. Ranking calls the identical code with the sides reversed, which is why both live behind one scoring service rather than two implementations that drift.

| Use | Difference |
|-----|-----------|
| Candidate list for a posting | Retrieval filters to `is_open_to_work`, in SQL, for the same reason other filters belong there |
| Match alerts | No open-to-work filter: alerts are user-facing value, and visibility to organizations is the consented part |
| Talent search | Does not use this pipeline. It is a filtered search over the open-to-work pool, ranked against the filters rather than against a posting |

## 🔔 Match alerts

When a posting is published, the mirror pipeline runs once and notifies everyone scoring at or above the alert threshold of 70. Then it is finished. Nothing is stored and nothing is kept fresh.

`match_alerts_sent` records what was sent so nobody is alerted twice for the same posting. It is bounded by alerts actually sent rather than by possible pairs, which is the difference between a log and a matrix.

## 🔒 Gating and consent

- **Users always see their own scores**, on browse and detail, computed from their own data for their own view.
- **Organizations see candidates** only for users with `is_open_to_work` enabled, which requires the `CandidateVisibility` consent. Withdrawing it switches open-to-work off immediately and removes the user from every candidate list, with no recompute needed because nothing was stored.
- **Scoring itself is not consented.** It runs over the user's own data, for the user, and its basis is contract. See [../privacy/consent.md](../privacy/consent.md).

## 📈 When this stops being enough

The signal is p95 latency on the jobs browse endpoint in Better Stack tracing. In order, cheapest first:

| Step | Response |
|------|----------|
| 1 | Tune the retrieval query and its indexes |
| 2 | Lengthen or widen the cache |
| 3 | Move more derivation into stored inputs, never into stored answers |
| 4 | A GIN or `intarray` index so overlap is one index operation |
| 5 | A read replica, so scoring stops competing with writes |
| 6 | A bounded top-M-per-user table serving the unfiltered sorted view only, with filtered views still live |
| 7 | Meilisearch as the retrieval layer |

Step 6 is what the old design attempted, and reaching it through measurement means M is chosen from real access patterns instead of guessed. That guess is what made the original threshold bound nothing.

## 🗄️ Tables

[database/users.md](../../database/users.md) for the match profile, [database/taxonomy.md](../../database/taxonomy.md) for `skill_frequencies` and `skill_neighbors`, [database/jobs.md](../../database/jobs.md) for `match_alerts_sent`.
