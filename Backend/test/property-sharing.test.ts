import assert from 'node:assert/strict';
import test from 'node:test';
import { listingShareVersion } from '../src/property-sharing.js';

const savedAt = new Date('2026-12-01T00:00:00Z');
const updatedAt = new Date('2026-12-02T00:00:00Z');
const listing = { id: 'C-001', title: 'Commercial space', rent: 20000, city: 'Tagum City', imageUrl: '/api/public/images/same-cover-id' };

test('public share versions are stable and opaque', () => {
  assert.equal(listingShareVersion(listing, savedAt), listingShareVersion({ ...listing }, savedAt));
  assert.match(listingShareVersion(listing, savedAt), /^[a-f0-9]{24}$/);
});

test('replacing a cover with the same ID invalidates its preview', () => {
  assert.notEqual(listingShareVersion(listing, savedAt), listingShareVersion(listing, updatedAt));
});

test('public content and unit updates invalidate the preview', () => {
  for (const changed of [{ rent: 25000 }, { title: 'Updated space' }, { city: 'Davao City' }, { imageUrl: '/api/public/images/new-cover' }]) {
    assert.notEqual(listingShareVersion(listing, savedAt), listingShareVersion({ ...listing, ...changed }, savedAt));
  }
  assert.notEqual(listingShareVersion(listing, savedAt, savedAt), listingShareVersion(listing, savedAt, updatedAt));
});
