import http from 'node:http';

const PORT = Number(process.env.PORT ?? 5679);

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/webhook/run') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      let payload = {};
      try {
        payload = body ? JSON.parse(body) : {};
      } catch (error) {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: 'error', error: { message: error.message } }));
        return;
      }

      const vendor =
        payload.inputs?.vendor_name ??
        payload.inputs?.['vendor-name'] ??
        'ACME';
      const currency = payload.inputs?.currency ?? 'USD';
      const outputs = {
        draft_bill_id: `D-${Math.floor(Math.random() * 10000)}`,
        amount_total: 1250.0,
        confidence: 0.92,
        line_items: [
          { description: 'Line 1', amount: 1000.0 },
          { description: 'VAT', amount: 250.0 },
        ],
        vendor_name: vendor,
        currency,
      };

      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          status: 'ok',
          execution_id: `exec_${Date.now()}`,
          summary: `Processed invoice for ${vendor}`,
          outputs,
        }),
      );
    });
    return;
  }

  res.writeHead(404, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ status: 'error', message: 'not_found' }));
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`n8n mock listening on :${PORT}`);
});
