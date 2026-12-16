# Publishing chapter news

This is the chapter-editor workflow for Erin's ongoing news submissions. It covers the two editorial paths on the site, how to publish safely, and what to check afterward. The admin entry point is `/admin/news`; both paths require an admin account. `/news` is article-first: published posts lead the page, followed by the latest-bulletin callout, meeting materials, the action-alert subscription, and national resources. The callout features the newest published bulletin — with its date, summary and full-issue/summary status — so the page still links to current chapter work before the first post exists. It falls back to a general archive description when the chapter has no bulletins.

## Choose the right format

| Format | Use it for | Where it appears | Admin path |
|---|---|---|---|
| **Post** | Reports, statements, event recaps, longer articles | `/news` and the post's own URL | **Add News** on `/news` or `/admin/news`, or `/admin/content/new?type=post` |
| **Bulletin** | Monthly bulletins, short news blasts, legislative round-ups | `/newsletters` chapter bulletin archive and `/newsletters/{slug}` issue page | **New Bulletin** on `/admin/news` |
| **Meeting material** | Agendas, minutes, printable handouts | The meeting-materials section on `/news` | Currently maintained in the site code; ask a maintainer for changes |
| **Page** | A permanent page such as About or a campaign page | Its own route | `/admin/content/new?type=page` |

Do not publish a one-off news item as a new permanent page unless it needs a stable URL that is not part of the news feed. Coded routes such as `/voter-info` are not edited through Pages & Posts.

## Publish a news post

1. Select **Add News** on `/news` or `/admin/news`, or open `/admin/content/new?type=post` directly.
2. Add a title. The slug is generated from it; change the slug only if you need a specific URL.
3. Write a short excerpt. This is the summary shown in news lists and search results.
4. Build the body with the block editor. Add images with alt text when they carry meaning. In a table, press Tab or Shift+Tab to move between cells.
5. Use **Preview** to check the draft. A draft has no public page until it is published.
6. Choose **Publish**. If you are not ready, leave it as a draft and return later.
7. Open `/news` and confirm the post appears in the right order.

The editor autosaves and keeps revisions. The **View** action only appears for a published post; a draft shows **Preview** instead.

## Publish a bulletin

1. Go to **Admin → News** or open `/admin/news`.
2. Select **New Bulletin** beside **Add News** in the bulletin manager. Use **Add News** when the update needs a full news post; a bulletin now uses the same block editor for its full issue.
3. Add the title, date label, short description, topics, and display order.
4. Add the **Full issue** with the block editor so readers can read the complete bulletin on the site. A legacy plain-text issue opens as paragraph blocks and keeps its paragraph breaks. If the issue already lives in a PDF or campaign archive, paste that durable **PDF link** or **Archive link** instead. Saving checks every internal link in the full issue, and the internal PDF and archive links, because the email prints those fields too. A link to a missing page or a deleted internal upload stops the save and names it; fix it, or choose **Save anyway**. A scheduled issue is checked too, because it will go live without you.
5. Use **Send test** in the editor to see the exact email. It goes only to your signed-in admin address, is marked `[TEST — not sent to the list]`, and does not save the draft. The test email runs the same link check; a missing internal destination stops it with **Send anyway**.
6. Save it, then open `/newsletters` and confirm the card opens the bulletin's `/newsletters/{slug}` page. Use **Edit** on the bulletin to correct it later. Deletion uses the inline confirmation, not a browser alert.
7. When the issue is published, use **Email** on its bulletin row. The dialog shows the confirmed-subscriber count; sending hands the campaign to the existing CRM/Resend sender and cannot be undone from that screen. Before the email leaves, the dialog and the server check the saved issue for missing internal links, including the internal PDF and archive URLs. Fix them, or choose **Send anyway**; a sent email cannot be recalled. Every message includes the public issue link, a one-click unsubscribe footer and a `List-Unsubscribe` header.

