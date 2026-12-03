const content = document.querySelector("#content");
const setupDialog = document.querySelector("#setupDialog");
const setupForm = document.querySelector("#setupForm");
const setupError = document.querySelector("#setupError");
const leagueIdInput = document.querySelector("#leagueIdInput");
const teamNameInput = document.querySelector("#teamNameInput");
const pageTitle = document.querySelector("#pageTitle");
const leagueMeta = document.querySelector("#leagueMeta");
const dataStatus = document.querySelector("#dataStatus");
const dataTime = document.querySelector("#dataTime");
const dataPill = document.querySelector(".data-pill");
const toast = document.querySelector("#toast");
const infoPopover = document.querySelector("#infoPopover");

const state = {
  page: "overview",
  leagueId: localStorage.getItem("dynastyRoomLeagueIdV2") || "",
  teamName: localStorage.getItem("dynastyRoomTeamNameV2") || "Fighting Bills",
  data: null,
  mine: null,
  analysis: null,
  targetFilter: "ALL",
  targetSearch: "",
  chatMode: "local",
  messages: [{ role: "assistant", text: "Ask about a player, target, or the trade currently in Trade Lab." }],
  trade: { partnerId: null, give: [], get: [] }
};

const escapeHtml = (value = "") => String(value).replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
const fmt = (value) => Math.round(Number(value || 0)).toLocaleString();
const signed = (value) => `${Number(value) >= 0 ? "+" : ""}${fmt(value)}`;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const median = (values) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};
const initials = (name) => String(name || "?").split(/\s+/).map((word) => word[0]).join("").slice(0, 2).toUpperCase();
const infoButton = (label, text) => `<button type="button" class="info-button" aria-label="About ${escapeHtml(label)}" aria-expanded="false" data-info="${escapeHtml(text)}" title="${escapeHtml(text)}">i</button>`;

function hideInfo() {
  infoPopover.hidden = true;
  document.querySelectorAll(".info-button[aria-expanded='true']").forEach((button) => button.setAttribute("aria-expanded", "false"));
}

