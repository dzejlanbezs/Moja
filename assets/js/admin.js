import { cfg, fmtUsd, href } from "./common.js";

const ICONS = ["bronze", "silver", "gold", "platinum", "diamond", "infernal", "infernal-diamond"];
const root = document.getElementById("admin");

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else if (key === "value") {
      el.defaultValue = String(value);
      el.value = String(value);
    }
    else el.setAttribute(key, value === true ? "" : value);
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(String(child)));
  }
  return el;
}

async function api(method, path, body) {
  const res = await fetch(href("api/admin/" + path), {
    method,
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

function status() {
  const el = h("p", { class: "ap-status", role: "status", "aria-live": "polite" });
  el.set = (text, kind = "") => {
    el.textContent = text;
    el.dataset.kind = kind;
  };
  return el;
}

function field(label, input) {
  return h("label", { class: "ap-field" }, h("span", {}, label), input);
}

function toLocalInput(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function dateField(label, iso) {
  const input = h("input", { type: "datetime-local", value: toLocalInput(iso), required: true });
  const hint = h("small", { class: "ap-hint" });
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const refresh = () => {
    const d = new Date(input.value);
    hint.textContent = Number.isNaN(d.getTime()) ? "" : `Your time zone (${zone}). In UTC: ${d.toISOString().replace("T", " ").slice(0, 16)}`;
  };
  input.addEventListener("input", refresh);
  refresh();
  const wrap = field(label, input);
  wrap.append(hint);
  wrap.iso = () => {
    const d = new Date(input.value);
    if (Number.isNaN(d.getTime())) throw new Error(`${label}: pick a date and time`);
    return d.toISOString();
  };
  return wrap;
}

function numberInput(value, extra = {}) {
  return h("input", { type: "number", inputmode: "decimal", min: "0", step: "any", value: value ?? "", ...extra });
}

function removeButton(label, onclick) {
  return h("button", { type: "button", class: "ap-x", "aria-label": label, title: label, onclick }, "×");
}

/* ---------- login ---------- */

function renderLogin(message = "") {
  const msg = status();
  const password = h("input", { type: "password", autocomplete: "current-password", required: true, "aria-label": "Password", id: "password" });
  const form = h(
    "form",
    {
      class: "ap-card",
      onsubmit: async (e) => {
        e.preventDefault();
        msg.set("Signing in…");
        try {
          await api("POST", "login", { password: password.value });
          await renderPanel();
        } catch (err) {
          password.value = "";
          msg.set(err.message, "error");
        }
      }
    },
    h("h1", {}, "Admin"),
    field("Password", password),
    h("button", { type: "submit", class: "btn btn-blue h-12 px-6 text-base" }, "Sign in"),
    msg
  );
  if (message) msg.set(message, "error");
  root.replaceChildren(h("div", { class: "ap ap-login" }, form));
  password.focus();
}

/* ---------- leaderboard section ---------- */

function leaderboardCard(lb, onSaved) {
  const state = {
    players: (lb.players || []).map((p) => ({ name: p.name, wagered: p.wagered })),
    prizes: (lb.prizes || []).map(Number)
  };
  const ends = dateField("Leaderboard ends", lb.endsAt);
  const period = h("input", { type: "text", maxlength: "60", value: lb.period || "" });
  const playerRows = h("div", { class: "ap-rows" });
  const prizeRows = h("div", { class: "ap-rows" });
  const total = h("p", { class: "ap-total" });
  const msg = status();

  const rankOf = (player) => {
    const sorted = [...state.players].sort((a, b) => (Number(b.wagered) || 0) - (Number(a.wagered) || 0));
    return sorted.indexOf(player) + 1;
  };

  const updateRanks = () => {
    [...playerRows.querySelectorAll("[data-rank]")].forEach((el, i) => (el.textContent = rankOf(state.players[i])));
  };

  const drawPlayers = () => {
    playerRows.replaceChildren(
      h("div", { class: "ap-row players head", "aria-hidden": "true" }, h("span", {}, "Rank"), h("span", {}, "Player name"), h("span", {}, "Wagered ($)"), h("span")),
      ...state.players.map((p, i) =>
        h(
          "div",
          { class: "ap-row players" },
          h("span", { class: "ap-rank", "data-rank": "1", title: "Rank by wager" }, rankOf(p)),
          h("input", { type: "text", maxlength: "40", value: p.name, "aria-label": `Player ${i + 1} name`, oninput: (e) => (p.name = e.target.value) }),
          h("input", {
            type: "number",
            class: "ap-wager",
            inputmode: "decimal",
            min: "0",
            step: "0.01",
            value: p.wagered,
            "aria-label": `Player ${i + 1} wager`,
            oninput: (e) => {
              p.wagered = e.target.value;
              updateRanks();
            }
          }),
          removeButton(`Remove ${p.name || "player"}`, () => {
            state.players.splice(i, 1);
            drawPlayers();
          })
        )
      )
    );
  };

  const drawPrizes = () => {
    prizeRows.replaceChildren(
      ...state.prizes.map((amount, i) =>
        h(
          "div",
          { class: "ap-row prizes" },
          h("span", { class: "ap-rank" }, i + 1),
          numberInput(amount, {
            "aria-label": `Prize for place ${i + 1}`,
            oninput: (e) => {
              state.prizes[i] = e.target.value;
              drawTotal();
            }
          })
        )
      )
    );
    drawTotal();
  };

  const drawTotal = () => {
    total.textContent = `Prize pool: ${fmtUsd(state.prizes.reduce((sum, p) => sum + (Number(p) || 0), 0))} across ${state.prizes.length} places`;
  };

  drawPlayers();
  drawPrizes();

  return h(
    "section",
    { class: "ap-card", "aria-labelledby": "lb-title" },
    h("h2", { id: "lb-title" }, "Leaderboard"),
    h("div", { class: "ap-grid" }, ends, field("Period label (Race rules card)", period)),
    h("h3", {}, "Players"),
    h("p", { class: "ap-hint" }, "The public leaderboard sorts players by wager automatically, so the order here does not matter."),
    playerRows,
    h(
      "div",
      { class: "ap-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn btn-dark",
          onclick: () => {
            state.players.push({ name: "", wagered: "0" });
            drawPlayers();
            playerRows.querySelector(".ap-row:last-child input")?.focus();
          }
        },
        "Add player"
      )
    ),
    h("h3", {}, "Prize per place"),
    prizeRows,
    h(
      "div",
      { class: "ap-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn btn-dark",
          onclick: () => {
            state.prizes.push(state.prizes[state.prizes.length - 1] || 0);
            drawPrizes();
          }
        },
        "Add place"
      ),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-dark",
          onclick: () => {
            if (state.prizes.length > 3) {
              state.prizes.pop();
              drawPrizes();
            }
          }
        },
        "Remove last place"
      ),
      total
    ),
    h(
      "div",
      { class: "ap-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn btn-blue",
          id: "save-leaderboard",
          onclick: async () => {
            try {
              const body = {
                endsAt: ends.iso(),
                period: period.value,
                prizes: state.prizes.map((p) => (p === "" ? NaN : Number(p))),
                players: state.players.map((p) => ({ name: p.name, wagered: p.wagered === "" ? NaN : Number(p.wagered) }))
              };
              msg.set("Saving…");
              const saved = await api("PUT", "leaderboard", body);
              onSaved(saved.leaderboard);
              msg.set("Leaderboard saved. Visitors see it on their next refresh.", "ok");
            } catch (err) {
              msg.set(err.message, "error");
            }
          }
        },
        "Save leaderboard"
      ),
      h("a", { class: "ap-link", href: href("leaderboard/"), target: "_blank", rel: "noopener" }, "Open leaderboard"),
      msg
    )
  );
}

