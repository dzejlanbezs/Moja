import { applySettings, boot, codeChipHtml, esc, fill, fmtUsd, href, loadJson, maskName, mountChrome, ordinal, playButtonsHtml, playerTile, timerHtml, wagerHtml } from "./common.js";

const TONES = ["gold", "silver", "bronze"];
const SIZES = [
  [100, 88],
  [84, 60],
  [84, 60]
];
const RTP_ROWS = [
  ["98%", "2%", 1],
  ["98.5%", "1.5%", 0.75],
  ["99%", "1%", 0.5],
  ["99.5%", "0.5%", 0.25]
];

const crowned = (name, rank, d, cls) =>
  `<span style="--d:${d}px" class="crowned ${cls}">${playerTile(name, d, "crowned-pfp")}<img src="${href(`assets/art/crown-wrap-${TONES[rank - 1]}.webp`)}" alt="" width="640" height="430" class="crowned-wrap"><span aria-hidden="true" class="hexbadge jcard-rank">${rank}</span></span>`;

function podiumHtml(places, prizes) {
  return `<ol class="podium">${TONES.map((tone, i) => {
    const rank = i + 1;
    const player = places[i];
    const name = player ? maskName(player.name) : "Open spot";
    const prize = prizes[i] || 0;
    return `<li data-tone="${tone}" data-rank="${rank}" class="pod"><span aria-hidden="true" class="pod-bg"></span>${crowned(player ? player.name : "?", rank, SIZES[i][0], "hidden sm:block")}${crowned(player ? player.name : "?", rank, SIZES[i][1], "sm:hidden")}<p class="pod-name ${player ? "" : "text-dim"}"><span class="sr-only">${ordinal(rank)} place: </span>${esc(name)}</p><p class="pod-wager"><small>Wagered</small>${player ? wagerHtml(player.wagered) : "–"}</p><p class="pod-plate"><span class="sr-only">Reward </span>${prize > 0 ? fmtUsd(prize) : "–"}</p></li>`;
  }).join("")}</ol>`;
}

function ladderHtml(places, prizes) {
  const rows = places
    .slice(3)
    .map((player, i) => {
      const rank = i + 4;
      const prize = prizes[rank - 1] || 0;
      return `<li data-paid="${prize > 0}" data-rank="${rank}" class="ladder-row"><span aria-hidden="true" class="ladder-hex"><svg viewBox="0 0 28 30"><path d="M14 1.2 25.6 7.9v14.2L14 28.8 2.4 22.1V7.9Z" stroke-linejoin="round"></path></svg><b>${rank}</b></span><span class="flex min-w-0 items-center gap-3">${playerTile(player.name, 30, "board-pfp")}<span class="min-w-0"><span class="sr-only">${ordinal(rank)} place: </span><span class="ladder-name ">${esc(maskName(player.name))}</span><span class="mt-0.5 block text-xs sm:hidden">${wagerHtml(player.wagered)}</span></span></span><span class="ladder-wager hidden sm:block"><span class="sr-only">Wagered </span>${wagerHtml(player.wagered)}</span><span class="ladder-prize"><span class="sr-only">Reward </span>${prize > 0 ? fmtUsd(prize) : "–"}</span></li>`;
    })
    .join("");
  if (!rows) return "";
  return `<div class="mt-14 w-full text-left"><div class="ladder"><div aria-hidden="true" class="ladder-head"><span>#</span><span>Player</span><span class="hidden sm:block">Wagered</span><span>Reward</span></div><ol start="4" class="ladder-list">${rows}</ol></div></div>`;
}

function rulesKeyHtml(label) {
  return `<button type="button" class="btn btn-dark rules-key h-12 px-5 text-sm" data-open-rules><img src="${href("assets/art/i-shield.webp")}" alt="" width="215" height="256" class="rules-key-art">${esc(label)}<span class="rules-key-tag">98% RTP</span></button>`;
}

