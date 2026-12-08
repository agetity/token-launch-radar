// Token Radar model: ranks protocols that record no token by an implied
// launch value derived only from the sealed snapshot's own figures.
//
// Implied value = TVL x peer multiple x momentum x endurance x reach
//   peer multiple: median market-cap / TVL of tokenised protocols in the same
//     category inside this snapshot, shrunk toward the all-category median
//     when the category has few tokenised peers, clamped to [0.03, 1.20].
//   momentum:   7-day TVL change, clamped, worth at most +/-25%.
//   endurance:  how long DefiLlama has tracked it with no token recorded,
//     saturating near +30% at two years; unknown listing date is neutral.
//   reach:      number of chains, +2% per extra chain, capped at +16%.
// The result is this entry's claim about what a launch could be worth if the
// record stayed as it is. It is not a prediction that a token will exist.

export interface Protocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface Row {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  value_to_tvl: number;
  peer_multiple: number;
  peer_count: number;
  momentum_factor: number;
  endurance_factor: number;
  reach_factor: number;
  score: number;
  tier: string;
  farm_steps: string[];
}

// Categories whose "no token" record usually means the token lives elsewhere:
// wrapped, staked or bridged products of a token that already trades, plus
// centralised exchanges. They are separated out of the pre-token board.
const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
  'Stablecoin Wrapper',
]);

const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

export function recordsNoToken(p: Protocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** A protocol the radar treats as genuinely pre-token, not a wrapped product. */
export function isPreToken(p: Protocol): boolean {
  if (!recordsNoToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (/\s(v\d+|\d+\.0)$/i.test(p.name)) return false;
  if (/\b(wrapped|staked|staking)\b/i.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  return true;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface PeerMultiples {
  overall: number;
  byCategory: Map<string, { multiple: number; peers: number }>;
}

/** Market-cap / TVL medians from the snapshot's tokenised protocols. */
export function peerMultiples(protocols: Protocol[]): PeerMultiples {
  const ratios = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0 || p.category === null) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    all.push(ratio);
    const list = ratios.get(p.category) ?? [];
    list.push(ratio);
    ratios.set(p.category, list);
  }
  const overall = all.length > 0 ? median(all) : 0.2;
  const byCategory = new Map<string, { multiple: number; peers: number }>();
  for (const [category, list] of ratios) {
    // A category needs at least 3 tokenised peers before its own median is
    // trusted; thinner categories fall back to the overall median, and even
    // trusted ones are shrunk toward it with weight n/(n+4). One outlier
    // peer must not set a whole category's valuation.
    if (list.length < 3) {
      byCategory.set(category, { multiple: clamp(overall, 0.03, 1.2), peers: list.length });
      continue;
    }
    const weight = list.length / (list.length + 4);
    const blended = weight * median(list) + (1 - weight) * overall;
    byCategory.set(category, { multiple: clamp(blended, 0.03, 1.2), peers: list.length });
  }
  return { overall: clamp(overall, 0.03, 1.2), byCategory };
}

export function ageDays(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const start = Date.parse(`${listedAt}T00:00:00Z`);
  const end = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, Math.floor((end - start) / 86_400_000));
}

export function momentumFactor(change7d: number | null): number {
  if (change7d === null) return 1;
  return clamp(1 + clamp(change7d, -40, 40) / 160, 0.75, 1.25);
}

export function enduranceFactor(age: number | null): number {
  if (age === null) return 1;
  return 1 + 0.3 * (1 - Math.exp(-age / 365));
}

export function reachFactor(chainCount: number): number {
  return 1 + Math.min(0.16, Math.max(0, chainCount - 1) * 0.02);
}

/** 0-100 farm-priority score: scale, momentum, endurance, reach, value density. */
export function priorityScore(p: Protocol, age: number | null, valueToTvl: number): number {
  const scale = clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / 2.8, 0, 1) * 40;
  const momentum = p.change_7d === null ? 7.5 : clamp((clamp(p.change_7d, -30, 30) + 30) / 60, 0, 1) * 15;
  const endurance = age === null ? 7.5 : clamp(age / 730, 0, 1) * 15;
  const reach = clamp(p.chains.length / 8, 0, 1) * 10;
  const density = clamp(valueToTvl / 0.8, 0, 1) * 20;
  return Math.round((scale + momentum + endurance + reach + density) * 10) / 10;
}

export function tierOf(score: number): string {
  if (score >= 72) return 'S';
  if (score >= 58) return 'A';
  if (score >= 44) return 'B';
  return 'C';
}

/** Position sizing by protocol scale: big enough to register, small enough to lose. */
function sizing(tvl: number): { test: string; core: string } {
  if (tvl >= 250_000_000) return { test: '$100-$250', core: '$1,000-$5,000' };
  if (tvl >= 50_000_000) return { test: '$50-$150', core: '$500-$2,500' };
  if (tvl >= 15_000_000) return { test: '$25-$100', core: '$250-$1,000' };
  return { test: '$10-$50', core: '$100-$500' };
}

