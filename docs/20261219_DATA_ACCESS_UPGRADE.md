# UniRide data access upgrade — 19 December 2026

## Shared form controls, About/Guide and WASLA attribution - 20 December 2026

Replaced 16 native date inputs and 20 dropdowns across 13 admin/student files with
shared DatePicker/ModernSelect components, keeping existing values, handlers,
disabled/required/min/max/name semantics and native form serialization. The hidden
native controls dispatch native change/input events; there are no business API or
database changes. Date-only ISO values remain date-only, with UTC calendar
arithmetic and Damascus Today shortcut. Searchable dropdowns skip disabled choices;
calendar navigation supports arrows and direct month/year/date entry including
Arabic digits. Native modal popups support nested dialogs, Escape and focus return.
Admin custom trip modal yields keyboard ownership while a control dialog is open.
Scrollbars are thin/visible rather than globally hidden; native time fields and
checkbox accents share the app styling. No dependency was added.

Added /about and /guide plus admin/student equivalents inside their existing
shells. Guide content is role-specific; public copy contains student instructions
only and no private records. About gets version from package metadata, keeps the
UniRide van icon primary, marks private authorized access and uses a secondary
Developed by WASLA attribution. Supplied WASLA assets retain colors/aspect ratio;
no ownership, legal entity or public-download claim was added. Guest pages link
to About/Guide, dashboard navigation includes Help, and shell footer has a small
reusable WASLA credit. Existing role/data guards were not changed.

WASLA website review could not retrieve waslasystems.com via either web engine,
browser route or host DNS. No Tasawuq wording was verified or quoted. The proposed
Arabic/English project listing and restricted-access CTA guidance are saved in
docs/WASLA_UNIRIDE_LISTING.md; no external site was modified or published.

Validation: lint completed with no warnings or errors. 124 local JavaScript tests passed, including Gregorian/leap dates,
ISO min/max, Arabic digits, year transitions and dropdown keyboard selection.
Production build passed (38 routes). Manual UI acceptance remains with the owner:
filter dates/selects, required fields, disabled choices, Escape/keyboard behavior,
pickers inside dialogs, mobile sizing, and About/Guide navigation. No app UI test,
real write, migration or deployment was performed for this change.

## Advance return planning (new v3 migration) - 20 December 2026

Owner reports v2 applied and requested the next phase, with no deployment before
18:00. No agent deployment, migration application, browser operation or live write
was performed. Previously applied v1/v2 SQL files were read only and not edited.

Added /admin/rides/returnplanning and linked it in navigation and direct-return
creation. Students now have an account-keyed planning section in home/return pages:
eligible approved/assigned booking days and actual go days across the next 30 days,
existing booking return_time as baseline, and an explicit per-day finish preference
without changing go timing. Own plan information excludes other students' records.
Unknown campus arrival remains unknown rather than copying departure time.

Admins filter candidates by date/name/university/finish time, reserve a bus and
students in a draft, record campus estimates, revise/cancel, and explicitly select
confirmed ready students for final dispatch on the service date. Changed finish,
university or eligibility is marked for review and rejected at dispatch until
the draft is reviewed and saved again. Version checks prevent stale admin edits.
Partial dispatch releases the remaining draft reservations and clearly warns that
those students need another plan/distribution; the bus is then used for that day.

Separate migration supabase/manual/20261220_return_planning_v3.sql adds preferences,
draft plans and member snapshots with RLS and no direct client writes. Its RPC
shares the v1/v2 operation lock and retry ledger, locks relevant profile/timing/bus
records, and atomically releases reservations and calls v2 return creation. Failed
dispatch rolls everything back. Updated core guards prevent manual assignment from
bypassing draft reservations. No new money operation or historical backfill exists.
All dates use Damascus server day; horizon is today through +30 inclusive, and
planned departure is after 08:00 to align with confirmation opening. No scheduler,
automatic final assignment, or cancellation/refund of bookings was added.

Local validation includes 121 JavaScript tests, caller isolation, low API caps,
snapshot changes, precise time comparison, payload/role/version checks, and unknown
acknowledgement retry identity. SQL integration suite is
tests/return-planning-postgres.sql for a fresh empty uniride_test_* database only;
PostgreSQL is unavailable locally, so this SQL suite was not executed. Instructions
and manual acceptance are in supabase/manual/RETURN_PLANNING_V3_README.md.
Full lint passed without errors/warnings and the production build passed (32
pages). The planning-specific suite was repeated after the final 08:00 opening
alignment; all 11 planning tests passed. No deploy was performed.

## Return phase 1 and university arrival estimates - 20 December 2026

Reactivated student/admin return navigation. Student home embeds the same
account-scoped return panel as /student/return; upcoming rides links to it too.
Server date and confirmation eligibility come from Damascus time, not device
timezone or supplied student IDs. The page distinguishes unavailable/early/closed,
ready, confirmed-waiting and actually assigned. It polls while visible and refreshes
on foreground; SQL remains authoritative at the 08:00/18:00 and midnight boundaries.

Admin return creation lists eligible confirmed students, deduplicates them and
excludes already assigned students. It supports name/university filters, selection
across filters, capacity display and optional per-university ETA/note. Day rollover
clears selections. Unknown outcomes freeze the request for retry with the same
operation identity; malformed acknowledgements do not release that identity.
Return add/remove controls have no financial option; server and SQL reject return
charge/refund flags. Existing go debit/refund contracts remain covered by tests.

Shared ETA editing works for both go and return trips from admin ride details.
Student ride details show the estimates and highlight their current university;
assigned-return home/page panels show that university's pickup estimate. Missing
estimates remain explicitly unknown. Times are same-day Damascus wall-clock values,
ordered at/after departure; overnight estimates and historical edits are rejected.
No live tracking or prior-day completion status is inferred.

