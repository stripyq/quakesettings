// The season list moved from /matches/ to /old/matches/ in the December 2026 hoqstats redesign.
// lib/hoqstats.cjs holds that address once (fetchSeasonPage). The lib is copied to a temp root so
// its disk cache starts empty, and global fetch is stubbed, so nothing goes over the network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO = path.resolve(__dirname, '../..');
const SEASONS = [{ id: 'y2026-s4', startTs: 1790812800000, endTs: 'Infinity' }];
const PAGES = {
  '/matches/': '<script>window.hoqConfig={};</script>',
  '/old/matches/': `<script>window.HOQ_MATCH_SEASONS=${JSON.stringify(SEASONS)};</script>`,
};

test('fetchSeasonPage reads the page with HOQ_MATCH_SEASONS, then serves it from the cache', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-season-'));
  const realFetch = global.fetch;
  t.after(() => {
    global.fetch = realFetch;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const lib = path.join(root, 'scripts/lib/hoqstats.cjs');
  fs.mkdirSync(path.dirname(lib), { recursive: true });
  fs.copyFileSync(path.join(REPO, 'scripts/lib/hoqstats.cjs'), lib);
  const H = require(lib);

  const requested = [];
  global.fetch = async url => {
    const { origin, pathname } = new URL(url);
    assert.equal(origin, H.BASE_URL);
    requested.push(pathname);
    return new Response(PAGES[pathname] ?? '', { status: pathname in PAGES ? 200 : 404 });
  };

  const opts = { maxAgeMs: 60 * 60 * 1000 };
  assert.deepEqual(H.extractAssignment(await H.fetchSeasonPage(opts), 'HOQ_MATCH_SEASONS'), SEASONS);
  await H.fetchSeasonPage(opts);
  assert.deepEqual(requested, ['/old/matches/']);
  await H.fetchSeasonPage({ ...opts, refresh: true });
  assert.deepEqual(requested, ['/old/matches/', '/old/matches/']);
});