// One concrete playbook per category family. Every step names an action, a
// cost or size, and a duration; none of them claims a points program exists.
function playbook(category: string): string[] {
  switch (category) {
    case 'Dexs':
    case 'Liquidity Manager':
      return [
        'Swap a test amount first ({test}, one trade) to learn the interface, fees and slippage before committing real size.',
        'Provide liquidity to a major pair with {core} for at least 4-8 weeks; prefer stable or blue-chip pairs to limit impermanent loss.',
        'Trade on 3-5 different days per month with varied sizes instead of one burst, and keep total fees under 1% of capital.',
        'Use limit orders, aggregator routes or other native features at least once each so the wallet shows broad, real usage.',
      ];
    case 'Lending':
    case 'Uncollateralized Lending':
    case 'CDP Manager':
      return [
        'Supply a blue-chip asset with {test} first and confirm withdrawals work before scaling up.',
        'Grow the supply to {core} and hold the position for 6-12 weeks; interest earned offsets part of the farming cost.',
        'Borrow a small amount (under 25% of collateral) for 1-2 weeks, then repay in full to show both sides of the market.',
        'Keep the health factor above 1.8 at all times and set a price alert; a liquidation costs more than any future airdrop.',
      ];
    case 'Derivatives':
    case 'Interest Rate Derivatives':
    case 'Options':
      return [
        'Open a tiny test trade ({test} margin, low leverage) to learn funding, fees and liquidation mechanics.',
        'Trade {core} of notional volume spread over 4-8 weeks; many small real trades beat one wash-traded spike.',
        'Hold one hedged position overnight at least twice, and try limit and stop orders so usage looks like a real trader.',
        'Cap total fees plus funding at 2% of capital per month and stop if losses exceed that budget.',
      ];
    case 'Yield':
    case 'Yield Aggregator':
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
    case 'Leveraged Farming':
    case 'Farm':
      return [
        'Deposit {test} into the flagship vault first and wait one full epoch or withdrawal cycle to verify the exit works.',
        'Scale to {core} across one or two vaults and stay deposited for 8-12 weeks; duration is usually what points reward.',
        'Read what the vault actually holds and who curates it; exit if the strategy drifts into assets you would not hold directly.',
        'Re-deposit yield monthly instead of withdrawing, and record each deposit date so you can prove holding time later.',
      ];
    case 'RWA':
      return [
        'Check eligibility first: many RWA products require KYC or exclude some countries, and a blocked account earns nothing.',
        'Start with {test} in the most liquid product and confirm redemption terms, lockups and fees in writing before scaling.',
        'Hold {core} for 8-12 weeks and reinvest distributions; steady holding is the signal these protocols can measure.',
        'Keep tax and identity documents ready, because a future token claim on an RWA protocol may ask for them again.',
      ];
    case 'CDP':
    case 'Dual-Token Stablecoin':
      return [
        'Mint a small amount of the stablecoin with {test} of collateral and check the peg, fees and liquidation ratio.',
        'Scale the position to {core}, keep collateralisation above 200%, and hold for 6-12 weeks.',
        'Put part of the minted stablecoin to work in the protocol\'s own savings or liquidity pool instead of selling it all.',
        'Repay and close cleanly at the end of the campaign window; an open risky position is not worth an uncertain reward.',
      ];
    case 'Basis Trading':
      return [
        'Run the delta-neutral trade with {test} first and measure real funding received over one full week.',
        'Scale to {core} only if funding stays positive after fees; hold 4-8 weeks and rebalance when the hedge drifts.',
        'Track funding, borrow cost and fees in a simple sheet weekly; exit if net yield turns negative for two weeks.',
        'Never leave the hedge unmonitored over volatile weekends; set alerts on both legs of the position.',
      ];
    case 'Prediction Market':
      return [
        'Place a few {test} bets on liquid markets to learn resolution rules and fees before committing more.',
        'Trade {core} of volume over 6-10 weeks across different topics, not one market, to look like a real forecaster.',
        'Provide liquidity or make markets on one popular question for at least two weeks if the interface allows it.',
        'Keep a simple record of forecasts and outcomes; a verifiable track record may matter more than raw volume.',
      ];
    case 'Chain':
      return [
        'Bridge {test} in through the official bridge and make a first transaction to activate the wallet on the chain.',
        'Use 3-5 native applications (swap, lend, mint) with {core} total over 6-10 weeks, on different days.',
        'Hold a small balance of the native gas asset and transact monthly so the wallet shows sustained, not one-off, activity.',
        'Avoid bridging in and out in the same day; round-tripping is the pattern sybil filters are built to catch.',
      ];
    case 'Restaking':
    case 'Collateral Markets':
    case 'Staking Pool':
      return [
        'Stake or restake {test} first and confirm the withdrawal queue, unbonding period and slashing terms.',
        'Scale to {core} and stay staked for 8-12 weeks; these systems measure time-weighted balances above all.',
        'Delegate to an operator with a public track record and check its performance monthly; switch if it underperforms.',
        'Keep enough liquid reserves outside the position, because unbonding can lock capital for weeks when you need it.',
      ];
    default:
      return [
        'Start with a {test} test transaction to learn the interface, fees and withdrawal path before committing real size.',
        'Use the core product with {core} for 6-10 weeks, spread over several days each month rather than one burst.',
        'Try every major feature at least once (deposit, trade, vote or refer where offered) so usage is broad and genuine.',
        'Review the position monthly and exit if TVL falls more than 40% from the snapshot level or terms change against you.',
      ];
  }
}

