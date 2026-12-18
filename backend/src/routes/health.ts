import type { RequestListener } from 'node:http';

export const health: RequestListener = (_request, response) => {
    response.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
    });
    response.end(JSON.stringify({ status: 'ok' }));
};
