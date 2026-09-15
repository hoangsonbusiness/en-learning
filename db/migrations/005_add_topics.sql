CREATE TABLE public.topics (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT topics_name_not_blank CHECK (char_length(btrim(name)) BETWEEN 1 AND 100)
);

CREATE UNIQUE INDEX topics_name_case_insensitive_unique
  ON public.topics (lower(name));

INSERT INTO public.topics (name)
VALUES ('Education');

ALTER TABLE public.vocabulary_items
  ADD COLUMN topic_id bigint;

UPDATE public.vocabulary_items
SET topic_id = (SELECT id FROM public.topics WHERE lower(name) = lower('Education'));

ALTER TABLE public.vocabulary_items
  ALTER COLUMN topic_id SET NOT NULL,
  ADD CONSTRAINT vocabulary_items_topic_id_fkey
    FOREIGN KEY (topic_id) REFERENCES public.topics(id) ON DELETE RESTRICT;

CREATE INDEX vocabulary_items_topic_id_id_idx
  ON public.vocabulary_items (topic_id, id);

ALTER TABLE public.topics ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.topics FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.topics_id_seq FROM anon, authenticated;
