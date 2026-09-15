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