NEW separate migration: supabase/manual/20261220_return_and_university_stops.sql.
The previously applied installer was not edited. It adds the ETA table, secure
confirmation RPC/read policy and updates the existing admin function atomically,
retaining its operation ledger and go financial behavior. Existing business data
is not backfilled or rewritten. It closes direct candidate writes and validates
eligibility, return capacity, bus reuse, duplicate assignments, financial flags
and ETA university membership in PostgreSQL. SQL approval/deployment instructions
are in supabase/manual/RETURN_V2_README.md.

This delivery is phase 1. Advance return planning based on approved booking
return_time, draft schedules and any automatic assignment remain phase 2.
Local JavaScript tests cover clock boundaries, isolation, low API caps, no invented
ETAs, financial flag refusal and retry identity. The dedicated disposable SQL suite
is tests/return-v2-postgres.sql; no psql/PostgreSQL runtime is installed here, so SQL
integration was not run and no live migration, business write or UI test occurred.
Final validation: 110/110 local JavaScript tests passed; full lint passed with
zero errors/warnings; isolated production build passed (31 pages, exit 0).

## Review of owner's install-page improvements - 20 December 2026

Retained the owner's shared root PWAInstallProvider and reusable InstallContent.
Added synchronous protection against repeated native install prompts, kept a
confirmed appinstalled event from being overwritten by browser display-mode
changes, and distinguished an installed app from currently running standalone.
Header install links now keep admin/student users inside their existing shell.
Added direct iOS/Android instruction anchors, nearby copy feedback and consistent
versioned icon URLs. No database or migration change was needed. As requested,
no automated tests, lint, build, browser interaction or deployment was performed
for this review. Return activation remains a separate next task.

## Student profile, shared contact cards and manifest - 20 December 2026

Electronic payment is now an independent student navigation entry with a credit
card icon and most-specific active-route selection. All supervisor contact cards
use SupervisorCard, including payment, wallet, landing/login/dashboard support and
the existing registration page. Admin links for contacting individual students
remain student-specific.

Student profile now has responsive read/edit sections, cancellable option reads,
explicit retry/error states, an existing PNG fallback avatar, field validation,
duplicate-submit protection, and account-scoped state. Profile saves run through
the existing caller-scoped server action, which returns saved fields for immediate
display and triggers session re-verification without reloading the document.
Only the existing editable fields are permitted; IDs/roles cannot be injected.
Password changes also go through the authenticated action route and the caller's
Supabase Auth user endpoint. Confirmation is checked locally; server validation,
friendly provider errors and matching-user acknowledgement are enforced. Passwords
are not added to the financial/idempotency retry map or application storage.

The existing migration already grants the required profile field updates; Auth
password changes need no SQL. No new migration was necessary and applied migration
files were not edited. Future migrations must remain separate files.
Manifest keeps the existing implicit application identity (/auth-redirect), adds
an explicit id, Arabic description, any orientation, standalone display fallback,
categories and working student shortcuts. Versioned icon/manifest links refresh
cached branding. Icon dimensions and shortcut destinations were verified locally.

Validation: 100 local tests passed, including profile ownership/field injection,
password payload rejection, caller-only provider requests, error redaction and
navigation selection. Targeted lint and the isolated production build passed
(exit 0, 28 pages). Full lint has zero errors and three existing warnings in the
paused admin/student return pages. Manual acceptance remains with the
owner: desktop/mobile payment navigation, profile edit/cancel/save and persistence
after reload, invalid/confirmed password changes on a suitable account, shared
contact cards, and installed-app icons/shortcuts. No browser, real profile/password
change, SQL write or deployment was performed by the agent.

## Electronic payment and app icon - 20 December 2026

Added /student/wallet/payment, linked from both the wallet and transaction history.
It shows the supplied unmodified Sham Cash QR, full-size/download links, the public
receiving identifier with clipboard copy and manual-selection fallback, and the
supplied supervisor portrait with the requested name and contact details. WhatsApp
opens a draft only; the student attaches and sends the receipt themselves. The
page explains that the supervisor must verify and record the payment before the
wallet changes. No provider API, financial write, database change or migration was
introduced; applied migrations remain untouched.

A new app icon was generated from the supplied van photo. PNG sizes and ICO are
exported from that artwork; the 512px maskable icon includes safe-area padding.
The original QR and portrait files remain unchanged.
Validation: targeted lint and isolated production build passed (28 pages, exit 0).
Manual acceptance remains: open payment from both wallet routes, compare/copy the
identifier, open/download and scan the original QR without making a test payment,
check portrait/mobile layout and WhatsApp recipient/draft, and refresh installed
app/browser icons if the previous icon is cached. No browser/payment test was run.

## Student wallet and financial history - 20 December 2026

Student wallet now displays the verified caller's current balance and five latest
transactions, with a link to the paginated full financial history. Both routes use
StudentWallet with responsive tables/cards, loading/error/empty states, refresh
feedback and existing administration contact links. History supports description
search and date bounds through the existing server-filtered endpoint. Dates are
displayed in Damascus time. Missing/invalid balances and amounts are not shown as
zero; positive/negative transaction values retain their signs and decimals.
Account changes remount local state and in-flight reads are cancelled on cleanup.
No financial writes, schema changes or migration edits were introduced. Any future
required migration must be a separate file from already applied migrations.
Manual acceptance: compare balance and latest five entries to the full history,
search descriptions, test date bounds and clearing filters, pagination, mobile
layout, refresh feedback and error retry. No browser or live-data test was run.
Validation: all 94 local JavaScript tests, targeted JSX lint and the isolated
production build passed (exit 0).

## Student ride history completed - 20 December 2026

`/student/history` now provides responsive table/cards, optional date bounds,
ride-type and calendar-period filters, removable filter chips, pagination, a
shared native details dialog, refresh toast, and loading/error/empty states.
Calendar labels describe scheduled dates, not confirmed trip completion.
Historical returns remain read-only; return operations remain paused.

