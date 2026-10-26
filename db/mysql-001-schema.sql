CREATE TABLE IF NOT EXISTS topics (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_ci NOT NULL,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT topics_name_not_blank CHECK (CHAR_LENGTH(TRIM(name)) BETWEEN 1 AND 100),
  UNIQUE KEY topics_name_case_insensitive_unique (name)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS app_users (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  email VARCHAR(320) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'guest',
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT app_users_email_lowercase CHECK (BINARY email = BINARY LOWER(email)),
  CONSTRAINT app_users_role CHECK (role IN ('guest', 'admin'))
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS vocabulary_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  topic_id BIGINT UNSIGNED NOT NULL,
  english_text VARCHAR(500) NOT NULL,
  vietnamese_meaning VARCHAR(1000) NOT NULL,
  note TEXT,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT vocabulary_english_not_blank CHECK (CHAR_LENGTH(TRIM(english_text)) BETWEEN 1 AND 500),
  CONSTRAINT vocabulary_meaning_not_blank CHECK (CHAR_LENGTH(TRIM(vietnamese_meaning)) BETWEEN 1 AND 1000),
  CONSTRAINT vocabulary_note_length CHECK (note IS NULL OR CHAR_LENGTH(note) <= 2000),
  CONSTRAINT vocabulary_items_topic_id_fkey FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE RESTRICT,
  INDEX vocabulary_items_topic_id_id_idx (topic_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_cs;
