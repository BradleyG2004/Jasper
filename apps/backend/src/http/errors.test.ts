import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import express from 'express';
import { errorHandler } from './errors.js';

void describe('errorHandler', () => {
  void it('answers 400 INVALID_JSON to a body that is not JSON', async () => {
    const app = express();
    app.use(express.json());
    app.post('/echo', (_req, res) => {
      res.json({});
    });
    app.use(errorHandler);
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    try {
      const { port } = server.address() as { port: number };
      const res = await fetch(`http://127.0.0.1:${String(port)}/echo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"email":',
      });
      assert.equal(res.status, 400);
      assert.equal(((await res.json()) as { error: { code: string } }).error.code, 'INVALID_JSON');
    } finally {
      server.close();
    }
  });
});