The existing my-rides service applies filters before counting and paging and
always scopes records to the verified student. Invalid ranges and filter values
are rejected. Account changes remount page state; stale selections are hidden
during filter/page changes. No schema change or new migration is needed.

Validation: 94 local JavaScript tests passed and targeted lint passed. Production
build compiled and generated all 27 pages; BUILD_ID was produced. The final
process exit output was not retained. New fictional-data tests cover filtering
before pagination, caller isolation, calendar boundaries and invalid dates.
No browser tests, live database writes, migration or deployment were performed.
Manual acceptance remains with the owner: date/type/period filters and clear,
invalid date ranges, pagination, details including old return records, mobile
layout, refresh feedback and empty states.

## Student upcoming rides completed - 20 December 2026

The owner reported the final dependency-install/audit/build steps successful and
requested resuming student interfaces. No further dependency changes were made.
`/student/next` now has a dedicated read-only component: nearest go assignment,
today/future/total counts, all/today/7-day/30-day filters, responsive cards, native
details dialog, refresh feedback, and distinct loading/error/global-empty versus
filtered-empty states. Bus names, dates, times and an expandable support reference
come from the existing caller-scoped API; no driver/fare/arrival status is inferred.

The page calls my-upcoming with type=go and no longer fetches return confirmations
or contains confirmation mutations. Return features remain paused. The existing
18:00 same-day visibility rule is preserved and shared with StudentHome through
student-rides.mjs. Damascus dates/formatting and inclusive day windows are tested.
A minute clock updates the cutoff without a reload; midnight changes refetch.
Requests are aborted on navigation/account/date/refresh changes. Displayed snapshots
and modal selections are keyed to the caller/date/refresh, avoiding stale-account
data and reopened stale dialogs. Native modal focus/Escape/scroll restoration is
implemented; interface acceptance remains for the owner, not the agent.

Validation: 88 local JavaScript tests passed; targeted JSX/MJS lint passed; the
isolated production build passed on Next.js 15.5.31 and the installed patched
dependency tree. New tests cover cutoff/order parity with home, year-boundary
filters, invalid schedule exclusion, timezone-independent display, and the actual
read service's caller/day/type filters under a one-row response cap using fictional
records. No browser, real-data operation, SQL, migration or deployment was run.
Manual acceptance: compare the nearest trip to home, exercise period filters and
clear empty filters, open/close details (including Escape), refresh, and inspect
mobile layout. A no-assignment account should show the booking CTA if available.

## Final minimatch patch follow-up - 20 December 2026

The owner's install/audit confirms the Tailwind update removed tar. Local lock
inspection confirms Oxide 4.1.18, no tar entry, and the scoped minimatch 11.0.8.
Only low-severity GHSA-3924-r96c-gp9w remains, with five TypeScript ESLint parent
metavulnerabilities. It affects minimatch 11.0.6 through 11.0.9 and is patched
in 11.0.10: https://github.com/advisories/GHSA-3924-r96c-gp9w .
The scoped override is now 11.0.10. This corrects the earlier pin, which fixed
the previously reviewed advisories but missed this additional advisory. No other
dependency or application source was changed in this follow-up. The agent cannot
fetch dependencies; owner npm install must regenerate the lock. Full audit and
the production build remain to confirm after installation. Latest owner lint
still has 0 errors and the same 7 UI warnings. No deployment was performed.

## Remaining build-tool audit findings - 20 December 2026

The owner ran non-forced npm audit fix. The reported count fell to 7 (6 moderate,
1 high, no critical). They come from minimatch in the TypeScript ESLint dependency
chain and tar in @tailwindcss/oxide. Local lock inspection marks both as dev
dependencies. This is not a claim that build-time dependencies are harmless.

Observed versions/usage: typescript-estree 8.35.0 pins minimatch ^9.0.4, resolved
to 9.0.9; its caller uses require('minimatch').minimatch(filePath, pattern).
The root minimatch is 3.1.5 and is not included in the owner's remaining report.
Oxide 4.1.11 depends on tar ^7.4.3, now resolved to 7.5.24. Its install script
uses response.pipe(extract({cwd,strip:1})). tar 8 explicitly replaces this stream
API; blindly forcing tar 8 into that old installer would be incompatible.
Upstream reference: https://github.com/isaacs/node-tar/blob/main/README.md
Minimatch patch reference: https://github.com/advisories/GHSA-c859-jr93-m5j4

Prepared package.json changes: pin tailwindcss and @tailwindcss/postcss together
to patch release 4.1.18, targeting replacement of the old Oxide installer and tar
dependency. Scope a minimatch 11.0.8 override to @typescript-eslint/typescript-estree
only, preserving ESLint's separate 3.x consumers. This is a deliberate transitive
major upgrade; lint/build compatibility needs verification after installation.
No global minimatch or tar major override was added. Local Node is 24.13.0.

Package JSON parses; fetching new packages remains unavailable to the agent.
The lock and installed modules still hold the old Tailwind/matcher versions until
the owner runs npm install. The full audit, lint and CSS/Next production build
must be rerun before claiming these final findings cleared. The owner's preceding
83 tests passed (including new SheetJS exports), and preceding lint had 0 errors
with the same seven existing UI hook/image warnings. No UI, data, database,
commit, push or deployment action was performed in this follow-up.

## Production audit remediation prepared - 20 December 2026

The owner's npm audit --omit=dev report listed nanoid, Next's pinned PostCSS,
source-map-js, sweetalert2, uuid, ws and xlsx (8 aggregate findings, none critical).
The full install summary still counted 19 findings including 2 critical; their
development dependency paths have not been supplied. No claim is made that the
entire audit is resolved or that a listed issue is reachable in this application.

