CREATE TABLE IF NOT EXISTS public.vocabulary_items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  english_text text NOT NULL,
  vietnamese_meaning text NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vocabulary_english_not_blank CHECK (char_length(btrim(english_text)) BETWEEN 1 AND 500),
  CONSTRAINT vocabulary_meaning_not_blank CHECK (char_length(btrim(vietnamese_meaning)) BETWEEN 1 AND 1000),
  CONSTRAINT vocabulary_note_length CHECK (note IS NULL OR char_length(note) <= 2000)
);

CREATE TABLE IF NOT EXISTS public.app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'guest',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_users_email_lowercase CHECK (email = lower(email)),
  CONSTRAINT app_users_role CHECK (role IN ('guest', 'admin'))
);
