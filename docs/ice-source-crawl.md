# ICE source crawl and evidence images

> Operational reference for the approved-source crawler, the DOJ resumable
> cursor, and the private `ice-evidence` bucket. Read this before changing
> `src/lib/ice-crawl*.ts`, the `ice_crawl_*` tables, `/api/ice-crawl/run`, or
> anything that deletes an object from that bucket. The operating skill is
> [`.agents/skills/ice-crawl-and-evidence/SKILL.md`](../.agents/skills/ice-crawl-and-evidence/SKILL.md).

This is not the surge-alert pipeline. Surges are computed from the community
feed in [`docs/ice-alert-notifications.md`](./ice-alert-notifications.md). The reunification
bucket is separate and has its own policy in
[`docs/ice-reunification.md`](./ice-reunification.md).

## What runs

The crawler reads the admin-approved rows in `ice_crawl_sources`, fetches each
source, extracts reports, and stores them in `ice_source_reports`. It also
records page-level provenance in `ice_crawl_pages` and captures a publisher's
social-preview image into the private `ice-evidence` bucket with a row in
`ice_crawl_page_images`.

The app crawler and scheduled `ice-scan` Edge Function exclude ICE, DHS, DOJ,
and CBP domains and their subdomains. The migration disables existing federal
sources, rejects pending federal candidates, and makes their reports private.
The rapid feed clears its retired federal lane even when reading a legacy cache.
Deploy the migration, Edge Function, and app in the same rollout. After the
next scheduled refresh, check the rapid response, public reports and exports,
and crawler history. Clear any shared HTTP caches that still serve old payloads.

The public store also applies an anchored, case-insensitive `source_url`
exclusion regex to the archive, counts, city summaries, summary reads, and
Near-me place list. It matches only when the URL's host is a federal domain, so
an independent story whose path or query merely contains `ice.gov` survives.
The same policy regex resolves federal `ice_crawl_pages` (`url` or `final_url`)
and `ice_crawl_sources` (`url`) ids; public report reads filter rows linked to
those ids before counting, listing, summarizing, or building places.
This is defense in depth for an app-first deploy; it does not replace the
migration, which also clears stale drafts/cache state and makes the database
constraints authoritative.

Source-report bodies are materialized at admission. Full articles and
unreviewed feeds require a validated AI digest stored on the row; approved
short-alert feeds keep the publisher's own summary (or a labeled excerpt).
Public display keeps the incident location the source published — the exact
street address or intersection when present, otherwise the street name or
city/state approximation — and redacts phone numbers and email addresses.
Headlines are not generalized by address, and there is no on-demand refine
route or read-time model call. The public JSON feed, JSON export, and XML
export carry the same `sourceReportBody` projection as `description`, so a
consumer renders the AI digest or the labeled publisher summary without
re-running the safety policy; the archive and homepage cards read that field
instead of recomputing it. Every public read that returns report fields goes
through `getPublicSourceReportReader`, which applies the contact-safe
projection once; the archive, homepage, JSON feed, city summary, both exports,
and the data page consume only those rows, so an unprojected row has no public
path. The admin publication preview makes the same call, so it shows exactly
what a visitor sees. The raw store readers are not a public API:
`scripts/check-public-report-boundary.mjs` fails the pre-commit hook and CI if
another module under `src/` names `getPublishedSourceReports` or
`getPublishedSourceReportCount`, or star-re-exports the store. The Near-me place
list is a separate aggregate that returns only city/state/count metadata.

The persisted queue is `ice_crawl_frontier`; the run history is
`ice_crawl_ticks`. Nationwide discovery is separate: it queues candidates for
admin confirmation and does not publish an unapproved source. The app and Edge
discovery feeds share a list of community publishers, and the scheduled Edge
scan prioritizes their relevant candidates before the per-run cap.

For a database that still contains federal publisher rows from before the
migration, the one-off cleanup is deliberately explicit:

```bash
bun run ice:cleanup:federal                 # read-only plan
bun run ice:cleanup:federal -- --apply --confirm <project-ref>
```

The command hard-deletes federal publisher sources, their pages, reports,
frontier rows, image-index rows, and federal-URL discoveries after writing a
compressed, mode-0600 backup under `scratch/`. The backup is the full database
cascade plus the rapid-cache and copy rows; evidence bytes stay in the private
bucket and are not deleted. It also clears the retired rapid-feed lane, scrubs
the three active "Community + official" labels, and deletes the four retired
official-section labels. It preserves the exact `Nationwide web discovery`
sentinel and independent draft candidates, so the discovery queue and
community coverage are not collateral damage. Run it once against the affected
environment, then deploy the migration so the constraints own future writes.
The serving app must be on the official-lane-free commit before or immediately
after the cleanup; an older app can repopulate the 18-item rapid cache.

### Curated community publishers

The app crawler and the scheduled Edge discovery job share
[`supabase/functions/_shared/ice-community-publishers.ts`](../supabase/functions/_shared/ice-community-publishers.ts).
A candidate from one of these publishers is ranked ahead of an equally relevant
national outlet, but it still has to pass the normal relevance, enforcement,
and publication checks. Regional coverage is the point:

