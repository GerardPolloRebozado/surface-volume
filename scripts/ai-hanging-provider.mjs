// Stand-in Anthropic endpoint for the AI-NODE timeout demo: it answers the model
// list (so a connection can be created) and never answers a message request.
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 9555);

createServer((request, response) => {
  if (request.method === 'GET' && request.url?.startsWith('/v1/models')) {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ data: [], has_more: false, first_id: null, last_id: null }));
    return;
  }
  request.resume();
}).listen(port, '127.0.0.1', () => {
  console.log(`hanging provider on http://127.0.0.1:${port}`);
});