Public archive reads and `GET /api/civic/newsletters` share their missing-field defaults through `normalizeNewsletterPublicRow()` in `src/lib/newsletter-public-row.ts`: a missing body reads as an empty string, a blank PDF or archive URL as `null`, and a missing topic list as `[]`, while present values stay untrimmed. The API route sanitizes its own response body; the full ownership boundary is in `docs/content-editor.md`.

## Where the link check runs

The server is the authority for the same rule. The bulletin server action and `POST /api/civic/newsletters` both run the shared bulletin write core (`src/lib/newsletter-write.ts`), and the broadcast actions run the same server gate for the test and subscriber sends through the shared preparation (`src/lib/newsletter-broadcast.ts`). The editor/dialog gates and all three server gates build their PDF and archive destinations through `src/lib/newsletter-links.ts`, so the banner and the server refusal check the same list. Reader-facing cards, the bulletin page and the broadcast email trim padded PDF/archive URLs and omit blank ones through `newsletterFileDestinations()` in `src/lib/newsletter-reader-files.ts`; the link gate still reads the raw destinations. Every save reads the internal destinations: links in the full issue and the internal PDF and archive URLs the email prints. A missing page or a deleted internal upload stops the write and names the destination. The PDF and archive fields may hold durable external links; only internal ones are checked.

The only bypass is explicit. **Save anyway** and **Send anyway** send `allowBrokenLinks: true` to the server action; an API caller sends `allow_broken_links: true` in the JSON body. An omitted value, `false`, or a non-boolean string leaves the rule in force, so a direct call cannot bypass it by accident.

The check must complete. If the server cannot read the published pages or verify an internal upload, the save or send is refused. Retry when the service is reachable; the override does not stand in for a check that did not run.

Only contacts with explicit chapter email consent **and** a completed newsletter double opt-in are included. The public Action Alerts form now sends a 48-hour confirmation email first; a request that was never confirmed is not on the list. The same unsubscribe link clears both the chapter-wide opt-out and the newsletter confirmation, so a later request has to be confirmed again. The confirmation and unsubscribe routes share their public token-page transport layer (`src/lib/public-token-page.ts`: page shell, UUID/rate-limit gate and bounded token-form parsing), while each route keeps its own lookup, consent write and copy. The public Action Alerts request workflow is shared in `src/lib/action-alerts-subscription.ts`: it owns the existing/new contact branch, pending payloads, request tags, send-then-activity order and typed outcomes. The `/news` server action keeps validation, honeypot, rate limiting, E2E short-circuiting, Supabase access, logging and action response copy; both `/news` and `/newsletters` render the same `ActionAlertsSubscription` form, which keeps its own labels, headings, fallback copy and feedback states.

Bulletins are chapter-owned issues. The summary is the archive-card excerpt; the full issue is the block content or durable PDF/archive link on the bulletin page, and the email copy is reduced to plain text automatically. They are not the same as an external chapter's newsletter.

Public post and bulletin readers and their archive cards share one **Share** action. It opens the device share sheet when available, otherwise copies the canonical page URL, and announces the result to screen readers. Draft previews do not show it.

## Feed readers

`/news` publishes one combined feed of published posts and bulletins:

| Format | URL | Use it for |
|---|---|---|
| RSS 2.0 | `/news/feed.xml` | Most reader apps, news aggregators and feed widgets. |
| JSON Feed 1.1 | `/news/feed.json` | Modern clients and scripts that prefer JSON. |

Both documents carry the same items: title, link, publication date and the
authored excerpt or bulletin description, newest first. The 50 newest items are
included; the rest stay in the archive on the site. The feed is not full text —
a reader follows the link to the story or issue page, which is where images,
reading controls and the rest of the page live.

There is nothing to regenerate or upload. A post or bulletin appears in both
feeds when it is published, and an edit changes its entry on the next fetch.
`/news` and `/newsletters` both advertise the feed, so a reader app can discover
it from either page URL.

## Ongoing submissions

There is no separate submission queue. A chapter editor can publish directly whenever news is ready:

