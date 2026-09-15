import type { Pool } from 'pg';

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

export async function insertVocabularyRows(
  database: Pool,
  rows: VocabularyImportRow[],
): Promise<number> {
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `
        WITH payload AS (
          SELECT imported.topic, entry.position
          FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS entry(value, position)
          CROSS JOIN LATERAL jsonb_to_record(entry.value) AS imported(topic text)
        ), unique_topics AS (
          SELECT DISTINCT ON (lower(topic)) topic, position
          FROM payload
          ORDER BY lower(topic), position
        )
        INSERT INTO public.topics (name)
        SELECT unique_topics.topic
        FROM unique_topics
        ORDER BY unique_topics.position
        ON CONFLICT (lower(name)) DO NOTHING
      `,
      [JSON.stringify(rows)],
    );
    const result = await client.query(
      `
        WITH payload AS (
          SELECT imported.topic,
                 imported.english,
                 imported.vietnamese,
                 imported.notes,
                 entry.position
          FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS entry(value, position)
          CROSS JOIN LATERAL jsonb_to_record(entry.value)
            AS imported(topic text, english text, vietnamese text, notes text)
        )
        INSERT INTO public.vocabulary_items (
          topic_id,
          english_text,
          vietnamese_meaning,
          note
        )
        SELECT topic.id, payload.english, payload.vietnamese, payload.notes
        FROM payload
        JOIN public.topics AS topic ON lower(topic.name) = lower(payload.topic)
        ORDER BY payload.position
      `,
      [JSON.stringify(rows)],
    );
    await client.query('COMMIT');
    return result.rowCount || 0;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
