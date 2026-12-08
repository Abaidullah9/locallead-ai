// Local-only bridge so the n8n Docker container can reach LocalLead on Windows.
// It listens only on the WSL/Docker-facing host interface and forwards to 127.0.0.1:5000.
const http = require('node:http');
const os = require('node:os');

const TARGET_HOST = '127.0.0.1';
const TARGET_PORT = 5000;
const LISTEN_PORT = Number(process.env.N8N_BRIDGE_PORT || 5001);

function findWslAddress() {
  const interfaces = os.networkInterfaces();
  for (const [name, addresses] of Object.entries(interfaces)) {
    if (!/wsl/i.test(name)) continue;
    for (const address of addresses || []) {
      if (address.family === 'IPv4' && !address.internal) return address.address;
    }
  }
  return null;
}

const listenHost = process.env.N8N_BRIDGE_HOST || findWslAddress();
if (!listenHost) {
  console.error('Could not find the WSL host interface. Set N8N_BRIDGE_HOST to the address Docker can reach.');
  process.exit(1);
}

const server = http.createServer((request, response) => {
  const upstream = http.request(
    {
      host: TARGET_HOST,
      port: TARGET_PORT,
      method: request.method,
      path: request.url,
      headers: { ...request.headers, host: '127.0.0.1:' + TARGET_PORT },
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode || 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    }
  );
  upstream.on('error', (error) => {
    if (!response.headersSent) response.writeHead(502, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ success: false, error: 'LocalLead is not reachable: ' + error.message }));
  });
  request.pipe(upstream);
});

server.listen(LISTEN_PORT, listenHost, () => {
  console.log('n8n bridge ready at http://' + listenHost + ':' + LISTEN_PORT + ' -> http://' + TARGET_HOST + ':' + TARGET_PORT);
});

server.on('error', (error) => {
  console.error('n8n bridge failed: ' + error.message);
  process.exit(1);
});