/* ---------- rewards section ---------- */

function rewardsCard(rw) {
  const state = {
    ladder: (rw.ladder || []).map((t) => ({ ...t })),
    od: { ...rw.overdrive }
  };
  const resets = dateField("Monthly rewards reset", rw.resetsAt);
  const claimText = h("input", { type: "text", maxlength: "80", value: rw.claimText || "" });
  const tierRows = h("div", { class: "ap-rows" });
  const msg = status();

  const iconSelect = (value, onchange, label) =>
    h("select", { "aria-label": label, onchange: (e) => onchange(e.target.value) }, ICONS.map((id) => h("option", { value: id, selected: id === value }, id)));

  const drawTiers = () => {
    tierRows.replaceChildren(
      h("div", { class: "ap-row tiers head", "aria-hidden": "true" }, h("span", {}, "Icon"), h("span", {}, "Name"), h("span", {}, "Wager needed ($)"), h("span", {}, "Reward ($)"), h("span")),
      ...state.ladder.map((t, i) =>
        h(
          "div",
          { class: "ap-row tiers" },
          iconSelect(t.icon, (v) => (t.icon = v), `Tier ${i + 1} icon`),
          h("input", { type: "text", maxlength: "40", value: t.name, "aria-label": `Tier ${i + 1} name`, oninput: (e) => (t.name = e.target.value) }),
          numberInput(t.wager, { "aria-label": `Tier ${i + 1} wager`, oninput: (e) => (t.wager = e.target.value) }),
          numberInput(t.reward, { "aria-label": `Tier ${i + 1} reward`, oninput: (e) => (t.reward = e.target.value) }),
          removeButton(`Remove ${t.name || "tier"}`, () => {
            state.ladder.splice(i, 1);
            drawTiers();
          })
        )
      )
    );
  };
  drawTiers();

  const odField = (label, key) => field(label, numberInput(state.od[key], { "aria-label": `Overdrive ${label}`, oninput: (e) => (state.od[key] = e.target.value) }));

  return h(
    "section",
    { class: "ap-card", "aria-labelledby": "rw-title" },
    h("h2", { id: "rw-title" }, "Rewards"),
    h("div", { class: "ap-grid" }, resets, field("Text above the Discord button", claimText)),
    h("h3", {}, "The ladder"),
    h("p", { class: "ap-hint" }, "Running totals and the monthly maximum are calculated automatically. Tiers are sorted by wager when you save."),
    tierRows,
    h(
      "div",
      { class: "ap-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn btn-dark",
          onclick: () => {
            const last = state.ladder[state.ladder.length - 1];
            state.ladder.push({ icon: last ? last.icon : ICONS[0], name: "New tier", wager: last ? Number(last.wager) * 2 : 1000, reward: 0 });
            drawTiers();
          }
        },
        "Add tier"
      )
    ),
    h("h3", {}, "Overdrive"),
    h(
      "div",
      { class: "ap-grid" },
      field("Icon", iconSelect(state.od.icon, (v) => (state.od.icon = v), "Overdrive icon")),
      odField("After wager ($)", "after"),
      odField("Reward ($)", "reward"),
      odField("For every ($ wagered)", "step"),
      odField("Up to ($ wagered)", "upTo")
    ),
    h(
      "div",
      { class: "ap-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn btn-blue",
          id: "save-rewards",
          onclick: async () => {
            try {
              const n = (v) => (v === "" ? NaN : Number(v));
              const body = {
                resetsAt: resets.iso(),
                claimText: claimText.value,
                ladder: state.ladder.map((t) => ({ icon: t.icon, name: t.name, wager: n(t.wager), reward: n(t.reward) })),
                overdrive: { icon: state.od.icon, after: n(state.od.after), step: n(state.od.step), reward: n(state.od.reward), upTo: n(state.od.upTo) }
              };
              msg.set("Saving…");
              const saved = await api("PUT", "rewards", body);
              state.ladder = saved.rewards.ladder.map((t) => ({ ...t }));
              drawTiers();
              msg.set("Rewards saved.", "ok");
            } catch (err) {
              msg.set(err.message, "error");
            }
          }
        },
        "Save rewards"
      ),
      h("a", { class: "ap-link", href: href("rewards/"), target: "_blank", rel: "noopener" }, "Open rewards"),
      msg
    )
  );
}