function showInfo(button) {
  const wasOpen = button.getAttribute("aria-expanded") === "true";
  hideInfo();
  if (wasOpen) return;
  infoPopover.textContent = button.dataset.info;
  infoPopover.hidden = false;
  button.setAttribute("aria-expanded", "true");
  const rect = button.getBoundingClientRect();
  const width = infoPopover.offsetWidth;
  const height = infoPopover.offsetHeight;
  const left = clamp(rect.left + rect.width / 2 - width / 2, 12, window.innerWidth - width - 12);
  const below = rect.bottom + 8;
  const top = below + height < window.innerHeight ? below : rect.top - height - 8;
  infoPopover.style.left = `${left}px`;
  infoPopover.style.top = `${Math.max(12, top)}px`;
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function teamAvatar(team, className = "mini-avatar") {
  return team.avatar
    ? `<img class="${className}" src="${escapeHtml(team.avatar)}" alt="" onerror="this.outerHTML='<span class=&quot;${className}&quot;>${initials(team.name)}</span>'">`
    : `<span class="${className}">${initials(team.name)}</span>`;
}

function playerPhoto(player) {
  return `<img class="player-photo" src="${escapeHtml(player.headshot)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`;
}

function analyzeLeague(data) {
  const mine = data.teams.find((team) => team.rosterId === data.myRosterId);
  if (!mine) return { mine: null, targets: [], medians: {}, ranks: {}, strategy: [] };
  const positions = ["QB", "RB", "WR", "TE"];
  const medians = Object.fromEntries(positions.map((pos) => [pos, median(data.teams.map((team) => team.byPosition[pos]?.value || 0))]));
  const rank = (metric, desc = true) => [...data.teams].sort((a, b) => desc ? b[metric] - a[metric] : a[metric] - b[metric]).findIndex((team) => team.rosterId === mine.rosterId) + 1;
  const ranks = { total: rank("totalValue"), starter: rank("starterValue"), picks: rank("pickValue") };
  const needs = positions.map((pos) => ({ pos, ratio: medians[pos] ? (mine.byPosition[pos]?.value || 0) / medians[pos] : 1 })).sort((a, b) => a.ratio - b.ratio);
  const strengths = [...needs].sort((a, b) => b.ratio - a.ratio);
  const contention = (data.teams.length - ranks.starter + 1) / data.teams.length;
  const youth = mine.weightedAge ? clamp((28.5 - mine.weightedAge) / 5, 0, 1) : .5;
  let window = "Balanced build";
  if (contention >= .7 && mine.weightedAge < 27.8) window = "Young contender";
  else if (contention >= .7) window = "Win-now contender";
  else if (youth >= .65 && ranks.picks <= Math.ceil(data.teams.length / 2)) window = "Ascending build";
  else if (contention < .35) window = "Re-tool window";

  const targets = [];
  for (const team of data.teams.filter((t) => t.rosterId !== mine.rosterId)) {
    const partnerNeeds = positions.map((pos) => ({ pos, ratio: medians[pos] ? (team.byPosition[pos]?.value || 0) / medians[pos] : 1 })).sort((a, b) => a.ratio - b.ratio);
    for (const player of team.players.filter((p) => p.value >= 700 && positions.includes(p.position))) {
      const need = needs.find((n) => n.pos === player.position)?.ratio || 1;
      const needScore = clamp((1.25 - need) * 36, 0, 32);
      const ageSweetSpot = player.position === "RB" ? 25.5 : player.position === "TE" ? 27.5 : 26.5;
      const ageScore = player.age ? clamp(19 - Math.max(0, player.age - ageSweetSpot) * 4, 3, 20) : 10;
      const marketScore = clamp(10 + Math.log10(Math.max(player.value, 1)) * 6, 10, 34);
      const trendScore = clamp(10 + player.trend / 130, 2, 17);
      const depthBehind = (team.byPosition[player.position]?.value || 0) - player.value;
      const sellerScore = clamp(depthBehind / Math.max(medians[player.position], 1) * 12, 0, 12);
      const score = Math.round(clamp(needScore + ageScore + marketScore + trendScore + sellerScore, 30, 98));
      const reasons = [];
      if (need < .82) reasons.push(`${player.position} need`);
      if (player.age && player.age <= ageSweetSpot) reasons.push("age curve");
      if (player.trend > 150) reasons.push("market rising");
      if (depthBehind > medians[player.position] * .7) reasons.push("seller depth");
      if (!reasons.length) reasons.push("market fit");
      const outgoing = mine.players
        .filter((p) => p.value > 350 && (partnerNeeds.slice(0, 2).some((n) => n.pos === p.position) || Math.abs(p.value - player.value) < player.value * .45))
        .sort((a, b) => Math.abs(a.value - player.value) - Math.abs(b.value - player.value))[0] || mine.players.find((p) => p.value > 350);
      targets.push({ ...player, score, reasons, owner: team.name, ownerRosterId: team.rosterId, suggestedOutgoingId: outgoing?.id || null });
    }
  }
  targets.sort((a, b) => b.score - a.score || b.value - a.value);

  const strategy = [
    { score: 1, title: `Shop from ${strengths[0].pos} depth`, detail: `${Math.round(strengths[0].ratio * 100)}% of league median — your clearest source of leverage.` },
    { score: 2, title: `Add impact at ${needs[0].pos}`, detail: `${Math.round(needs[0].ratio * 100)}% of median. Prioritize a starter, not more depth.` },
    { score: 3, title: ranks.picks <= data.teams.length / 2 ? "Keep one premium pick liquid" : "Rebuild draft flexibility", detail: `Your pick portfolio ranks ${ranks.picks}${ordinal(ranks.picks)} of ${data.teams.length}.` }
  ];
  return { mine, targets, medians, ranks, needs, strengths, contention, youth, window, strategy };
}

function ordinal(n) {
  if (n % 100 >= 11 && n % 100 <= 13) return "th";
  return ({ 1: "st", 2: "nd", 3: "rd" })[n % 10] || "th";
}

async function loadLeague({ quiet = false } = {}) {
  if (!state.leagueId) return openSetup();
  if (!quiet) content.innerHTML = `<div class="loading"><div><div class="loader"></div><h2>Loading Fighting Bills</h2><p>Syncing Sleeper and FantasyCalc…</p></div></div>`;
  try {
    const response = await fetch(`/api/league/${encodeURIComponent(state.leagueId)}?team=${encodeURIComponent(state.teamName)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load the league.");
    state.data = data;
    state.analysis = analyzeLeague(data);
    state.mine = state.analysis.mine;
    if (!state.mine) {
      const names = data.teams.map((team) => team.name).join(", ");
      throw new Error(`I found the league, but not “${state.teamName}”. Available teams: ${names}`);
    }
    localStorage.setItem("dynastyRoomLeagueIdV2", state.leagueId);
    localStorage.setItem("dynastyRoomTeamNameV2", state.teamName);
    dataStatus.textContent = "Data current";
    dataTime.textContent = `${data.market.source} · ${new Date(data.market.fetchedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
    dataPill.classList.add("live");
    leagueMeta.textContent = `${data.league.name} · ${data.league.format.toUpperCase()} · ${data.league.ppr} PPR`;
    if (!state.trade.partnerId) state.trade.partnerId = data.teams.find((team) => team.rosterId !== state.mine.rosterId)?.rosterId || null;
    render();
    if (quiet) showToast("Data refreshed");
  } catch (error) {
    state.data = null;
    state.mine = null;
    renderEmpty(error.message);
    setupError.textContent = error.message;
    openSetup();
  }
}

function openSetup() {
  leagueIdInput.value = state.leagueId;
  teamNameInput.value = state.teamName;
  setupError.textContent = "";
  if (!setupDialog.open) setupDialog.showModal();
}

function renderEmpty(error = "") {
  pageTitle.textContent = "Fighting Bills";
  content.innerHTML = `<div class="empty-state">
    <div class="empty-copy"><p class="eyebrow">LEAGUE NOT LOADED</p><h2>Check your Sleeper settings.</h2><button class="button primary" id="emptyConnect">Open settings</button>${error ? `<p class="form-error">${escapeHtml(error)}</p>` : ""}</div>
    <div class="empty-visual"><div class="field-lines"></div><div class="floating-card one"><span>League ID</span><strong>${escapeHtml(state.leagueId || "Not set")}</strong></div><div class="floating-card two"><span>Team</span><strong>${escapeHtml(state.teamName)}</strong></div></div>
  </div>`;
  document.querySelector("#emptyConnect")?.addEventListener("click", openSetup);
}

function render() {
  if (!state.data || !state.mine) return renderEmpty();
  document.querySelectorAll(".nav-button").forEach((button) => button.classList.toggle("active", button.dataset.page === state.page));
  const titles = { overview: "Team overview", targets: "Trade targets", lab: "Trade lab", league: "League rosters", chat: "Trade chat" };
  pageTitle.textContent = titles[state.page];
  if (state.page === "overview") renderOverview();
  if (state.page === "targets") renderTargets();
  if (state.page === "lab") renderLab();
  if (state.page === "league") renderLeague();
  if (state.page === "chat") renderChat();
}

function renderOverview() {
  const { mine, ranks, window, strategy, targets, needs, strengths } = state.analysis;
  const record = mine.wins || mine.losses ? `${mine.wins}–${mine.losses}` : "Offseason";
  content.innerHTML = `<div class="hero-grid">
    <article class="card team-hero">
      <div class="hero-head">${teamAvatar(mine, "team-avatar")}<div><p class="eyebrow">MY TEAM</p><h2>${escapeHtml(mine.name)}</h2><p>${escapeHtml(mine.manager)} · ${record}</p></div><span class="window-badge">${window}</span></div>
      <div class="hero-metrics">
        <div class="hero-metric"><span class="metric-label">Total dynasty capital ${infoButton("total dynasty capital", "The sum of every rostered player's market value plus your future draft-pick value.")}</span><strong>${fmt(mine.totalValue)}</strong><small>#${ranks.total} in league</small></div>
        <div class="hero-metric"><span class="metric-label">Starting core ${infoButton("starting core", "The combined value of your ten highest-valued players. It is a simple proxy for weekly lineup strength.")}</span><strong>${fmt(mine.starterValue)}</strong><small>#${ranks.starter} in league</small></div>
        <div class="hero-metric"><span class="metric-label">Pick portfolio ${infoButton("pick portfolio", `Estimated value of your ${state.data.league.firstPickSeason}–${state.data.league.firstPickSeason + 2} rookie picks. Future years are discounted 12% per year.`)}</span><strong>${fmt(mine.pickValue)}</strong><small>#${ranks.picks} in league</small></div>
        <div class="hero-metric"><span class="metric-label">Core age ${infoButton("core age", "Average player age weighted by dynasty value, so cornerstone players influence the number more than low-value depth.")}</span><strong>${mine.weightedAge?.toFixed(1) || "—"}</strong><small>value-weighted</small></div>
      </div>
    </article>
    <aside class="card strategy-card"><p class="eyebrow">ROSTER NOTES</p><h3>Next moves</h3>${strategy.map((item) => `<div class="strategy-item"><span class="score">${item.score}</span><div><strong>${item.title}</strong><small>${item.detail}</small></div></div>`).join("")}</aside>
  </div>
  <div class="section-head"><div><p class="eyebrow">TRADE TARGETS</p><h2>Best fits</h2></div><button class="button ghost" data-page="targets">View all</button></div>
  <div class="target-grid">${targets.slice(0, 6).map(targetCard).join("")}</div>
  <div class="section-head"><div><p class="eyebrow">POSITION VALUE</p><h2>Compared with the league</h2></div></div>
  <div class="metric-grid">
    ${[...needs].map(({ pos, ratio }) => `<article class="card metric-card"><span class="metric-label">${pos} value vs. median ${infoButton(`${pos} value versus median`, `Your total ${pos} market value divided by the median ${pos} value in this league.`)}</span><strong>${Math.round(ratio * 100)}%</strong><small>${ratio < .85 ? "Priority need" : ratio > 1.2 ? "Trade from strength" : "Near league balance"}</small></article>`).join("")}
  </div>`;
  bindTargetCards();
  bindPageLinks();
}

function targetCard(target) {
  return `<article class="card target-card" data-target-id="${escapeHtml(target.id)}" data-owner-id="${target.ownerRosterId}" tabindex="0">
    <div class="target-top">${playerPhoto(target)}<div><h3>${escapeHtml(target.name)}</h3><p>${target.position} · ${escapeHtml(target.nflTeam)} · Age ${target.age?.toFixed?.(1) || target.age || "—"}</p></div><div class="fit-score"><strong>${target.score}</strong><span class="metric-label">fit ${infoButton("target fit", "A 0–100 score combining your positional need, the player's age and market trend, overall value, and the other team's depth.")}</span></div></div>
    <div class="value-line"><span class="metric-label value-number"><strong>${fmt(target.value)}</strong>${infoButton("player value", "Current format-adjusted dynasty market value from FantasyCalc.")}</span><span class="trend ${target.trend >= 0 ? "up" : "down"}">${signed(target.trend)} / 30d ${infoButton("30-day trend", "The player's change in FantasyCalc dynasty value over the last 30 days.")}</span></div>
    <div class="reason-tags">${target.reasons.map((reason) => `<span class="tag">${escapeHtml(reason)}</span>`).join("")}</div>
    <div class="target-owner"><span>${escapeHtml(target.owner)}</span><span>Open in Trade Lab</span></div>
  </article>`;
}

function bindTargetCards() {
  document.querySelectorAll(".target-card").forEach((card) => {
    const open = () => openTarget(card.dataset.targetId, Number(card.dataset.ownerId));
    card.addEventListener("click", open);
    card.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") open(); });
  });
}

function openTarget(playerId, ownerRosterId) {
  const target = state.analysis.targets.find((item) => item.id === playerId && item.ownerRosterId === ownerRosterId);
  if (!target) return;
  state.trade.partnerId = ownerRosterId;
  state.trade.get = [{ type: "player", ...target }];
  const outgoing = state.mine.players.find((p) => p.id === target.suggestedOutgoingId);
  state.trade.give = outgoing ? [{ type: "player", ...outgoing }] : [];
  state.page = "lab";
  render();
}

function renderTargets() {
  const positions = ["ALL", "QB", "RB", "WR", "TE"];
  const query = state.targetSearch.toLowerCase();
  const targets = state.analysis.targets.filter((target) => (state.targetFilter === "ALL" || target.position === state.targetFilter) && (!query || `${target.name} ${target.owner}`.toLowerCase().includes(query)));
  const top = state.analysis.targets[0];
  content.innerHTML = `<div class="metric-grid" style="margin-bottom:22px">
    <article class="card metric-card"><span>Top fit</span><strong>${escapeHtml(top?.name || "—")}</strong><small>${top ? `${top.score}/100 target score` : "No targets"}</small></article>
    <article class="card metric-card"><span>Primary need</span><strong>${state.analysis.needs[0].pos}</strong><small>${Math.round(state.analysis.needs[0].ratio * 100)}% of league median</small></article>
    <article class="card metric-card"><span>Tradable strength</span><strong>${state.analysis.strengths[0].pos}</strong><small>${Math.round(state.analysis.strengths[0].ratio * 100)}% of median</small></article>
    <article class="card metric-card"><span>Players scored</span><strong>${state.analysis.targets.length}</strong><small>on other rosters</small></article>
  </div>
  <div class="filter-bar">${positions.map((pos) => `<button class="filter-button ${state.targetFilter === pos ? "active" : ""}" data-filter="${pos}">${pos}</button>`).join("")}<input class="search" id="targetSearch" value="${escapeHtml(state.targetSearch)}" placeholder="Search player or team"></div>
  <div class="target-grid">${targets.map(targetCard).join("") || `<div class="card metric-card"><h3>No matching targets</h3><p>Try another position or search.</p></div>`}</div>`;
  document.querySelectorAll("[data-filter]").forEach((button) => button.addEventListener("click", () => { state.targetFilter = button.dataset.filter; renderTargets(); }));
  document.querySelector("#targetSearch")?.addEventListener("input", (event) => { state.targetSearch = event.target.value; renderTargets(); document.querySelector("#targetSearch")?.focus(); });
  bindTargetCards();
}

function allAssets(team) {
  return [
    ...team.players.filter((p) => p.value > 0).map((p) => ({ type: "player", ...p })),
    ...team.picks.map((p) => ({ type: "pick", ...p, name: `${p.season} Round ${p.round}`, position: "PICK", nflTeam: "Draft capital" }))
  ].sort((a, b) => b.value - a.value);
}

function assetKey(asset) { return `${asset.type}:${asset.id}`; }
function tradeValues() {
  const sideValue = (assets) => {
    const total = assets.reduce((sum, asset) => sum + Number(asset.value || 0), 0);
    const max = Math.max(0, ...assets.map((asset) => Number(asset.value || 0)));
    const consolidation = assets.length > 1 ? Math.round(max * Math.min(.12, .035 * (assets.length - 1))) : 0;
    return { total, adjusted: total + consolidation, consolidation };
  };
  const give = sideValue(state.trade.give);
  const get = sideValue(state.trade.get);
  const max = Math.max(give.adjusted, get.adjusted, 1);
  const fairness = Math.round(clamp(100 - Math.abs(get.adjusted - give.adjusted) / max * 100, 0, 100));
  const delta = get.adjusted - give.adjusted;
  return { give, get, fairness, delta };
}

function renderLab() {
  const partner = state.data.teams.find((team) => team.rosterId === Number(state.trade.partnerId)) || state.data.teams.find((team) => team.rosterId !== state.mine.rosterId);
  state.trade.partnerId = partner?.rosterId || null;
  const mineAssets = allAssets(state.mine);
  const theirAssets = partner ? allAssets(partner) : [];
  const values = tradeValues();
  const verdict = values.fairness >= 90 ? ["Market-balanced", "This is inside a normal negotiation band."] : values.delta > 0 ? ["Value leans Fighting Bills", "Expect the other manager to ask for more."] : ["You’re paying a premium", "Make sure lineup impact justifies the price."];
  content.innerHTML = `<div class="lab-layout">
    <section class="card trade-board">
      <div class="partner-select"><div><p class="eyebrow">BUILD THE DEAL</p><h2>Offer sheet</h2></div><label style="margin:0">Trade partner<select id="partnerSelect">${state.data.teams.filter((team) => team.rosterId !== state.mine.rosterId).map((team) => `<option value="${team.rosterId}" ${team.rosterId === partner?.rosterId ? "selected" : ""}>${escapeHtml(team.name)}</option>`).join("")}</select></label></div>
      <div class="trade-columns">
        <div class="trade-side"><div class="trade-side-head"><h3>Fighting Bills sends</h3><span>${fmt(values.give.adjusted)}</span></div>${assetList("give", state.trade.give)}<div class="asset-picker">${assetPicker("give", mineAssets, state.trade.give)}</div></div>
        <div class="swap-mark">⇄</div>
        <div class="trade-side"><div class="trade-side-head"><h3>${escapeHtml(partner?.name || "Partner")} sends</h3><span>${fmt(values.get.adjusted)}</span></div>${assetList("get", state.trade.get)}<div class="asset-picker">${assetPicker("get", theirAssets, state.trade.get)}</div></div>
      </div>
    </section>
    <aside class="card trade-result"><p class="eyebrow">VALUE</p><h3 class="metric-label">Trade balance ${infoButton("trade balance", "Fairness compares adjusted value on both sides. The best asset receives a small consolidation premium when several pieces are exchanged for one.")}</h3><div class="fairness-ring" style="--score:${values.fairness}"><div><strong>${values.fairness}</strong><span>fairness</span></div></div><div class="verdict"><strong>${verdict[0]}</strong><span>${verdict[1]}</span></div><div class="trade-totals"><div class="trade-total"><span>You send</span><strong>${fmt(values.give.adjusted)}</strong></div><div class="trade-total"><span>You receive</span><strong>${fmt(values.get.adjusted)}</strong></div><div class="trade-total"><span>Difference</span><strong class="${values.delta >= 0 ? "trend up" : "trend down"}">${signed(values.delta)}</strong></div></div><button class="button primary" id="askAboutTrade" style="width:100%" ${!state.trade.give.length && !state.trade.get.length ? "disabled" : ""}>Ask about this trade</button><p style="margin:14px 0 0;color:var(--faint);font-size:12px">Includes a consolidation premium of up to 12%.</p></aside>
  </div>`;
  document.querySelector("#partnerSelect")?.addEventListener("change", (event) => { state.trade.partnerId = Number(event.target.value); state.trade.get = []; renderLab(); });
  document.querySelectorAll("[data-add-side]").forEach((button) => button.addEventListener("click", () => addAsset(button.dataset.addSide, button.dataset.assetKey)));
  document.querySelectorAll("[data-remove-side]").forEach((button) => button.addEventListener("click", () => removeAsset(button.dataset.removeSide, button.dataset.assetKey)));
  document.querySelector("#askAboutTrade")?.addEventListener("click", () => {
    state.messages.push({ role: "user", text: "Evaluate the mock trade currently in Trade Lab. Should Fighting Bills make it, and what counteroffer creates better leverage?" });
    state.page = "chat";
    render();
    sendLatestMessage();
  });
}

function assetList(side, assets) {
  return `<div class="asset-list">${assets.length ? assets.map((asset) => `<div class="asset"><div><strong>${escapeHtml(asset.name)}</strong><small>${asset.type === "pick" ? "Draft pick" : `${asset.position} · ${asset.nflTeam}`}</small></div><strong>${fmt(asset.value)}</strong><button data-remove-side="${side}" data-asset-key="${assetKey(asset)}" aria-label="Remove ${escapeHtml(asset.name)}">×</button></div>`).join("") : `<div style="padding:28px 10px;text-align:center;color:var(--faint)">Select assets below</div>`}</div>`;
}

function assetPicker(side, assets, selected) {
  const keys = new Set(selected.map(assetKey));
  return assets.filter((asset) => !keys.has(assetKey(asset))).map((asset) => `<button class="picker-row" data-add-side="${side}" data-asset-key="${assetKey(asset)}"><span><strong>${escapeHtml(asset.name)}</strong><small>${asset.type === "pick" ? "Draft capital" : `${asset.position} · ${asset.nflTeam}${asset.age ? ` · Age ${asset.age.toFixed?.(1) || asset.age}` : ""}`}</small></span><strong>${fmt(asset.value)}</strong></button>`).join("");
}

function addAsset(side, key) {
  const team = side === "give" ? state.mine : state.data.teams.find((t) => t.rosterId === Number(state.trade.partnerId));
  const asset = allAssets(team).find((item) => assetKey(item) === key);
  if (asset) state.trade[side].push(asset);
  renderLab();
}

function removeAsset(side, key) {
  state.trade[side] = state.trade[side].filter((item) => assetKey(item) !== key);
  renderLab();
}

function renderLeague() {
  const sorted = [...state.data.teams].sort((a, b) => b.totalValue - a.totalValue);
  const maxTotal = Math.max(...sorted.map((team) => team.totalValue), 1);
  content.innerHTML = `<div class="section-head" style="margin-top:0"><div><p class="eyebrow">LEAGUE</p><h2>Roster values</h2></div></div>
  <div class="card league-table"><div class="league-row header"><span>#</span><span>Franchise</span><span class="metric-label">Total ${infoButton("total value", "Player value plus future draft-pick value.")}</span><span class="metric-label">Core ${infoButton("core value", "Value of the roster's ten highest-valued players.")}</span><span class="metric-label">Picks ${infoButton("pick value", `Estimated value of ${state.data.league.firstPickSeason}–${state.data.league.firstPickSeason + 2} rookie picks.`)}</span><span class="metric-label">Age ${infoButton("core age", "Dynasty-value-weighted average age.")}</span><span>Record</span></div>${sorted.map((team, index) => `<div class="league-row ${team.rosterId === state.mine.rosterId ? "mine" : ""}"><span class="rank">${index + 1}</span><div class="team-cell">${teamAvatar(team)}<span><strong>${escapeHtml(team.name)}${team.rosterId === state.mine.rosterId ? " · YOU" : ""}</strong><small>${escapeHtml(team.manager)}</small></span></div><div class="bar-cell"><strong>${fmt(team.totalValue)}</strong><span class="bar"><i style="width:${team.totalValue / maxTotal * 100}%"></i></span></div><strong>${fmt(team.starterValue)}</strong><strong>${fmt(team.pickValue)}</strong><strong>${team.weightedAge?.toFixed(1) || "—"}</strong><strong>${team.wins || team.losses ? `${team.wins}–${team.losses}` : "—"}</strong></div>`).join("")}</div>`;
}

function chatContext() {
  const partner = state.data?.teams.find((team) => team.rosterId === Number(state.trade.partnerId));
  const latestTarget = state.trade.get.find((asset) => asset.type === "player");
  return {
    league: state.data?.league,
    fightingBills: state.mine ? { name: state.mine.name, totalValue: state.mine.totalValue, starterValue: state.mine.starterValue, pickValue: state.mine.pickValue, weightedAge: state.mine.weightedAge, positionValues: state.mine.byPosition, topPlayers: state.mine.players.slice(0, 15).map(compactPlayer) } : null,
    strategy: state.analysis?.strategy,
    target: latestTarget ? state.analysis.targets.find((target) => target.id === latestTarget.id && target.ownerRosterId === partner?.rosterId) : null,
    trade: { partner: partner?.name, give: state.trade.give.map(compactAsset), get: state.trade.get.map(compactAsset), valuation: tradeValues() },
    leagueTeams: state.data?.teams.map((team) => ({ name: team.name, totalValue: team.totalValue, starterValue: team.starterValue, pickValue: team.pickValue, age: team.weightedAge }))
  };
}

function compactPlayer(player) { return { name: player.name, position: player.position, age: player.age, value: player.value, trend30Day: player.trend }; }
function compactAsset(asset) { return { name: asset.name, type: asset.type, position: asset.position, age: asset.age, value: asset.value, trend30Day: asset.trend }; }

function renderChat() {
  const healthLabel = state.chatMode === "openai" ? "ChatGPT" : "Local";
  content.innerHTML = `<div class="chat-layout"><section class="card chat-card"><div class="chat-head"><div><p class="eyebrow">TRADE CHAT</p><h3>Fighting Bills</h3></div><span class="mode-badge">${healthLabel}</span></div><div class="messages" id="messages">${state.messages.map((message) => `<div class="message ${message.role === "user" ? "user" : ""}"><small>${message.role === "user" ? "YOU" : "ANALYSIS"}</small>${escapeHtml(message.text)}</div>`).join("")}</div><form class="chat-form" id="chatForm"><textarea id="chatInput" placeholder="Ask about a player or trade…" required></textarea><button class="button primary">Send</button></form></section>
  <aside class="card prompt-card"><p class="eyebrow">QUICK QUESTIONS</p><div class="prompt-list">${[
    "Which contender should I approach, and what do they need?",
    "Am I positioned to contend or should I re-tool?",
    "Find a younger WR I can acquire without moving my best pick.",
    "What is the strongest counteroffer for my current mock trade?"
  ].map((prompt) => `<button class="prompt-button">${prompt}</button>`).join("")}</div></aside></div>`;
  const messages = document.querySelector("#messages");
  messages.scrollTop = messages.scrollHeight;
  document.querySelector("#chatForm")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const input = document.querySelector("#chatInput");
    const text = input.value.trim();
    if (!text) return;
    state.messages.push({ role: "user", text });
    input.value = "";
    renderChat();
    await sendLatestMessage();
  });
  document.querySelectorAll(".prompt-button").forEach((button) => button.addEventListener("click", () => {
    state.messages.push({ role: "user", text: button.textContent });
    renderChat();
    sendLatestMessage();
  }));
}

async function sendLatestMessage() {
  const latest = [...state.messages].reverse().find((message) => message.role === "user");
  if (!latest) return;
  state.messages.push({ role: "assistant", text: "Analyzing…", pending: true });
  renderChat();
  try {
    const response = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: latest.text, context: chatContext() }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Analyst request failed.");
    state.messages = state.messages.filter((message) => !message.pending);
    state.messages.push({ role: "assistant", text: result.answer });
    state.chatMode = result.mode;
  } catch (error) {
    state.messages = state.messages.filter((message) => !message.pending);
    state.messages.push({ role: "assistant", text: `I couldn’t complete that analysis: ${error.message}` });
  }
  renderChat();
}

function bindPageLinks() {
  document.querySelectorAll("[data-page]").forEach((button) => button.addEventListener("click", () => navigate(button.dataset.page)));
}

function navigate(page) {
  if (!page) return;
  state.page = page;
  render();
}

document.addEventListener("click", (event) => {
  const info = event.target.closest(".info-button");
  if (info) {
    event.preventDefault();
    event.stopPropagation();
    showInfo(info);
    return;
  }
  hideInfo();
  const pageButton = event.target.closest("[data-page]");
  if (pageButton && !pageButton.closest("#content")) navigate(pageButton.dataset.page);
});
document.addEventListener("keydown", (event) => { if (event.key === "Escape") hideInfo(); });
window.addEventListener("scroll", hideInfo, true);
document.querySelector("#openSettings").addEventListener("click", openSetup);
document.querySelector("#openSettingsTop").addEventListener("click", openSetup);
document.querySelector("#refreshButton").addEventListener("click", () => loadLeague({ quiet: true }));

setupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const leagueId = leagueIdInput.value.trim();
  const teamName = teamNameInput.value.trim() || "Fighting Bills";
  if (!/^\d{6,24}$/.test(leagueId)) {
    setupError.textContent = "Enter the numeric league ID from your Sleeper league URL.";
    return;
  }
  state.leagueId = leagueId;
  state.teamName = teamName;
  setupDialog.close();
  loadLeague();
});

async function bootstrap() {
  const [health, config] = await Promise.all([
    fetch("/api/health").then((response) => response.json()).catch(() => ({})),
    fetch("/api/config").then((response) => response.json()).catch(() => ({}))
  ]);
  state.chatMode = health.chat || "local";
  state.leagueId = localStorage.getItem("dynastyRoomLeagueIdV2") || config.leagueId || "";
  state.teamName = localStorage.getItem("dynastyRoomTeamNameV2") || config.teamName || "Fighting Bills";
  if (state.leagueId) loadLeague(); else renderEmpty();
}

bootstrap();
