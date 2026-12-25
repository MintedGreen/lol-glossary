"use strict";

const LANGS = [
  { id: "zh_TW", html: "zh-Hant-TW", label: "繁中" },
  { id: "en", html: "en", label: "EN" },
  { id: "ko", html: "ko", label: "한국어" },
];

const CATEGORIES = [
  { id: "champion", label: "英雄", en: "Champion" },
  { id: "item", label: "道具", en: "Item" },
  { id: "summoner_spell", label: "召喚師技能", en: "Summoner Spell" },
  { id: "rune", label: "符文", en: "Rune" },
];

const TIERS = [
  { id: "starter", label: "起始", en: "Starter" },
  { id: "boots", label: "鞋子", en: "Boots" },
  { id: "basic", label: "基礎", en: "Basic" },
  { id: "epic", label: "史詩", en: "Epic" },
  { id: "legendary", label: "傳說", en: "Legendary" },
  { id: "consumable", label: "消耗品", en: "Consumable" },
  { id: "trinket", label: "飾品", en: "Trinket" },
];

const TREE_ORDER = ["8000", "8100", "8200", "8400", "8300"];

// Per-category parameters used by links made before the redesign.
const OLD_PARAMS = { ch: "champion", r: "rune", s: "summoner_spell", i: "item" };

const $ = (id) => document.getElementById(id);
const phone = window.matchMedia("(max-width: 639px)");

const state = { query: "", category: "", tier: "", selected: "", view: "list", lang: "zh_TW" };
let entries = [];
let byKey = new Map();
let lastFocus = null;

/* ---------- helpers ---------- */

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const keyOf = (entry) => `${entry.category}:${entry.id}`;
const categoryOf = (entry) => CATEGORIES.find((c) => c.id === entry.category);
const tierOf = (entry) => TIERS.find((t) => t.id === entry.item_tier);

