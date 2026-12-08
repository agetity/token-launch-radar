'use strict';
// Token Radar dashboard: expands the compact rows main.ts generated into
// data.js, renders the ranked board, filters, sorting and a detail view
// whose farm steps come from the same category playbooks as board.json.

const DATA = window.RADAR;
const FIELDS = ['rank', 'slug', 'name', 'category', 'chains', 'tvl', 'change', 'age', 'watch',
  'value', 'multiple', 'peers', 'momentum', 'endurance', 'reach', 'score', 'tier'];
const ROWS = DATA.rows.map((cells) => {
  const row = {};
  FIELDS.forEach((field, i) => { row[field] = cells[i]; });
  row.chains = row.chains ? row.chains.split(',') : [];
  return row;
});
const STATS = DATA.stats;
const state = { q: '', cat: '', chain: '', tier: '', watch: false, sort: 'rank', showAll: false, selected: null };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B`
  : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1e3)}K`);
const pct = (v) => (v === null ? '—' : `${v > 0 ? '+' : ''}${v.toFixed(1)}%`);

function sizing(tvl) {
  if (tvl >= 250e6) return ['$100-$250', '$1,000-$5,000'];
  if (tvl >= 50e6) return ['$50-$150', '$500-$2,500'];
  if (tvl >= 15e6) return ['$25-$100', '$250-$1,000'];
  return ['$10-$50', '$100-$500'];
}

