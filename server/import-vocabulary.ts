import type { DatabasePool } from './db.js';

export interface VocabularyImportRow {
  excelRow: number;
  topic: string;
  english: string;
  vietnamese: string;
  notes: string | null;
}

export interface ImportValidationError {
  row: number;
  column: string;
  code: string;
  message: string;
}

const MAX_ROWS = 5_000;

function textValue(value: unknown): string | null {
  return typeof value === 'string' ? value.trim() : null;
}

export function validateImportBody(body: unknown): {
  rows: VocabularyImportRow[];
  errors: ImportValidationError[];
} {
  const candidateRows =
    body && typeof body === 'object' && Array.isArray((body as { rows?: unknown }).rows)
      ? (body as { rows: unknown[] }).rows
      : null;

  if (!candidateRows) {
    return {
      rows: [],
      errors: [
        { row: 1, column: 'File', code: 'INVALID_PAYLOAD', message: 'Dữ liệu import không hợp lệ.' },
      ],
    };
  }

  if (candidateRows.length === 0) {
    return {
      rows: [],
      errors: [
        { row: 1, column: 'File', code: 'EMPTY_FILE', message: 'Sheet Data không có dữ liệu.' },
      ],
    };
  }

  if (candidateRows.length > MAX_ROWS) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          column: 'File',
          code: 'TOO_MANY_ROWS',
          message: `Mỗi lần chỉ được import tối đa ${MAX_ROWS.toLocaleString('vi-VN')} dòng.`,
        },
      ],
    };
  }

  const rows: VocabularyImportRow[] = [];
  const errors: ImportValidationError[] = [];

  candidateRows.forEach((candidate, index) => {
    const raw = candidate && typeof candidate === 'object' ? (candidate as Record<string, unknown>) : {};
    const excelRow =
      typeof raw.excelRow === 'number' && Number.isInteger(raw.excelRow) && raw.excelRow >= 2
        ? raw.excelRow
        : index + 2;
    const topic = textValue(raw.topic);
    const english = textValue(raw.english);
    const vietnamese = textValue(raw.vietnamese);
    const rawNotes = raw.notes == null ? '' : textValue(raw.notes);

    if (!topic) {
      errors.push({
        row: excelRow,
        column: 'Chủ đề',
        code: 'REQUIRED',
        message: 'Không được để trống.',
      });
    } else if (topic.length > 100) {
      errors.push({
        row: excelRow,
        column: 'Chủ đề',
        code: 'TOO_LONG',
        message: 'Không được vượt quá 100 ký tự.',
      });
    }

    if (!english) {
      errors.push({
        row: excelRow,
        column: 'Từ/Cụm từ tiếng Anh',
        code: 'REQUIRED',
        message: 'Không được để trống.',
      });
    } else if (english.length > 500) {
      errors.push({
        row: excelRow,
        column: 'Từ/Cụm từ tiếng Anh',
        code: 'TOO_LONG',
        message: 'Không được vượt quá 500 ký tự.',
      });
    }

    if (!vietnamese) {
      errors.push({
        row: excelRow,
        column: 'Nghĩa tiếng Việt',
        code: 'REQUIRED',
        message: 'Không được để trống.',
      });
    } else if (vietnamese.length > 1000) {
      errors.push({
        row: excelRow,
        column: 'Nghĩa tiếng Việt',
        code: 'TOO_LONG',
        message: 'Không được vượt quá 1.000 ký tự.',
      });
    }

    if (raw.notes != null && rawNotes == null) {
      errors.push({
        row: excelRow,
        column: 'Chú thích',
        code: 'INVALID_TYPE',
        message: 'Chú thích phải là văn bản.',
      });
    } else if ((rawNotes?.length || 0) > 2000) {
      errors.push({
        row: excelRow,
        column: 'Chú thích',
        code: 'TOO_LONG',
        message: 'Không được vượt quá 2.000 ký tự.',
      });
    }

    rows.push({
      excelRow,
      topic: topic || '',
      english: english || '',
      vietnamese: vietnamese || '',
      notes: rawNotes || null,
    });
  });

  return { rows, errors };
}

export async function insertVocabularyRows(database: DatabasePool, rows: VocabularyImportRow[]): Promise<number> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const topics = new Map<string, string>();
    for (const row of rows) {
      const key = row.topic.toLowerCase();
      if (topics.has(key)) continue;
      await client.query('INSERT INTO topics (name) VALUES (?) ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)', [row.topic]);
      const result = await client.query<{ id: string }>('SELECT id FROM topics WHERE name = ?', [row.topic]);
      if (!result.rows[0]) throw new Error('Unable to resolve imported topic.');
      topics.set(key, result.rows[0].id);
    }
    let inserted = 0;
    for (let offset = 0; offset < rows.length; offset += 250) {
      const batch = rows.slice(offset, offset + 250);
      const result = await client.query(
        'INSERT INTO vocabulary_items (topic_id, english_text, vietnamese_meaning, note) VALUES ' + batch.map(() => '(?, ?, ?, ?)').join(', '),
        batch.flatMap(row => [topics.get(row.topic.toLowerCase()), row.english, row.vietnamese, row.notes]),
      );
      inserted += result.rowCount;
    }
    await client.query('COMMIT');
    return inserted;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}
