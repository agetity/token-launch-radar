# Token Radar

[![make.fun bounty](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/agetity/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/agetity/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

An entry for the [make.fun token launch radar bounty](https://make.fun/bounty/token-radar-01):
a program that reads the sealed DefiLlama snapshot, ranks the protocols that
record no token yet by an implied launch value, and writes a dashboard with a
detail view and a concrete farm plan for every protocol on the board.

## The model

```
implied_value_usd = tvl_usd × peer_multiple × momentum × endurance × reach
```

- **Peer multiple** — the median market-cap / TVL ratio of *tokenised*
  protocols in the same category inside the snapshot itself, shrunk toward the
  all-category median when a category has few tokenised peers, clamped to
  [0.03, 1.20]. Categories with no tokenised peer use the overall median.
- **Momentum** — the 7-day TVL change, worth at most ±25%.
- **Endurance** — how long DefiLlama has tracked the protocol with no token
  recorded, saturating near +30% at two years.
- **Reach** — +2% per extra chain, capped at +16%.

Wrapped, staked, bridged and exchange products are separated out of the
pre-token board. Every watchlist protocol is included; the rest of the board
is the highest-value early protocols below the watchlist floor. The implied
value is this entry's claim about what a launch could be worth if the record
stayed as it is — not a prediction that a token will exist, and "records no
token" is DefiLlama's record, not proof.

Each row also carries a 0–100 farm-priority score (scale, momentum,
endurance, reach, value density), a tier (S/A/B/C), and a farm plan from a
category playbook sized by protocol scale, with costs and durations.

## Run it

Node 22.18 or later, standard library only, nothing to install:

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

That writes `out/board.json`, `out/dashboard/` (static page plus generated
`data.js`), `out/screenshots/` and `out/dossier.json`. Open
`out/dashboard/index.html` in a browser — it renders with no network.
Deep links: `?detail=<slug>`, `?category=<name>`, `?chain=<name>`,
`?tier=S`, `?watch=1`, `?q=<text>`.

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out
- `lib/model.ts` — the value model, scoring and farm playbooks
- `dashboard/` — `index.html`, `app.css`, `app.js` (data generated at run time)
- `screenshots/` — board, detail and filtered views of the dashboard
- `vendor/makefun-board.ts` — the kit's dossier library, byte for byte
- `test/model.test.ts` — model tests (`node --test test/model.test.ts`)

## License

MIT. See [LICENSE](LICENSE).
