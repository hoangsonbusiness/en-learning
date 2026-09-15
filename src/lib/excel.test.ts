import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { EXPECTED_HEADERS, parseVocabularyWorkbook } from './excel';

async function workbookBuffer(
  configure: (workbook: ExcelJS.Workbook) => void,
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  configure(workbook);
  const buffer = await workbook.xlsx.writeBuffer();
  const bytes = new Uint8Array(buffer);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

describe('parseVocabularyWorkbook', () => {
  it('reads Data, preserves actual Excel row numbers, and converts blank notes to null', async () => {
    const buffer = await workbookBuffer((workbook) => {
      const sheet = workbook.addWorksheet('Data');
      sheet.addRow([...EXPECTED_HEADERS]);
      sheet.addRow(['Education', 'Hello there', 'Xin chào', 'Thân mật']);
      sheet.addRow([]);
      sheet.addRow(['Environment', 'See you soon', 'Hẹn sớm gặp lại', '']);
    });

    const parsed = await parseVocabularyWorkbook(buffer);

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual([
      {
        excelRow: 2,
        topic: 'Education',
        english: 'Hello there',
        vietnamese: 'Xin chào',
        notes: 'Thân mật',
      },
      {
        excelRow: 4,
        topic: 'Environment',
        english: 'See you soon',
        vietnamese: 'Hẹn sớm gặp lại',
        notes: null,
      },
    ]);
  });

  it('reports the exact row and column while retaining the valid surrounding rows', async () => {
    const buffer = await workbookBuffer((workbook) => {
      const sheet = workbook.addWorksheet('Data');
      sheet.addRow([...EXPECTED_HEADERS]);
      sheet.addRow(['Education', 'rollback-before', 'hợp lệ', '']);
      sheet.addRow([]);
      sheet.addRow(['Education', 'rollback-invalid', '', '']);
      sheet.addRow(['Education', 'rollback-after', 'hợp lệ', '']);
    });

    const parsed = await parseVocabularyWorkbook(buffer);

    expect(parsed.rows.map((row) => row.excelRow)).toEqual([2, 4, 5]);
    expect(parsed.errors).toContainEqual({
      row: 4,
      column: 'Nghĩa tiếng Việt',
      code: 'REQUIRED',
      message: 'Không được để trống.',
    });
  });

  it('reports the exact row when a topic is missing', async () => {
    const buffer = await workbookBuffer((workbook) => {
      const sheet = workbook.addWorksheet('Data');
      sheet.addRow([...EXPECTED_HEADERS]);
      sheet.addRow(['', 'No topic', 'Không có chủ đề', '']);
    });

    const parsed = await parseVocabularyWorkbook(buffer);
    expect(parsed.errors).toContainEqual({
      row: 2,
      column: 'Chủ đề',
      code: 'REQUIRED',
      message: 'Không được để trống.',
    });
  });

  it('rejects a workbook without exactly one Data sheet', async () => {
    const buffer = await workbookBuffer((workbook) => {
      workbook.addWorksheet('Vocabulary').addRow([...EXPECTED_HEADERS]);
    });

    const parsed = await parseVocabularyWorkbook(buffer);
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]?.code).toBe('INVALID_SHEET');
  });

  it('rejects headers that do not exactly match the template', async () => {
    const buffer = await workbookBuffer((workbook) => {
      const sheet = workbook.addWorksheet('Data');
      sheet.addRow(['Topic', 'English', 'Vietnamese', 'Note']);
    });

    const parsed = await parseVocabularyWorkbook(buffer);
    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]?.code).toBe('INVALID_HEADER');
  });

  it('rejects row data outside the four template columns', async () => {
    const buffer = await workbookBuffer((workbook) => {
      const sheet = workbook.addWorksheet('Data');
      sheet.addRow([...EXPECTED_HEADERS]);
      sheet.addRow(['Education', 'Hello', 'Xin chào', '', 'unexpected']);
    });

    const parsed = await parseVocabularyWorkbook(buffer);
    expect(parsed.errors).toContainEqual({
      row: 2,
      column: 'Cột 5',
      code: 'EXTRA_COLUMN',
      message: 'Template chỉ cho phép đúng bốn cột dữ liệu.',
    });
  });

  it('rejects extracted rows that would exceed the API payload limit', async () => {
    const buffer = await workbookBuffer((workbook) => {
      const sheet = workbook.addWorksheet('Data');
      sheet.addRow([...EXPECTED_HEADERS]);
      for (let index = 0; index < 1_800; index += 1) {
        sheet.addRow(['Education', `phrase-${index}`, `nghĩa-${index}`, 'x'.repeat(2_000)]);
      }
    });

    const parsed = await parseVocabularyWorkbook(buffer);
    expect(parsed.errors).toContainEqual(
      expect.objectContaining({ code: 'PAYLOAD_TOO_LARGE', row: 1, column: 'File' }),
    );
  });
});
