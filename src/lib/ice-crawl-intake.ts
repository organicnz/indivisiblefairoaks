/**
 * Internet-discovery intake.
 *
 * Discovery providers already record candidate headlines. This module admits a
 * bounded batch into the report pipeline with three deliberate limits:
 *
 * - The page is fetched through the crawler's SSRF and robots checks.
 * - A deterministic ICE check gates the page, then the `ice-source-refine`
 *   endpoint makes the authoritative report decision and returns the grounded
 *   digest that is stored.
 * - What is stored is an attributed summary, never the publisher's full text:
 *   `provenance = 'discovery'` and `rights_status = 'unconfirmed'`. An admin
 *   can later promote the row after confirming republication rights.
 *
 * Each candidate is isolated: one fetch, parse or insert failure cannot stop
 * the rest of the batch, and transient failures leave the candidate pending for
 * the next scheduled attempt.
 */

import { env } from '@/lib/env';
import { fetchCrawlDocument, validatePublicUrl } from '@/lib/ice-crawl';
import {
  classifyReportKind,
  extractHtmlReports,
  extractPublishedAt,
  extractTitle,
  isIceReportText,
  readableText,
} from '@/lib/ice-crawl-extract';
import { extractEvidenceImageUrls, ingestIcePageImageUrls } from '@/lib/ice-crawl-images';
import type { IceCrawlStore } from '@/lib/ice-crawl-store';
import {
  countPendingIceCrawlDiscoveries,
  getDiscoveryReportForPromotion,
  getOrCreateDiscoverySource,
  getSourceReportByUrl,
  insertIceSourceReports,
  listPendingIceCrawlDiscoveries,
  promoteDiscoveryReport,
  recordIceCrawlDiscoveryAttempt,
  requeueExhaustedIceCrawlDiscoveries,
  reviewIceCrawlDiscovery,
  rotateIceCrawlDiscovery,
  upsertIceCrawlPage,
} from '@/lib/ice-crawl-store';
import type { IceCrawlDiscovery } from '@/lib/ice-crawl-types';
import {
  discoveryPublicationStatus,
  parseIceDiscoveryAutoPublish,
} from '@/lib/ice-discovery-publication';
import { InvalidSourceDigestError, refineSourceTextWithAiOutcome } from '@/lib/ice-source-refine';
import { iceScreenFailureAction } from '../../supabase/functions/_shared/ice-screen-policy';
import { FEDERAL_SOURCE_BLOCK_MESSAGE } from '../../supabase/functions/_shared/ice-source-policy';

export const DISCOVERY_INTAKE_MAX_PER_RUN = 8;
// One bounded attempt per candidate; a retry is a fresh scheduled run.
const DISCOVERY_FETCH_OPTIONS = { timeoutMs: 5_000, maxRedirects: 2 } as const;
const MIN_RELEVANT_TEXT = 80;

/**
 * Broad beat terms for the deterministic pre-filter. `ice` is matched on word
 * boundaries by the extractor's relevance helper, so "police" and "justice" do
 * not qualify on their own. The discovery providers already search these
 * concepts; this is the second, independent gate.
 */
export const DISCOVERY_RELEVANCE_TERMS = [
  'ICE',
  'immigration enforcement',
  'immigration raid',
  'immigration arrests',
  'detention',
  'deportation',
  'deportations',
  '287(g)',
  'checkpoint',
  'undocumented',
  'illegal alien',
] as const;

export type DiscoveryIntakeOutcome = {
  id: string;
  status: 'report' | 'duplicate' | 'rejected' | 'retry' | 'exhausted';
  reason: string;
  reportId?: string;
};

export type DiscoveryIntakeSummary = {
  processed: number;
  reports: number;
  duplicates: number;
  rejected: number;
  retried: number;
  exhausted: number;
  remaining: number;
  /** `draft` unless ICE_DISCOVERY_AUTO_PUBLISH is explicitly enabled. */
  publicationMode: 'draft' | 'published';
  outcomes: DiscoveryIntakeOutcome[];
};

