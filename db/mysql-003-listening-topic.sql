-- Link listening episodes to the vocabulary topics table so the "Nghe" tab can
-- follow the topic the learner picked (Flashcards/Dịch/Điền từ/Quiz/Nghe đồng bộ).
-- Applied by server/db.ts runMigrations() (files named mysql-*.sql, run once).
-- MySQL has no "ADD COLUMN IF NOT EXISTS", so each ALTER is guarded via information_schema.

SET @has_column := (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'listening_episodes' AND column_name = 'topic_id'
);
SET @sql := IF(@has_column = 0,
  'ALTER TABLE listening_episodes ADD COLUMN topic_id BIGINT UNSIGNED NULL AFTER topic',
  'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_index := (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'listening_episodes' AND index_name = 'listening_episodes_topic_idx'
);
SET @sql := IF(@has_index = 0,
  'ALTER TABLE listening_episodes ADD KEY listening_episodes_topic_idx (topic_id)',
  'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_fk := (
  SELECT COUNT(*) FROM information_schema.table_constraints
  WHERE table_schema = DATABASE() AND table_name = 'listening_episodes'
    AND constraint_name = 'listening_episodes_topic_fkey'
);
SET @sql := IF(@has_fk = 0,
  'ALTER TABLE listening_episodes ADD CONSTRAINT listening_episodes_topic_fkey FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE SET NULL',
  'DO 0');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Backfill by name for episodes created before the column existed.
UPDATE listening_episodes AS episode
JOIN topics AS topic ON LOWER(topic.name) = LOWER(episode.topic)
SET episode.topic_id = topic.id
WHERE episode.topic_id IS NULL;
