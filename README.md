# Dynasty Room

A local dynasty fantasy football trade dashboard built for **Fighting Bills**. It combines live Sleeper rosters with FantasyCalc market data, then scores targets using roster need, age curve, 30-day trend, seller depth, and market value.

## Start it

Double-click `start.command`, or run:

```bash
node server.mjs
```

Then open [http://127.0.0.1:4173](http://127.0.0.1:4173). It loads **The Standard Dynasty** and **Fighting Bills** automatically. Use **Settings** in the header to change the Sleeper league ID or team name.

No install step or third-party JavaScript package is required. Node.js 20 or newer is enough.

## Enable the ChatGPT-backed analyst

The app always includes a local rules-based trade analyst. To enable deeper conversational scenarios, copy `.env.example` to `.env` and add an OpenAI API key:

```dotenv
OPENAI_API_KEY=your_key_here
OPENAI_MODEL=gpt-5-mini
```

Restart the server after changing `.env`. The key stays on the local server and is never sent to the browser. Chat uses OpenAI's Responses API.

## What is included

- **War room:** contender window, dynasty capital, core age, position leverage, and a three-move strategy memo.
- **Target board:** ranked trade targets with visible reasons and 30-day market trend.
- **Trade Lab:** add players and picks on either side; compare raw value plus a documented consolidation premium.
- **League map:** rank every roster by total capital, starting core, picks, age, and record.
- **Trade analyst:** query the current target or mock trade. With an API key, the full league context is sent to OpenAI for that response.

## Valuation notes

- Sleeper provides league settings, managers, rosters, starters, and traded picks through its public read-only API.
- FantasyCalc supplies format-aware dynasty values, overall/position ranks, age, trend, roster rate, and trade frequency.
- Future pick values are transparent round/year estimates, discounted 12% per year. Unknown early/mid/late slots are intentionally not given false precision.
- A score is decision support, not a projection or guarantee. Injuries, rookie drafts, scoring quirks, and manager preferences can move the real clearing price.

Data sources: [Sleeper API documentation](https://docs.sleeper.com/) and [FantasyCalc](https://fantasycalc.com/). OpenAI integration follows the [official API quickstart](https://platform.openai.com/overview).
