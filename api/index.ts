import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/app.js';
import { initializeSchema } from '../server/db.js';

const app = createApp();
// Cold starts migrate first so a new deploy can never serve routes whose tables are missing.
const schemaReady = initializeSchema();

interface VercelRequest extends IncomingMessage {
  query: Record<string, string | string[] | undefined>;
}

export default function handler(request: VercelRequest, response: ServerResponse): void {
  schemaReady
    .then(() => {
      const rawPath = request.query.__api_path;
      const path = (Array.isArray(rawPath) ? rawPath.join('/') : rawPath || '').replace(/^\/+/, '');
      const search = new URLSearchParams();

      for (const [key, value] of Object.entries(request.query)) {
        if (key === '__api_path' || value == null) continue;
        for (const item of Array.isArray(value) ? value : [value]) search.append(key, item);
      }

      request.url = `/api/${path}${search.size ? `?${search.toString()}` : ''}`;
      app(request, response);
    })
    .catch((error: unknown) => {
      console.error('Schema initialization failed.', error);
      response.statusCode = 500;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.end(JSON.stringify({ message: 'Máy chủ chưa sẵn sàng. Vui lòng thử lại.' }));
    });
}
