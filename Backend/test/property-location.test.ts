import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';
import { coordinatesFromMapUrl, googleMapsUrl, locationForSave, locationShape, resolveGoogleMapPin, validateLocationPair } from '../src/property-location.js';

test('only supported Google Maps HTTPS links are accepted', () => {
  for (const value of ['https://www.google.com/maps/search/?api=1&query=7.1,125.6', 'https://maps.app.goo.gl/Abcd123', 'https://goo.gl/maps/Abcd123']) assert.ok(googleMapsUrl(value));
  for (const value of ['javascript:alert(1)', 'http://www.google.com/maps', 'https://google.com.evil.test/maps', 'https://user:pass@www.google.com/maps', 'https://www.google.com:8443/maps', 'https://www.google.com/url?q=http://127.0.0.1', 'https://127.0.0.1/maps', 'https://goo.gl/not-maps']) assert.equal(googleMapsUrl(value), null);
});

test('exact pins are extracted without confusing a viewport with a property pin', () => {
  assert.deepEqual(coordinatesFromMapUrl('https://www.google.com/maps/search/?api=1&query=7.1%2C125.6'), { latitude: 7.1, longitude: 125.6 });
  assert.deepEqual(coordinatesFromMapUrl('https://www.google.com/maps/place/Space/@7,125,15z/data=!3d7.12!4d125.61'), { latitude: 7.12, longitude: 125.61 });
  assert.equal(coordinatesFromMapUrl('https://www.google.com/maps/@7,125,15z'), null);
  assert.equal(coordinatesFromMapUrl('https://www.google.com/maps/?q=95,190'), null);
});

test('coordinates must be a complete finite pair; old clients do not erase saved locations', () => {
  const schema = z.object(locationShape).superRefine(validateLocationPair);
  assert.equal(schema.safeParse({ latitude: 7, longitude: null }).success, false);
  assert.equal(schema.safeParse({ latitude: 91, longitude: 125 }).success, false);
  assert.equal(schema.safeParse({ latitude: Number.NaN, longitude: 125 }).success, false);
  assert.equal(schema.safeParse({ latitude: 0, longitude: 0 }).success, true);
  assert.deepEqual(locationForSave({}), {});
  assert.deepEqual(locationForSave({ mapUrl: null, latitude: null, longitude: null }), { mapUrl: null, latitude: null, longitude: null });
  assert.deepEqual(locationForSave({ mapUrl: 'https://www.google.com/maps/?q=7.1,125.6' }), { mapUrl: 'https://www.google.com/maps/?q=7.1,125.6', latitude: 7.1, longitude: 125.6 });
});

test('short links follow only bounded, validated Google Maps redirects', async () => {
  let count = 0;
  const pin = await resolveGoogleMapPin('https://maps.app.goo.gl/Abcd123', async () => {
    count++;
    return new Response(null, { status: 302, headers: { location: 'https://www.google.com/maps/place/Space/data=!3d7.12!4d125.61' } });
  });
  assert.equal(count, 1);
  assert.equal(pin.latitude, 7.12);
  await assert.rejects(resolveGoogleMapPin('https://maps.app.goo.gl/Abcd123', async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/private' } })), /supported Google Maps/);
  count = 0;
  await assert.rejects(resolveGoogleMapPin('https://maps.app.goo.gl/Abcd123', async () => { count++; return new Response(null, { status: 302, headers: { location: 'https://maps.app.goo.gl/Loop' } }); }), /readable property pin/);
  assert.equal(count, 5);
});
