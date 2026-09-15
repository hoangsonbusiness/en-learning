import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  LogOut,
  UploadCloud,
} from 'lucide-react';
import { ApiError, importVocabulary } from '../lib/api';
import {
  downloadVocabularyTemplate,
  EXPECTED_HEADERS,
  parseVocabularyFile,
  type ParsedWorkbook,
} from '../lib/excel';
import type { ImportError } from '../types';
import { Button } from './Button';
import { Card } from './Card';

interface Props {
  adminEmail: string;
  onImported: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function DataManagementTab({ adminEmail, onImported, onLogout }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedWorkbook | null>(null);
  const [serverErrors, setServerErrors] = useState<ImportError[]>([]);
  const [message, setMessage] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const errors = serverErrors.length > 0 ? serverErrors : parsed?.errors || [];

  const handleFile = async (file?: File) => {
    setMessage('');
    setServerErrors([]);
    setParsed(null);
    setFileName(file?.name || '');
    if (!file) return;

    setIsParsing(true);
    try {
      setParsed(await parseVocabularyFile(file));
    } finally {
      setIsParsing(false);
    }
  };

  const handleImport = async () => {
    if (!parsed || parsed.errors.length > 0 || parsed.rows.length === 0) return;
    setIsImporting(true);
    setMessage('');
    setServerErrors([]);
    try {
      const result = await importVocabulary(parsed.rows);
      await onImported();
      setMessage(`Đã thêm thành công ${result.inserted.toLocaleString('vi-VN')} dòng vào database.`);
      setParsed(null);
      setFileName('');
      if (inputRef.current) inputRef.current.value = '';
    } catch (error) {
      if (error instanceof ApiError) {
        setServerErrors(error.payload.errors || []);
        setMessage(error.payload.errors?.length ? '' : error.message);
      } else {
        setMessage('Không thể import dữ liệu lúc này.');
      }
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto w-full space-y-6">
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-8">
          <div>
            <p className="font-black uppercase text-sm text-violet-700">Admin · {adminEmail}</p>
            <h2 className="font-black text-3xl text-slate-900 uppercase">Import từ vựng</h2>
            <p className="mt-2 font-bold text-slate-700">
              File chỉ được đọc tạm để extract dữ liệu, không được lưu trên máy chủ.
            </p>
          </div>
          <Button variant="ghost" onClick={onLogout} className="shrink-0">
            <LogOut className="w-5 h-5" /> Đăng xuất
          </Button>
        </div>

        <div className="grid md:grid-cols-[1fr_auto] gap-4 mb-6">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="min-h-48 rounded-2xl border-4 border-dashed border-slate-900 bg-cyan-100 hover:bg-cyan-200 transition-colors p-6 flex flex-col items-center justify-center text-center"
          >
            <UploadCloud className="w-12 h-12 mb-3" />
            <span className="font-black text-xl">{fileName || 'Chọn file Excel .xlsx'}</span>
            <span className="font-bold text-slate-600 mt-2">
              Một sheet Data · tối đa 5 MB / 5.000 dòng · payload 3,5 MB
            </span>
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="sr-only"
            onChange={(event) => handleFile(event.target.files?.[0])}
          />

          <Button variant="secondary" onClick={downloadVocabularyTemplate} className="md:self-stretch">
            <Download className="w-5 h-5" /> Tải template
          </Button>
        </div>

        <div className="rounded-xl border-[3px] border-slate-900 bg-yellow-100 p-4 font-bold">
          Sheet <strong>Data</strong>, dòng đầu tiên phải đúng thứ tự:{' '}
          <span className="block mt-2 font-mono text-sm">{EXPECTED_HEADERS.join(' | ')}</span>
        </div>

        {isParsing && (
          <div className="mt-6 p-4 rounded-xl bg-cyan-200 border-[3px] border-slate-900 font-black">
            Đang đọc và kiểm tra file...
          </div>
        )}

        {errors.length > 0 && (
          <div role="alert" className="mt-6 rounded-2xl border-[3px] border-slate-900 bg-pink-200 p-5">
            <h3 className="font-black text-xl flex items-center gap-2 mb-4">
              <AlertTriangle className="w-6 h-6" /> Có {errors.length} lỗi — chưa có dữ liệu nào được thêm
            </h3>
            <ul className="space-y-2 font-bold">
              {errors.slice(0, 50).map((error, index) => (
                <li key={`${error.row}-${error.column}-${index}`} className="bg-white rounded-lg border-2 border-slate-900 p-3">
                  Dòng {error.row}, cột “{error.column}”: {error.message}
                </li>
              ))}
            </ul>
            {errors.length > 50 && <p className="mt-3 font-bold">Còn {errors.length - 50} lỗi khác.</p>}
          </div>
        )}

        {parsed && parsed.rows.length > 0 && parsed.errors.length === 0 && (
          <div className="mt-6">
            <div className="flex items-center gap-2 p-4 bg-lime-200 border-[3px] border-slate-900 rounded-xl font-black mb-4">
              <CheckCircle2 className="w-6 h-6" />
              {parsed.rows.length.toLocaleString('vi-VN')} dòng hợp lệ, sẵn sàng import.
            </div>

            <div className="overflow-x-auto border-[3px] border-slate-900 rounded-xl mb-5">
              <table className="w-full text-left bg-white">
                <thead className="bg-slate-900 text-white">
                  <tr>
                    <th className="p-3">Dòng</th>
                    <th className="p-3">Chủ đề</th>
                    <th className="p-3">Tiếng Anh</th>
                    <th className="p-3">Nghĩa tiếng Việt</th>
                    <th className="p-3">Chú thích</th>
                  </tr>
                </thead>
                <tbody>
                  {parsed.rows.slice(0, 8).map((row) => (
                    <tr key={row.excelRow} className="border-t-2 border-slate-200 font-semibold">
                      <td className="p-3">{row.excelRow}</td>
                      <td className="p-3">{row.topic}</td>
                      <td className="p-3">{row.english}</td>
                      <td className="p-3">{row.vietnamese}</td>
                      <td className="p-3">{row.notes || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Button variant="success" onClick={handleImport} disabled={isImporting} className="w-full text-base">
              <FileSpreadsheet className="w-5 h-5" />
              {isImporting ? 'Đang import...' : `Import ${parsed.rows.length.toLocaleString('vi-VN')} dòng`}
            </Button>
            <p className="mt-3 text-center font-bold text-slate-600">
              Nếu server phát hiện một dòng lỗi, toàn bộ lần import sẽ bị hủy.
            </p>
          </div>
        )}

        {message && (
          <div className="mt-6 p-4 rounded-xl bg-lime-300 border-[3px] border-slate-900 font-black">
            {message}
          </div>
        )}
      </Card>
    </div>
  );
}