// Drops case, spaces and punctuation, so "khazix" finds "Kha'Zix".
const IGNORED = /[\s'’.,:：·・&\-!！()（）]/;
const normalize = (text) =>
  [...String(text ?? "").toLowerCase()].filter((c) => !IGNORED.test(c)).join("");

function load(name, allowed, fallback) {
  try {
    const value = localStorage.getItem(name);
    return allowed.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function save(name, value) {
  try {
    localStorage.setItem(name, value);
  } catch {
    /* Storage can be blocked; the choice just isn't remembered. */
  }
}

// Marks the matching part of a name, ignoring the same characters as normalize().
function highlight(text, query) {
  const source = String(text ?? "");
  if (!query) return escapeHtml(source);
  const chars = [...source];
  const kept = [];
  let flat = "";
  chars.forEach((char, index) => {
    if (IGNORED.test(char)) return;
    for (const lower of char.toLowerCase()) {
      flat += lower;
      for (let i = 0; i < lower.length; i++) kept.push(index);
    }
  });
  const at = flat.indexOf(query);
  if (at < 0) return escapeHtml(source);
  const from = kept[at];
  const to = kept[at + query.length - 1] + 1;
  const part = (a, b) => escapeHtml(chars.slice(a, b).join(""));
  return `${part(0, from)}<mark>${part(from, to)}</mark>${part(to)}`;
}

/* ---------- search ---------- */

function prepare(entry) {
  const names = LANGS.map((l) => entry[l.id]).filter(Boolean);
  const category = categoryOf(entry);
  const tier = tierOf(entry);
  entry.search = {
    names: names.map(normalize),
    words: names.flatMap((n) => n.split(/[\s\-:：]+/).map(normalize)),
    ids: [normalize(entry.id), normalize(entry.key)],
    titles: LANGS.map((l) => normalize(entry[`title_${l.id}`])).filter(Boolean),
    groups: [
      category.label, category.en, tier?.label, tier?.en,
      ...LANGS.map((l) => entry[`tree_${l.id}`]),
    ].filter(Boolean).map(normalize),
    spells: (entry.spells ?? []).map((s) => LANGS.map((l) => normalize(s[l.id]))),
  };
}

// Lower is better; -1 means no match.
function score(entry, q) {
  const s = entry.search;
  if (s.names.includes(q)) return 0;
  if (s.names.some((n) => n.startsWith(q))) return 1;
  if (s.words.some((w) => w.startsWith(q))) return 2;
  if (s.names.some((n) => n.includes(q))) return 3;
  if (s.ids.includes(q)) return 4;
  if (s.titles.some((t) => t.includes(q))) return 5;
  if (s.spells.some((names) => names.some((n) => n.includes(q)))) return 6;
  if (s.groups.some((g) => g.startsWith(q))) return 7;
  return -1;
}

function sortEntries(a, b) {
  if (a.category === "rune" && b.category === "rune") {
    return (
      TREE_ORDER.indexOf(a.tree_id) - TREE_ORDER.indexOf(b.tree_id) ||
      a.slot - b.slot ||
      a.slot_order - b.slot_order
    );
  }
  return a.en.localeCompare(b.en, "en");
}

function findMatches() {
  const q = normalize(state.query);
  const raw = state.query.trim();
  if (!raw) return { q: "", hits: [...entries].sort(sortEntries) };
  if (!q) return { q: "", hits: [] };
  const ranked = [];
  for (const entry of entries) {
    const rank = score(entry, q);
    if (rank >= 0) ranked.push({ entry, rank });
  }
  ranked.sort((a, b) => a.rank - b.rank || sortEntries(a.entry, b.entry));
  return { q, hits: ranked.map((r) => r.entry) };
}

/* ---------- URL ---------- */

function readUrl() {
  const params = new URLSearchParams(location.search);
  const pick = (value, list) => (list.some((x) => x.id === value) ? value : "");
  state.query = params.get("q") ?? "";
  state.category = pick(params.get("cat"), CATEGORIES);
  state.tier = state.category === "item" ? pick(params.get("t"), TIERS) : "";
  state.selected = params.get("e") ?? "";
  for (const [name, category] of Object.entries(OLD_PARAMS)) {
    if (!state.selected && params.get(name)) state.selected = `${category}:${params.get(name)}`;
  }
  if (!byKey.has(state.selected)) state.selected = "";
}

function writeUrl(push) {
  const params = new URLSearchParams();
  if (state.query.trim()) params.set("q", state.query.trim());
  if (state.category) params.set("cat", state.category);
  if (state.tier) params.set("t", state.tier);
  if (state.selected) params.set("e", state.selected);
  const text = params.toString();
  const url = text ? `?${text}` : location.pathname;
  try {
    history[push ? "pushState" : "replaceState"](null, "", url);
  } catch {
    /* Opened straight from disk: the page works without shareable links. */
  }
}

/* ---------- list ---------- */

const img = (src, size, className = "") =>
  `<img class="${className}" src="${escapeHtml(src)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" />`;

const icon = (entry, size) => img(entry.icon, size, entry.category === "rune" ? "round" : "");

const nameCells = (source, q) =>
  LANGS.map((l) => `<span class="n-${l.id}" lang="${l.html}">${highlight(source[l.id] || "—", q)}</span>`).join("");

// Says why a champion is listed when only its title or an ability matched.
function matchNote(entry, q) {
  if (!q || entry.search.names.some((n) => n.includes(q))) return "";
  if (entry.search.titles.some((t) => t.includes(q))) {
    const title = { zh_TW: entry.title_zh_TW, en: entry.title_en, ko: entry.title_ko };
    return `<span class="why"><b>稱號</b>${nameCells(title, q)}</span>`;
  }
  return entry.search.spells
    .map((names, i) =>
      names.some((n) => n.includes(q))
        ? `<span class="why"><b>${escapeHtml(entry.spells[i].key)}</b>${nameCells(entry.spells[i], q)}</span>`
        : "")
    .join("");
}

const current = (entry) => (keyOf(entry) === state.selected ? ' aria-current="true"' : "");

const row = (entry, q) => `
  <button type="button" class="row" data-key="${escapeHtml(keyOf(entry))}"${current(entry)}>
    ${icon(entry, 40)}<span class="names">${nameCells(entry, q)}</span>${matchNote(entry, q)}
  </button>`;

const tile = (entry, q) => `
  <button type="button" class="tile" data-key="${escapeHtml(keyOf(entry))}"${current(entry)}
    aria-label="${escapeHtml(LANGS.map((l) => entry[l.id]).join(" · "))}">
    ${icon(entry, 56)}<span class="n-zh_TW">${highlight(entry.zh_TW, q)}</span><span class="n-en" lang="en">${highlight(entry.en, q)}</span>
  </button>`;

function group(title, list, q, extra = "") {
  const grid = state.view === "grid";
  const body = grid
    ? `<div class="grid">${list.map((e) => tile(e, q)).join("")}</div>`
    : `<div class="rows">${list.map((e) => row(e, q)).join("")}</div>`;
  return `<section class="group"><h2>${extra}${title}<small>${list.length}</small></h2>${body}</section>`;
}

const treeTitle = (rune) =>
  `${escapeHtml(rune.tree_zh_TW)} <span class="alt"><span lang="en">${escapeHtml(rune.tree_en)}</span> · <span lang="ko">${escapeHtml(rune.tree_ko)}</span></span>`;

const treesIn = (list) =>
  [...new Set([...TREE_ORDER, ...list.map((r) => r.tree_id)])]
    .map((id) => list.filter((r) => r.tree_id === id))
    .filter((runes) => runes.length);

// The in-game layout: one column per path, one line per slot.
function runeTrees(list, q) {
  return `<div class="trees">${treesIn(list)
    .map((runes) => {
      const slots = [...new Set(runes.map((r) => r.slot))].sort();
      return `<section class="tree"><h2>${img(runes[0].tree_icon, 24, "tree-icon")}<span>${treeTitle(runes[0])}</span></h2>
        ${slots.map((slot) => `<div class="slot">${runes.filter((r) => r.slot === slot).map((r) => tile(r, q)).join("")}</div>`).join("")}
      </section>`;
    })
    .join("")}</div>`;
}

function renderResults() {
  const { q, hits } = findMatches();
  const inCategory = hits.filter((e) => !state.category || e.category === state.category);
  const shown = inCategory.filter((e) => !state.tier || e.item_tier === state.tier);
  const searching = Boolean(state.query.trim());

  const tab = (id, label, count) =>
    `<button type="button" data-cat="${id}"${state.category === id ? ' aria-current="true"' : ""}>${label}<small>${count}</small></button>`;
  $("tabs").innerHTML =
    tab("", "全部", hits.length) +
    CATEGORIES.map((c) => tab(c.id, c.label, hits.filter((e) => e.category === c.id).length)).join("");

  $("tiers").hidden = state.category !== "item";
  if (state.category === "item") {
    const chip = (id, label, count) =>
      `<button type="button" data-tier="${id}" aria-pressed="${state.tier === id}"${count || state.tier === id ? "" : " disabled"}>${label}<small>${count}</small></button>`;
    $("tiers").innerHTML =
      chip("", "全部", inCategory.length) +
      TIERS.map((t) => chip(t.id, t.label, inCategory.filter((e) => e.item_tier === t.id).length)).join("");
  }

  for (const button of $("view").children) {
    button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
  }

  let html = "";
  if (!shown.length) {
    const elsewhere = hits.length > 0;
    html = `<div class="empty"><p>找不到「${escapeHtml(state.query.trim())}」${elsewhere ? "，但其他分類有結果。" : "。試試別的寫法，或只輸入其中幾個字。"}</p>
      <button type="button" data-action="${elsewhere ? "widen" : "clear"}">${elsewhere ? `查看全部 ${hits.length} 筆結果` : "清除搜尋"}</button></div>`;
  } else if (state.category === "rune" && state.view === "grid") {
    html = runeTrees(shown, q);
  } else if (state.category === "rune" && !searching) {
    html = treesIn(shown).map((runes) => group(treeTitle(runes[0]), runes, q, img(runes[0].tree_icon, 24, "tree-icon"))).join("");
  } else if (state.category === "item" && !searching) {
    html = TIERS.map((t) => [t, shown.filter((e) => e.item_tier === t.id)])
      .filter(([, list]) => list.length)
      .map(([t, list]) => group(t.label, list, q))
      .join("");
  } else {
    // Best match first: the category holding the top result leads.
    const order = [...new Set(shown.map((e) => e.category))];
    const cats = searching ? order : CATEGORIES.map((c) => c.id).filter((id) => order.includes(id));
    html = cats
      .map((id) => group(CATEGORIES.find((c) => c.id === id).label, shown.filter((e) => e.category === id), q))
      .join("");
  }
  $("results").innerHTML = html;
  $("status").textContent = searching && shown.length ? `「${state.query.trim()}」有 ${shown.length} 筆結果` : "";
}

/* ---------- detail ---------- */

const copyNames = (source, className) =>
  `<div class="${className}">${LANGS.map((l) =>
    source[l.id]
      ? `<button type="button" class="copy" data-copy="${escapeHtml(source[l.id])}" title="複製"><span class="lang">${l.label}</span><span class="text" lang="${l.html}">${escapeHtml(source[l.id])}</span></button>`
      : "").join("")}</div>`;

function facts(entry) {
  if (entry.category === "champion") {
    return LANGS.map((l) => entry[`title_${l.id}`] && `<span lang="${l.html}">${escapeHtml(entry[`title_${l.id}`])}</span>`).filter(Boolean).join(" · ");
  }
  if (entry.category === "item") {
    return [tierOf(entry)?.label, entry.gold ? `${Number(entry.gold).toLocaleString("en-US")} 金幣` : ""].filter(Boolean).join(" · ");
  }
  if (entry.category === "summoner_spell") return entry.cooldown ? `冷卻 ${entry.cooldown} 秒` : "";
  return `${treeTitle(entry)}<br />${entry.slot === "1" ? "關鍵符文" : `第 ${entry.slot} 排`}`;
}

function description(entry) {
  if (!LANGS.some((l) => entry[`desc_${l.id}`])) return "";
  const lang = LANGS.find((l) => l.id === state.lang);
  const text = entry[`desc_${lang.id}`] || entry.desc_en || "";
  return `<section class="desc"><div class="langs" role="group" aria-label="說明語言">${LANGS.map((l) =>
    `<button type="button" data-lang="${l.id}" aria-pressed="${l.id === lang.id}" lang="${l.html}">${l.label}</button>`).join("")}</div>
    <div class="tt" lang="${lang.html}">${text}</div></section>`; // Sanitized by generate_lol_glossary.py.
}

function renderDetail() {
  const entry = byKey.get(state.selected);
  const panel = $("detail");
  document.body.classList.toggle("has-detail", Boolean(entry));
  panel.classList.toggle("open", Boolean(entry));

  document.title = entry ? `${entry.zh_TW} ${entry.en} ${entry.ko}｜LoL 三語名詞` : "LoL 三語名詞對照";

  if (!entry) {
    panel.innerHTML = `<div class="hint"><p>點選任一名詞，這裡會顯示技能、說明與三語名稱。</p>
      <ul><li>點名稱可以直接複製</li><li>按 <kbd>/</kbd> 開始搜尋，<kbd>↑</kbd><kbd>↓</kbd> 移動</li><li>技能名稱、稱號也搜得到</li></ul></div>`;
    return;
  }

  const spells = (entry.spells ?? [])
    .map((s) => `<li><span class="spell-icon">${img(s.icon, 44)}<b>${escapeHtml(s.key)}</b></span>${copyNames(s, "spell-names")}</li>`)
    .join("");

  panel.innerHTML = `
    <button type="button" class="close" data-action="close" aria-label="關閉"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg></button>
    <div class="intro">
      <div class="head">${icon(entry, 72)}<div><p class="kind">${categoryOf(entry).label}</p><p class="facts">${facts(entry)}</p></div></div>
      ${copyNames(entry, "main-names")}
    </div>
    ${spells ? `<h3>技能</h3><ul class="spells">${spells}</ul>` : ""}
    ${description(entry)}`;
  panel.scrollTop = 0;
}

// On phones the sheet covers the lower half, so lift a tapped entry above it.
function keepVisible(el) {
  const overlap = el.getBoundingClientRect().bottom - $("detail").getBoundingClientRect().top + 8;
  if (overlap > 0) window.scrollBy({ top: overlap });
}

function select(key) {
  // Going from one entry to the next replaces the URL, so Back closes the panel in one step.
  const push = !(key && state.selected);
  if (key && !state.selected) lastFocus = document.activeElement;
  state.selected = key;
  for (const el of $("results").querySelectorAll("[data-key]")) {
    if (el.dataset.key === key) el.setAttribute("aria-current", "true");
    else el.removeAttribute("aria-current");
  }
  writeUrl(push);
  renderDetail();
  const row = key && phone.matches && $("results").querySelector("[aria-current]");
  if (row) keepVisible(row);
  if (!key && lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
}

let toastTimer;
async function copy(text) {
  let message = `已複製「${text}」`;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    message = "無法複製，請手動選取文字";
  }
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 1600);
}

/* ---------- events ---------- */

function setQuery(value) {
  state.query = value;
  writeUrl(false);
  renderResults();
}

function clearSearch() {
  $("search").value = "";
  setQuery("");
  $("search").focus();
}

function bindEvents() {
  let timer;
  $("search").addEventListener("input", () => {
    clearTimeout(timer);
    // Half-typed Zhuyin never matches anything, so wait for the character.
    if (/[\u3105-\u312F]/.test($("search").value)) return;
    timer = setTimeout(() => {
      setQuery($("search").value);
      window.scrollTo(0, 0);
    }, 80);
  });

  $("tabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-cat]");
    if (!button) return;
    const category = button.dataset.cat;
    state.category = category;
    state.tier = "";
    state.selected = "";
    writeUrl(true);
    renderResults();
    renderDetail();
    window.scrollTo(0, 0);
    $("tabs").querySelector(`[data-cat="${category}"]`).focus({ preventScroll: true });
  });

  $("tiers").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tier]");
    if (!button) return;
    const tier = button.dataset.tier;
    state.tier = tier;
    writeUrl(true);
    renderResults();
    $("tiers").querySelector(`[data-tier="${tier}"]`).focus({ preventScroll: true });
  });

  $("view").addEventListener("click", (event) => {
    const button = event.target.closest("[data-view]");
    if (!button) return;
    state.view = button.dataset.view;
    save("lol-glossary-view", state.view);
    renderResults();
  });

  $("results").addEventListener("click", (event) => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (action === "clear") clearSearch();
    if (action === "widen") {
      state.category = "";
      state.tier = "";
      writeUrl(true);
      renderResults();
    }
    const key = event.target.closest("[data-key]")?.dataset.key;
    if (key) select(key === state.selected ? "" : key);
  });

  $("detail").addEventListener("click", (event) => {
    const copyButton = event.target.closest("[data-copy]");
    if (copyButton) copy(copyButton.dataset.copy);
    const lang = event.target.closest("[data-lang]")?.dataset.lang;
    if (lang) {
      state.lang = lang;
      save("lol-glossary-lang", lang);
      const top = $("detail").scrollTop;
      renderDetail();
      $("detail").scrollTop = top;
      $("detail").querySelector(`[data-lang="${lang}"]`).focus({ preventScroll: true });
    }
    if (event.target.closest('[data-action="close"]')) select("");
  });

  document.addEventListener("keydown", (event) => {
    if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const inSearch = document.activeElement === $("search");
    if (event.key === "/" && !inSearch) {
      event.preventDefault();
      $("search").select();
      return;
    }
    if (event.key === "Escape") {
      if (state.selected) select("");
      else if (state.query) clearSearch();
      return;
    }
    if (event.key === "Enter" && inSearch) {
      $("results").querySelector("[data-key]")?.click();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const items = [...$("results").querySelectorAll("[data-key]")];
      const at = items.indexOf(document.activeElement);
      if (at < 0 && !(inSearch && event.key === "ArrowDown")) return;
      event.preventDefault();
      const next = event.key === "ArrowDown" ? at + 1 : at - 1;
      if (next < 0) $("search").focus();
      else items[next]?.focus();
    }
  });

  window.addEventListener("popstate", () => {
    readUrl();
    $("search").value = state.query;
    renderResults();
    renderDetail();
  });

  // Rows scrolled to by keyboard must stop below the sticky header.
  new ResizeObserver(([entry]) => {
    document.documentElement.style.setProperty("--top", `${Math.ceil(entry.target.offsetHeight)}px`);
  }).observe(document.querySelector(".top"));
}

/* ---------- start ---------- */

const data = window.GLOSSARY_DATA;
if (!data) {
  $("status").textContent = "資料載入失敗，請重新整理頁面。";
} else {
  entries = data.entries;
  entries.forEach(prepare);
  byKey = new Map(entries.map((e) => [keyOf(e), e]));
  $("patch").textContent = data.version;
  state.view = load("lol-glossary-view", ["list", "grid"], "list");
  state.lang = load("lol-glossary-lang", LANGS.map((l) => l.id), "zh_TW");
  readUrl();
  $("search").value = state.query;
  bindEvents();
  renderResults();
  renderDetail();
  const opened = $("results").querySelector("[aria-current]");
  opened?.scrollIntoView({ block: "center" });
  if (opened && phone.matches) keepVisible(opened);
}
