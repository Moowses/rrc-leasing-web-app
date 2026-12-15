import assert from 'node:assert/strict';
import test from 'node:test';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const config = loadConfig({
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://platform:password@localhost:5432/platform',
  RRC_PLATFORM_ORIGINS: 'http://127.0.0.1:4173',
  RRC_AUTH_PROVIDER: 'unconfigured',
});

test('uses forwarded client IP only from a loopback proxy', async t => {
  const app = buildApp(config);
  t.after(() => app.close());
  let address = '';
  app.addHook('onRequest', (request, _reply, done) => { address = request.ip; done(); });
  await app.inject({ method: 'GET', url: '/healthz', remoteAddress: '127.0.0.1', headers: { 'x-forwarded-for': '198.51.100.10' } });
  assert.equal(address, '198.51.100.10');
  await app.inject({ method: 'GET', url: '/healthz', remoteAddress: '192.0.2.99', headers: { 'x-forwarded-for': '198.51.100.10' } });
  assert.equal(address, '192.0.2.99');
});

test('health and readiness endpoints expose no sensitive configuration', async t => {
  const app = buildApp(config);
  t.after(() => app.close());

  const health = await app.inject({ method: 'GET', url: '/healthz' });
  assert.equal(health.statusCode, 200);
  assert.deepEqual(health.json(), { ok: true });

  const readiness = await app.inject({ method: 'GET', url: '/readyz' });
  assert.equal(readiness.statusCode, 200);
  assert.deepEqual(readiness.json(), { ok: true, authProvider: false });
});

test('map-pin resolution requires an authenticated staff session', async t => {
  const app = buildApp(config);
  t.after(() => app.close());
  const response = await app.inject({ method: 'POST', url: '/api/admin/property-location/resolve', payload: { mapUrl: 'https://www.google.com/maps/?q=7.1,125.6' } });
  assert.equal(response.statusCode, 401);
});

test('admin and client portal previews are separate and do not expose data APIs', async t => {
  const app = buildApp(config);
  t.after(() => app.close());

  const admin = await app.inject({ method: 'GET', url: '/admin' });
  assert.equal(admin.statusCode, 200);
  assert.match(admin.headers['content-type'] ?? '', /text\/html/);
  assert.match(admin.body, /STAFF WORKSPACE/);
  assert.match(admin.body, /This is a safe initial deployment/);
  assert.match(admin.body, /Content and availability/);
  assert.match(admin.body, /Viewing and lease applications/);

  const client = await app.inject({ method: 'GET', url: '/client' });
  assert.equal(client.statusCode, 200);
  assert.match(client.headers['content-type'] ?? '', /text\/html/);
  assert.match(client.body, /Client portal/);
  assert.match(client.body, /Approved renters will use this secure portal/);
  assert.doesNotMatch(client.body, /Secure renter sign-in is not configured yet/);

  const stylesheet = await app.inject({ method: 'GET', url: '/portal/portal.css' });
  assert.equal(stylesheet.statusCode, 200);
  assert.match(stylesheet.headers['content-type'] ?? '', /text\/css/);

  const unknownAsset = await app.inject({ method: 'GET', url: '/portal/unknown.txt' });
  assert.equal(unknownAsset.statusCode, 404);
});