Source/dependency inspection found uuid is a root-only unused dependency after
the booking UI moved to the existing Web Crypto randomUUID calls. npm uninstall
uuid --package-lock-only --offline --ignore-scripts --no-audit --no-fund removed
its manifest/lock entries. No identifier generation logic was changed.

package.json now prepares the following verified patch versions:

- sweetalert2 11.22.4 (GHSA-mrr8-v49w-3333).
- postcss@8 override to 8.5.23 (GHSA-fxqj-rqcc-2cmp and earlier reported fixes).
- nanoid@3 override to 3.3.18 (GHSA-2v37-7h3g-55p8 and earlier reported fixes).
- source-map-js@1 override to 1.2.2 (GHSA-68fv-2mgg-jv7q).
- ws@8 override to 8.23.0 (GHSA-37g9-w4hg-h9qr and earlier reported fixes).
- xlsx from the vendor's official versioned 0.20.3 tarball, as documented at
  https://docs.sheetjs.com/docs/getting-started/installation/frameworks/ .

Next remains pinned to 15.5.31. PostCSS's override is a deliberate change from
Next's exact 8.4.31 dependency, within PostCSS major 8; build/CSS compatibility
must be checked after installing it. No suppression of advisory reports or forced
Next 16 upgrade was used. Existing exports use SheetJS's documented APIs and
retain the same xlsx import name. New tests/excel-export.test.mjs tests fictional
Arabic workbook round-trips, balances, blank rows and literal-name cell types.
Its two tests and targeted lint pass on the CURRENTLY INSTALLED OLD SheetJS;
the new version is not installed yet, so this is a baseline, not patch validation.

Attempting offline lock regeneration failed with ENOTCACHED for sweetalert2.
Network fetching remains unavailable to the agent. The dependency lock retains
old vulnerable versions for these pending changes; it was not hand-edited.
Owner must run npm install, then full npm audit, lint, npm test and npm run build
before committing the refreshed manifest/lock or redeploying. New export tests
will exercise the replacement library once installed. No live export, financial
operation, database mutation, commit, push or deployment was performed.

## Owner installation and patched-build confirmation - 20 December 2026

The owner ran npm install, lint (0 errors, 7 warnings) and all 81 tests successfully.
Local inspection now confirms next and eslint-config-next 15.5.31 in both the
regenerated package-lock.json and installed node_modules. The agent's isolated
production build on Next.js 15.5.31 passed, generating all 27 static pages and
the three dynamic API routes. This supersedes the pending-install status below.

The owner also supplied an npm audit summary of 34 issues, including 16 critical;
details and reachability are not established by that summary. The agent's audit
request failed with ENOTFOUND registry.npmjs.org. Source inspection found no use
of the direct sooner package. npm uninstall sooner --package-lock-only --offline
--ignore-scripts --no-audit --no-fund removed that dependency and its now-unneeded
lock entries without fetching packages or hand-editing the lockfile. The manifest
and lock agree on the patched Next versions; the lock no longer contains sooner
or core-js 2. Local node_modules were deliberately not mutated during the running
build. Owner next steps: npm install to prune extras, then npm audit --omit=dev
and provide the detailed findings before choosing further dependency fixes.
The new post-cleanup vulnerability count is unknown. No forced audit upgrade,
database operation, commit, push or deployment was performed by the agent.

## Vercel security block follow-up - 20 December 2026

The owner supplied a Vercel log: compilation/function generation succeeded but
publication was blocked for vulnerable Next.js. The installed framework and lint
config were both 15.3.4 (React/react-dom 19.1.0). The official December 15, 2026
security release names 15.5.31 as the patched Maintenance LTS release:
https://nextjs.org/blog/december-2026-security-release

package.json now pins next and eslint-config-next to 15.5.31. Dependency fetching
is blocked in this execution environment: npm registry queries failed with
ENOTFOUND registry.npmjs.org. No dependency was installed; package-lock.json was
NOT hand-edited and still reflects the old installation. The installed framework
remains vulnerable until npm install succeeds. Owner next steps: npm install,
npm run lint, npm test, npm run build; commit the regenerated lockfile together
with the manifest and redeploy that new commit. No push or deployment was made
by the agent. Earlier successful tests/builds do not validate this upgrade.

## Owner-confirmed hosted installation - 20 December 2026

The owner reports completing all delivered SQL files successfully, including
the core installer and optional indexes, with all ten post-install verification
rows returning true. This supersedes earlier statements that the hosted upgrade
is unapplied. Installation was performed by the owner, not the agent; no separate
browser verification or live write was performed by the agent after this report.

Catalog/grant verification is now owner-confirmed. End-to-end RPC behavior,
financial arithmetic, one-time application on retry and rollback on failure
remain unverified in an actual PostgreSQL execution test. New-app deployment and
old-client reload status have not been independently established. UI write
acceptance should use designated fictional records in a separate test environment.
Earlier sections are historical records of the work at each stage.

## Final manual installer files prepared - 20 December 2026

The owner requested final migration files and execution order. The existing
installer filename was retained to avoid competing drafts. It now revokes
TRUNCATE on all eleven application tables from PUBLIC/anon/authenticated,
preserves authenticated fcm_token updates with the other editable profile fields,
explicitly revokes updates to id/role/created_at, rejects missing/non-array
student lists, and notifies PostgREST to reload its schema after commit. It uses
lock/statement timeouts and refuses reinstalling over an existing RPC or ledger.
The existing authorized financial operator and business rules remain unchanged.

