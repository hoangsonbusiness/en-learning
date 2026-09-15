import type ExcelJS from 'exceljs';
import type { ImportError, VocabularyImportRow } from '../types';

export const DATA_SHEET_NAME = 'Data';
export const EXPECTED_HEADERS = [
  'Chủ đề',
  'Từ/Cụm từ tiếng Anh',
  'Nghĩa tiếng Việt',
  'Chú thích',
] as const;

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_ROWS = 5_000;
const MAX_IMPORT_PAYLOAD_BYTES = 3_500_000;

export interface ParsedWorkbook {
  rows: VocabularyImportRow[];
  errors: ImportError[];
}

function cellText(cell: ExcelJS.Cell): { text: string; unsupported: boolean } {
  const value = cell.value;
  if (value == null) return { text: '', unsupported: false };
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return { text: String(value).trim(), unsupported: false };
  }
  if (value instanceof Date) return { text: '', unsupported: true };
  if ('formula' in value || 'sharedFormula' in value) return { text: '', unsupported: true };
  if ('richText' in value) {
    return { text: value.richText.map((part) => part.text).join('').trim(), unsupported: false };
  }
  if ('text' in value && typeof value.text === 'string') {
    return { text: value.text.trim(), unsupported: false };
  }
  return { text: '', unsupported: true };
}

