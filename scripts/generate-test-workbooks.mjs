import ExcelJS from 'exceljs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const expectedHeaders = [
  'Chủ đề',
  'Từ/Cụm từ tiếng Anh',
  'Nghĩa tiếng Việt',
  'Chú thích',
];
const fixturesDirectory = path.resolve(process.cwd(), 'tests', 'fixtures');
await mkdir(fixturesDirectory, { recursive: true });

async function writeWorkbook(fileName, rows) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Data');
  sheet.addRow(expectedHeaders);
  rows.forEach((row) => sheet.addRow(row));
  await workbook.xlsx.writeFile(path.join(fixturesDirectory, fileName));
}

await writeWorkbook('valid-browser-import.xlsx', [
  ['Environment', '__browser_e2e_one', 'kiểm thử trình duyệt một', 'ghi chú kiểm thử'],
  ['Environment', '__browser_e2e_two', 'kiểm thử trình duyệt hai', ''],
]);

await writeWorkbook('invalid-row-4.xlsx', [
  ['__browser_e2e_rollback_topic', '__browser_e2e_rollback_before', 'hợp lệ', ''],
  [],
  ['', '__browser_e2e_rollback_invalid', 'hợp lệ', ''],
  ['__browser_e2e_rollback_topic', '__browser_e2e_rollback_after', 'hợp lệ', ''],
]);

console.log(`Generated browser fixtures in ${fixturesDirectory}`);
