import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildBoard,
  enduranceFactor,
  isPreToken,
  momentumFactor,
  peerMultiples,
  reachFactor,
  type Protocol,
  type Snapshot,
} from '../lib/model.ts';

const snapshot = JSON.parse(
  readFileSync(new URL('../../../token-radar-01-kit/input/snapshot.json', import.meta.url), 'utf8'),
) as Snapshot;

const proto = (over: Partial<Protocol>): Protocol => ({
  slug: 'x', name: 'X', category: 'Dexs', chains: ['Ethereum'], tvl_usd: 10_000_000,
  change_7d: 0, mcap_usd: null, listed_at: '2025-01-01', gecko_id: null, symbol: null,
  ...over,
});

test('pre-token filter separates wrapped, staked, bridged and tokenised protocols', () => {
  assert.equal(isPreToken(proto({})), true);
  assert.equal(isPreToken(proto({ symbol: 'X', gecko_id: 'x' })), false);
  assert.equal(isPreToken(proto({ category: 'Liquid Staking' })), false);
  assert.equal(isPreToken(proto({ category: 'CEX' })), false);
  assert.equal(isPreToken(proto({ name: 'Wrapped Ether' })), false);
  assert.equal(isPreToken(proto({ name: 'Binance Staked ETH' })), false);
  assert.equal(isPreToken(proto({ name: 'Protocol V2' })), false);
});

test('factors stay inside their stated caps', () => {
  assert.equal(momentumFactor(null), 1);
  assert.equal(momentumFactor(500), 1.25);
  assert.equal(momentumFactor(-500), 0.75);
  assert.equal(enduranceFactor(null), 1);
  assert.ok(enduranceFactor(3650) < 1.3 && enduranceFactor(3650) > 1.29);
  assert.equal(reachFactor(1), 1);
  assert.equal(reachFactor(50), 1.16);
});

test('peer multiples come from tokenised protocols in the snapshot', () => {
  const peers = peerMultiples(snapshot.protocols);
  assert.ok(peers.overall > 0.1 && peers.overall < 0.5, `overall ${peers.overall}`);
  const dexs = peers.byCategory.get('Dexs');
  assert.ok(dexs && dexs.peers >= 5 && dexs.multiple > 0.1);
});

test('board covers the whole watchlist and ranks by implied value', () => {
  const board = buildBoard(snapshot, 160);
  assert.equal(board.rows.length, 160);
  assert.equal(board.stats.watchlist_covered, snapshot.watchlist.length);
  const slugs = new Set(board.rows.map((r) => r.slug));
  for (const slug of snapshot.watchlist) assert.ok(slugs.has(slug), `missing ${slug}`);
  assert.equal(slugs.size, board.rows.length);
  board.rows.forEach((row, i) => {
    assert.equal(row.rank, i + 1);
    assert.ok(Number.isInteger(row.implied_value_usd) && row.implied_value_usd > 0);
    if (i > 0) assert.ok(board.rows[i - 1].implied_value_usd >= row.implied_value_usd);
    assert.ok(row.farm_steps.length >= 3 && row.farm_steps.length <= 12);
    for (const step of row.farm_steps) {
      assert.ok(step.trim().length >= 20 && step.trim().length <= 600, step);
    }
  });
  assert.ok(new Set(board.rows.map((r) => r.implied_value_usd)).size > 100);
});

test('board is deterministic', () => {
  assert.deepEqual(buildBoard(snapshot, 160), buildBoard(snapshot, 160));
});