- Use a post for the full story.
- Use a bulletin when the update is short enough to read as an email blast.
- Anyone can send a chapter news item from the **Submit chapter news** link on `/news`. It opens an email to the chapter inbox with the subject “Chapter news submission”; an editor reviews it and publishes it through the workflow above.
- Send the text and any image to another chapter editor if the author does not have admin access.

Do not create a new account or share an admin login to route around access. Ask an existing admin to verify the person's `profiles.is_admin` flag. The **Submit chapter news** email is a submission route, not an account or a public publishing form.

## Access checklist for an existing admin

- The person can sign in at `/login`.
- Their profile has `is_admin = true`.
- `/admin/news` and `/admin/content/new?type=post` are reachable without a redirect.
- They can see **Add News** and **New Bulletin** after signing in.
- If MFA is required for the account, complete the step-up before trying to publish.

## Pre-publish checklist

- [ ] Title and excerpt are clear without the image.
- [ ] Names, dates, times, and locations are in text.
- [ ] Links open the intended page and use descriptive link text.
- [ ] Images have alt text; no sensitive personal information is visible.
- [ ] The item is the right format (post vs bulletin vs meeting material).
- [ ] Preview looks correct at a narrow width as well as desktop.
- [ ] After publishing, `/news` leads with the item and its link works.
- [ ] The new post or bulletin appears in `/news/feed.xml` and `/news/feed.json`.

## Failure handling

- **A save fails:** the editor keeps the text on screen and tells you it is not saved. Copy the text before reloading, then retry.
- **A stale-save conflict:** another editor saved first. Reload onto their version, compare the text, and reapply only what is missing.
- **Publish is not visible:** confirm the status is Published, then check `/news` for a post or `/newsletters` for a bulletin. A draft has no public URL.
- **The bulletin email has no audience:** nobody has completed double opt-in yet, or every confirmed subscriber has since opted out. `Send test` still works; check the CRM contact's consent and newsletter confirmation before trying again.
- **Email says this bulletin already has a campaign:** the source-slug uniqueness guard found an active or completed campaign. Check `/admin/crm/broadcasts` before sending it again. A failed campaign is excluded from the guard, so fixing the cause and retrying is allowed.
- **The admin controls are missing:** the account is signed in but is not an admin, or the admin page redirected. Verify the profile flag rather than creating a second account.

## Update the next chapter meeting

The homepage's “Next Community Gathering” card and the public Events page are date-aware. An organizer can put future dates in now and the program will move to the next one without a code change:

1. Open **Admin → Events** (`/admin/events`).
2. Select **Add Event**.
3. Choose **Meetings** and enter the title, date label, time label, location, and RSVP link. Mark the monthly chapter meeting as highlighted.
4. Save, then open `/events` and the homepage. The next future highlighted meeting is announced automatically; past one-off events are omitted from the public list.
5. To correct or remove an event, use **Edit** or **Delete** on the event card. Recurring rows whose date label begins with “Ongoing” or “Every” stay visible after their first occurrence.

The December 1, 2026 meeting is the built-in fallback while it is still upcoming. It uses the chapter's established monthly time and venue; change the row from `/admin/events` if the meeting details differ. Once it passes without a newer row, the public card says **Date to be announced** instead of advertising a past meeting.

## Editing other pages

Permanent pages and full articles use the same block editor:

1. Open **Admin → Pages & Posts** (`/admin/content`).
2. Search for the page or post, then select **Edit**.
3. Use **Preview** before publishing. The editor autosaves and keeps revisions.
4. To create a page, use **Add News** for a news post or `/admin/content/new?type=page` for a permanent page.

Do not use the Pages & Posts editor to change coded pages such as `/voter-info`, `/events`, or `/newsletters`; those are maintained in their dedicated admin screens or a deployment. The **How to publish** link on `/news` opens this guide for admins.

## Out of scope

A public, non-admin submission **form** is not implemented. Chapter leadership has not approved one, and the current site deliberately keeps publishing behind admin authentication. The **Submit chapter news** link is intentionally an email route to the existing chapter inbox, with no stored submission record. If leadership wants a form, that needs a separate decision about moderation, spam, notifications, and where the submitted content is stored.
