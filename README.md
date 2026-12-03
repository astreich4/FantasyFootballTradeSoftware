# Dynasty Room

A local dynasty fantasy football trade dashboard built for **Fighting Bills**. It combines live Sleeper rosters with FantasyCalc market data, then scores targets using roster need, age curve, 30-day trend, seller depth, and market value.

## Start it

Double-click `start.command`, or run:

```bash
node server.mjs
```

Then open [http://127.0.0.1:4173](http://127.0.0.1:4173). It loads **The Standard Dynasty** and **Fighting Bills** automatically. Use **Settings** in the header to change the Sleeper league ID or team name.

No install step or third-party JavaScript package is required. Node.js 20 or newer is enough.

## Published site

The public dashboard is deployed to GitHub Pages from `main`. Because GitHub Pages is static, the deployment workflow builds the full league snapshot before publishing. It defaults to Fighting Bills, supports switching among teams in that league, and refreshes on every push, on manual runs, and once daily. The local server continues to load live data and supports changing the league or team in Settings.

## What is included

- **War room:** contender window, dynasty capital, core age, position leverage, and a three-move strategy memo.
- **Target board:** ranked trade targets with visible reasons and 30-day market trend.
- **Trade Lab:** add players and picks on either side; compare raw value plus a documented consolidation premium.
- **League map:** rank every roster by total capital, starting core, picks, age, and record.

## Valuation notes

- Sleeper provides league settings, managers, rosters, starters, and traded picks through its public read-only API.
- FantasyCalc supplies format-aware dynasty values, overall/position ranks, age, trend, roster rate, and trade frequency.
- Future pick values are transparent round/year estimates, discounted 12% per year. Unknown early/mid/late slots are intentionally not given false precision.
- A score is decision support, not a projection or guarantee. Injuries, rookie drafts, scoring quirks, and manager preferences can move the real clearing price.

Data sources: [Sleeper API documentation](https://docs.sleeper.com/) and [FantasyCalc](https://fantasycalc.com/).