| Publisher | Coverage | Feed checked |
|---|---|---|
| CapRadio | Sacramento and California | `https://feeds.feedburner.com/CapitalPublicRadioLatestNewsRSS` |
| Documented | New York City and immigrant communities | `https://documentedny.com/feed/` |
| Mission Local | San Francisco | `https://missionlocal.org/feed/` |
| Immigrant Defense Project | National immigrant-rights and legal analysis | `https://www.immigrantdefenseproject.org/feed/` |
| Borderless Magazine | Midwest immigrant and border reporting | `https://borderlessmag.org/feed/` |
| Enlace Latino NC | North Carolina, Spanish-language | `https://enlacelatinonc.org/feed/` |
| El Paso Matters | El Paso and the Texas border | `https://elpasomatters.org/feed/` |
| The Border Chronicle | Border and Arizona coverage | `https://theborderchronicle.com/feed/` |
| The Texas Tribune | Texas statewide | `https://www.texastribune.org/feeds/main/` |
| Arizona Mirror | Arizona | `https://azmirror.com/feed/` |
| Nevada Current | Nevada | `https://nevadacurrent.com/feed/` |
| Colorado Newsline | Colorado | `https://coloradonewsline.com/feed/` |
| Minnesota Reformer | Minnesota | `https://minnesotareformer.com/feed/` |
| Georgia Recorder | Georgia | `https://georgiarecorder.com/feed/` |
| Florida Phoenix | Florida | `https://floridaphoenix.com/feed/` |
| New Jersey Monitor | New Jersey | `https://newjerseymonitor.com/feed/` |
| Feet in 2 Worlds | National immigrant-led reporting | `https://fi2w.org/feed/` |

Sixteen of the seventeen feeds returned valid RSS in the 2026-12-02 source
check with the crawler's configured user agent. Immigrant Defense Project
returns a Cloudflare `cf-mitigated: challenge` to that agent (a browser-style
agent receives the feed), so its direct fetch cools down and the existing
site-scoped Bing search covers the publisher; its report URLs still rank as
curated. Borderless Magazine returns 403 to a default HTTP client but 200 to
the crawler user agent, so keep the fetch headers aligned with `fetchRawPage`.
Fronteras Desk, NIJC, RAICES, Spotlight PA, and palabra were not added because
their candidate feed URLs did not return usable RSS (404 or 403). The CapRadio
Feedburner URL is the verified feed; its direct site feed returned 404 and is
intentionally not registered twice. The explicit Edge feed list adds California
and national outlets; it must not duplicate a publisher that is already in the
shared list.

Every discovery provider is deadline-aware. A direct feed, its site search, and
Bing only start when a 12-second request plus a two-second resolution margin
still fits before the shared deadline; Mastodon uses the same rule with its
10-second timeout. GDELT keeps its original eight-second floor because its two
queries run sequentially with a 5.5-second gap, so the second query is already
past the middle of the window. The site-scoped fallback is separately gated, so
a feed that starts with 14 seconds left cannot run a 12-second fetch and then a
second 12-second fallback past the deadline. Each provider passes that deadline
into `fetchRawPage`, which applies it to DNS resolution, every redirect hop, and
the body read; the per-hop `timeoutMs` can no longer compound into four times
the budget. The intake page fetch and its robots lookup receive the same
deadline; a robots request that fails at the deadline is not cached, so a later
run still reads the publisher's rules. Feeds are ordered by least-recent success, so a feed skipped at the
tail moves to the front of the next run instead of starving. All four providers
call `providerWindowOpen` from
[`supabase/functions/_shared/ice-scan-logic.ts`](../supabase/functions/_shared/ice-scan-logic.ts).

### Location-aware web-report preview

The ICE Alerts web-report preview uses coarse CDN city and state headers to
rank published reports. It queries the visitor's city (when available), the
state, and the nationwide archive, then applies
`rankWebReports` from [`src/lib/ice-source-report-ranking.ts`](../src/lib/ice-source-report-ranking.ts):
city reports first, state reports next, nationwide reports last. Duplicate ids
are removed across those queries. `localCount` includes city and state rows, so
the page can say whether anything local exists before it offers the statewide
archive link. The nationwide preview remains available when location or local
coverage is missing; headers are never required.

The source of the coarse location is explicit:

- Vercel supplies `x-vercel-ip-city`, `x-vercel-ip-country-region`, and
  `x-vercel-ip-country`.
- Cloudflare supplies `cf-ipcity`, `cf-region-code`, and `cf-ipcountry` only
  after the zone's **Add visitor location headers** managed transform is
  enabled. The transform also adds `cf-iplatitude` and `cf-iplongitude` for the
  map's approximate-centering route.

The provider is selected from the deployment runtime (`VERCEL=1` on Vercel,
otherwise Cloudflare), not from a request header. A client can send
`x-vercel-ip-*` to any origin; treating that as the discriminator would let a
Cloudflare request forge a Vercel location. The endpoint is presentational: it
centers a map and ranks a preview, and must never be used as an authorization
or identity signal.

