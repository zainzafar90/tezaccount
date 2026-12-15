import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reviewDatabaseUrls } from './review-database-urls.mjs';

const ID = '3645379bff984cf899ba10f53de208aa';

test('select only per-organization review and demo databases', () => {
  const urls = reviewDatabaseUrls('postgresql://admin:pw@db.internal:5432/railway', [
    'railway', `review_${ID}`, `demo_${ID}`, 'review_short', `REVIEW_${ID}`, `review_${ID}; DROP`, '', 'postgres',
  ]);

  assert.deepEqual(urls.map((url) => new URL(url).pathname), [`/review_${ID}`, `/demo_${ID}`]);
});

test('keep credentials and existing parameters while allowing one writable admin session', () => {
  const [url] = reviewDatabaseUrls('postgresql://admin:p%40ss@db.internal:5432/railway?sslmode=require', [` review_${ID} `]);
  const parsed = new URL(url);

  assert.equal(parsed.username, 'admin');
  assert.equal(parsed.password, 'p%40ss');
  assert.equal(parsed.searchParams.get('sslmode'), 'require');
  assert.equal(parsed.searchParams.get('options'), '-c default_transaction_read_only=off');
  assert.match(url, /options=-c%20default_transaction_read_only%3Doff/);
});

test('return nothing when no review databases exist', () => {
  assert.deepEqual(reviewDatabaseUrls('postgresql://admin@db.internal/railway', ['railway', 'postgres']), []);
});
