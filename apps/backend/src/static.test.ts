import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import type { Pool } from 'mysql2/promise';
import { openTestDb, skipWithoutDb } from './testing/db.js';
import { startTestApp, type TestApp } from './testing/http.js';

void describe('built front end served by the API (production)', { skip: skipWithoutDb }, () => {
  let pool: Pool;
  let app: TestApp;

  before(async () => {
    const dir = await mkdtemp(join(tmpdir(), 'eenv-static-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'index.html'), '<div id="root"></div>');
    await writeFile(join(dir, 'assets', 'app.js'), 'console.log(1)');
    pool = await openTestDb();
    app = await startTestApp(pool, dir);
  });
  after(async () => {
    await app.close();
    await pool.end();
  });

  void it('serves the files, and the page for client-side routes', async () => {
    const asset = await fetch(`${app.url}/assets/app.js`);
    assert.equal(await asset.text(), 'console.log(1)');
    const page = await fetch(`${app.url}/reservations/mine`);
    assert.equal(page.status, 200);
    assert.equal(await page.text(), '<div id="root"></div>');
  });

  void it('never answers an API route with the page', async () => {
    const res = await fetch(`${app.url}/api/nope`);
    assert.equal(res.status, 401); // anonymous: refused before routing
    assert.match(res.headers.get('content-type') ?? '', /json/);
  });
});