The transform is a zone setting, not repository code. See Cloudflare's
[managed transform reference](https://developers.cloudflare.com/rules/transform/managed-transforms/reference/)
for the field names, and verify it after an app deployment instead of assuming
it:

```bash
curl -fsS https://test.indivisiblefairoaks.org/api/geo | jq .
# expect source: "cloudflare-ip" and a coarse lat/lng when the transform is on
# source absent, or only country available: the page falls back to nationwide
```

On 2026-12-02 the test host returned `{"available":false,"reason":"unavailable"}`,
so the transform was not supplying the headers and both the map and the report
preview used their nationwide fallback.

### Enabling the visitor-location headers

This is a **zone-level Cloudflare Managed Transform**, not repository or tunnel
configuration. The app deploy cannot turn it on: the repository has no
Cloudflare zone API token, GitHub Actions has no `CLOUDFLARE_*` secret, and the
backend stores only `TUNNEL_TOKEN` for `cloudflared`. Enabling it is a Cloudflare
account action.

Dashboard: open the `indivisiblefairoaks.org` zone, then **Rules → Settings →
Managed Transforms**, and enable **Add visitor location headers**. The toggle is
zone-wide and applies to inbound requests for the apex and every subdomain.

API: use a scoped token with **Managed headers Write** and **Account Rulesets
Read**, and confirm the transform is present before changing it:

```bash
ZONE_ID='<indivisiblefairoaks.org zone id>'
curl -fsS "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/managed_headers" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  | jq '.result.managed_request_headers[] | select(.id == "add_visitor_location_headers")'

curl -fsS -X PATCH "https://api.cloudflare.com/client/v4/zones/$ZONE_ID/managed_headers" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"managed_request_headers":[{"id":"add_visitor_location_headers","enabled":true}]}' \
  | jq '.result.managed_request_headers[] | select(.id == "add_visitor_location_headers")'
```

Once enabled, the next request without browser caching should return
`available: true`, `precision: "approximate"`, `source: "cloudflare-ip"`, a
rounded latitude/longitude, and a city/region label. Visitors in the U.S. then
land on **Near me** with the map centered on their approximate area and no
coordinates serialized into the URL; the existing outside-U.S. and
header-missing fallbacks remain unchanged. Re-run the `curl` above after
changing the toggle instead of assuming the headers arrived.

If the `GET` above already shows `enabled: true` but `/api/geo` is still
unavailable, check `has_conflict` in that same response and the exact hostname
before blaming the tunnel. A conflicting Managed Transform, a hostname-scoped
Transform Rule, or a Worker that removes or replaces `cf-*` is an edge delivery
failure. If none applies, inspect the tunnel configuration version and
cloudflared logs; the tunnel forwards request headers and does not synthesize
visitor location. Diagnose that path with a temporary header-presence check
(never log header values) rather than adding a product fallback.

The transform emits more than the five fields this app reads: it also adds
`cf-ipcontinent`, `cf-region`, `cf-metro-code`, `cf-postal-code`, and
`cf-timezone` to requests at the origin. The app reads only city, country,
region code, latitude, and longitude; the additional headers are never read or
stored by this application, but a zone-wide privacy review should account for
them.

If only `cf-ipcountry` is present, the report preview cannot resolve a city or
state and intentionally falls back to nationwide coverage. Enabling the
transform is safe for this host because the app consumes the values only for
coarse ranking and never stores them with a report.

The scheduled entry point is `POST /api/ice-crawl/run?mode=sources&limit=2`,
seeded by [`scripts/seed-ice-alert-cron.mjs`](../scripts/seed-ice-alert-cron.mjs)
to run every ten minutes. It selects enabled sources least-recently-crawled
first, so the limit rotates instead of re-crawling the same first row.

### A missing tick is its own alert

`pg_cron` reports the `ice-source-crawl` job as **succeeded** whenever
`net.http_post` enqueues the request. That is not evidence the request reached
the route. A gateway error, a disabled deployment, or a DNS/TLS failure leaves
no `ice_crawl_ticks` row while the cron ledger stays green.

The [`ice-scan-watchdog`](../.github/workflows/ice-scan-watchdog.yml) run
(scheduled every twenty minutes, though GitHub can delay a scheduled run for
hours) already evaluates `ice_crawl_health` and upserts durable
`ice_operational_alerts`; it now records a separate
`crawl-dispatch-failed` fingerprint when the last attempt is older than the
source-crawl window (or no attempt exists). The alert is available through the
same `active_alerts` array as every other operational alert and is shown by
`/api/health`. The message names the last attempt, says pg_cron may still
report the enqueue as succeeded, and points at the gateway and `pg_net`
response. It resolves automatically when any tick — including a `failed` tick —
proves the route was reached.

A red scheduled workflow is not an alert. The watchdog therefore also keeps one
open **`ICE pipeline unhealthy`** issue while any check fails, carrying the
captured failing lines and the run URL, and closes it on the first passing run.
A repeat failure comments at most once every six hours, so a long outage stays
visible without a comment every twenty minutes.

Both issue channels are maintained by `scripts/ice-ops-issue.mjs`: one open
issue per title, the six-hour repeat-comment throttle, and a close only when an
issue is actually open. The workflow keeps the two bodies; the lifecycle is
shared and unit-tested, so a fix to the search or the throttle cannot land in
one channel and miss the other. Dispatch the workflow with `trigger: false` to
run the whole check and alert path without waking the scanner — and therefore
without spending provider calls — when auditing the channel. The schedule is
best-effort: GitHub can delay a scheduled run for hours, which is why the drill
is also the on-demand way to exercise it.

Every run that applies alerts also upserts the single `watchdog` row in
`ice_watchdog_state`. `/api/health` reports it as
`watchdog: { lastRunAt, stale, staleAfterMinutes: 45 }`. `stale` is true when
the last run is older than 45 minutes — two intended 20-minute cadences plus a
slow start — so a stalled or silent scheduler becomes a visible state instead
of an assumption. `--no-alerts` (alert-free) and `--install-only` (delivery)
do not write it: a delivery probe or an alert-free local check must not make a
dead scheduler look alive, and `--no-alerts --trigger` can still wake the
scanner without claiming the watchdog completed. The threshold is
`WATCHDOG_STALE_AFTER_MINUTES` in `src/lib/ice-crawl-health.ts`; the cron
caveat above is why it is not 20 minutes.

The heartbeat has two writers on purpose. The GitHub script still advances it
on every run, and `POST /api/ice-watchdog/run` advances it on the pg_cron
`ice-watchdog` job every twenty minutes. The application path exists because
GitHub's scheduled workflows are best-effort: on 2026-12-09 the crawl was
fresh, but the twenty-minute workflow had not run for three and a half hours,
and `/api/health` reported `watchdog.stale` for a verifier that had no
scheduled chance to run. The pg_cron path is the reliable tick; the workflow
remains the independent auditor that wakes the scanner and owns the provider
quota channel. The app pass deliberately does not write
`provider-quota-blocked`: two writers for one owner channel add nothing.

### A spent retry budget is a cooldown, not a dead end

`exhausted` originally ended a candidate's automatic life: the row stayed
reviewable, but no queue selected it again, and the `ice-discoveries-exhausted`
alert could not clear without a human. On 2026-12-09 25 candidates had sat
there for up to two weeks after transient publisher failures, so a permanent
warning reported a backlog nothing was working on.

The state is now cyclic and bounded. `requeue_exhausted_ice_crawl_discoveries()`
returns rows whose `exhausted_at` is older than the cooldown to `pending` with a
fresh attempt budget (`attempt_count = 0`, `requeue_count + 1`). After the third
requeue's fresh budget is spent, the next pass terminally skips the row as
`rejected` with
`auto: skipped after 3 retry cycles; last failure: …`, which keeps the reason and
stops spending work on a publisher that has refused every attempt. The Edge
intake, the Next intake and the watchdog all call the function, so the two
intakes cannot disagree about when a row returns.

The alert changed meaning with the state: it now counts only rows **past** the
six-hour cooldown, which means the requeue itself did not run. A row inside its
cooldown is the design working, not a condition. `ICE_DISCOVERY_MAX_ATTEMPTS`
(six per cycle), `ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS` and
`ICE_DISCOVERY_MAX_REQUEUES` in `src/lib/ice-crawl-types.ts` are the shared
values; the migration's SQL defaults are pinned to them by a test.

**The trigger is retried only when the function did not answer.** A refused run
is a response, not a transport failure: `ice-scan` returns `ok: false` with
`errors`, `intake.fatal` and the per-phase `errors` already in the body. The
watchdog parses those into the failing line instead of pasting a truncated
prefix — retrying an answer would record two more runs and spend two more
batches of model calls on a condition that will not change in five seconds, and
the alert an owner reads would still not say what failed. The 2026-12 outage
line read `HTTP 500 — AI screen unavailable for the entire batch`; the
message it replaced stopped mid-word inside a provider cooldown warning, which
was the least relevant field in the response.

The chain carries the provider detail: `ice-source-refine` returns one `attempts`
entry per provider it tried (`primary: provider-429`, `fallback: provider-500`,
`primary: unusable response`), `ice-scan` puts that into the candidate's reason
and the run's `errors`, and the watchdog surfaces it. Without it a quota
rejection, the 25-second provider timeout and an unparseable reply are one
sentence, and the standing alert cannot be turned into a decision.

### A 429 buys a cooldown, not another nine candidates

The intake used to treat every provider failure the same way: rotate the
candidate (correct — a provider fault is not the page's fault) and try the next
one. That is right for a timeout and wrong for a 429, because a 429 says *when*
trying again is pointless. In the 2026-12 outage both providers were
rate-limited for hours and every five-minute tick asked them again for nine new
candidates: eighteen rejected calls per run, thirteen runs an hour, and a run
recorded as `failed` each time.

A refusal now records a cooldown in `ice_provider_cooldowns`, and the next
invocation reads it before issuing anything. The state is a table rather than a
timer because each cron tick is a fresh edge isolate; a process-local timer
dies with the request that set it.

| Row | Written by | Read by | Meaning |
|---|---|---|---|
| `primary`, `fallback` | `ice-source-refine`, where the call is made | `ice-source-refine` | Do not call this provider before `until`. |
| `all` | `ice-source-refine`, only when the whole chain refused | `ice-scan`, before spending a batch | The batch gate: do not screen any candidate. |

`all` is derived from the active provider rows rather than counted separately:
its expiry is the **earliest** recovery among the cooling providers (the first
one the next run can use) and its failure count is the highest. The earliest,
not the latest, is the point — a six-hour quota block on the primary used to
keep a healthy fallback idle for the whole block. A successful call deletes
that provider's row and `all`: an answer is proof the provider is usable now.

The wait honours the provider's own `Retry-After` on the first refusal (with a
30-second floor). From the second consecutive refusal it is 5m, 10m, 20m ...
capped at 6h, and a refusal whose body names a spent quota
(`insufficient_quota`, "exceeded your current quota", a 402) starts at 30m
instead of 30s. The consecutive count is the `failures` column, so the
escalation also survives a cold isolate.

What a throttled run does, in order:

1. With `all` in the future, `ice-scan` reads the pending batch and defers
every candidate without a provider call or a database write. They stay
`pending` — that is what "kept for the next run" means.
2. Otherwise the batch runs until a candidate reports `provider-429`, `402` or
`cooling down`. Candidates already in flight (at most `CONCURRENCY`) finish;
the ones that have not started are deferred without a call.
3. The run finishes as `deferred` — a fourth completed status beside `ok`,
`degraded`, `failed` and `skipped`. It is `degraded` instead when some
candidates were decided before the throttle tripped, and it is `failed` only
when every attempt was a *non*-throttle outage (a 500, a timeout, an
unreadable reply). A throttle is never a failure.

`deferred` counts as finished in `ice_scan_health` and `ice_crawl_health`: the
scheduler is running, and the throttle is a separate fact. Both views expose
`provider_throttled_until`, `provider_throttle_kind` (`rate-limit` or `quota`)
and `provider_throttle_reason`; both select them from `ice_provider_gate`, the
one place the active `provider = 'all'` row is resolved, so the two views
cannot disagree. The gate view is a read model: service_role has `SELECT` only,
so the `Insert`/`Update` fields the type generator emits for an updatable view
are not a write surface. `ice_scan_health` also lists the active rows in
`provider_cooldowns` and counts `deferred_runs_24h`. `/api/health` reports the
gate under `crawl.providers` and every active row under `providers.cooling`,
so a blocked primary stays actionable while the fallback serves; `crawl.status`
is `degraded` only while the batch gate is closed — fresh scheduler, deferred screen, not `ok` and not
`stale`. The gate is the `all` row; `provider_throttled_*` is read from it, not
from the slowest provider, so a fallback that recovered and is producing
reports does not leave the pipeline reporting degraded. The per-provider rows
stay in `ice_scan_health.provider_cooldowns`, which is how a blocked primary
with a working fallback is still reported.

A durable alert is inserted with `first_seen_at` and `last_seen_at` from the
same reading, and a conflicting insert is ignored so a refresh never moves the
first sighting; the follow-up update refreshes the message and details and
advances `last_seen_at` without touching the first sighting. That keeps
`first_seen_at <= last_seen_at` true even though the insert and the database
default used to be two different clocks.

The watchdog's severity is a tested helper, not an inline condition. A brief
rate window is a warning (the pipeline resumes by itself); a spent quota, or a
third consecutive refusal, with the gate closed is a failure that opens the
durable issue with the owner action. A provider cooling while another serves
is an **owner action**, never a failure and never `degraded`: the intake is
working, so the watchdog exits 0, but a spent balance does not fix itself — it
raises a durable `provider-quota-blocked` alert (severity `critical`, shown by
`/api/health` and retired only by a run that observes no owner action) **and**
opens the `ICE provider quota needs owner action` issue. The watchdog exits 2
for this state, which is what lets the workflow open the issue without marking
the job or the pipeline red. A later run that reads the cooldown rows and
observes no owner action closes it, even if that run fails for an unrelated
reason; a failed read never closes it. Once the gate closes, the pipeline
outage issue owns the recharge action and the provider-only issue retires with
the provider-only state; the gate fields in `/api/health` keep the per-provider
detail while it does. A provider-only rate window stays a warning.
`--install-only` reports every level as a warning and
exits 0: that job verifies the schedule, and a provider quota must not block
migrations behind it. Provider bodies are sanitized before they reach the
issue — the organization id Groq names is replaced — while the full text stays
in the service-only table, and the line includes `deferred_runs_24h` so a
long-running deferral has a count attached.

**Pacing or a hard block?** The two are different rows on purpose. A 429 whose
body is a request window is `rate-limit` and clears on its own. A 429 whose
body names a spent quota, or a 402, is `quota`: the cooldown starts at 30
minutes and the watchdog reports it as a failure with the owner action
("recharge the provider account or raise its plan"), because no amount of
waiting inside the hour fixes a plan limit. A plain rate-limit is a warning.
An account that is hard-blocked for auth answers 401/403, which is *not*
classified as a throttle and still fails the run, so the two are never
confused.

The 2026-12-05 check found both refusals were account-level, not pacing: Z.AI
answered 429 `{"code":"1113","message":"Insufficient balance or no resource
package. Please recharge."}` and Groq answered 429 for its per-day token cap
(`Limit 200000, Used 198784`). That is why the classifier matches those bodies
by name instead of assuming every 429 is a rate window.

To intervene after rotating a key or raising a quota, delete the provider's row
(or `all`); a successful call would clear it anyway, but deleting it skips the
wait until the next probe.

## The tick budget is the contract

`/api/ice-crawl/run` has `maxDuration = 60`. The sources-only mode passes a
**35-second** budget; the remaining time covers the page in flight, extraction,
images, and the summary write. Do not raise the per-tick page window to reach
older material — that is what the cursor is for.

Inside `crawlAllIceSources`:

- the 35 seconds are divided across the selected sources;
- a source gets `max(10s, floor(35s / number_of_sources))`, capped by the
  total deadline;
- the rotation stops starting a new source when fewer than 6 seconds remain;
- `MAX_TICK_PAGES = 400` is a runaway guard, not a target;
- discovery intake is capped at 40 URLs per source per budgeted tick;
- article-image lookups are capped at four for the whole tick, shared by every
  source, and stop when less than 12 seconds remain.

A budgeted tick always resumes the persisted frontier. A manual admin run has
no deadline: it starts from the source seed, uses the source's `max_pages`, and
does **not** save a cursor. That difference is deliberate. If a scheduled tick
runs out of time, the rest of its queue is saved for the next tick; if a manual
run hits its page limit, it reports the unfetched URLs and leaves the decision
to the operator.

### Transient fetch policy

A source fetch retries at most three times for a network failure or a
`408`, `425`, `429`, `500`, `502`, `503`, or `504` response. Backoff is
exponential from 500 ms, capped at 4 seconds, and a `Retry-After` header is
honored as a lower bound (also capped). A permanent response such as `403` or
`404` is not retried.

The source deadline is checked before every attempt and before every backoff.
A retry that cannot finish inside the current source slice is abandoned rather
than pushing the whole tick past its 35-second budget. The failure then names
the source in the tick summary; `crawlAllIceSources` still writes the tick even
when a source throws. If the route fails before a rotation exists, the route
writes a `failed` tick before returning its 503, so pg_cron's HTTP enqueue
status is not the only evidence.

## Historical DOJ press-release crawler and resumable cursor

DOJ is excluded by the federal newsroom policy. The cursor details below document the retained implementation.

### Why the API, not the site

`justice.gov/news/press-releases`, its article pages, and
`sitemap.xml?page=N` sit behind an Akamai interstitial that returns a
`bm-verify` challenge (or 403). The public JSON endpoint is not challenged:

```text
https://www.justice.gov/api/v1/press_releases.json?sort_by=created&sort_order=DESC
```

It returns 20 releases per page and takes a **zero-based** `page` parameter.
The API is the whole department, including local U.S. Attorney offices, so the
source's `relevance_terms` are not optional. Without terms the adapter returns
nothing rather than turning an unfiltered feed into an unfiltered intake.

The filter runs on **title and teaser only** in
`extractJusticeReleaseItems`. Body text is stored for the report, but a body
mention is not evidence that the release is about ICE: a drug-conspiracy
release that says "immigration" once must not be filed as ICE activity.

### The 12-page window

`JUSTICE_RELEASE_PAGE_WINDOW = 12`. A fresh seed expands into pages 0–11, not
one page, so a single tick can find more than the newest release. The window is
fixed at 12 on purpose; widening it multiplies fetches, image work, and the risk
of missing the 60-second ceiling. `source.max_pages` remains the manual-run
bound, not the cursor mechanism.

### How the cursor works

The cursor is **one row in `ice_crawl_frontier` whose URL is the next DOJ page**.
There is no new column and no second cursor table. The existing frontier already
persists between ticks and already records the URL that must be fetched next.

Lifecycle:

1. A budgeted tick with an empty DOJ frontier expands the seed into pages 0–11.
2. If the window drains and the API reports a successor, the crawler saves one
   URL for `highest parsed page + 1`. Example: pages 0–11 drain, save page 12.
3. On the next tick, a lone DOJ frontier page at or beyond page 12 is expanded
   into the normal 12-page window starting there: pages 12–23. The older window
   is now reachable without enlarging the per-tick window.
4. When that window drains, save page 24, and so on.
5. At the end of the API, `metadata.resultset` says there is no next page. No
   cursor is saved, so the following tick starts again from the newest window.
   If `metadata.resultset` is absent, a full 20-item page is treated as "there
   may be a next page"; a short page ends the walk.

Pages are sorted numerically before fetching because frontier timestamps can
tie. The read is zero-based, so page 12 means the thirteenth page.

`justiceReleaseHasNextPage` uses the API's own totals:
`(page + 1) * pagesize < count`. It does not guess from a truncated result set.

The frontier is written **before** the run summary, and visited URLs are
cleared after the queue write, so a failed summary write cannot lose the
position. A tick that stops mid-window leaves the unfetched pages in the
frontier and does not advance the cursor.

### Limits worth knowing

- **The cursor is a high-water mark, not a gap-repair queue.** The next cursor
  is based on the highest page the tick parsed. A failure at that highest page
  is retried because it was not parsed; a failure lower in the window is not
  revisited by the cursor after the high-water page advances.
- **Backfill ticks are not freshness ticks.** While the cursor is walking older
  pages, a scheduled tick fetches the older window rather than re-fetching pages
  0–11. The newest window is re-seeded only after the API reports the end of the
  feed and the cursor is cleared. This is the deliberate trade-off that keeps a
  fixed 12-page per-tick window while making older releases reachable.
- **Do not add a second cursor store.** A numeric cursor column, a `last_page`
  field, or a parallel table would be a second source of truth for the same
  position and would drift from `ice_crawl_frontier`.

## Evidence images

The crawler stores a publisher's own preview image, not a copy of every logo or
stock photo it passes. Images are captured only for pages that produced at
least one report, with a small shared lookup budget.

### Current object shape

```text
ice-evidence/<source_id>/<dedupe_key>.webp
```

- `dedupe_key` is `sha256(image_url + "|" + downloaded byte length)`.
- The path is keyed by the **image**, not the page. The same preview on several
  pages is stored once.
- `ice_crawl_page_images.dedupe_key` is unique, so the first row owns the
  provenance and later duplicates do not create a second row.
- `image_url` is also an idempotence check: revisiting a page does not download
  and re-encode an image already indexed.
- A publisher's `http://` preview URL is upgraded to `https://` before the
  fetch, dedupe and row insert. The database contract requires HTTPS, so an
  HTTP-only host is a normal download failure, not a constraint violation after
  the object was uploaded.
- The bucket is private. There is no public URL and no anon read policy.
- Upload is WebP, long edge at most 1400 px, quality 72, EXIF rotation applied,
  metadata dropped. The download is SSRF-guarded and capped at 5.5 MB with an
  8-second timeout; an image failure must never fail the text crawl.
- The object and its row are one record. If the row insert fails, the upload is
  removed best-effort rather than leaving bytes the index cannot point at.

### DOJ image availability — 2026-11-26

DOJ's API exposes image metadata but did not expose usable image bytes to the
crawler in this audit. A sample of API pages 0–99 (2,000 releases) found zero
non-empty string `image` fields; pages 0–11 (240 releases) were the same. Some
releases carry `image` as an array of file objects; those values contain no URL
and the adapter currently ignores them. Body HTML carried `<img>` tags for 240
of the 2,000 releases, and two existing DOJ reports had a body image. Those
media URLs, the `/media/<id>/...` and
`/file/<id>/...` forms, and DOJ's OPA `og:image` all returned `403` to the
crawler's guarded downloader on repeated attempts. Article HTML returned the
Akamai `bm-verify` interstitial for 13 of the 14 stored DOJ reports; one OPA
article was fetched once in full and exposed only
`themes/custom/usdoj_uswds/images/metatag-image--press-release.png`, DOJ's
generic press-release card rather than a release-specific image.

The DOJ source currently has 186 page rows, 14 reports, and zero
`ice_crawl_page_images` rows. Running `ingestFeedReportImages` six times for
the OPA report, then `ingestIcePageImageUrls` directly with that `og:image`,
returned `stored: 0` and left both the row count and the source's
`ice-evidence/` prefix empty. No backfill was possible: no stored DOJ HTML page
has a usable `og:image`, and the live media bytes are blocked. This is a source
availability result, not evidence that the image path is broken.

### Pre-fix object shape

Before the image-keyed path landed, objects were stored per page:

```text
ice-evidence/<source_id>/<page_id>/<dedupe_key>.webp
```

The unique `dedupe_key` meant only one row survived, but every page could still
write its own copy of the bytes. Those extra per-page copies are the orphan
class this cleanup targets.

**A three-segment path is not automatically an orphan.** Some rows still point
at the pre-fix shape. Those objects are the working copy for their row and must
be kept. Only a pre-fix-shaped object whose exact path appears in **no**
`ice_crawl_page_images.storage_path` is a candidate.

### What "orphan" means here

An orphan is an object in the bucket whose full path is not equal to any
`ice_crawl_page_images.storage_path`. It is not:

- an object with a pre-fix shape that a row still references;
- an object shared by several pages through the same `dedupe_key`;
- an object missing a row because a row was deleted while the bytes remained —
  that is a separate integrity problem and should be investigated, not bulk
  deleted.

The database row is the provenance record. The bucket is the bytes. Do not
delete one to "clean up" the other without reconciling both.

## Orphan audit runbook

Use the Supabase SQL editor (service role) to compare bucket metadata with the
index. `storage.objects` is metadata only; never delete from it directly.

### 1. Snapshot the bucket and the index

```sql
select count(*) as objects, coalesce(sum((metadata->>'size')::bigint), 0) as bytes
from storage.objects
where bucket_id = 'ice-evidence';

select count(*) as rows
from public.ice_crawl_page_images;
```

Record both before touching anything. The byte total is the number you will
reconcile after deletion.

### 2. List every pre-fix object and whether a row points at it

The UUID pattern is exact; adjust only if the ID format changes.

```sql
with pre_fix as (
  select
    name,
    coalesce((metadata->>'size')::bigint, 0) as bytes
  from storage.objects
  where bucket_id = 'ice-evidence'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.webp$'
),
refs as (
  select distinct storage_path
  from public.ice_crawl_page_images
),
audited as (
  select
    p.name,
    p.bytes,
    exists (select 1 from refs r where r.storage_path = p.name) as referenced
  from pre_fix p
)
select name, bytes, referenced
from audited
order by referenced, name;
```

### 3. Summarize candidates and retained pre-fix objects

```sql
with pre_fix as (
  select
    name,
    coalesce((metadata->>'size')::bigint, 0) as bytes
  from storage.objects
  where bucket_id = 'ice-evidence'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.webp$'
),
refs as (
  select distinct storage_path
  from public.ice_crawl_page_images
),
audited as (
  select
    p.name,
    p.bytes,
    exists (select 1 from refs r where r.storage_path = p.name) as referenced
  from pre_fix p
)
select
  count(*) filter (where referenced) as referenced_objects,
  coalesce(sum(bytes) filter (where referenced), 0) as referenced_bytes,
  count(*) filter (where not referenced) as orphan_objects,
  coalesce(sum(bytes) filter (where not referenced), 0) as orphan_bytes
from audited;
```

### 4. Re-check the exact candidate paths immediately before deletion

Do not rely on the summary query alone. Materialize the candidate list, then
run a second exact membership query against the live table:

```sql
select storage_path
from public.ice_crawl_page_images
where storage_path in (
  -- paste the exact candidate paths from step 2 here
);
```

It must return **zero rows**. Abort if it returns anything. A page or image row
can be written between the audit and the delete; the second check is the barrier
against deleting a newly referenced object.

### 5. Delete only exact paths

Use the Storage API (or the dashboard's object selection) with the exact path
list. Do **not** delete a prefix or folder: `sourceId/` also contains current
image-keyed objects. Do **not** run `delete from storage.objects`; that removes
metadata without removing bytes and can corrupt the bucket.

The client-side shape used for the cleanup is:

```ts
const { error } = await admin.storage
  .from('ice-evidence')
  .remove(candidatePaths); // exact, fully qualified object names
```

If `error` is set, stop and inspect it. A partial delete is possible; re-list
the bucket before retrying and remove only paths that still exist and still have
no row.

### 6. Verify after deletion

Run the bucket count/bytes query and the pre-fix summary again. Then:

```sql
-- Every path a row points at must still exist in the bucket.
select i.storage_path
from public.ice_crawl_page_images i
left join storage.objects o
  on o.bucket_id = 'ice-evidence' and o.name = i.storage_path
where o.name is null;
```

This must return zero rows. Also confirm the row count is unchanged by the
cleanup; deleting orphan bytes must not delete provenance rows.

Reconcile the byte total arithmetically:

```text
before_bytes - orphan_bytes = after_bytes
```

If it does not, stop. A mismatch means the object list, the size metadata, or the
path set changed during the operation.

## Cleanup run record — 2026-11-26

This is the completed audit that motivated the pre-fix path note. It is a
record, not a promise about current counts.

| Measure | Value |
|---|---:|
| Bucket before | 290 objects / 11,577,488 bytes |
| Pre-fix-shaped objects | 37 objects / 1,097,216 bytes |
| Pre-fix objects still referenced (kept) | 10 objects / 123,542 bytes |
| Pre-fix orphans deleted | 27 objects / 973,674 bytes |
| Bucket after | 263 objects / 10,603,814 bytes |
| `ice_crawl_page_images` rows | 262 before and after |

The pre-delete exact membership query returned zero rows. The post-delete audit
returned zero remaining pre-fix orphans and zero rows pointing at a missing
object. Arithmetic checks:
`11,577,488 - 973,674 = 10,603,814`; the 10 referenced pre-fix objects remain.

## Invariants

1. **The deadline is the budget; the page ceiling is a guard.** A scheduled
   tick must not be widened to reach older pages. Persist the frontier instead.
2. **DOJ relevance is a title/teaser filter at extraction.** Do not move it to
   a later stage where an unfiltered release can reach the report table.
3. **One cursor, one frontier row.** Do not add a numeric `last_page` column or
   a parallel queue. Expand the cursor into the 12-page window.
4. **Do not advance the cursor on budget exhaustion or a failed high-water
   page.** The next tick must be able to resume at the first unparsed page.
5. **Image paths are image-keyed.** Current code writes
   `<source_id>/<dedupe_key>.webp`; pre-fix paths are read-only history unless a
   deliberate migration moves rows and bytes together.
6. **A referenced pre-fix path is not an orphan.** Check
   `ice_crawl_page_images.storage_path` before any delete.
7. **Delete exact paths, never folders, and never `storage.objects`.** The
   Storage API removes bytes; direct table deletes do not.
8. **Rows are provenance.** An orphan scan that deletes a row to make the
   object list clean has destroyed the audit trail.

## Checks

```bash
bun --bun vitest run \
  src/lib/__tests__/ice-crawl-cursor.test.ts \
  src/lib/__tests__/ice-crawl-justice.test.ts \
  src/lib/__tests__/ice-crawl-extract.test.ts \
  src/lib/__tests__/ice-discovery-requeue-migration.test.ts \
  src/lib/__tests__/ice-watchdog-run.test.ts \
  src/lib/__tests__/ice-watchdog-route.test.ts

bun --bun tsrs --noEmit
bun scripts/check-doc-claims.mjs
git diff --check
```

The cursor tests cover: a drained newest window leaves page 12; budget
exhaustion does not advance the cursor; a page-12 cursor expands into pages
12–23 and saves page 24. The DOJ adapter tests cover relevance and page
metadata. There is no automated test for bucket deletion — that is why the
runbook's exact-path re-check is mandatory.

The source-policy and ranking checks are focused and fast:

```bash
bun --bun vitest run \
  src/lib/__tests__/ice-federal-source-policy.test.ts \
  src/lib/__tests__/ice-community-publishers.test.ts \
  src/lib/__tests__/ice-source-report-ranking.test.ts \
  src/lib/__tests__/ice-rapid-feed.test.ts \
  src/lib/__tests__/ice-scan-logic.test.ts
```

They cover federal subdomains, redirects, feed items, community publisher
matching, stable local ranking, and the legacy federal-lane cache clear. The migration's SQL guards should also be exercised on a throwaway PostgreSQL
database before the hosted rollout: enable/insert/publish attempts against a
federal source or report must fail, independent published reports must survive,
and the federal lane in `ice_rapid_feed_cache` must be empty.

## File map

| File | Owns |
|---|---|
| `src/lib/ice-crawl.ts` | Tick budget, frontier expansion, extraction, report publication, cursor save |
| `src/lib/ice-crawl-justice.ts` | DOJ API URL/page metadata, relevance filter, 12-page window |
| `src/lib/ice-crawl-images.ts` | Evidence download, WebP encoding, object path, row/object coupling |
| `src/lib/ice-crawl-store.ts` | `ice_crawl_*` persistence and the frontier queue |
| `src/lib/ice-source-report-ranking.ts` | City → state → nationwide report ranking |
| `src/lib/geo/visitor-place.ts` | Vercel/Cloudflare coarse visitor place headers |
| `supabase/functions/_shared/ice-source-policy.ts` | Federal newsroom policy shared by app and Edge |
| `supabase/functions/_shared/ice-community-publishers.ts` | Curated regional publisher list |
| `src/app/api/ice-crawl/run/route.ts` | Cron auth, 35-second budget, `mode=sources`, `limit` |
| `src/app/api/ice-watchdog/run/route.ts` | Cron-auth application watchdog tick (requeue, alerts, heartbeat) |
| `src/lib/ice-watchdog-run.ts` | One watchdog pass, injected credentials and transport |
| `scripts/seed-ice-alert-cron.mjs` | `*/10` source-crawl, `*/20` watchdog schedules and vault-backed URL/secret |
| `supabase/migrations/*ice_crawl*` | Frontier, image index, and watchdog schema |