export function discoveryRelevance(title: string, text: string) {
  const haystack = `${title}\n${text}`.toLowerCase();
  const terms = DISCOVERY_RELEVANCE_TERMS.map((term) => term.toLowerCase());
  const hasTerm = terms.some((term) =>
    term === 'ice' ? /\bice\b/.test(haystack) : haystack.includes(term)
  );
  return hasTerm && isIceReportText(`${title}\n${text}`);
}

export function isPermanentDiscoveryFailure(message: string) {
  if (message === FEDERAL_SOURCE_BLOCK_MESSAGE) return true;
  if (/robots\.txt|Only public|embedded credentials|standard public web ports/i.test(message)) {
    return true;
  }
  const status = /HTTP\s+(\d{3})/i.exec(message)?.[1];
  if (status) {
    const code = Number(status);
    return code >= 400 && code < 500 && code !== 429;
  }
  return false;
}

function publisherName(discovery: IceCrawlDiscovery, canonicalUrl: string) {
  if (discovery.publisher?.trim()) return discovery.publisher.trim().slice(0, 120);
  try {
    return new URL(canonicalUrl).hostname.replace(/^www\./, '').slice(0, 120);
  } catch {
    return 'Nationwide web discovery';
  }
}

async function recordDecision(
  store: IceCrawlStore,
  discovery: IceCrawlDiscovery,
  sourceId: string | null,
  status: 'approved' | 'rejected',
  note: string
) {
  await reviewIceCrawlDiscovery(store, discovery.id, {
    status,
    source_id: sourceId,
    reviewed_at: new Date().toISOString(),
    review_note: note.slice(0, 500),
  });
}

/**
 * Spend one bounded attempt for a failure the candidate can be blamed for, and
 * report it identically from every site that charges one: at the ceiling the
 * row is `exhausted` (terminal, carrying this reason), otherwise it stays
 * retryable. A failed write leaves the candidate retryable rather than dropping
 * it out of the batch.
 */
async function chargeDiscoveryAttempt(
  store: IceCrawlStore,
  discovery: IceCrawlDiscovery,
  note: string
): Promise<{ status: 'exhausted' | 'retry'; reason: string }> {
  let outcome: 'retry' | 'exhausted' = 'retry';
  try {
    const attempt = await recordIceCrawlDiscoveryAttempt(store, discovery.id, note);
    outcome = attempt.outcome;
  } catch {
    // A failed attempt write must not stop the batch; leave it retryable.
  }
  // Keep the specific failure in the batch outcome, not just in the row: the
  // operator reading the run log should not have to open the database to learn
  // which error ended a candidate.
  const detail = note.replace(/^auto retry:\s*/, '');
  return outcome === 'exhausted'
    ? { status: 'exhausted', reason: `retry limit reached: ${detail}` }
    : { status: 'retry', reason: `${note}; candidate kept` };
}

/**
 * Process a bounded batch of pending discoveries, oldest first so a backlog
 * drains instead of the newest headline starving the queue. Returns counts and
 * per-candidate decisions; callers persist nothing else.
 */