export async function parseVocabularyWorkbook(arrayBuffer: ArrayBuffer): Promise<ParsedWorkbook> {
  const ExcelJSImport = (await import('exceljs')).default;
  const workbook = new ExcelJSImport.Workbook();
  try {
    await workbook.xlsx.load(arrayBuffer as unknown as Buffer);
  } catch {
    return {
      rows: [],
      errors: [
        { row: 1, column: 'File', code: 'INVALID_FILE', message: 'Không thể đọc file .xlsx này.' },
      ],
    };
  }

  if (workbook.worksheets.length !== 1 || workbook.worksheets[0]?.name !== DATA_SHEET_NAME) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          column: 'Sheet',
          code: 'INVALID_SHEET',
          message: 'File phải có đúng một sheet tên Data.',
        },
      ],
    };
  }

  const worksheet = workbook.worksheets[0];
  const headerRow = worksheet.getRow(1);
  const actualHeaders = EXPECTED_HEADERS.map((_, index) => cellText(headerRow.getCell(index + 1)).text);
  const hasExtraHeader = Array.from({
    length: Math.max(0, headerRow.cellCount - EXPECTED_HEADERS.length),
  }).some(
    (_, index) => cellText(headerRow.getCell(index + EXPECTED_HEADERS.length + 1)).text !== '',
  );
  if (hasExtraHeader || EXPECTED_HEADERS.some((header, index) => actualHeaders[index] !== header)) {
    return {
      rows: [],
      errors: [
        {
          row: 1,
          column: 'Header',
          code: 'INVALID_HEADER',
          message: `Header phải đúng thứ tự: ${EXPECTED_HEADERS.join(' | ')}.`,
        },
      ],
    };
  }

  if (Math.max(0, worksheet.rowCount - 1) > MAX_ROWS) {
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
  const errors: ImportError[] = [];

  for (let excelRow = 2; excelRow <= worksheet.rowCount; excelRow += 1) {
    const row = worksheet.getRow(excelRow);
    const topicCell = cellText(row.getCell(1));
    const englishCell = cellText(row.getCell(2));
    const vietnameseCell = cellText(row.getCell(3));
    const notesCell = cellText(row.getCell(4));
    let hasExtraCell = false;

    for (let column = EXPECTED_HEADERS.length + 1; column <= row.cellCount; column += 1) {
      const extraCell = cellText(row.getCell(column));
      if (extraCell.text || extraCell.unsupported) {
        hasExtraCell = true;
        errors.push({
          row: excelRow,
          column: `Cột ${column}`,
          code: 'EXTRA_COLUMN',
          message: 'Template chỉ cho phép đúng bốn cột dữ liệu.',
        });
      }
    }

    if (
      !topicCell.text &&
      !englishCell.text &&
      !vietnameseCell.text &&
      !notesCell.text &&
      !topicCell.unsupported &&
      !englishCell.unsupported &&
      !vietnameseCell.unsupported &&
      !notesCell.unsupported &&
      !hasExtraCell
    ) {
      continue;
    }

    [topicCell, englishCell, vietnameseCell, notesCell].forEach((cell, index) => {
      if (cell.unsupported) {
        errors.push({
          row: excelRow,
          column: EXPECTED_HEADERS[index],
          code: 'UNSUPPORTED_CELL',
          message: 'Chỉ chấp nhận nội dung văn bản, không chấp nhận công thức hoặc ngày tháng.',
        });
      }
    });

    if (!topicCell.text && !topicCell.unsupported) {
      errors.push({
        row: excelRow,
        column: EXPECTED_HEADERS[0],
        code: 'REQUIRED',
        message: 'Không được để trống.',
      });
    } else if (topicCell.text.length > 100) {
      errors.push({
        row: excelRow,
        column: EXPECTED_HEADERS[0],
        code: 'TOO_LONG',
        message: 'Không được vượt quá 100 ký tự.',
      });
    }

    if (!englishCell.text && !englishCell.unsupported) {
      errors.push({
        row: excelRow,
        column: EXPECTED_HEADERS[1],
        code: 'REQUIRED',
        message: 'Không được để trống.',
      });
    } else if (englishCell.text.length > 500) {
      errors.push({
        row: excelRow,
        column: EXPECTED_HEADERS[1],
        code: 'TOO_LONG',
        message: 'Không được vượt quá 500 ký tự.',
      });
    }

    if (!vietnameseCell.text && !vietnameseCell.unsupported) {
      errors.push({
        row: excelRow,
        column: EXPECTED_HEADERS[2],
        code: 'REQUIRED',
        message: 'Không được để trống.',
      });
    } else if (vietnameseCell.text.length > 1000) {
      errors.push({
        row: excelRow,
        column: EXPECTED_HEADERS[2],
        code: 'TOO_LONG',
        message: 'Không được vượt quá 1.000 ký tự.',
      });
    }

    if (notesCell.text.length > 2000) {
      errors.push({
        row: excelRow,
        column: EXPECTED_HEADERS[3],
        code: 'TOO_LONG',
        message: 'Không được vượt quá 2.000 ký tự.',
      });
    }

    rows.push({
      excelRow,
      topic: topicCell.text,
      english: englishCell.text,
      vietnamese: vietnameseCell.text,
      notes: notesCell.text || null,
    });
  }

  if (rows.length === 0 && errors.length === 0) {
    errors.push({
      row: 1,
      column: 'File',
      code: 'EMPTY_FILE',
      message: 'Sheet Data không có dữ liệu.',
    });
  }

  if (
    errors.length === 0 &&
    new TextEncoder().encode(JSON.stringify({ rows })).byteLength > MAX_IMPORT_PAYLOAD_BYTES
  ) {
    errors.push({
      row: 1,
      column: 'File',
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Dữ liệu sau khi đọc từ Excel không được vượt quá 3,5 MB mỗi lần import.',
    });
  }

  return { rows, errors };
}

export async function parseVocabularyFile(file: File): Promise<ParsedWorkbook> {
  if (!file.name.toLowerCase().endsWith('.xlsx')) {
    return {
      rows: [],
      errors: [{ row: 1, column: 'File', code: 'INVALID_TYPE', message: 'Chỉ chấp nhận file .xlsx.' }],
    };
  }
  if (file.size > MAX_FILE_SIZE) {
    return {
      rows: [],
      errors: [{ row: 1, column: 'File', code: 'FILE_TOO_LARGE', message: 'File không được vượt quá 5 MB.' }],
    };
  }
  return parseVocabularyWorkbook(await file.arrayBuffer());
}

export async function downloadVocabularyTemplate(): Promise<void> {
  const ExcelJSImport = (await import('exceljs')).default;
  const workbook = new ExcelJSImport.Workbook();
  const worksheet = workbook.addWorksheet(DATA_SHEET_NAME);
  worksheet.addRow([...EXPECTED_HEADERS]);
  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).alignment = { vertical: 'middle' };
  worksheet.columns = [{ width: 24 }, { width: 36 }, { width: 42 }, { width: 38 }];
  worksheet.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer as unknown as BlobPart], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'vocabulary-template.xlsx';
  anchor.click();
  URL.revokeObjectURL(url);
}
