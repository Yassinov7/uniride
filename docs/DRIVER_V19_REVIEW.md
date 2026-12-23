# Driver review and corrections

The v17/v18 files were treated as installed migrations. Corrections are in
`supabase/manual/20261223_driver_reliability_v19.sql`; they have not been applied
to the connected Supabase project.

## Findings addressed

- v17 wage/link functions returned void and fines returned a UUID. The HTTP client
  requires an object, so successful writes could be reported as failures. All
  current driver writes return `{ data: acknowledgement }`.
- Fines and payouts ignored mutation keys. The new operation ledger stores the
  actor, request and result atomically; retries return the original result.
- Payouts could charge a different balance from the one the administrator saw.
  The new RPC compares the complete reviewed set of balances before paying.
- Future trips could be completed. Completion now checks bus ownership, link date,
  scheduled departure and the reviewed wage before crediting once per trip.
- Student ride policies were assumed to allow drivers. Scoped read functions now
  explicitly verify the caller's role and driver-to-bus association.
- Legacy write RPCs could bypass these checks. Client execution is revoked in v19.
- Relinking accounts could transfer access to another driver's bus wallet. Linking
  now refuses existing assignments and buses with an orphaned financial history.
- Browser prompts and custom dialog markup were replaced with the existing modal
  component, which handles focus, Escape and busy state. Trip filters, wallet
  pagination, payout previews and administrative history were added. Driver pages
  remain separate. Reads have a timeout and retry UI.

## Verification

- Focused driver/session/response/auth tests: 32 passed.
- Isolated PostgreSQL via PGlite: applied v17, v18 and v19, then exercised role
  denial, admin discovery, scoped reads, decimal earnings, future/stale wage
  rejection, duplicate completion, fine retries, stale payout rejection and payout
  retries. Final ledger balance and transaction count matched expectations.
- Production build and focused ESLint passed.
- Whole unit suite: 215 passed, 4 failed. Two return-reader mocks lack `db.rpc`;
  two existing formatting assertions expect Arabic digits while the current
  formatter returns Latin digits. The driver/session regression tests pass.

The PostgreSQL fixture uses a minimal schema, not a copy of production. Live RLS,
account provisioning and mobile/browser acceptance should be checked after v19 is
applied. Trip completion is a driver's explicit attestation after departure time;
this feature does not independently verify arrival.

## Installation

Apply v19 once after v17/v18, then publish the matching app. Do not rerun earlier
migrations. No Auth users, live wallet entries or live database objects were
created or changed during this review.
