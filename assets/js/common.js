import { ICONS } from "./icons.js";

export const cfg = window.SITE_CONFIG || {};
export const ROOT = new URL("../../", import.meta.url);

const CODE = cfg.CODE || "";
const PLATFORM = cfg.PLATFORM_NAME || "";
const SITE_NAME = cfg.SITE_NAME || "";

export const href = (path) => new URL(path, ROOT).href;

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

export function safeUrl(url) {
  const value = String(url ?? "").trim();
  return /^https?:\/\//i.test(value) ? value : "#";
}

export function fill(text, extra = {}) {
  const tokens = { CODE, PLATFORM, SITE_NAME, ...extra };
  return String(text ?? "").replace(/\{(\w+)\}/g, (m, key) => (key in tokens ? tokens[key] : m));
}

export async function loadJson(path) {
  const res = await fetch(href(path), { cache: "no-cache" });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

export async function applySettings() {
  try {
    const settings = await loadJson("data/settings.json");
    if (settings && settings.DISCORD_URL) cfg.DISCORD_URL = settings.DISCORD_URL;
  } catch {
    /* settings are optional */
  }
}

const trim = (n) => String(Number(n.toFixed(2)));

export function fmtUsd(n) {
  return "$" + Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function fmtShort(n) {
  if (n >= 1e6) return "$" + trim(n / 1e6) + "M";
  if (n >= 1e3) return "$" + trim(n / 1e3) + "K";
  return "$" + trim(n);
}

export function wagerHtml(n) {
  const [whole, cents] = Number(n)
    .toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .split(".");
  return `<span class="wager"><i>$</i>${whole}<small>.${cents}</small></span>`;
}

export function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function maskName(name) {
  if (!cfg.MASK_NAMES) return name;
  const c = [...name];
  if (c.length <= 2) return name;
  if (c.length <= 4) return c[0] + "*".repeat(c.length - 2) + c[c.length - 1];
  return c.slice(0, 2).join("") + "*".repeat(c.length - 4) + c.slice(-2).join("");
}

const HUES = [
  ["#ff5a70", "#d3102c"],
  ["#ff8e66", "#d9482a"],
  ["#ff7aa8", "#c42d68"],
  ["#f2cd88", "#b98538"],
  ["#c23a4d", "#6a101f"],
  ["#6b5964", "#352a33"]
];

export function playerTile(name, size, cls) {
  let h = 0;
  for (const ch of name) h = (31 * h + ch.charCodeAt(0)) | 0;
  const [hue, lo] = HUES[Math.abs(h) % HUES.length];
  return `<span aria-hidden="true" style="width:${size}px;height:${size}px;--hue:${hue};--hue-lo:${lo}" class="player-tile grid shrink-0 place-items-center ${cls}"><span class="player-mark"></span></span>`;
}

const svg = (key, extra = "") =>
  `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"${extra}><path${key === "clock" ? ' fill-rule="evenodd"' : ""} d="${ICONS[key]}"></path></svg>`;

export const icon = svg;

/* ---------- countdown ---------- */

const pad = (n) => String(n).padStart(2, "0");

function remaining(end) {
  const ms = new Date(end).getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const s = Math.floor(ms / 1000);
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 };
}

function pacific(end) {
  return new Date(end).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" });
}

export function timerHtml(end, title, cls = "") {
  const units = ["Days", "Hours", "Minutes", "Seconds"];
  return `<div role="timer" aria-label="Race ends ${esc(pacific(end))} Pacific" class="rtimer ${cls}" data-end="${esc(end)}">${
    title ? `<span aria-hidden="true" class="rtimer-title">${esc(title)}</span>` : ""
  }<span aria-hidden="true" class="rtimer-line">${units
    .map((u) => `<span class="rtimer-unit"><span class="rtimer-num" data-unit="${u.toLowerCase()}"></span><small>${u}</small></span>`)
    .join("")}</span></div>`;
}

function setDigits(el, text) {
  const current = [...el.children];
  if (current.length !== text.length) {
    el.innerHTML = [...text].map((ch) => `<b class="tick">${ch}</b>`).join("");
    return;
  }
  [...text].forEach((ch, i) => {
    if (current[i].textContent !== ch) {
      const b = document.createElement("b");
      b.className = "tick";
      b.textContent = ch;
      current[i].replaceWith(b);
    }
  });
}

function updateTimers() {
  document.querySelectorAll(".rtimer[data-end]").forEach((timer) => {
    const left = remaining(timer.dataset.end);
    timer.querySelectorAll("[data-unit]").forEach((el) => {
      setDigits(el, left ? pad(left[el.dataset.unit]) : "--");
    });
  });
  document.querySelectorAll("[data-chip-time]").forEach((el) => {
    const left = remaining(el.dataset.chipTime);
    el.textContent = left ? [left.days, left.hours, left.minutes, left.seconds].map(pad).join(":") : "Ended";
  });
}

export function startTimers() {
  updateTimers();
  setInterval(updateTimers, 1000);
}

/* ---------- code chip ---------- */

export function codeChipHtml() {
  return `<button type="button" aria-label="Code ${esc(CODE)} copy" class="codechip"><small>Code</small><span class="codechip-code">${esc(CODE)}</span><span class="codechip-tag">Copy</span><span class="sr-only" aria-live="polite"></span></button>`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function bindCodeChips() {
  document.querySelectorAll(".codechip").forEach((chip) => {
    let timer;
    chip.addEventListener("click", async () => {
      if (!(await copyText(CODE))) return;
      chip.dataset.copied = "";
      chip.setAttribute("aria-label", `Code ${CODE} copied`);
      chip.querySelector(".codechip-tag").textContent = "Copied";
      chip.querySelector(".sr-only").textContent = `Code ${CODE} copied`;
      clearTimeout(timer);
      timer = setTimeout(() => {
        delete chip.dataset.copied;
        chip.setAttribute("aria-label", `Code ${CODE} copy`);
        chip.querySelector(".codechip-tag").textContent = "Copy";
        chip.querySelector(".sr-only").textContent = "";
      }, 1800);
    });
  });
}

/* ---------- shared CTA buttons ---------- */

const FLAG = `<svg viewBox="0 0 28 20" aria-hidden="true" class="btn-flag"><rect width="28" height="20" fill="#fff"></rect>${[0, 5.714285714285714, 11.428571428571429, 17.142857142857142]
  .map((y) => `<rect y="${y}" width="28" height="2.857142857142857" fill="#e0162b"></rect>`)
  .join("")}<rect width="13" height="11.428571428571429" fill="#1b2f7a"></rect>${[2.4, 5.6, 8.8]
  .flatMap((cy) => [2.5, 6.5, 10.5].map((cx) => `<circle cx="${cx}" cy="${cy}" r="0.95" fill="#fff"></circle>`))
  .join("")}</svg>`;

export function playButtonsHtml() {
  const com = `<a href="${esc(safeUrl(cfg.STAKE_COM_URL))}" target="_blank" rel="noopener sponsored" class="btn btn-blue h-14 px-6 text-base">Play on ${esc(PLATFORM)}.com</a>`;
  const us = cfg.STAKE_US_URL
    ? `<a href="${esc(safeUrl(cfg.STAKE_US_URL))}" target="_blank" rel="noopener sponsored" class="btn btn-usa h-14 px-6 text-base">${FLAG}Play on ${esc(PLATFORM)}.us</a>`
    : "";
  return com + us;
}

/* ---------- chrome: header, footer, tab bar ---------- */

const NAV = [
  { path: "leaderboard/", page: "leaderboard", label: "Leaderboard", icon: "trophy" },
  { path: "rewards/", page: "rewards", label: "Rewards", icon: "gift" }
];

function navItem(item, active) {
  const vt = `nav-tab-${item.label.toLowerCase().replace(/\W+/g, "-")}`;
  return `<a ${active ? 'aria-current="page" ' : ""}class="nav-tab" href="${href(item.path)}"><span class="tab-label" style="--vt:${vt}">${svg(item.icon)}<span>${item.label}</span></span>${
    active ? '<span aria-hidden="true" class="nav-ind tab-pill" style="--vt:nav-ind"></span>' : ""
  }</a>`;
}

function brandHtml() {
  return `<a class="brand" aria-label="${esc(SITE_NAME)} home" href="${href("leaderboard/")}"><span class="brand-text">${esc(SITE_NAME)}</span></a>`;
}

function raceChipHtml(pool, end) {
  const short = fmtShort(pool);
  return `<a class="race-chip" aria-label="${esc(short)} ${esc(PLATFORM)} leaderboard, ${esc(fmtUsd(pool))} prize pool" href="${href("leaderboard/")}"><span class="race-chip-text"><strong><b>${esc(short)}</b> <i>${esc(PLATFORM)} </i>leaderboard</strong><span class="race-chip-time">${svg("clock")}<span data-chip-time="${esc(end)}"></span></span></span><img src="${href("assets/art/i-trophy.webp")}" alt="" class="race-chip-art"></a>`;
}

function headerHtml(page, pool, end) {
  const logo = href("assets/logo.png");
  return `<header class="site-header sticky top-0 z-30"><div class="site-bar"><div class="mx-auto grid h-full max-w-[1240px] grid-cols-[auto_1fr] items-center gap-2 px-4 sm:gap-3 sm:px-6 lg:grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)]"><div class="flex items-center gap-3">${brandHtml()}<div class="hidden shrink-0 2xl:block">${raceChipHtml(pool, end)}</div></div><div class="hidden h-full lg:block"><nav aria-label="Main" class="flex h-full items-center"><ul class="nav-dock">${NAV.map((i) => `<li>${navItem(i, i.page === page)}</li>`).join("")}</ul></nav></div><div class="flex items-center justify-end gap-2"><div class="lg:hidden">${raceChipHtml(pool, end)}</div><div class="nav-end"><a href="${esc(safeUrl(cfg.STAKE_COM_URL))}" target="_blank" rel="noopener sponsored" aria-label="Play on ${esc(PLATFORM)}" class="btn btn-blue h-11 shrink-0 px-3 text-sm sm:px-5"><span>Play<span class="hidden sm:inline lg:hidden 2xl:inline"> on</span></span><img src="${logo}" alt="" class="hidden h-[19px] w-auto drop-shadow-[0_2px_0_#ad071d] sm:block lg:hidden 2xl:block"></a></div></div></div></div></header>`;
}

const SOCIAL_ORDER = [
  ["kick", "Kick", "text-kick"],
  ["twitch", "Twitch", "text-twitch"],
  ["youtube", "YouTube", "text-youtube"],
  ["x", "X", "text-fg"],
  ["instagram", "Instagram", "text-instagram"],
  ["tiktok", "TikTok", "text-fg"],
  ["discord", "Discord", "text-discord"]
];

function footerHtml() {
  const socials = { ...cfg.SOCIALS };
  if (!socials.discord) socials.discord = cfg.DISCORD_URL;
  const links = SOCIAL_ORDER.filter(([key]) => socials[key])
    .map(([key, label, color]) => `<li><a href="${esc(safeUrl(socials[key]))}" target="_blank" rel="noopener">${svg(key, ` class="${color}"`)}${label}</a></li>`)
    .join("");
  return `<footer class="foot"><div class="foot-main"><div class="foot-brand">${brandHtml()}<p>Use code <b>${esc(CODE)}</b> on ${esc(PLATFORM)}. Every bet counts toward the leaderboard.</p><div class="hero-ctas foot-ctas">${codeChipHtml()}<a href="${esc(safeUrl(cfg.STAKE_COM_URL))}" target="_blank" rel="noopener sponsored" class="btn btn-blue h-14 px-7 text-base">Play on ${esc(PLATFORM)}</a></div></div><nav aria-label="Footer" class="foot-col"><h2>Explore</h2><ul>${NAV.map((i) => `<li><a href="${href(i.path)}">${i.label}</a></li>`).join("")}</ul></nav><div class="foot-col foot-social"><h2>Follow ${esc(SITE_NAME)}</h2><ul>${links}</ul></div></div><div class="foot-base"><div><span aria-hidden="true" class="foot-age">18+</span><p>18+ only. Gambling can be addictive, so set limits and play responsibly. If it stops being fun, call 1-800-GAMBLER. We are not responsible for losses on any site linked from this page.</p><p class="foot-copy">© ${new Date().getFullYear()} ${esc(SITE_NAME)}</p></div></div></footer>`;
}

function tabBarHtml(page) {
  return `<nav aria-label="Main" class="tab-bar lg:hidden">${NAV.map((i) => navItem(i, i.page === page)).join("")}</nav>`;
}

export function mountChrome({ page, pool, end }) {
  const body = document.body;
  body.insertAdjacentHTML("afterbegin", headerHtml(page, pool, end));
  document.querySelector("main").insertAdjacentHTML("afterend", footerHtml() + tabBarHtml(page));
  const title = document.title;
  document.title = fill(title);
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = fill(meta.content);
  const icon = document.createElement("link");
  icon.rel = "icon";
  icon.href = href("assets/logo.png");
  document.head.appendChild(icon);
}

export function boot() {
  bindCodeChips();
  startTimers();
}
