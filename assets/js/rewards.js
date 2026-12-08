import { applySettings, boot, cfg, codeChipHtml, esc, fmtShort, fmtUsd, href, icon, loadJson, mountChrome, playButtonsHtml, safeUrl, timerHtml } from "./common.js";

function tiersHtml(ladder) {
  let total = 0;
  return ladder
    .map((tier) => {
      total += tier.reward;
      return `<li class="rw-tier"><img src="${href(`assets/ranks/${esc(tier.icon)}.webp`)}" alt="" width="256" height="256" loading="lazy" decoding="async"><h3>${esc(tier.name)}</h3><p class="rw-tier-reward">${fmtUsd(tier.reward)}</p><p class="rw-tier-at">at ${fmtShort(tier.wager)} wagered</p><p class="rw-tier-tag">${fmtUsd(total)} total</p></li>`;
    })
    .join("");
}

function overdriveHtml(od, max) {
  return `<section aria-labelledby="od-heading" class="rw-od"><div class="rw-od-main"><img src="${href(`assets/ranks/${esc(od.icon)}.webp`)}" alt="" width="256" height="239" class="rw-od-badge" loading="lazy"><div class="rw-od-text"><p class="rw-od-kicker">After ${fmtShort(od.after)}</p><h2 id="od-heading" class="rw-od-title">Overdrive</h2><p class="rw-od-line"><b>${fmtUsd(od.reward)}</b> for every <b>${fmtShort(od.step)}</b> you wager, up to ${fmtShort(od.upTo)}</p></div><p class="rw-od-max"><span>Up to</span><b>${fmtUsd(max)}</b><span>a month</span></p></div></section>`;
}

async function main() {
  await applySettings();
  const data = await loadJson("data/rewards.json");
  const ladder = (data.ladder || []).map((t) => ({ ...t, wager: Number(t.wager), reward: Number(t.reward) }));
  const od = { ...data.overdrive };
  ["after", "step", "reward", "upTo"].forEach((k) => (od[k] = Number(od[k])));

  const ladderTotal = ladder.reduce((sum, t) => sum + t.reward, 0);
  const odMax = od.step > 0 ? Math.max(0, Math.floor((od.upTo - od.after) / od.step)) * od.reward : 0;
  const maxMonthly = ladderTotal + odMax;

  let pool = 0;
  let boardEnd = data.resetsAt;
  try {
    const board = await loadJson("data/leaderboard.json");
    pool = Number(board.prizePool) || (board.prizes || []).reduce((a, b) => a + Number(b), 0);
    boardEnd = board.endsAt || boardEnd;
  } catch {
    /* header chip falls back to zero */
  }

  mountChrome({ page: "rewards", pool, end: boardEnd });

  document.getElementById("page").innerHTML = `<div class="mx-auto max-w-[1240px] px-4 pb-20 sm:px-6 lg:px-8"><header class="mx-auto mt-12 flex flex-col items-center text-center sm:mt-16"><div class="lockup-stage"><h1 class="lockup"><span class="lockup-top">Up to <b>${esc(fmtUsd(maxMonthly))}</b> a month</span><span class="lockup-word">Rewards</span></h1></div><div class="hero-ctas lockup-ctas">${codeChipHtml()}${playButtonsHtml()}</div>${timerHtml(data.resetsAt, "Monthly rewards reset in", "mt-10")}</header><section class="rw-me rw-claim" aria-label="Claim your bonus"><div class="rw-me-empty"><p>${esc(data.claimText || "To Claim Bonus")}</p><a href="${esc(safeUrl(cfg.DISCORD_URL))}" target="_blank" rel="noopener" class="btn rw-discord-btn h-12 px-6 text-base">${icon("discord", ' class="size-5"')} Join the Discord</a></div></section><section aria-labelledby="ladder-heading" class="rw-ladder-wrap"><h2 id="ladder-heading" class="rw-h2">The ladder</h2><ol class="rw-ladder">${tiersHtml(ladder)}</ol></section>${overdriveHtml(od, odMax)}</div>`;

  boot();
}

main().catch((err) => {
  console.error(err);
  document.getElementById("page").innerHTML = `<p class="mx-auto mt-24 max-w-xl px-4 text-center text-muted">Could not load data/rewards.json. Check the file for typos and make sure the site is opened through a web server.</p>`;
});
