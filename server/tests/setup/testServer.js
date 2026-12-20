const http = require('http');

// A tiny local website for the checker tests (ARCHITECTURE.md 8), so up, down
// and timeout cases never depend on the internet. It listens on 127.0.0.1 on a
// random free port, which is why those tests switch URL safety off.
//
// Routes:
//   /ok        200
//   /error     500
//   /slow      200 after ?ms= milliseconds (default 1500)
//   /redirect  302 to /ok
//   /flaky     whatever setFlaky() last set (500 to start with), to fake an
//              outage and a recovery
const DEFAULT_SLOW_MS = 1500;

async function startTestServer() {
  let flakyStatus = 500;
  // Paths of every request received, so tests can see what the checker called.
  const requests = [];
  const timers = new Set();

  function send(res, status, headers = {}) {
    res.writeHead(status, { 'Content-Type': 'text/plain', ...headers });
    res.end(String(status));
  }

  const server = http.createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://127.0.0.1');
    requests.push(pathname);

    if (pathname === '/ok') return send(res, 200);
    if (pathname === '/error') return send(res, 500);
    if (pathname === '/redirect') return send(res, 302, { Location: '/ok' });
    if (pathname === '/flaky') return send(res, flakyStatus);
    if (pathname === '/slow') {
      const delayMs = Number(searchParams.get('ms')) || DEFAULT_SLOW_MS;
      const timer = setTimeout(() => {
        timers.delete(timer);
        // The checker may have given up already; writing then is harmless.
        if (!res.destroyed) send(res, 200);
      }, delayMs);
      timers.add(timer);
      return undefined;
    }
    return send(res, 404);
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  return {
    port,
    requests,
    url: (path) => `http://127.0.0.1:${port}${path}`,
    setFlaky(status) {
      flakyStatus = status;
    },
    async close() {
      for (const timer of timers) clearTimeout(timer);
      // fetch keeps connections alive; without this, close() would wait for them.
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

// A port nothing listens on, for the "connection refused" case: take a free
// port from the OS, then release it straight away.
async function getClosedPort() {
  const server = http.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  return port;
}

module.exports = { startTestServer, getClosedPort };