/* ---------- settings section ---------- */

function settingsCard(settings) {
  const discord = h("input", { type: "url", maxlength: "300", placeholder: cfg.DISCORD_URL || "https://discord.gg/…", value: settings.DISCORD_URL || "" });
  const msg = status();
  return h(
    "section",
    { class: "ap-card", "aria-labelledby": "st-title" },
    h("h2", { id: "st-title" }, "Settings"),
    field("Discord invite link", discord),
    h("p", { class: "ap-hint" }, "Used by the JOIN THE DISCORD button and the footer. Leave empty to use the link from ", h("b", {}, "config/site.js"), "."),
    h(
      "div",
      { class: "ap-actions" },
      h(
        "button",
        {
          type: "button",
          class: "btn btn-blue",
          id: "save-settings",
          onclick: async () => {
            try {
              msg.set("Saving…");
              await api("PUT", "settings", { DISCORD_URL: discord.value });
              msg.set("Settings saved.", "ok");
            } catch (err) {
              msg.set(err.message, "error");
            }
          }
        },
        "Save settings"
      ),
      msg
    )
  );
}

/* ---------- panel ---------- */

async function renderPanel() {
  let data;
  try {
    data = await api("GET", "data");
  } catch (err) {
    if (err.status === 401) return renderLogin();
    throw err;
  }
  const bar = h(
    "header",
    { class: "ap-bar" },
    h(
      "div",
      {},
      h("span", { class: "brand-text" }, cfg.SITE_NAME || "Admin"),
      h("span", { class: "ap-tag" }, "Admin"),
      h("span", { class: "ap-spacer" }),
      h("a", { href: href("leaderboard/") }, "View site"),
      h(
        "button",
        {
          type: "button",
          class: "btn btn-dark h-10 px-4 text-sm",
          id: "logout",
          onclick: async () => {
            await api("POST", "logout", {}).catch(() => {});
            renderLogin();
          }
        },
        "Sign out"
      )
    )
  );
  root.replaceChildren(
    h("div", { class: "ap" }, bar, h("main", { class: "ap-main" }, leaderboardCard(data.leaderboard, () => {}), rewardsCard(data.rewards), settingsCard(data.settings)))
  );
}

async function init() {
  try {
    const session = await api("GET", "session");
    if (session.authenticated) return await renderPanel();
    renderLogin();
  } catch (err) {
    root.replaceChildren(h("div", { class: "ap ap-login" }, h("div", { class: "ap-card" }, h("h1", {}, "Admin"), h("p", { class: "ap-hint", role: "alert" }, err.message))));
  }
}

init();