`supabase/manual/README.md` documents the maintenance/app coordination and order:
core installer, new read-only verification script, optional existing index file.
The verifier reports ten catalog/grant checks; all should pass after installation.
It does not invoke financial operations or prove arithmetic/rollback behavior.
The guarded disposable PostgreSQL fixture was extended with the live FCM column,
reference/timing tables, broad starting TRUNCATE grants and assertions for their
removal and notification token compatibility. That SQL suite remains unexecuted:
neither psql nor Docker is available locally. No live installation was attempted.
All 81 existing JavaScript tests passed after these source changes. They are not
tests of the new SQL installer. Deployment security-version work documented below
and actual PostgreSQL integration validation remain separate outstanding items.

## Hosted metadata review through Chrome - 20 December 2026

The owner explicitly authorized inspecting the Supabase dashboard, superseding
the earlier no-browser restriction for this read-only review only. The production
project was inspected through its existing Chrome tab and SQL Editor. Three
successful metadata SELECTs inspected columns/defaults/constraints/user triggers,
policies/grants, owners and existing upgrade objects. One intermediate SELECT
failed to parse because the editor retained a previous prefix; the full query
was replaced and verified through UI selection/copy before rerunning. No DDL,
business-row writes, financial RPCs, permission changes or migrations were run.
The editor was left with an unsaved read-only metadata query and its results.

Observed evidence:

- All eleven application tables have RLS enabled, not forced. No non-internal
  triggers are attached to these tables, including wallets and transactions.
- `wallets.student_id` is the primary key; balance is non-null numeric default 0.
  Transaction amount is non-null numeric; ID defaults to gen_random_uuid().
  Transaction student/creator references point to profiles.
- Rides require date/time/bus/type, allow go/return, and enforce unique bus/date/
  type. Deleting a bus cascades into rides; deleting a ride cascades into its
  links. The link primary key is (ride_id, student_id).
- Requests have pending as default status and no status CHECK excluding assigned.
  Timings have a request_id primary key and FK to ride_requests. Thus the real
  inspected columns and constraints match the draft's referenced fields/rules.
- auth.users has an AFTER INSERT trigger calling public.handle_new_user(). It
  inserts a student profile and zero-balance wallet, using ON CONFLICT DO NOTHING.
  That function is SECURITY DEFINER and owned by postgres with BYPASSRLS. The
  inspected business tables are also owned by postgres with BYPASSRLS.
- Existing permissive SELECT policies exist on the tables restricted by the
  draft. In particular wallets and ride links currently have broad true reads;
  ride/link inserts test authenticated status, not the admin profile role.
- anon and authenticated effectively have TRUNCATE on all eight tables inspected
  for access: profiles, rides, ride_students, wallets, wallet_transactions,
  ride_requests, ride_request_timings and return_candidates. The draft does not
  revoke it; this is a confirmed excess DB privilege, not proof of an exposed
  web API that can invoke TRUNCATE.
- Profile columns have no explicit column ACL overrides. authenticated currently
  has UPDATE through the table grant. Revoking that grant and restoring only the
  draft's five fields will remove fcm_token updates. Actual external notification
  integration usage has not been established; preserve authorized token updates
  if compatibility is required.
- The existing designated financial operator still has the admin profile role.
  uniride_admin_action_v1 and uniride_operation_keys_v1 do not exist yet.

This resolves the prior missing-live-schema/trigger evidence. The draft itself
has NOT been modified by this inspection: FCM compatibility and excess TRUNCATE
grants remain to address before rollout. SQL arithmetic/rollback/RLS integration
tests remain unexecuted; reading metadata does not validate function execution.

## Student request follow-up - 20 December 2026

`/student/request` now provides a Friday-to-Thursday date picker with past/today
days disabled, selection reset when changing the week, explicit review before
submission, and a grouped history with creation-date presets/status filters.
Mixed statuses retain each day's actual state. Invalid history intervals pause
the query; legacy NULL groups remain read-only. The new form uses the existing
server mutation endpoints and blocks overlapping clicks. An unconfirmed create
response prompts history review instead of automatically resending; this is not
database-backed exactly-once creation or durable cross-reload deduplication.

The timing dialog loads the existing own-approved-days endpoint, now including
saved timing values through the existing relationship. Saved values (including
seconds) are preserved; only unsaved days use 07:00/14:00 defaults. Editing uses
immutable local state, replacing the former function passed to a nonfunctional
Zustand setter. The dialog supports native modal focus, Escape dismissal, scroll
containment and save locking. The server still checks ownership and approved
status before the existing timing upsert. Return-trip functionality stays paused;
the existing required exit-time field was retained. No SQL migration was changed.

Local validation includes 81 passing JavaScript tests, passing targeted JSX/MJS
lint, and a passing isolated production build. New
coverage verifies Friday week boundaries, tomorrow-only choices, midnight-stale
selections, saved object/array timing relations and own-approved-day reads. These
are local tests with fictional data, not live PostgreSQL/RLS verification. No
browser or real booking/timing mutation was submitted by the agent. Manual owner
checks: create/review a chosen test booking, filter its history, reopen an approved
day's saved timings, check a mixed request and inspect the mobile dialog.

## Student home follow-up - 20 December 2026

`/student` now uses a dedicated read-only home component. Independent panels load
the existing own-wallet, upcoming go assignments, and requests created in the
last 30 calendar days. A failed panel does not hide successful panels. Manual
refresh has success/partial-failure feedback; superseded requests are aborted,
and displayed snapshots are scoped to the current account. The request preview
retains each day's status, including mixed/unknown states, and clearly labels
its creation-date window rather than claiming a complete historical overview.

The home preserves the existing student rule that today's go assignment remains
visible until 18:00. Day boundaries and display use Asia/Damascus; the clock ticks
each minute. Zero, negative, missing and invalid wallet balances remain distinct.
Return features stay hidden. No API, financial action or SQL migration was changed.

Validation: **77 JavaScript tests passed**, targeted JSX/MJS lint passed, and the
isolated production build passed. New tests cover Damascus midnight, the 30-day
window, the 18:00 cutoff, go-only ordering and wallet states. No browser, hosted
database or real-data operation was performed. Manual owner acceptance is pending:
compare the displayed trip, latest request and wallet with their detail pages;
check navigation, refresh, mobile layout and available empty/error states.

