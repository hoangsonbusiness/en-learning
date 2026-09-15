import { useState, type FormEvent } from 'react';
import { KeyRound, LogIn, ShieldCheck } from 'lucide-react';
import type { AdminUser } from '../types';
import { ApiError, loginAdmin } from '../lib/api';
import { Button } from './Button';
import { Card } from './Card';

interface Props {
  onLogin: (user: AdminUser) => void;
}

export function AdminLoginTab({ onLogin }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    setIsSubmitting(true);
    try {
      onLogin(await loginAdmin(email, password));
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : 'Không thể đăng nhập lúc này.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto w-full">
      <Card>
        <div className="flex items-center gap-4 mb-6">
          <div className="w-14 h-14 rounded-2xl bg-yellow-300 border-[3px] border-slate-900 flex items-center justify-center shadow-[4px_4px_0_0_#0f172a]">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <div>
            <p className="font-black uppercase text-sm text-violet-700">Khu vực quản trị</p>
            <h2 className="font-black text-3xl text-slate-900">Đăng nhập Admin</h2>
          </div>
        </div>

        <p className="font-bold text-slate-700 mb-8">
          Guest vẫn sử dụng toàn bộ tính năng học. Chỉ admin cần đăng nhập để import dữ liệu Excel.
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <label className="block font-black text-slate-900">
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="username"
              required
              className="mt-2 w-full px-5 py-4 rounded-xl border-[3px] border-slate-900 bg-white outline-none focus:bg-cyan-50 shadow-[3px_3px_0_0_#0f172a]"
              placeholder="admin@example.com"
            />
          </label>

          <label className="block font-black text-slate-900">
            Mật khẩu
            <div className="relative mt-2">
              <KeyRound className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5" />
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
                className="w-full pl-12 pr-5 py-4 rounded-xl border-[3px] border-slate-900 bg-white outline-none focus:bg-cyan-50 shadow-[3px_3px_0_0_#0f172a]"
                placeholder="Nhập mật khẩu"
              />
            </div>
          </label>

          {message && (
            <div role="alert" className="p-4 rounded-xl bg-pink-300 border-[3px] border-slate-900 font-black">
              {message}
            </div>
          )}

          <Button type="submit" className="w-full text-base" disabled={isSubmitting}>
            <LogIn className="w-5 h-5" />
            {isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
