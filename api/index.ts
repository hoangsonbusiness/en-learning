import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/app.js';

const app = createApp();

interface VercelRequest extends IncomingMessage {
  query: Record<string, string | string[] | undefined>;
}

export default function handler(request: VercelRequest, response: ServerResponse): void {
  const rawPath = request.query.__api_path;
  const path = (Array.isArray(rawPath) ? rawPath.join('/') : rawPath || '').replace(/^\/+/, '');
  const search = new URLSearchParams();

  for (const [key, value] of Object.entries(request.query)) {
    if (key === '__api_path' || value == null) continue;
    for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
  }

  request.url = `/api/${path}${search.size ? `?${search.toString()}` : ''}`;
  app(request, response);
}
