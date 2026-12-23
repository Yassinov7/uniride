-- After v12. Preserves and imports the original notepad once.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN IF to_regclass('public.uniride_admin_notes') IS NULL THEN RAISE EXCEPTION 'Apply v12 first.'; END IF; END $$;
CREATE TABLE IF NOT EXISTS public.uniride_admin_note_entries (
 id uuid PRIMARY KEY, admin_id uuid NOT NULL REFERENCES public.profiles(id), title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 120),
 body text NOT NULL DEFAULT '' CHECK(length(body)<=5000), version integer NOT NULL DEFAULT 1 CHECK(version>0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), archived_at timestamptz, imported_from_v12 boolean NOT NULL DEFAULT false
);
CREATE UNIQUE INDEX IF NOT EXISTS uniride_note_legacy_import_v13 ON public.uniride_admin_note_entries(admin_id) WHERE imported_from_v12;
CREATE INDEX IF NOT EXISTS uniride_note_list_v13 ON public.uniride_admin_note_entries(admin_id,updated_at DESC,id) WHERE archived_at IS NULL;
ALTER TABLE public.uniride_admin_note_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uniride_admin_note_entries FROM PUBLIC,anon,authenticated;
INSERT INTO public.uniride_admin_note_entries(id,admin_id,title,body,created_at,updated_at,imported_from_v12)
 SELECT gen_random_uuid(),admin_id,'ملاحظاتي السابقة',body,updated_at,updated_at,true FROM public.uniride_admin_notes WHERE btrim(body)<>'' ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.uniride_note_entries_v13(p_action text,p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actor uuid:=auth.uid(); item public.uniride_admin_note_entries%ROWTYPE; note_id uuid; expected integer; page_no integer; query_text text; result jsonb; total integer;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=actor AND role='admin') THEN RAISE EXCEPTION 'غير مسموح.'; END IF;
 IF p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'بيانات الملاحظات غير صالحة.'; END IF;
 IF p_action='list' THEN
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('page','q')) OR coalesce(p_payload->>'page','0') !~ '^[0-9]{1,5}$' OR length(coalesce(p_payload->>'q',''))>100 THEN RAISE EXCEPTION 'فلاتر الملاحظات غير صالحة.'; END IF;
  page_no:=coalesce(p_payload->>'page','0')::integer; query_text:=btrim(coalesce(p_payload->>'q',''));
  SELECT count(*) INTO total FROM public.uniride_admin_note_entries WHERE admin_id=actor AND archived_at IS NULL AND (query_text='' OR strpos(lower(title||' '||body),lower(query_text))>0);
  SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n.updated_at DESC,n.id),'[]'::jsonb) INTO result FROM (
   SELECT id,title,body,version,created_at,updated_at FROM public.uniride_admin_note_entries WHERE admin_id=actor AND archived_at IS NULL AND (query_text='' OR strpos(lower(title||' '||body),lower(query_text))>0) ORDER BY updated_at DESC,id LIMIT 20 OFFSET page_no*20
  ) n;
  RETURN jsonb_build_object('items',result,'count',total,'page',page_no,'pageSize',20);
 END IF;
 IF p_action IS NULL OR p_action NOT IN('save','archive') OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_payload) k WHERE k NOT IN('id','title','body','version')) OR coalesce(p_payload->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR coalesce(p_payload->>'version','') !~ '^[0-9]{1,9}$' THEN RAISE EXCEPTION 'بيانات الملاحظة غير صالحة.'; END IF;
 note_id:=(p_payload->>'id')::uuid; expected:=(p_payload->>'version')::integer;
 PERFORM pg_advisory_xact_lock(hashtextextended('note:'||note_id::text,0));
 SELECT * INTO item FROM public.uniride_admin_note_entries WHERE id=note_id FOR UPDATE;
 IF item.id IS NOT NULL AND item.admin_id<>actor THEN RAISE EXCEPTION 'الملاحظة غير متاحة لهذا الحساب.'; END IF;
 IF p_action='save' THEN
  IF jsonb_typeof(p_payload->'title') IS DISTINCT FROM 'string' OR jsonb_typeof(p_payload->'body') IS DISTINCT FROM 'string' OR length(btrim(p_payload->>'title')) NOT BETWEEN 1 AND 120 OR length(p_payload->>'body')>5000 THEN RAISE EXCEPTION 'أدخل عنوانًا حتى 120 حرفًا ومحتوى حتى 5000 حرف.'; END IF;
  IF item.id IS NULL THEN
   IF expected<>0 THEN RAISE EXCEPTION 'الملاحظة غير متاحة؛ حدّث القائمة.'; END IF;
   INSERT INTO public.uniride_admin_note_entries(id,admin_id,title,body) VALUES(note_id,actor,btrim(p_payload->>'title'),p_payload->>'body') RETURNING * INTO item;
  ELSIF item.archived_at IS NOT NULL THEN RAISE EXCEPTION 'الملاحظة محذوفة من القائمة؛ أعد تحميلها.';
  ELSIF item.version=expected THEN
   UPDATE public.uniride_admin_note_entries SET title=btrim(p_payload->>'title'),body=p_payload->>'body',version=version+1,updated_at=clock_timestamp() WHERE id=note_id RETURNING * INTO item;
  ELSIF NOT(item.version=expected+1 AND item.title=btrim(p_payload->>'title') AND item.body=p_payload->>'body') THEN RAISE EXCEPTION 'عدلت الملاحظة من نافذة أخرى. انسخ نصك ثم أعد فتح النسخة المحفوظة.';
  END IF;
 ELSE
  IF item.id IS NULL THEN RAISE EXCEPTION 'الملاحظة غير متاحة لهذا الحساب.'; END IF;
  IF item.archived_at IS NULL THEN
   IF item.version<>expected THEN RAISE EXCEPTION 'تغيرت الملاحظة؛ حدّث القائمة قبل حذفها.'; END IF;
   UPDATE public.uniride_admin_note_entries SET archived_at=clock_timestamp(),updated_at=clock_timestamp(),version=version+1 WHERE id=note_id RETURNING * INTO item;
  ELSIF item.version<>expected+1 THEN RAISE EXCEPTION 'تغيرت الملاحظة؛ حدّث القائمة.';
  END IF;
 END IF;
 RETURN jsonb_build_object('id',item.id,'title',item.title,'body',item.body,'version',item.version,'updated_at',item.updated_at,'archived',item.archived_at IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.uniride_note_entries_v13(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.uniride_note_entries_v13(text,jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.uniride_admin_notes_v12(text,integer) FROM authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
