import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildLeague } from "../server.mjs";

const projectDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outputDir = path.join(projectDir, "public", "data");
const leagueId = process.env.SLEEPER_LEAGUE_ID || "1358400455402622976";
const teamName = process.env.SLEEPER_TEAM_NAME || "Fighting Bills";

const league = await buildLeague(leagueId, teamName);
await mkdir(outputDir, { recursive: true });
await Promise.all([
  writeFile(path.join(outputDir, "config.json"), `${JSON.stringify({ leagueId, teamName }, null, 2)}\n`),
  writeFile(path.join(outputDir, "league.json"), `${JSON.stringify(league)}\n`)
]);

console.log(`Built GitHub Pages snapshot for ${teamName} (${league.league.name}).`);