## Wallet follow-up - 20 December 2026

`/admin/wallets` now has global balance summary cards, name search and distinct
positive/negative/zero/missing-wallet filters, desktop rows, mobile cards and
current-page export. Positive now means strictly above zero; zeros have their own
filter. Missing wallets are explicitly marked, are never created by reading, and
cannot be edited. Invalid stored numeric balances fail visibly rather than
inventing a total. Summary totals remain independent of filtering and paging.

The API publishes a read-only UI capability matching the existing financial
operator UUID in the SQL draft. This grants no new permission: APIs still verify
the admin role and SQL must enforce the existing operator restriction. Other
admins see the directory in read-only mode.

The adjustment dialog separates credit/debit, accepts a positive magnitude,
shows a clearly labeled estimated balance and requires a review step. It sends
only a signed delta, student ID and description to the existing RPC via the
server action API; no browser-computed balance is written. Zero/non-finite/
over-limit values and invalid descriptions are rejected by the server before RPC.
Negative balances remain supported. Success uses the RPC-returned balance.

The mutation client now retains its operation key through transport failure and
malformed financial acknowledgements, releasing it only after a valid response
for the same account. Same-payload retries reuse the key; a later confirmed new
operation gets a fresh key. Financial setup failures have a dedicated safe error
code and friendly message. This does not install or validate the RPC migration.
Keys still live only in this application session's memory, not across reloads;
this is not a durable financial operation queue. Indeterminate outcomes prompt
same-payload retry or checking the transaction history before another operation.

Validation: **74 JavaScript tests passed**, targeted lint passed and the isolated
production build passed. Tests cover delta direction, negative result balances,
validation, setup-error propagation, zero versus absent wallets, global totals,
key reuse after malformed responses, and account switches. They use fictional
records and an RPC/database test double, not live SQL arithmetic or RLS tests.
The real wallet summary/list and the opened adjustment dialog were inspected
read-only through the local Chrome window. The connected extension was absent;
mobile rendering and the final confirmation flow were not browser-verified.
No financial transaction, real-data export or SQL migration was submitted.

## Student directory follow-up

`/admin/users` retains its read-only scope and existing paged data API. It now
has a desktop table, mobile cards, controlled name/university/location/gender
filters, removable filter chips, and consistent loading/empty/error states.
Unknown gender is displayed as unspecified. Account IDs remain available behind
an expandable label with a copy action; phone links preserve display formatting.
Excel export remains limited to the current page and reports success/failure.
No student edit/delete/create action was added and no SQL migration is needed.

Validation: all **64 existing tests passed**. Browser checks verified the desktop
list, mobile cards at 390x844, transition from rows 1–50 to 51–100, no-match search,
and reset to page one after clearing search. The temporary viewport/tab were
restored/closed. No database writes, phone calls or real-data exports were made.
A console warning from the existing root `meta charset` JSX was corrected to
`charSet`. Targeted lint covers the updated page and root layout.

## Booking request review follow-up

`/admin/requests` now has creation-date presets, name/university/location/gender
filters, status buttons, grouped cards and a responsive review/confirmation dialog.
Every day keeps its real status; mixed bookings are explicitly labeled rather
than collapsed into approved/rejected. Status filtering matches any day, then
hydrates the full booking for context. Search happens before group pagination.
Groups are also scoped to the student when reading and updating, so coincident
group IDs cannot mix students. Legacy NULL groups remain view-only.

Accept/reject uses the existing server action API, verified admin identity and
caller RLS. One conditional UPDATE changes only the specified student's pending
days. Assigned/approved/rejected days are preserved, and stale decisions return
409. The UI confirms the decision and reports the actual returned row count.
The shared non-RPC action service previously returned a Response that the route
wrapped inside another JSON response; it now returns plain `{ data }` for the
route to serialize once. A regression test checks this exact result shape.

Invalid date intervals pause the request hook instead of making invalid queries.
Export is explicitly limited to completed groups on the current page, with each
day's status preserved. Unknown statuses are not mislabeled as rejected or
included in processed export. Pagination is available above and below the list.

Validation: **64 JavaScript tests passed**, including pending-only writes,
authorization, stale decisions, mixed/legacy/cross-student groups and filtered
hydration. Targeted lint passed with no warnings/errors; the isolated production
build passed. Browser review verified a real mixed-status group, the dialog and
cards at 390x844, and a no-match name search. Search and viewport were restored.
No real acceptance/rejection, export or database schema changes were executed.
Write tests used a database test double; hosted RLS/write acceptance is untested.
This page uses a normal single UPDATE and does not depend on the financial RPC
migration, which remains unapplied and unverified in real PostgreSQL.

## Application entry and navigation follow-up

Session restoration is now coordinated once at the root. The session endpoint
validates the bearer token with `auth.getUser()` and reads the caller's profile
through its own RLS context. Layouts gate content from this shared state; actual
data/action APIs continue to verify authorization independently on each request.
The UI gate is not a replacement for API authorization or database policies.

Account switches immediately hide previous protected content and clear the UI
stores. Stale verification responses cannot restore a former account. Expired
sessions return to login; transport/server errors show retry instead of forcing
logout. Verification has a 12-second deadline. Same-account refreshes do not reset
page stores. Login resumes only a local path belonging to the verified role.

The public start/login screens, role home pages, header, grouped navigation,
mobile RTL drawer, route loading and global operation indicator were refreshed.
Return links remain hidden. The global operation timeout now indicates a slow
request instead of silently claiming that an in-flight operation has finished.
The explicit logout flow retains the existing Supabase sign-out scope and now
checks its returned error before announcing success.

