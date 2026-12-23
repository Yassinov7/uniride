# Driver service v20

Run the new v20 SQL file once after installed v17, v18 and v19. Older SQL files
remain installation history. This change does not add existing rides to the new
workflow or credit them retroactively. Existing financial ledger entries remain
recorded; they are not erased or reclassified.

## Behavior

- A trigger registers only rides inserted after v20. A driver sees only these
  rides for their linked bus, with names, universities and optional meeting-point
  coordinates. Birth dates are omitted from driver manifests.
- Return trips also show campus student counts and each admin-entered ETA from
  `ride_university_stops`. Missing times are displayed as unspecified.
- Go completion requires a fresh camera photo uploaded into the private
  `driver-arrivals` bucket. Camera uses `getUserMedia`, not a gallery selector.
  The server records completion and upload receipt timestamps. These are server
  receipt times, not an independent verification of physical arrival or EXIF.
- Return completion needs confirmation and credits the configured wage once.
  Go completion credits nothing. The existing wage setting is now the wage for
  completing a return trip. Old completion RPCs cannot bypass this rule.
- Wallet, transactions and trips are separate driver pages. The driver has no
  profile page or password-change option in the app. Supervisor contact cards
  provide phone and WhatsApp only. Admin profile provides password change.
- Admin linking shows driver name/email/phone and bus name, plate, seats and
  contact details. IDs are used internally, not rendered as account information.
- Admin wage management shows completion receipts, private short-lived image
  links, fines, payments and an auditable transaction history. Financial writes
  retain v19 retry protection and reviewed payout balances.
- Students can save a meeting point and optional birth date from their profile.
  Location capture requires the student's browser permission; they can enter or
  clear coordinates manually. Drivers get only the coordinates on their own rides.
- Birthday cards are claimed once per student per year in the database, across
  devices. They include flowers and animated confetti, respecting reduced motion.
  A claim is consumed when returned, so a connection interruption immediately
  after claiming can prevent that year's card from being displayed. The inbox
  birthday notice remains available independently.

## Notifications and deployment

The migration extends the existing notification, subscription and worker-check
functions to support the driver audience. Assignment/schedule/manifest/ETA changes,
completion, wages, fines and payouts generate related notices. Birthday events
notify the student and all admins without disclosing a birth year.

If `pg_cron` is enabled, the migration schedules birthday generation hourly at
minute 5 in database time; the birthday day itself uses Asia/Damascus. If it is
not enabled, generation still runs when an admin/student notification summary is
read or a student birthday card is checked. For background delivery while nobody
has the app open, enable `pg_cron` and schedule:

```sql
SELECT cron.schedule('uniride-birthdays-v20', '5 * * * *',
  'SELECT public.uniride_birthdays_v20()');
```

The existing Web Push configuration, worker deployment and recurring dispatcher
remain required for OS push delivery. Inbox notifications work independently.
Camera/location require HTTPS (localhost also works) and browser permissions.

## Verification

`tests/driver-v20-postgres.mjs` accepts a local PGlite module path as argument and
creates its own empty database. It applies v17–v20 and exercises historical trip
exclusion, private evidence upload, mandatory go photo, zero go credit, one return
credit across retries, passenger/coordinate/ETA reads, role isolation, admin
receipts, and one birthday claim with student/admin notices.

Validation for this change: 50 focused API/session/profile/notification tests
passed, focused ESLint passed, and the production build generated all 53 pages.
The isolated database test also checks that the installed v10 debt-push guard is
preserved when a student pays their balance. The full suite still has the four
previously reported student formatting/return-mock failures.

Before rollout, use a test driver on a newly created trip to check camera preview,
upload/retry, receipt display, and actual push delivery on the target phones. The
isolated test does not emulate Supabase Storage's HTTP service or physical cameras.
