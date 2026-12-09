export interface VocabItem {
  id: number;
  english: string;
  vietnamese: string;
  notes?: string | null;
}

export interface Topic {
  id: number;
  name: string;
  vocabularyCount: number;
}

export interface AdminUser {
  email: string;
  role: 'admin';
}

export interface VocabularyImportRow {
  excelRow: number;
  topic: string;
  english: string;
  vietnamese: string;
  notes: string | null;
}

export interface ImportError {
  row: number;
  column: string;
  code: string;
  message: string;
}

export interface ListeningLine {
  id: number;
  seq: number;
  speaker: 'A' | 'B';
  english: string;
  vietnamese: string;
  startMs: number;
  endMs: number;
}

export interface ListeningEpisodeSummary {
  id: number;
  slug: string;
  title: string;
  topic: string;
  topicId: number | null;
  level: string;
  audioUrl: string;
  audioBytes: number | null;
  durationMs: number;
  lineCount: number;
  createdAt: string;
}

export interface ListeningEpisodeDetail {
  episode: ListeningEpisodeSummary;
  lines: ListeningLine[];
}