const PLAYBOOKS = {
  Dexs: ['Swap a test amount first ({t}, one trade) to learn fees and slippage before committing real size.',
    'Provide liquidity to a major pair with {c} for 4-8 weeks; prefer stable or blue-chip pairs to limit impermanent loss.',
    'Trade on 3-5 different days per month with varied sizes, keeping total fees under 1% of capital.',
    'Use limit orders and other native features at least once each so the wallet shows broad, real usage.'],
  Lending: ['Supply a blue-chip asset with {t} first and confirm withdrawals work before scaling up.',
    'Grow the supply to {c} and hold for 6-12 weeks; interest earned offsets part of the farming cost.',
    'Borrow under 25% of collateral for 1-2 weeks, then repay in full to show both sides of the market.',
    'Keep the health factor above 1.8 and set a price alert; a liquidation costs more than any airdrop.'],
  Derivatives: ['Open a tiny test trade ({t} margin, low leverage) to learn funding, fees and liquidation mechanics.',
    'Trade {c} of notional volume over 4-8 weeks; many small real trades beat one wash-traded spike.',
    'Hold one hedged position overnight at least twice, and try limit and stop orders.',
    'Cap fees plus funding at 2% of capital per month and stop if losses exceed that budget.'],
  Yield: ['Deposit {t} into the flagship vault first and wait one withdrawal cycle to verify the exit works.',
    'Scale to {c} across one or two vaults and stay deposited for 8-12 weeks; duration is what points reward.',
    'Read what the vault holds and who curates it; exit if the strategy drifts into assets you would not hold.',
    'Re-deposit yield monthly and record each deposit date so you can prove holding time later.'],
  RWA: ['Check eligibility first: many RWA products require KYC or exclude some countries.',
    'Start with {t} in the most liquid product and confirm redemption terms, lockups and fees before scaling.',
    'Hold {c} for 8-12 weeks and reinvest distributions; steady holding is the measurable signal.',
    'Keep tax and identity documents ready; a future token claim may ask for them again.'],
  CDP: ['Mint a small amount of the stablecoin with {t} of collateral and check the peg and liquidation ratio.',
    'Scale to {c}, keep collateralisation above 200%, and hold for 6-12 weeks.',
    'Put part of the minted stablecoin into the protocol\'s own savings or liquidity pool.',
    'Repay and close cleanly at the end of the window; an open risky position is not worth an uncertain reward.'],
  'Basis Trading': ['Run the delta-neutral trade with {t} first and measure real funding over one full week.',
    'Scale to {c} only if funding stays positive after fees; hold 4-8 weeks and rebalance drift.',
    'Track funding, borrow cost and fees weekly; exit if net yield is negative for two weeks.',
    'Set alerts on both legs; never leave the hedge unmonitored over volatile weekends.'],
  'Prediction Market': ['Place a few {t} bets on liquid markets to learn resolution rules and fees.',
    'Trade {c} of volume over 6-10 weeks across different topics, not one market.',
    'Provide liquidity on one popular question for at least two weeks if the interface allows it.',
    'Keep a record of forecasts and outcomes; a verifiable track record may matter more than volume.'],
  Chain: ['Bridge {t} in through the official bridge and make a first transaction to activate the wallet.',
    'Use 3-5 native applications with {c} total over 6-10 weeks, on different days.',
    'Hold a small gas balance and transact monthly so activity looks sustained, not one-off.',
    'Avoid bridging in and out the same day; round-tripping is what sybil filters catch.'],
  Restaking: ['Stake {t} first and confirm the withdrawal queue, unbonding period and slashing terms.',
    'Scale to {c} and stay staked 8-12 weeks; these systems measure time-weighted balances.',
    'Delegate to an operator with a public track record and check performance monthly.',
    'Keep liquid reserves outside the position; unbonding can lock capital for weeks.'],
};
PLAYBOOKS['Liquidity Manager'] = PLAYBOOKS.Dexs;
PLAYBOOKS['Uncollateralized Lending'] = PLAYBOOKS.Lending;
PLAYBOOKS['CDP Manager'] = PLAYBOOKS.Lending;
PLAYBOOKS['Interest Rate Derivatives'] = PLAYBOOKS.Derivatives;
PLAYBOOKS.Options = PLAYBOOKS.Derivatives;
PLAYBOOKS['Yield Aggregator'] = PLAYBOOKS.Yield;
PLAYBOOKS['Risk Curators'] = PLAYBOOKS.Yield;
PLAYBOOKS['Onchain Capital Allocator'] = PLAYBOOKS.Yield;
PLAYBOOKS['Leveraged Farming'] = PLAYBOOKS.Yield;
PLAYBOOKS.Farm = PLAYBOOKS.Yield;
PLAYBOOKS['Dual-Token Stablecoin'] = PLAYBOOKS.CDP;
PLAYBOOKS['Collateral Markets'] = PLAYBOOKS.Restaking;
PLAYBOOKS['Staking Pool'] = PLAYBOOKS.Restaking;
const GENERIC = ['Start with a {t} test transaction to learn the interface, fees and withdrawal path.',
  'Use the core product with {c} for 6-10 weeks, spread over several days each month.',
  'Try every major feature at least once so usage is broad and genuine.',
  'Review monthly and exit if TVL falls more than 40% from the snapshot level.'];

function farmSteps(row) {
  const [test, core] = sizing(row.tvl);
  const steps = (PLAYBOOKS[row.category] || GENERIC)
    .map((s) => s.replace('{t}', test).replace('{c}', core));
  const head = row.watch
    ? `Verify ${row.name} only through its official site and docs (DefiLlama slug: ${row.slug}); it records no token and sits on the $50M+ watchlist, so impersonator sites are the main risk. Budget 15 minutes for checks.`
    : `Verify ${row.name} only through its official site and docs (DefiLlama slug: ${row.slug}); it records no token yet and is below the watchlist floor, so treat it as an early, higher-risk position. Budget 15 minutes for checks.`;
  const tail = `Use one wallet on ${row.chains[0] || 'its main chain'} and keep a dated log of deposits, trades and fees; check official channels weekly for a points program or token announcement, and never pay anyone for an allocation.`;
  return [head, ...steps, tail];
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  const rows = ROWS.filter((r) =>
    (!q || `${r.name} ${r.slug} ${r.category} ${r.chains.join(' ')}`.toLowerCase().includes(q)) &&
    (!state.cat || r.category === state.cat) &&
    (!state.chain || r.chains.includes(state.chain)) &&
    (!state.tier || r.tier === state.tier) &&
    (!state.watch || r.watch === 1));
  const key = { rank: (r) => r.rank, score: (r) => -r.score, tvl: (r) => -r.tvl,
    change: (r) => -(r.change === null ? -999 : r.change) }[state.sort];
  return rows.sort((a, b) => key(a) - key(b) || a.rank - b.rank);
}

