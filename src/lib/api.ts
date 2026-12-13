import type {
  AdminUser,
  ImportError,
  ListeningEpisodeDetail,
  ListeningEpisodeSummary,
  Topic,
  VocabItem,
  VocabularyImportRow,
} from '../types';

interface ErrorPayload {
  message?: string;
  errors?: ImportError[];
  inserted?: number;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public payload: ErrorPayload,
  ) {
    super(payload.message || 'Không thể kết nối tới máy chủ.');
  }
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  if (response.status === 204) return undefined as T;
  const payload = (await response.json().catch(() => ({}))) as T & ErrorPayload;
  if (!response.ok) throw new ApiError(response.status, payload);
  return payload;
}

export async function fetchTopics(): Promise<Topic[]> {
  const response = await request<{ items: Topic[] }>('/api/topics');
  return Array.isArray(response?.items) ? response.items : [];
}

export async function fetchVocabulary(topicId: number, signal?: AbortSignal): Promise<VocabItem[]> {
  const items: VocabItem[] = [];
  let after: string | null = null;
  do {
    const query = new URLSearchParams({ limit: '250', topicId: String(topicId) });
    if (after) query.set('after', after);
    const response: { items: VocabItem[]; nextCursor: string | null } = await request(
      `/api/vocabulary?${query}`,
      { signal },
    );
    items.push(...response.items);
    after = response.nextCursor;
  } while (after);
  return items;
}

export async function fetchCurrentAdmin(): Promise<AdminUser | null> {
  const response = await request<{ user: AdminUser | null }>('/api/auth/me');
  return response.user;
}

export async function loginAdmin(email: string, password: string): Promise<AdminUser> {
  const response = await request<{ user: AdminUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return response.user;
}

export async function logoutAdmin(): Promise<void> {
  await request<void>('/api/auth/logout', { method: 'POST' });
}

export async function importVocabulary(
  rows: VocabularyImportRow[],
): Promise<{ inserted: number }> {
  return request<{ inserted: number }>('/api/admin/vocabulary/import', {
    method: 'POST',
    body: JSON.stringify({ rows }),
  });
}

export async function fetchListeningEpisodes(topicId?: number | null): Promise<ListeningEpisodeSummary[]> {
  const query = topicId ? `?topicId=${topicId}` : '';
  const response = await request<{ items: ListeningEpisodeSummary[] }>(`/api/listening${query}`);
  return response.items;
}

export async function fetchListeningEpisode(id: number): Promise<ListeningEpisodeDetail> {
  return request<ListeningEpisodeDetail>(`/api/listening/${id}`);
}
