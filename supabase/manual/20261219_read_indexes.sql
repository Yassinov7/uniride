-- Optional performance migration. NOT executed by the agent.
-- Does not change rows. Index creation can briefly block writes; schedule a
-- maintenance window or review CREATE INDEX CONCURRENTLY for your deployment.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '2min';
CREATE INDEX IF NOT EXISTS uniride_rides_filter_v1 ON public.rides(date, route_type, time, id);
CREATE INDEX IF NOT EXISTS uniride_student_links_v1 ON public.ride_students(student_id, ride_id);
CREATE INDEX IF NOT EXISTS uniride_transactions_history_v1 ON public.wallet_transactions(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS uniride_student_transactions_v1 ON public.wallet_transactions(student_id, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS uniride_requests_created_v1 ON public.ride_requests(created_at DESC, id);
CREATE INDEX IF NOT EXISTS uniride_requests_group_v1 ON public.ride_requests(group_id);
CREATE INDEX IF NOT EXISTS uniride_requests_date_v1 ON public.ride_requests(date, status, id);
CREATE INDEX IF NOT EXISTS uniride_candidates_date_v1 ON public.return_candidates(date, assigned, id);
COMMIT;
