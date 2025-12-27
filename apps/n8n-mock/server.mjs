import http from 'node:http';

const PORT = Number(process.env.PORT ?? 5679);

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function getInput(payload, ...keys) {
  for (const key of keys) {
    const value = payload?.inputs?.[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname;

  if (req.method === 'POST' && (path === '/webhook/run' || path === '/webhook/invoice')) {
    readBody(req)
      .then((body) => {
        let payload = {};
        try {
          payload = body ? JSON.parse(body) : {};
        } catch (error) {
          return sendJson(res, 400, { status: 'error', error: { message: error.message } });
        }

        const vendor = getInput(payload, 'vendor-name', 'vendor_name', 'vendorName') ?? 'ACME';
        const currency = getInput(payload, 'currency') ?? 'USD';

        const outputs = {
          'draft-bill-id': `D-${Math.floor(Math.random() * 10000)}`,
          'amount-total': 1250.0,
          confidence: 0.92,
          'line-items': [
            { description: 'Line 1', amount: 1000.0 },
            { description: 'VAT', amount: 250.0 },
          ],
          'vendor-name': vendor,
          currency,
        };

        return sendJson(res, 200, {
          status: 'ok',
          execution_id: `exec_${Date.now()}`,
          summary: `Processed invoice for ${vendor}`,
          outputs,
        });
      })
      .catch((err) => sendJson(res, 500, { status: 'error', error: { message: err.message } }));
    return;
  }

  if (req.method === 'POST' && path === '/webhook/summarize') {
    readBody(req)
      .then((body) => {
        let payload = {};
        try {
          payload = body ? JSON.parse(body) : {};
        } catch (error) {
          return sendJson(res, 400, { status: 'error', error: { message: error.message } });
        }

        const threadUrl =
          getInput(payload, 'thread-url', 'thread_url', 'threadUrl') ?? 'https://slack.com/...';
        const mode = getInput(payload, 'mode') ?? 'brief';

        const outputs = {
          summary: `(${mode}) Summary for ${threadUrl}`,
          'action-items': [
            { title: 'Follow up with owner', owner: 'someone', due: 'tomorrow' },
            { title: 'Publish notes', owner: 'someone', due: 'this_week' },
          ],
        };

        return sendJson(res, 200, {
          status: 'ok',
          execution_id: `exec_${Date.now()}`,
          summary: 'Summarized Slack thread',
          outputs,
        });
      })
      .catch((err) => sendJson(res, 500, { status: 'error', error: { message: err.message } }));
    return;
  }

  return sendJson(res, 404, { status: 'error', message: 'not_found' });
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`n8n mock listening on :${PORT}`);
});