function renderStats() {
  $('meta').innerHTML =
    `snapshot <b>${esc(STATS.as_of)}</b><br>${esc(STATS.source)}<br>` +
    `watchlist floor <b>${money(STATS.floor_usd)}</b> TVL`;
  const cards = [
    [ROWS.length, 'protocols ranked'],
    [`${STATS.watchlist_covered}/${STATS.watchlist_total}`, 'watchlist covered'],
    [STATS.pre_token, 'pre-token candidates'],
    [STATS.tokenised, 'already tokenised (excluded)'],
    [`${STATS.overall_multiple.toFixed(2)}x`, 'median peer mcap/TVL'],
    [money(ROWS.reduce((sum, r) => sum + r.value, 0)), 'total implied value'],
  ];
  $('stats').innerHTML = cards.map(([v, k]) =>
    `<div class="stat"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
}

function renderBoard() {
  const rows = filtered();
  const shown = state.showAll ? rows : rows.slice(0, 40);
  $('count').textContent = `${rows.length} of ${ROWS.length} shown`;
  $('more').style.display = rows.length > shown.length ? '' : 'none';
  $('more').textContent = `Show all ${rows.length} rows`;
  if (rows.length === 0) {
    $('rows').innerHTML = '<div class="empty">No protocol matches these filters. Loosen one and the radar sweeps again.</div>';
    return;
  }
  $('rows').innerHTML = shown.map((r) => `
    <button type="button" class="row${state.selected === r.slug ? ' sel' : ''}" data-slug="${esc(r.slug)}">
      <span class="rank${r.rank <= 3 ? ' top' : ''}">#${r.rank}</span>
      <span><span class="pname">${esc(r.name)}</span>${r.watch ? '<span class="badge">watchlist</span>' : ''}
        <div class="psub">${esc(r.category)} · ${esc(r.chains.slice(0, 3).join(', '))}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ''}</div></span>
      <span class="num val">${money(r.value)}</span>
      <span class="num">${money(r.tvl)}</span>
      <span class="num ${r.change === null ? 'flat' : r.change >= 0 ? 'pos' : 'neg'}">${pct(r.change)}</span>
      <span class="num">${r.score.toFixed(0)}</span>
      <span class="tier t${r.tier}">${r.tier}</span>
    </button>`).join('');
  document.querySelectorAll('.row').forEach((el) => {
    el.addEventListener('click', () => select(el.dataset.slug, true));
  });
}

function factorBar(label, value, max, note) {
  const width = Math.max(3, Math.min(100, (value / max) * 100));
  return `<div class="factor"><span>${label}</span>
    <span class="bar"><span class="fill" style="display:block;width:${width}%"></span></span>
    <span class="fv">${value.toFixed(2)}x</span></div>
    <div class="psub" style="margin:-4px 0 4px">${note}</div>`;
}

function renderDetail(row) {
  const age = row.age === null ? 'not recorded' : `${row.age} days (${(row.age / 365).toFixed(1)}y)`;
  $('detail').innerHTML = `
    <div class="psub">#${row.rank} · ${esc(row.category)} · tier ${row.tier}${row.watch ? ' · watchlist' : ' · early, below floor'}</div>
    <h2>${esc(row.name)}</h2>
    <div class="sub">${esc(row.slug)} · ${esc(row.chains.join(', '))}</div>
    <div class="bigval"><small>Implied launch value</small>${money(row.value)}</div>
    <div class="factors">
      ${factorBar('Peer multiple', row.multiple, 1.2,
        row.peers >= 3 ? `median mcap/TVL of ${row.peers} tokenised ${esc(row.category)} peers, shrunk to the overall median`
          : `only ${row.peers} tokenised ${esc(row.category)} peer${row.peers === 1 ? '' : 's'} in snapshot; overall median used`)}
      ${factorBar('Momentum', row.momentum, 1.25, `7-day TVL change ${pct(row.change)}, capped at ±25%`)}
      ${factorBar('Endurance', row.endurance, 1.3, `tracked ${age} with no token recorded`)}
      ${factorBar('Reach', row.reach, 1.16, `${row.chains.length} chain${row.chains.length === 1 ? '' : 's'}, +2% per extra chain`)}
    </div>
    <div class="facts">
      <div><span>TVL</span><b>${money(row.tvl)}</b></div>
      <div><span>Value / TVL</span><b>${(row.value / row.tvl).toFixed(2)}x</b></div>
      <div><span>Farm score</span><b>${row.score.toFixed(1)} / 100</b></div>
      <div><span>Token recorded</span><b>none in snapshot</b></div>
    </div>
    <h3>How to farm it</h3>
    <ol class="steps">${farmSteps(row).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
}

function select(slug, scroll) {
  const row = ROWS.find((r) => r.slug === slug) || ROWS[0];
  state.selected = row.slug;
  renderBoard();
  renderDetail(row);
  if (scroll && window.innerWidth <= 980) $('detail').scrollIntoView({ behavior: 'smooth' });
}

function fillSelect(id, values, label) {
  $(id).innerHTML = `<option value="">${label}</option>` +
    values.map((v) => `<option>${esc(v)}</option>`).join('');
}

function init() {
  renderStats();
  fillSelect('cat', [...new Set(ROWS.map((r) => r.category))].sort(), 'All categories');
  const chainCounts = {};
  ROWS.forEach((r) => r.chains.forEach((c) => { chainCounts[c] = (chainCounts[c] || 0) + 1; }));
  fillSelect('chain', Object.keys(chainCounts).filter((c) => chainCounts[c] >= 3).sort(), 'All chains');

  // Deep links used for the screenshots and sharing: ?detail=<slug>,
  // ?category=<name>, ?chain=<name>, ?tier=<S|A|B|C>, ?watch=1, ?q=<text>
  const params = new URLSearchParams(location.search);
  if (params.get('category')) { state.cat = params.get('category'); $('cat').value = state.cat; }
  if (params.get('chain')) { state.chain = params.get('chain'); $('chain').value = state.chain; }
  if (params.get('tier')) { state.tier = params.get('tier'); $('tier').value = state.tier; }
  if (params.get('q')) { state.q = params.get('q'); $('q').value = state.q; }
  if (params.get('watch')) { state.watch = true; $('watch').checked = true; }

  $('q').addEventListener('input', (e) => { state.q = e.target.value; renderBoard(); });
  $('cat').addEventListener('change', (e) => { state.cat = e.target.value; renderBoard(); });
  $('chain').addEventListener('change', (e) => { state.chain = e.target.value; renderBoard(); });
  $('tier').addEventListener('change', (e) => { state.tier = e.target.value; renderBoard(); });
  $('sort').addEventListener('change', (e) => { state.sort = e.target.value; renderBoard(); });
  $('watch').addEventListener('change', (e) => { state.watch = e.target.checked; renderBoard(); });
  $('more').addEventListener('click', () => { state.showAll = true; renderBoard(); });

  const wanted = params.get('detail') || (location.hash ? location.hash.slice(1) : null);
  const firstShown = filtered()[0];
  select(wanted && ROWS.some((r) => r.slug === wanted) ? wanted
    : firstShown ? firstShown.slug : ROWS[0].slug, false);
}

init();