Validation: **54 JavaScript tests passed**; this includes behavioral tests for
guest/signed-in restoration, both roles, expired/forbidden/network responses,
account changes, sign-out races, retries, deadline and redirect validation.
Full ESLint with JSX enabled reported zero errors and ten existing warnings in
other pages. JSX was previously omitted by the generic CLI lint invocation;
the npm lint command now includes it explicitly. An isolated production build
in `.next-verify` passed and generated all 27 static pages. The separate build
directory avoids overwriting the running development server's artifacts.

Browser checks used the existing admin session: the new dashboard rendered,
desktop navigation highlighted the current page, and the drawer opened from
the right at 390x844 with its links and logout reachable. Selecting the current
page closed the drawer without a stuck spinner. The viewport was restored.
No real login credentials, sign-out, booking, or financial actions were submitted.
Guest/student browser acceptance remains untested; their coordinator behavior is
covered by the automated tests above. These UI/session changes require no SQL
migration and do not validate or apply the pending financial RPC migration.

## Follow-up: legacy parity and isolated test status

The owner requested agent-run tests with fictional records, preserving the old
business rules. The management, go creation and return creation handlers were
traced from commit `6c89f19`. The UI still sends the explicit charge/refund options;
the server forwards them to the transactional RPC without splitting DB writes.

| Legacy rule | SQL regression expectation |
| --- | --- |
| Add student, charge unchecked | Assignment/status change only |
| Add student, charge checked | Subtract current location fare; record one transaction |
| Remove student, refund unchecked | Remove assignment and restore request/candidate state |
| Remove student, refund checked | Credit current location fare; record one transaction |
| Transfer | Change assignment; preserve balance and transaction history |
| Edit | Update time and bus |
| Delete | Reject occupied rides; allow empty rides |
| Go creation | Debit current fare each weekly occurrence; permit negative balances |
| Return creation | Assign candidates without an automatic second debit |

`npm test`: **34 passed** after adding real server-service contract tests for all
trip actions and both checkbox choices. These use a fake RPC boundary and verify
authorization, arguments, retry keys, and error mapping. They do **not** execute
PL/pgSQL, prove RLS, or verify actual balance arithmetic/rollback.

`tests/ride-actions-parity.sql` now extends the guarded PostgreSQL regression suite
with these business assertions as the authenticated DB role, retry behavior and
failed-transfer preservation. The fixtures now use integer location IDs, matching
the supplied production column output. A NULL-action fall-through was found during
review and fixed in the migration draft. The PostgreSQL fixture schema is still
partial: production triggers and unsupplied constraints are not established.

**SQL tests remain unexecuted.** A fresh check found no PostgreSQL/psql, Docker or
installed PGlite. `npm view @electric-sql/pglite version --fetch-retries=0
--fetch-timeout=15000` failed with `ENOTFOUND registry.npmjs.org`. No dependency was
installed and no live database was accessed. The migration remains an unverified
draft; passing the JavaScript suite is not production migration approval. A
trip-only rollout artifact has not yet been separated from the broader draft.

## Data protection and current status

All changes are local source files. The agent has not executed SQL, authenticated
financial requests, data repairs, backfills, deletions, migrations, deployment,
or pushes against the live project. Existing trips, student assignments, balances
and transaction history were not changed by this work.

**Do not deploy this revision yet.** Financial actions now require the new RPC.
Without its migration they fail closed with an explicit 503 response; they do not
fall back to the old multi-request debit flow. The database migration is prepared
but has not been executed or integration-tested in PostgreSQL. The existing
Next.js 15.3.4 dependency also requires a security update before deployment.

## Implemented behavior

| Screen / flow | New data access |
| --- | --- |
| Trip management | Server filters by selected date and direction; fetches only those trip links in batches; no historical trip scan or per-trip HTTP fan-out |
| Go-trip candidates | Only approved requests for the selected day; assignment exclusion uses an inner join filtered by day/direction before fetching |
| Return-trip candidates | Only unassigned candidates on the chosen day |
| Bus availability | Server checks selected day/direction; reference lists use deterministic batches |
| Students | 50 rows per page; server-side name, university, location and gender filtering |
| Admin wallets | 50 rows per page; server-side search/sign filtering; whole-population totals independent of the page and filters |
| Admin financial history | 50 rows per page; server-side student-name/description search and date filtering |
| Student financial history | 50 rows per page, date-filtered, always scoped to the verified user |
| Student trip history | 50 rows per page, sorted in the database; scoped to the verified user |
| Upcoming rides | User and start-date filters applied before retrieving assignments |
| Booking requests | Creation-date interval (default previous 30 days, maximum 93-day difference), status/reference filters, 50 booking groups per page; each selected group's complete set of dates is hydrated |
| Small reference lists | Loaded only on pages that need them; deterministic batching avoids silent API truncation |

The wallet overview still reads the required profiles/balances on the server to
calculate exact global totals without introducing a new database aggregate API.
It sends only the selected page to the browser. It is not a database-side SUM.
Request-group pagination scans identifiers within the selected creation interval,
then loads only the selected groups' details. These are deliberate compatibility
tradeoffs; large future populations may warrant SQL aggregation/keyset pagination.

Historical request groups that contain NULL `group_id` remain visible individually.
They are not rewritten or automatically assigned replacement IDs. Group actions
remain disabled for these legacy admin rows because their true group is unknown.

## UX and local state

- Debounced search, cancellation of obsolete paged requests, filter changes reset
  the page, and explicit loading/error/retry states.
- Stable ordering with ID tie-breakers; batch readers advance by the actual
  number of returned rows even when API Max Rows is below the batch size.
- A paged query fails visibly if API Max Rows is below the 50-row page size.
- Changing trip day/direction clears stale dialogs and selection. Date-sensitive
  candidate responses are discarded when their date is no longer selected.
