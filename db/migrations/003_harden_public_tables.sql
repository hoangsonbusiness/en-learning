ALTER TABLE public.vocabulary_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_users ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.vocabulary_items FROM anon, authenticated;
REVOKE ALL ON TABLE public.app_users FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.vocabulary_items_id_seq FROM anon, authenticated;
