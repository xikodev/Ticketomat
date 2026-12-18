import type { RequestListener } from 'node:http';
import { health } from './routes/health.js';
import { createAuthHandler } from './routes/auth.js';
import { authServices } from './services/auth.service.js';
import { config } from './config.js';

const auth = createAuthHandler(authServices, config);

export const app: RequestListener = (request, response) => {
    const pathname = request.url?.split('?')[0];

    if (pathname?.startsWith('/auth/')) {
        void auth(request, response);
        return;
    }

    if (pathname === '/health') {
        if (request.method === 'GET') {
            health(request, response);
            return;
        }

        response.writeHead(405, {
            'Content-Type': 'application/json',
            Allow: 'GET',
        });
        response.end(JSON.stringify({ error: 'Method not allowed' }));
        return;
    }

    response.writeHead(404, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: 'Not found' }));
};