function rulesDialogHtml(rules) {
  return `<dialog class="rules-dialog" aria-labelledby="rules-title"><div class="rules-panel"><div class="rules-top"><h2 id="rules-title">Leaderboard rules</h2><button type="button" aria-label="Close" class="rules-x" data-close-rules><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></path></svg></button></div><ol class="rules-list">${rules
    .map((r, i) => `<li><span aria-hidden="true">${i + 1}</span><p>${esc(r)}</p></li>`)
    .join("")}</ol><h3 class="rules-h3">How wagers are weighted</h3><p class="rules-note">Every wager is adjusted to a standard 98% RTP. A game with a lower house edge counts for less, in proportion to its edge:</p><p class="rules-formula">Counted wager = wager × house edge ÷ 2%</p><table class="rules-table"><thead><tr><th scope="col">Game RTP</th><th scope="col">House edge</th><th scope="col">Counts</th><th scope="col">$1,000 bet counts as</th></tr></thead><tbody>${RTP_ROWS.map(
    ([rtp, edge, share]) => `<tr><td>${rtp}</td><td>${edge}</td><td>${Math.round(share * 100)}%</td><td>$${(1000 * share).toLocaleString("en-US")}</td></tr>`
  ).join("")}</tbody></table></div></dialog>`;
}

function bindRules() {
  const dialog = document.querySelector(".rules-dialog");
  const close = () => dialog.open && dialog.close();
  document.querySelectorAll("[data-open-rules]").forEach((btn) =>
    btn.addEventListener("click", () => {
      dialog.showModal();
      document.body.style.overflow = "hidden";
    })
  );
  dialog.querySelector("[data-close-rules]").addEventListener("click", close);
  dialog.addEventListener("click", (e) => e.target === dialog && close());
  dialog.addEventListener("close", () => (document.body.style.overflow = ""));
}

function ruleCardsHtml(cards, period) {
  return `<ul class="rules">${cards
    .map((c) => `<li class="rule"><img src="${href(`assets/art/i-${esc(c.icon)}.webp`)}" alt="" width="256" height="256" loading="lazy" class="rule-art"><p>${esc(fill(c.text, { PERIOD: period }))}</p></li>`)
    .join("")}</ul>`;
}

async function main() {
  await applySettings();
  const data = await loadJson("data/leaderboard.json");
  const prizes = (data.prizes || []).map(Number);
  const places = [...(data.players || [])]
    .filter((p) => p && p.name)
    .map((p) => ({ name: String(p.name), wagered: Number(p.wagered) || 0 }))
    .sort((a, b) => b.wagered - a.wagered)
    .slice(0, Math.max(prizes.length, 3));
  const pool = Number(data.prizePool) || prizes.reduce((a, b) => a + b, 0);
  const rules = (data.rules || []).map((r) => fill(r, { PERIOD: data.period }));

  mountChrome({ page: "leaderboard", pool, end: data.endsAt });

  document.getElementById("page").innerHTML = `<div class="mx-auto max-w-[1240px] px-4 pb-4 sm:px-6 lg:px-8"><section aria-labelledby="race-heading" class="relative mx-auto mt-12 flex max-w-[1000px] flex-col items-center text-center sm:mt-16"><div class="lockup-stage"><h1 id="race-heading" class="lockup"><span class="lockup-top"><b>${esc(fmtUsd(pool))}</b> Monthly</span><span class="lockup-word">Leaderboard</span></h1><div class="hero-ctas lockup-ctas">${codeChipHtml()}${playButtonsHtml()}</div></div><div class="mt-14 w-full text-left sm:mt-16">${podiumHtml(places, prizes)}</div>${timerHtml(data.endsAt, "Leaderboard ends in", "mt-10 sm:mt-12")}<div class="mt-6 flex justify-center">${rulesKeyHtml("Rules")}</div>${ladderHtml(places, prizes)}</section><section aria-labelledby="rules-heading" class="mx-auto mt-28 max-w-[1000px]"><h2 id="rules-heading" class="race-name text-center">Race <em>rules</em></h2>${ruleCardsHtml(data.ruleCards || [], data.period)}<div class="mt-8 flex justify-center">${rulesKeyHtml("Full rules and wager weighting")}</div></section>${rulesDialogHtml(rules)}</div>`;

  bindRules();
  boot();
}

main().catch((err) => {
  console.error(err);
  document.getElementById("page").innerHTML = `<p class="mx-auto mt-24 max-w-xl px-4 text-center text-muted">Could not load data/leaderboard.json. Check the file for typos and make sure the site is opened through a web server.</p>`;
});
