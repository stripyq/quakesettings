// The Christmas version of a map (q3wcp9xmas) is the same map as the normal one (q3wcp9).
// Archive lines may carry either name, so every script that groups by map must merge them.
// The derive scripts run in a temp root on six fixture matches; no network, no real data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { normalizeMapKey } = require('../lib/hoqstats.cjs');
const { readSeason } = require('../derive-season-stats.cjs');

const REPO = path.resolve(__dirname, '../..');
const NO_NETWORK = path.join(__dirname, 'fixtures/no-network.cjs');
const A = '76561190000000001';
const B = '76561190000000002';

// Six matches, alternating the normal and the Christmas map; red (A) wins all of them.
function writeArchive(dir, gt) {
  const player = (sid, team) => ({ sid, nick: sid.slice(-1), team, frags: 10, deaths: 8, weapons: {}, medals: {} });
  const lines = Array.from({ length: 6 }, (_, i) => JSON.stringify({
    uuid: `${gt}-${i}`, ts: 1793000000 + i * 3600, gt, map: i % 2 ? 'q3wcp9xmas' : 'q3wcp9', duration_sec: 1200,
    scores: { red: 3, blue: 1 }, winner: 'red', players: [player(A, 'red'), player(B, 'blue')],
  }));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${gt}.jsonl`), lines.join('\n') + '\n');
}

function tempRoot(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qs-xmas-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('normalizeMapKey drops a trailing xmas and nothing else', () => {
  for (const raw of ['q3wcp9xmas', 'q3wcp9_xmas', 'q3wcp9-xmas', 'CTF_Q3WCP9 Xmas', 'q3wcp9']) {
    assert.equal(normalizeMapKey(raw), 'q3wcp9', raw);
  }
  assert.equal(normalizeMapKey('xmas'), 'xmas');
  assert.equal(normalizeMapKey('xmasfort'), 'xmasfort');
  assert.equal(normalizeMapKey(null), null);
});

test('the pages inline the same rule', () => {
  const rule = String.raw`.replace(/\s+/g, '').replace(/^(ctf|tdm)_/, '').replace(/(.)[-_]?xmas$/, '$1')`;
  for (const [page, n] of [['compare/index.astro', 2], ['players/[id].astro', 1]]) {
    const text = fs.readFileSync(path.join(REPO, 'src/pages', page), 'utf8');
    assert.equal(text.split(rule).length - 1, n, page);
  }
});

test('season stats count both versions as one map', async t => {
  const root = tempRoot(t);
  writeArchive(root, 'ctf');
  const aggs = new Map();
  await readSeason('ctf', 0, Infinity, aggs, root);
  assert.deepEqual([...aggs.get(A).maps.keys()], ['q3wcp9']);
  assert.equal(aggs.get(A).maps.get('q3wcp9').matches, 6);
});

test('derive scripts merge both versions into one map', t => {
  const root = tempRoot(t);
  for (const rel of ['lib/hoqstats.cjs', 'derive-archive.cjs', 'derive-tdm-all.cjs']) {
    fs.mkdirSync(path.dirname(path.join(root, 'scripts', rel)), { recursive: true });
    fs.copyFileSync(path.join(REPO, 'scripts', rel), path.join(root, 'scripts', rel));
  }
  for (const gt of ['ctf', 'tdm']) writeArchive(path.join(root, 'public/data/archive'), gt);
  const run = (script, ...args) => {
    const r = spawnSync(process.execPath, ['--require', NO_NETWORK, path.join(root, 'scripts', script), ...args],
      { cwd: root, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
  };
  const read = rel => JSON.parse(fs.readFileSync(path.join(root, 'public/data', rel), 'utf8'));

  run('derive-archive.cjs', '--gt=ctf', '--min-player-games=1', '--min-h2h-games=1');
  const [pair] = read('ctf/h2h-featured.json');
  assert.deepEqual(Object.keys(pair.maps), ['q3wcp9']);
  assert.equal(pair.maps.q3wcp9.opp, 6);

  run('derive-tdm-all.cjs');
  assert.deepEqual(read('tdm/maps.json').map(m => [m.map, m.games]), [['q3wcp9', 6]]);
});
