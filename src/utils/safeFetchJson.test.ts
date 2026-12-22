import test from 'node:test';
import assert from 'node:assert/strict';
import { parseApiJson } from './safeFetchJson.ts';

test('parseApiJson converts gateway HTML error pages into readable Turkish errors', async () => {
  const htmlRes = new Response(
    '<html> <head><title>504 Gateway Timeout</title></head><body><h1>504</h1></body></html>',
    { status: 504, headers: { 'Content-Type': 'text/html' } }
  );

  await assert.rejects(
    () => parseApiJson(htmlRes, 'Tarama başarısız'),
    /zaman aşımına uğradı \(504\)/i
  );
});

test('parseApiJson returns parsed payload on valid JSON 200', async () => {
  const okRes = new Response(JSON.stringify({ ok: true, count: 3 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

  const data = await parseApiJson<{ ok: boolean; count: number }>(okRes);
  assert.equal(data.ok, true);
  assert.equal(data.count, 3);
});