export async function processPendingDiscoveries(
  store: IceCrawlStore,
  options: { limit?: number; deadline?: number } = {}
): Promise<DiscoveryIntakeSummary> {
  const limit = Math.min(Math.max(1, options.limit ?? DISCOVERY_INTAKE_MAX_PER_RUN), 20);
  const deadline = options.deadline ?? Date.now() + 45_000;
  // Publication is opt-in. The rights gate is not: even an auto-published row
  // stays invisible to every public reader until an admin confirms rights.
  const autoPublish = parseIceDiscoveryAutoPublish(env.ICE_DISCOVERY_AUTO_PUBLISH);
  const publicationStatus = discoveryPublicationStatus(autoPublish);
  // Give overdue candidates a fresh budget before selecting the batch. A row
  // that has used every cycle is terminally skipped by the same function, so
  // the batch never contains work no queue would pick up. Best-effort: a
  // deploy that lands before the migration must still drain the pending rows.
  try {
    const requeue = await requeueExhaustedIceCrawlDiscoveries(store);
    if (requeue.requeued > 0 || requeue.skipped > 0) {
      console.info(
        JSON.stringify({
          event: 'ice_discovery_requeue',
          requeued: requeue.requeued,
          skipped: requeue.skipped,
        })
      );
    }
  } catch (error) {
    console.info(
      JSON.stringify({
        event: 'ice_discovery_requeue_failed',
        error: error instanceof Error ? error.message.slice(0, 200) : String(error).slice(0, 200),
      })
    );
  }

  const pending = await listPendingIceCrawlDiscoveries(store, limit);
  const source = await getOrCreateDiscoverySource(store);
  const outcomes: DiscoveryIntakeOutcome[] = [];
  let reports = 0;
  let duplicates = 0;
  let rejected = 0;
  let retried = 0;
  let exhausted = 0;

  for (const discovery of pending) {
    if (Date.now() >= deadline) break;
    try {
      const existing = await getSourceReportByUrl(store, discovery.url);
      if (existing) {
        await recordDecision(store, discovery, source.id, 'approved', 'auto: duplicate report URL');
        duplicates += 1;
        outcomes.push({
          id: discovery.id,
          status: 'duplicate',
          reason: 'report already exists for canonical URL',
          reportId: existing.id,
        });
        continue;
      }

      const page = await fetchCrawlDocument(discovery.url, DISCOVERY_FETCH_OPTIONS);

      const title = extractTitle(page.text) || discovery.title;
      const text = readableText(page.text);
      if (text.length < MIN_RELEVANT_TEXT) {
        await recordDecision(store, discovery, null, 'rejected', 'auto: too little readable text');
        rejected += 1;
        outcomes.push({ id: discovery.id, status: 'rejected', reason: 'too little readable text' });
        continue;
      }

      if (!discoveryRelevance(title, text)) {
        await recordDecision(
          store,
          discovery,
          null,
          'rejected',
          'auto: no ICE enforcement content after deterministic screen'
        );
        rejected += 1;
        outcomes.push({
          id: discovery.id,
          status: 'rejected',
          reason: 'no ICE enforcement content (deterministic)',
        });
        continue;
      }

      // The edge function is the authoritative AI screen: it returns
      // isReport=false for a page that is not an ICE case, and a grounded,
      // bounded paraphrase for one that is. Refuse to publish a full page or
      // an invented summary when the screen is unavailable.
      // Not enough of the run left to wait for a screen. That is our clock,
      // not the provider's, and the note has to say so.
      const hasTimeForScreen = deadline - Date.now() > 15_000;
      const outcome = hasTimeForScreen
        ? await refineSourceTextWithAiOutcome(
            {
              text,
              sourceUrl: page.finalUrl,
              sourceTitle: title,
            },
            { timeoutMs: 15_000, mode: 'refine', rejectInvalidDigest: true }
          )
        : ({ kind: 'no-answer', status: null } as const);

      if (outcome.kind === 'no-answer') {
        // The screen never answered: non-2xx, a timeout, no response at all, or
        // the run ran out of time. That is our side of the boundary, so it does
        // not spend the candidate's budget — a provider outage used to exhaust
        // the whole queue this way. `iceScreenFailureAction` is the shared rule
        // the edge scan uses too.
        if (iceScreenFailureAction(outcome.status) === 'reject-page') {
          const reason = `auto: AI screen refused the page (HTTP ${outcome.status})`;
          await recordDecision(store, discovery, null, 'rejected', reason);
          rejected += 1;
          outcomes.push({
            id: discovery.id,
            status: 'rejected',
            reason: `AI screen refused the page (HTTP ${outcome.status})`,
          });
          continue;
        }
        const reason = !hasTimeForScreen
          ? 'intake ran out of time before the AI screen; no attempt spent'
          : outcome.status === null
            ? 'AI screen did not answer; no attempt spent'
            : `AI screen unavailable (HTTP ${outcome.status}); no attempt spent`;
        try {
          // Move it behind the others instead of charging it: the next run
          // starts with candidates it has not already tried.
          await rotateIceCrawlDiscovery(store, discovery.id, `auto retry: ${reason}`);
        } catch {
          // A failed rotation must not stop the batch; the row stays selectable.
        }
        retried += 1;
        outcomes.push({ id: discovery.id, status: 'retry', reason });
        continue;
      }

      if (outcome.kind === 'unusable-answer') {
        // The provider answered; the answer did not fit this page. Chargeable,
        // and bounded by the same ceiling as any other candidate failure — at
        // the ceiling the row becomes `exhausted` with this reason on it.
        const attempt = await chargeDiscoveryAttempt(
          store,
          discovery,
          'auto retry: AI screen returned an unusable refinement'
        );
        if (attempt.status === 'exhausted') exhausted += 1;
        else retried += 1;
        outcomes.push({ id: discovery.id, status: attempt.status, reason: attempt.reason });
        continue;
      }

      const refined = outcome;
      if (!refined.isReport) {
        await recordDecision(
          store,
          discovery,
          null,
          'rejected',
          'auto: AI screen found no ICE case report'
        );
        rejected += 1;
        outcomes.push({
          id: discovery.id,
          status: 'rejected',
          reason: 'AI screen: not an ICE case report',
        });
        continue;
      }
      const summary = refined.text;
      const method = 'ai';

      const canonicalUrl = page.finalUrl || discovery.url;
      const now = new Date().toISOString();
      const pageRow = await upsertIceCrawlPage(store, source.id, {
        url: discovery.url,
        final_url: canonicalUrl,
        http_status: page.status,
        content_type: page.contentType,
        title: title.slice(0, 500),
        text_content: summary,
        extraction_method: method,
        fetched_at: now,
      });

      const publisher = publisherName(discovery, canonicalUrl);
      const sourceText = `${summary}\n\nAttributed summary from ${publisher}. Read the full report at ${canonicalUrl}`;
      const inserted = await insertIceSourceReports(store, [
        {
          source_id: source.id,
          page_id: pageRow.id,
          source_name: publisher,
          source_url: canonicalUrl,
          source_title: title.slice(0, 500),
          source_published_at: discovery.published_at ?? extractPublishedAt(page.text),
          source_retrieved_at: now,
          title: title.slice(0, 240),
          text_content: sourceText,
          city: null,
          state_code: null,
          kind: classifyReportKind(`${title}\n${text}`),
          extraction_method: method,
          dedupe_key: `discovery:${canonicalUrl}`,
          published_at: now,
          publication_status: publicationStatus,
          provenance: 'discovery',
          rights_status: 'unconfirmed',
          summary,
          discovery_id: discovery.id,
        },
      ]);

      if (inserted === 0) {
        await recordDecision(store, discovery, source.id, 'approved', 'auto: duplicate report URL');
        duplicates += 1;
        outcomes.push({
          id: discovery.id,
          status: 'duplicate',
          reason: 'dedupe key already present',
        });
        continue;
      }

      // A usable preview is part of the case record. A source with no usable
      // image simply leaves the report without one; the pipeline never invents
      // a placeholder.
      try {
        const imageUrls = extractEvidenceImageUrls(page.text, canonicalUrl, 1);
        await ingestIcePageImageUrls(
          {
            store,
            sourceId: source.id,
            pageId: pageRow.id,
            isPublicUrl: validatePublicUrl,
            deadline,
            hash: async (value) => {
              const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
              return Array.from(new Uint8Array(digest), (byte) =>
                byte.toString(16).padStart(2, '0')
              ).join('');
            },
          },
          imageUrls
        );
      } catch {
        // The report is already stored; an image failure is isolated.
      }

      await recordDecision(
        store,
        discovery,
        source.id,
        'approved',
        'auto: AI ICE screen passed; attributed summary only'
      );
      reports += 1;
      outcomes.push({
        id: discovery.id,
        status: 'report',
        reason: 'AI-screened attributed summary admitted',
      });
      console.info(
        JSON.stringify({
          event: 'ice_discovery_intake',
          decision: 'report',
          discoveryId: discovery.id,
          host: new URL(canonicalUrl).hostname,
          publication: publicationStatus,
        })
      );
    } catch (error) {
      if (error instanceof InvalidSourceDigestError) {
        try {
          await recordDecision(
            store,
            discovery,
            null,
            'rejected',
            'auto: AI screen returned a title-only, copied, or unattributed digest'
          );
        } catch {
          // A failed review write must not stop the rest of the batch.
        }
        rejected += 1;
        outcomes.push({
          id: discovery.id,
          status: 'rejected',
          reason: 'AI screen returned a title-only, copied, or unattributed digest',
        });
        continue;
      }
      const message = error instanceof Error ? error.message : 'Discovery intake failed.';
      const permanent = isPermanentDiscoveryFailure(message);
      let attemptOutcome: 'retry' | 'exhausted' = 'retry';
      try {
        if (permanent) {
          await recordDecision(store, discovery, null, 'rejected', `auto: ${message}`);
        } else {
          const attempt = await chargeDiscoveryAttempt(store, discovery, `auto retry: ${message}`);
          attemptOutcome = attempt.status;
        }
      } catch {
        // A failed review write must not stop the rest of the batch.
      }
      if (permanent) {
        rejected += 1;
        outcomes.push({ id: discovery.id, status: 'rejected', reason: message.slice(0, 200) });
      } else if (attemptOutcome === 'exhausted') {
        exhausted += 1;
        outcomes.push({
          id: discovery.id,
          status: 'exhausted',
          reason: `retry limit reached: ${message}`.slice(0, 200),
        });
      } else {
        retried += 1;
        outcomes.push({ id: discovery.id, status: 'retry', reason: message.slice(0, 200) });
      }
      console.info(
        JSON.stringify({
          event: 'ice_discovery_intake',
          decision: permanent ? 'rejected' : attemptOutcome,
          discoveryId: discovery.id,
          error: message.slice(0, 160),
        })
      );
    }
  }

  const remaining = await countPendingIceCrawlDiscoveries(store);
  console.info(
    JSON.stringify({
      event: 'ice_discovery_intake_batch',
      processed: outcomes.length,
      reports,
      duplicates,
      rejected,
      retried,
      exhausted,
      remaining,
      publication: publicationStatus,
    })
  );
  return {
    processed: outcomes.length,
    reports,
    duplicates,
    rejected,
    retried,
    exhausted,
    remaining,
    publicationMode: publicationStatus,
    outcomes,
  };
}

/**
 * Admin promotion after rights confirmation. The summary row is replaced with
 * the canonical page's extracted article text and the provenance flips back to
 * `crawl`/`confirmed`. The fetch still uses the SSRF and robots guards.
 */
export async function promoteDiscoveryReportById(store: IceCrawlStore, id: string) {
  const report = await getDiscoveryReportForPromotion(store, id);
  if (!report) throw new Error('That discovery report is no longer unconfirmed.');
  const page = await fetchCrawlDocument(report.source_url, DISCOVERY_FETCH_OPTIONS);
  const extracted = extractHtmlReports(page.text, page.finalUrl, [], true);
  const fullText =
    extracted.map((entry) => entry.text).sort((a, b) => b.length - a.length)[0] ||
    readableText(page.text);
  if (fullText.trim().length < 20) throw new Error('No readable full text on the source page.');
  const promoted = await promoteDiscoveryReport(store, id, fullText, report.summary);
  if (!promoted) throw new Error('The report changed before it could be promoted.');
  return { title: report.title, sourceUrl: report.source_url };
}
