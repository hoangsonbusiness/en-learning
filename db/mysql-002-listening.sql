-- Listening practice: podcast episodes with timestamped bilingual transcript.
-- Applied by server/db.ts runMigrations() (files named mysql-*.sql, run once, tracked in schema_migrations).

CREATE TABLE IF NOT EXISTS listening_episodes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  slug VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  title VARCHAR(200) NOT NULL,
  topic VARCHAR(100) NOT NULL,
  level VARCHAR(20) NOT NULL DEFAULT 'A2-B1',
  audio_url VARCHAR(500) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  audio_bytes INT UNSIGNED NULL,
  duration_ms INT UNSIGNED NOT NULL,
  published TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT listening_episodes_audio_url_https CHECK (audio_url LIKE 'https://%'),
  CONSTRAINT listening_episodes_duration_positive CHECK (duration_ms > 0),
  CONSTRAINT listening_episodes_title_not_blank CHECK (CHAR_LENGTH(TRIM(title)) BETWEEN 1 AND 200),
  UNIQUE KEY listening_episodes_slug_unique (slug),
  KEY listening_episodes_published_created_idx (published, created_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;

CREATE TABLE IF NOT EXISTS listening_lines (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  episode_id BIGINT UNSIGNED NOT NULL,
  seq SMALLINT UNSIGNED NOT NULL,
  speaker CHAR(1) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  text_en VARCHAR(1000) NOT NULL,
  text_vi VARCHAR(1000) NOT NULL,
  start_ms INT UNSIGNED NOT NULL,
  end_ms INT UNSIGNED NOT NULL,
  CONSTRAINT listening_lines_speaker CHECK (speaker IN ('A', 'B')),
  CONSTRAINT listening_lines_timing CHECK (end_ms > start_ms),
  CONSTRAINT listening_lines_text_en_not_blank CHECK (CHAR_LENGTH(TRIM(text_en)) BETWEEN 1 AND 1000),
  CONSTRAINT listening_lines_text_vi_not_blank CHECK (CHAR_LENGTH(TRIM(text_vi)) BETWEEN 1 AND 1000),
  CONSTRAINT listening_lines_episode_fkey FOREIGN KEY (episode_id) REFERENCES listening_episodes(id) ON DELETE CASCADE,
  UNIQUE KEY listening_lines_episode_seq_unique (episode_id, seq),
  KEY listening_lines_episode_start_idx (episode_id, start_ms)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_as_ci;