- Financial/student/booking state is memory-only. Legacy local UI cache keys are
  cleared, and account changes reset the active stores. Supabase auth storage is
  retained. A response for a previous account is rejected by the API client.
- Excel export is explicitly labeled **current page**. It does not silently claim
  to export all historical results. The export library is loaded on demand.
- Login no longer attempts to create wallet records as a side effect. A missing
  wallet is displayed as absent/zero; no financial row is created by reading it.
- Reference deletion is refused by the new API because an existing bus FK can
  cascade into trip deletion. Editing and adding reference records remain available.

## Server-side protections

The API uses the caller's bearer token, `auth.getUser()`, and a database profile
role check. No service-role secret is introduced. Admin endpoints reject students;
student reads/writes derive identity from the verified caller. Private responses
use `Cache-Control: private, no-store`. Writes validate origin, JSON and allowed
fields/actions. Profile role changes cannot be submitted through the profile API.

Create trip, add/remove/transfer student, wallet adjustment, and trip edits/deletes
call `uniride_admin_action_v1`. Fare calculation and balance arithmetic are in SQL,
not in browser code. Its transaction includes links, balances, transaction records
and booking state; a failure rolls the whole operation back. An operation key
allows retrying an uncertain request without applying it twice. Browser keys are
retained in memory for the current application session, not across a reload.

The planned migration adds a private idempotency ledger, a narrowly authorized
SECURITY DEFINER function with a fixed search path, and restrictive policies.
It denies direct client financial writes, restricts wallet/assignment/return reads,
limits initial wallet balance to zero, prevents client role changes, and disallows
client profile deletion. Existing policies are not dropped; restrictive policies
compose with them. The function must be owned by a trusted table owner/bypass-RLS
role, as is usual for Supabase SQL Editor's postgres role.

The existing wallet-update policy authorizes one specific account. The RPC keeps
that same account restriction for any debit, credit or adjustment, in addition to
requiring the admin role. Other admins can perform nonfinancial trip actions but
do not gain financial privileges automatically. Changing the financial operator
is a separate permission decision; no account is promoted or modified here.

The function serializes admin operations using a transaction advisory lock.
This prioritizes correctness for the current small system over parallel financial
throughput. It preserves negative balances, the existing go-trip fare model,
the first approved day plus weekly repeats, and explicit admin refund choices.
It rejects missing wallets and invalid assignments atomically instead of silently
skipping selected students. It does not repair historical financial discrepancies.

Legacy transactions have no `ride_id`, so the migration cannot prove the original
charge for a particular trip. Optional refunds preserve the existing current-fare
behavior. Historical reconciliation and fare-history linkage require a separate
reviewed design; no values are inferred or backfilled here.

## Validation

- `npm test`: **20 tests passed**, isolated JavaScript service and real route-handler
  tests, no live DB. Fixtures cover 1,147 rides, 12,208 links and 22,205 transactions.
- `npm run lint`: **passed**, ESLint on application source and test source.
- `npm run build`: **passed**, production compilation and 27 static pages.
  Deferring Excel reduced the measured first-load JavaScript of management from
  289 kB in the initial implementation build to 175 kB, students from 261 to
  147 kB, and wallet overview from 262 to 148 kB. These compare two local builds
  during this change, not a benchmark of production response times.
- `tests/postgres-regression.sql`: prepared PostgreSQL integration suite; **not run**.
  It requires an empty disposable `uniride_test_*` database and refuses other
  database names/nonempty public schemas. It verifies migration row preservation,
  one-time debit, rollback after a later student's missing wallet, idempotent wallet
  adjustment, student read isolation, role escalation rejection, and RPC authorization.

The local machine did not have PostgreSQL, Docker or PGlite installed. Attempting
to obtain PGlite failed with DNS `ENOTFOUND registry.npmjs.org`; no new dependency
was installed. This also prevented installing a patched Next.js version. A local
HTTP smoke request could not connect to the dev listener in the managed environment;
route handlers were tested directly instead. Authenticated browser/device acceptance
and hosted PostgREST integration are still outstanding.

## Required review and rollout order

1. Run `supabase/manual/20261219_preflight_readonly.sql` on the live database only
   if desired. It reads ownership, relevant columns, profile/reference policies,
   grants and record counts. Save the results; confirm no unreviewed integration
   needs the privileges being restricted. This script does not write anything.
2. Update Next.js and its matching ESLint config to a supported patched release,
   regenerate the lockfile with npm, and rerun the build/tests. The official
   advisory lists 15.3.9 as a known patched release for the 15.3 line; verify the
   current supported patch before choosing a version. Do not hand-edit a lockfile.
   References: https://nextjs.org/blog/security-update-2025-12-11 and
   https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components
3. Provision a disposable local PostgreSQL database and run the guarded regression
   suite with `psql -X -v ON_ERROR_STOP=1 -d uniride_test_local -f tests/postgres-regression.sql`.
   This command creates/writes only test fixtures in that disposable database.
4. Review and test the new app against a staging clone, including the actual
   profile/RLS policies and PostgREST relationships. Do not use production financial
   actions for testing. Verify a 50-row API page is permitted by Max Rows.
5. Coordinate the app release with `20261219_safe_admin_actions.sql`. Installing
   its restrictive policies blocks old browser clients' direct writes immediately.
   Use a maintenance window and force old clients to reload; do not claim zero
   downtime. The migration has no top-level writes to existing business tables,
   but does change schema, privileges and behavior. It has not been applied here.
6. Optionally review `20261219_read_indexes.sql` for performance. Index creation
   can briefly block writes; it has lock/statement timeouts and was not applied.

Rollback needs the saved original grants/policies and a coordinated app rollback.
Do not drop the idempotency ledger or delete business records. There is intentionally
no blind privilege-restoration script because the original profile grants have
not been supplied or verified.
