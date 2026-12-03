import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile?.(path.join(__dirname, ".env")); } catch (error) {
  if (error.code !== "ENOENT") console.warn(`Could not load .env: ${error.message}`);
}
const publicDir = path.join(__dirname, "public");
const port = Number(process.env.PORT || 4173);
const cache = new Map();
const CACHE_MS = 15 * 60 * 1000;

const json = (res, status, data) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
};

async function cached(key, loader, ttl = CACHE_MS) {
  const existing = cache.get(key);
  if (existing && Date.now() - existing.time < ttl) return existing.value;
  const value = await loader();
  cache.set(key, { time: Date.now(), value });
  return value;
}

async function fetchJson(url, timeout = 20000) {
  const response = await fetch(url, {
    headers: { "user-agent": "DynastyRoom/1.0 (local personal fantasy tool)" },
    signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw new Error(`${response.status} ${response.statusText} from ${new URL(url).hostname}`);
  return response.json();
}

function normalize(value = "") {
  return String(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function pickValue(yearOffset, round, format) {
  const base = format === "sf"
    ? [0, 5150, 2800, 1450, 800, 450]
    : [0, 4700, 2550, 1350, 750, 425];
  return Math.round((base[round] || 250) * Math.pow(0.88, yearOffset));
}

function teamName(user, rosterId) {
  return user?.metadata?.team_name || user?.display_name || `Roster ${rosterId}`;
}

function summarizeTeam(team) {
  const players = team.players;
  const byPosition = {};
  for (const player of players) {
    const pos = player.position || "UNK";
    byPosition[pos] ||= { value: 0, count: 0, top: 0 };
    byPosition[pos].value += player.value;
    byPosition[pos].count += 1;
    byPosition[pos].top = Math.max(byPosition[pos].top, player.value);
  }
  const valuable = players.filter((p) => p.value >= 1000 && p.age).sort((a, b) => b.value - a.value);
  const weightedAge = valuable.length
    ? valuable.reduce((sum, p) => sum + p.age * p.value, 0) / valuable.reduce((sum, p) => sum + p.value, 0)
    : null;
  team.playerValue = players.reduce((sum, p) => sum + p.value, 0);
  team.pickValue = team.picks.reduce((sum, p) => sum + p.value, 0);
  team.totalValue = team.playerValue + team.pickValue;
  team.weightedAge = weightedAge;
  team.byPosition = byPosition;
  team.starterValue = [...players].sort((a, b) => b.value - a.value).slice(0, 10).reduce((sum, p) => sum + p.value, 0);
  return team;
}

export async function buildLeague(leagueId, requestedTeam) {
  if (!/^\d{6,24}$/.test(leagueId)) throw new Error("Enter a valid numeric Sleeper league ID.");
  const base = "https://api.sleeper.app/v1";
  const league = await fetchJson(`${base}/league/${leagueId}`);
  if (!league?.league_id) throw new Error("Sleeper did not return a league for that ID.");
  const [users, rosters, tradedPicks, sleeperPlayers] = await Promise.all([
    fetchJson(`${base}/league/${leagueId}/users`),
    fetchJson(`${base}/league/${leagueId}/rosters`),
    fetchJson(`${base}/league/${leagueId}/traded_picks`).catch(() => []),
    cached("sleeper-players", () => fetchJson(`${base}/players/nfl`, 45000), 6 * 60 * 60 * 1000)
  ]);

  const rosterSlots = league.roster_positions || [];
  const isSuperflex = rosterSlots.includes("SUPER_FLEX") || rosterSlots.filter((p) => p === "QB").length > 1;
  const ppr = Number(league.scoring_settings?.rec ?? 1);
  const numTeams = rosters.length || Number(league.settings?.num_teams) || 12;
  const marketUrl = new URL("https://api.fantasycalc.com/values/current");
  marketUrl.search = new URLSearchParams({ isDynasty: "true", numQbs: isSuperflex ? "2" : "1", numTeams: String(numTeams), ppr: String(ppr) });
  const market = await cached(`market-${isSuperflex}-${numTeams}-${ppr}`, () => fetchJson(marketUrl, 30000), 60 * 60 * 1000);
  const bySleeper = new Map(market.map((item) => [String(item.player?.sleeperId), item]));
  const usersById = new Map(users.map((u) => [u.user_id, u]));
  const now = new Date();
  const leagueSeason = Number(league.season) || now.getFullYear();
  const draftIsOpen = ["pre_draft", "drafting"].includes(league.status);
  const firstPickSeason = draftIsOpen
    ? Math.max(leagueSeason, now.getFullYear())
    : Math.max(leagueSeason + 1, now.getFullYear() + (now.getMonth() >= 5 ? 1 : 0));
  const rounds = Math.min(Number(league.settings?.draft_rounds) || 4, 5);
  const format = isSuperflex ? "sf" : "1qb";

  const teams = rosters.map((roster) => {
    const user = usersById.get(roster.owner_id);
    const playerIds = [...new Set([...(roster.players || []), ...(roster.taxi || []), ...(roster.reserve || [])])];
    const players = playerIds.map((id) => {
      const meta = sleeperPlayers[id] || {};
      const marketItem = bySleeper.get(String(id));
      const mp = marketItem?.player || {};
      return {
        id: String(id),
        name: mp.name || meta.full_name || `${meta.first_name || ""} ${meta.last_name || ""}`.trim() || `Player ${id}`,
        position: mp.position || meta.position || "UNK",
        nflTeam: mp.maybeTeam || meta.team || "FA",
        age: mp.maybeAge || (meta.age ? Number(meta.age) : null),
        value: Number(marketItem?.value || 0),
        rank: marketItem?.overallRank || null,
        positionRank: marketItem?.positionRank || null,
        trend: Number(marketItem?.trend30Day || 0),
        rosterPercent: marketItem?.maybeRosterPercent ?? null,
        tradeFrequency: marketItem?.maybeTradeFrequency ?? null,
        tier: marketItem?.maybeTier || null,
        status: meta.injury_status || meta.status || "Active",
        starter: (roster.starters || []).includes(String(id)),
        taxi: (roster.taxi || []).includes(String(id)),
        reserve: (roster.reserve || []).includes(String(id)),
        headshot: `https://sleepercdn.com/content/nfl/players/thumb/${id}.jpg`
      };
    }).sort((a, b) => b.value - a.value);
    const picks = [];
    for (let y = 0; y < 3; y += 1) {
      for (let round = 1; round <= rounds; round += 1) {
        picks.push({ id: `${firstPickSeason + y}-${round}-${roster.roster_id}`, season: firstPickSeason + y, round, originalRosterId: roster.roster_id, ownerRosterId: roster.roster_id, value: pickValue(y, round, format) });
      }
    }
    return summarizeTeam({
      rosterId: roster.roster_id,
      ownerId: roster.owner_id,
      name: teamName(user, roster.roster_id),
      manager: user?.display_name || "Open roster",
      avatar: user?.avatar ? `https://sleepercdn.com/avatars/thumbs/${user.avatar}` : null,
      wins: Number(roster.settings?.wins || 0),
      losses: Number(roster.settings?.losses || 0),
      points: Number(roster.settings?.fpts || 0) + Number(roster.settings?.fpts_decimal || 0) / 100,
      players,
      picks
    });
  });

  const teamByRoster = new Map(teams.map((t) => [t.rosterId, t]));
  for (const moved of tradedPicks) {
    const original = teamByRoster.get(moved.roster_id);
    const owner = teamByRoster.get(moved.owner_id);
    if (!original || !owner || original === owner) continue;
    const pickId = `${moved.season}-${moved.round}-${moved.roster_id}`;
    const idx = original.picks.findIndex((p) => p.id === pickId);
    if (idx >= 0) owner.picks.push({ ...original.picks.splice(idx, 1)[0], ownerRosterId: owner.rosterId });
  }
  teams.forEach(summarizeTeam);

  const wanted = normalize(requestedTeam || "Fighting Bills");
  const mine = teams.find((t) => normalize(t.name) === wanted)
    || teams.find((t) => normalize(t.manager) === wanted)
    || teams.find((t) => normalize(t.name).includes(wanted) || wanted.includes(normalize(t.name)));
  const values = teams.map((t) => t.totalValue).sort((a, b) => a - b);
  return {
    league: {
      id: league.league_id,
      name: league.name,
      season: league.season,
      status: league.status,
      teams: numTeams,
      format,
      ppr,
      rosterPositions: rosterSlots,
      firstPickSeason,
      medianTeamValue: values[Math.floor(values.length / 2)] || 0
    },
    teams,
    myRosterId: mine?.rosterId || null,
    requestedTeam: requestedTeam || "Fighting Bills",
    market: { source: "FantasyCalc", fetchedAt: new Date().toISOString(), playerCount: market.length }
  };
}

const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname === "/api/health") return json(res, 200, { ok: true });
    if (url.pathname === "/api/config") return json(res, 200, {
      leagueId: process.env.SLEEPER_LEAGUE_ID || "",
      teamName: process.env.SLEEPER_TEAM_NAME || "Fighting Bills"
    });
    if (url.pathname.startsWith("/api/league/") && req.method === "GET") {
      const leagueId = decodeURIComponent(url.pathname.split("/").pop());
      const data = await buildLeague(leagueId, url.searchParams.get("team") || "Fighting Bills");
      return json(res, 200, data);
    }
    if (url.pathname.startsWith("/api/")) return json(res, 404, { error: "Unknown API route." });

    const requestPath = url.pathname === "/" ? "/index.html" : url.pathname;
    const filePath = path.join(publicDir, requestPath);
    if (!filePath.startsWith(publicDir)) return json(res, 403, { error: "Forbidden" });
    const body = await readFile(filePath);
    res.writeHead(200, { "content-type": mime[path.extname(filePath)] || "application/octet-stream", "cache-control": "no-cache" });
    res.end(body);
  } catch (error) {
    if (error.code === "ENOENT") return json(res, 404, { error: "Not found" });
    console.error(error);
    return json(res, 500, { error: error.message || "Unexpected server error" });
  }
});

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  server.listen(port, "127.0.0.1", () => {
    console.log(`Dynasty Room is running at http://127.0.0.1:${port}`);
  });
}