export function farmSteps(p: Protocol, watchlist: boolean): string[] {
  const category = p.category ?? 'Other';
  const size = sizing(p.tvl_usd);
  const chain = p.chains[0] ?? 'its main chain';
  const steps = playbook(category).map((s) => s.replace('{test}', size.test).replace('{core}', size.core));
  const head = watchlist
    ? `Verify ${p.name} only through its official site and docs (DefiLlama slug: ${p.slug}); it records no token and sits on the $${'50M'}+ watchlist, so impersonator sites are the main risk. Budget 15 minutes for checks.`
    : `Verify ${p.name} only through its official site and docs (DefiLlama slug: ${p.slug}); it records no token yet and is below the watchlist floor, so treat it as an early, higher-risk position. Budget 15 minutes for checks.`;
  const tail = `Use one wallet on ${chain} and keep a dated log of deposits, trades and fees; check official channels weekly for a points program or token announcement, and never pay anyone for an allocation.`;
  return [head, ...steps, tail];
}

export interface Board {
  rows: Row[];
  stats: {
    as_of: string;
    source: string;
    floor_usd: number;
    protocols_total: number;
    tokenised: number;
    pre_token: number;
    watchlist_total: number;
    watchlist_covered: number;
    overall_multiple: number;
  };
}

/**
 * Build the board: every watchlist protocol, then the highest-value remaining
 * pre-token protocols, up to `limit` rows, ranked by implied value.
 */
export function buildBoard(snapshot: Snapshot, limit = 160): Board {
  const peers = peerMultiples(snapshot.protocols);
  const watch = new Set(snapshot.watchlist);
  const candidates = snapshot.protocols.filter((p) => isPreToken(p) || watch.has(p.slug));

  const valued = candidates.map((p) => {
    const category = p.category ?? 'Other';
    const peer = peers.byCategory.get(category);
    const multiple = peer?.multiple ?? peers.overall;
    const age = ageDays(p.listed_at, snapshot.as_of);
    const momentum = momentumFactor(p.change_7d);
    const endurance = enduranceFactor(age);
    const reach = reachFactor(p.chains.length);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * endurance * reach));
    const valueToTvl = implied / Math.max(p.tvl_usd, 1);
    const score = priorityScore(p, age, valueToTvl);
    return { p, category, multiple, peerCount: peer?.peers ?? 0, age, momentum, endurance, reach, implied, valueToTvl, score };
  });

  valued.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));
  const chosen = new Map<string, (typeof valued)[number]>();
  for (const v of valued) if (watch.has(v.p.slug)) chosen.set(v.p.slug, v);
  for (const v of valued) {
    if (chosen.size >= limit) break;
    chosen.set(v.p.slug, v);
  }
  const selected = [...chosen.values()].sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));

  const rows: Row[] = selected.map((v, i) => ({
    rank: i + 1,
    slug: v.p.slug,
    name: v.p.name,
    category: v.category,
    chains: v.p.chains,
    tvl_usd: v.p.tvl_usd,
    change_7d: v.p.change_7d,
    listed_at: v.p.listed_at,
    age_days: v.age,
    watchlist: watch.has(v.p.slug),
    implied_value_usd: v.implied,
    value_to_tvl: Math.round(v.valueToTvl * 10000) / 10000,
    peer_multiple: Math.round(v.multiple * 10000) / 10000,
    peer_count: v.peerCount,
    momentum_factor: Math.round(v.momentum * 10000) / 10000,
    endurance_factor: Math.round(v.endurance * 10000) / 10000,
    reach_factor: Math.round(v.reach * 10000) / 10000,
    score: v.score,
    tier: tierOf(v.score),
    farm_steps: farmSteps(v.p, watch.has(v.p.slug)),
  }));

  return {
    rows,
    stats: {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      protocols_total: snapshot.protocols.length,
      tokenised: snapshot.protocols.filter((p) => !recordsNoToken(p)).length,
      pre_token: candidates.length,
      watchlist_total: snapshot.watchlist.length,
      watchlist_covered: rows.filter((r) => r.watchlist).length,
      overall_multiple: Math.round(peers.overall * 10000) / 10000,
    },
  };
}
