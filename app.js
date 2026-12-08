"use strict";
/* 本草图鉴 · app (r2) */

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const motionOK = () => !reduceMotion.matches;
const mobileSheet = window.matchMedia("(max-width: 640px)");
const KEYS = { collection: "bencao-collection-v1", layout: "bencao-layout", sort: "bencao-sort", theme: "bencao-theme", quiz: "bencao-quiz-best" };
const PAGE = 48;
const EASE = "cubic-bezier(.22,1,.36,1)";
const SPRING = "cubic-bezier(.34,1.56,.64,1)";
const DOTS = { root: "#b07a3c", fruit: "#c0533f", flower: "#c4608a", bark: "#8a5a3c", herb: "#4d8a5e", leaf: "#6f9a3e", other: "#6b7a8c" };

/* ---------- Data helpers ---------- */
const herbIndex = new Map(herbs.map((h, i) => [h.id, i]));
const normalize = (v) => String(v).normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, "");
const escapeHTML = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const codeOf = (h) => "BC-" + String(herbIndex.get(h.id) + 1).padStart(3, "0");
const materialSrc = (h) => h.image || "assets/" + h.id + ".png";
const plantSrc = (h) => h.plant ? (h.plant.image || "assets/plants/" + h.plant.asset + ".png") : null;
const catOf = (h) => categories[h.category] || { label: "其他", color: "#e1eee4" };
for (const h of herbs) {
  h._effects = h.effect.split(/[，,；;。、]/).map((s) => s.trim()).filter(Boolean);
  h._search = normalize([h.name, h.pinyin, h.latin, ...(h.aliases || []), h.effect, h.plant?.name || ""].join("|"));
}
const sorted = {
  stroke: herbs.slice(),
  pinyin: herbs.slice().sort((a, b) => a.pinyin.localeCompare(b.pinyin)),
  category: (() => {
    const order = Object.keys(categories);
    return herbs.slice().sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || herbIndex.get(a.id) - herbIndex.get(b.id));
  })()
};
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v === null ? fallback : v; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }
};

/* ---------- Collection ---------- */
const storedCollection = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS.collection) || "[]");
    return new Set(Array.isArray(raw) ? raw.filter((id) => typeof id === "string") : []);
  } catch { return new Set(); }
})();
const collection = new Set([...storedCollection].filter((id) => herbIndex.has(id)));

/* ---------- State ---------- */
const state = {
  collectionMode: false,
  formulasMode: false,
  formulaBook: "all",
  category: "all",
  sort: sorted[store.get(KEYS.sort, "stroke")] ? store.get(KEYS.sort, "stroke") : "stroke",
  layout: store.get(KEYS.layout, "grid") === "list" ? "list" : "grid",
  limit: PAGE,
  matches: [],
  formulaMatches: [],
  lastPage: ""
};
const dailyIndex = (() => {
  const d = new Date();
  const seed = d.getFullYear() * 1000 + Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 864e5);
  let x = seed ^ 0x5f3759df;
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d);
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39);
  return Math.abs(x ^ (x >>> 15)) % herbs.length;
})();
let stageIndex = dailyIndex;
let stageView = "material";

/* ---------- Elements ---------- */
const cardsEl = $("cards");
const searchEl = $("search");
const filtersEl = $("filters");
const detail = $("detail");
const quizDialog = $("quiz");
const toastEl = $("toast");
const topbar = $("topbar");
const toolbar = $("toolbar");

/* =========================================================
   Small utilities: toast, burst, count-up, sheet close
   ========================================================= */
const supportsPopover = typeof HTMLElement !== "undefined" && "showPopover" in HTMLElement.prototype;
if (supportsPopover) toastEl.setAttribute("popover", "manual");
else toastEl.hidden = true;
let toastTimer;
function toast(message, thumb) {
  toastEl.innerHTML = (thumb ? '<img class="toast-thumb" src="' + escapeHTML(thumb) + '" alt="">' : '<svg><use href="#i-check"/></svg>') + "<span>" + escapeHTML(message) + "</span>";
  clearTimeout(toastTimer);
  if (supportsPopover) {
    if (toastEl.matches(":popover-open")) toastEl.hidePopover();
    toastEl.showPopover();
  } else toastEl.hidden = false;
  if (motionOK()) toastEl.animate([{ opacity: 0, transform: "translate(-50%, 22px) scale(.94)" }, { opacity: 1, transform: "translate(-50%, 0) scale(1)" }], { duration: 420, easing: SPRING });
  toastTimer = setTimeout(hideToast, 2000);
}
function hideToast() {
  const done = () => { if (supportsPopover) { if (toastEl.matches(":popover-open")) toastEl.hidePopover(); } else toastEl.hidden = true; };
  if (!motionOK()) return done();
  toastEl.animate([{ opacity: 1, transform: "translate(-50%, 0)" }, { opacity: 0, transform: "translate(-50%, 14px) scale(.96)" }], { duration: 220, easing: "ease-in", fill: "forwards" }).finished.then(() => {
    done();
    toastEl.getAnimations().forEach((a) => a.cancel());
  }).catch(() => {});
}

function burst(el) {
  if (!motionOK() || !el) return;
  const r = el.getBoundingClientRect();
  const host = el.closest("dialog[open]") || document.body;
  const off = host === document.body ? { left: 0, top: 0 } : host.getBoundingClientRect();
  const b = document.createElement("div");
  b.className = "burst";
  b.style.left = r.left + r.width / 2 - off.left - (host.clientLeft || 0) + "px";
  b.style.top = r.top + r.height / 2 - off.top - (host.clientTop || 0) + "px";
  const n = 12;
  for (let i = 0; i < n; i++) {
    const p = document.createElement("i");
    b.append(p);
    const a = (Math.PI * 2 * i) / n + Math.random() * .4;
    const d = 22 + Math.random() * 26;
    p.animate([
      { transform: "translate(0,0) scale(1) rotate(0)", opacity: 1 },
      { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) scale(0) rotate(${180 + Math.random() * 180}deg)`, opacity: 0 }
    ], { duration: 560 + Math.random() * 240, easing: "cubic-bezier(.15,.8,.3,1)", fill: "forwards" });
  }
  host.append(b);
  setTimeout(() => b.remove(), 900);
}

function countUp(el, to, delay = 0) {
  if (!motionOK()) { el.textContent = to; return; }
  const start = performance.now() + delay;
  const dur = 1400;
  const tick = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / dur));
    el.textContent = Math.round(to * (1 - Math.pow(1 - t, 4)));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function closeSheet(dialog) {
  if (!dialog.open || dialog.classList.contains("is-closing")) return Promise.resolve();
  if (!motionOK()) { dialog.close(); return Promise.resolve(); }
  dialog.getAnimations().forEach((a) => a.cancel());
  dialog.classList.add("is-closing");
  return new Promise((resolve) => {
    let finished = false;
    const end = () => {
      if (finished) return;
      finished = true;
      dialog.classList.remove("is-closing");
      dialog.close();
      resolve();
    };
    dialog.addEventListener("animationend", end, { once: true });
    setTimeout(end, 380);
  });
}

function animateSwap(img, src, keyframes, options) {
  if (img.getAttribute("src") === src && !keyframes) return;
  img.getAnimations().forEach((a) => a.cancel());
  img.src = src;
  if (!keyframes || !motionOK()) return;
  const run = () => img.animate(keyframes, options);
  if (img.complete) run();
  else img.decode().then(run).catch(run);
}

/* =========================================================
   Stage (featured specimen)
   ========================================================= */
const stage = $("stage");
const stageVisual = $("stage-visual");
const stageImage = $("stage-image");
const stageSwap = $("stage-swap");

function renderStage(dir = 0, viewChanged = false) {
  const h = herbs[stageIndex];
  const cat = catOf(h);
  const pSrc = plantSrc(h);
  if (!pSrc) stageView = "material";
  const showPlant = stageView === "plant";
  stageVisual.style.setProperty("--tint", cat.color);
  $("stage-index").textContent = String(stageIndex + 1).padStart(3, "0") + " / " + herbs.length;

  const src = showPlant ? pSrc : materialSrc(h);
  stageImage.alt = showPlant ? h.plant.name + "基原植物" : h.name + "药材";
  if (dir) {
    animateSwap(stageImage, src, [
      { opacity: 0, transform: `translateX(${dir * 48}px) scale(.88) rotate(${dir * 4}deg)` },
      { opacity: 1, transform: "none" }
    ], { duration: 560, easing: EASE });
  } else if (viewChanged) {
    animateSwap(stageImage, src, [
      { opacity: 0, transform: "scale(.7) rotate(-6deg)", filter: "blur(4px)" },
      { opacity: 1, transform: "none", filter: "blur(0)" }
    ], { duration: 520, easing: SPRING });
  } else animateSwap(stageImage, src);

  const plantName = $("stage-plant-name");
  plantName.hidden = !showPlant;
  plantName.textContent = showPlant ? h.plant.name : "";
  stageSwap.hidden = !pSrc;
  if (pSrc) {
    stageSwap.querySelector("img").src = showPlant ? materialSrc(h) : pSrc;
    stageSwap.querySelector("span").textContent = showPlant ? "药材" : "基原植物";
    stageSwap.setAttribute("aria-label", showPlant ? "切回药材图" : "查看" + h.plant.name + "基原植物图");
  }

  const chip = $("stage-category");
  chip.textContent = cat.label;
  chip.style.setProperty("--dot", DOTS[h.category] || "currentColor");
  $("stage-code").textContent = codeOf(h);
  $("stage-name").textContent = h.name;
  $("stage-latin").textContent = h.latin;
  $("stage-effects").innerHTML = h._effects.map((e) => "<li>" + escapeHTML(e) + "</li>").join("");
  syncSave($("stage-save"), collection.has(h.id), "收藏", "已收藏");

  if (dir && motionOK()) {
    [...stage.querySelectorAll(".stage-meta, .stage-name, .stage-info .latin, .stage-info .label-sm, .effect-chips li")].forEach((el, i) => {
      el.animate([{ opacity: 0, transform: `translateX(${dir * 18}px)` }, { opacity: 1, transform: "none" }], { duration: 480, delay: Math.min(i, 8) * 35, easing: EASE, fill: "backwards" });
    });
  }
  renderFilmstrip(dir);
  for (const card of cardsEl.children) card.classList.toggle("is-current", card.dataset.herb === h.id);
}

function renderFilmstrip(dir) {
  const strip = $("filmstrip");
  const span = 4;
  const frag = document.createDocumentFragment();
  for (let k = -span; k <= span; k++) {
    const idx = (stageIndex + k + herbs.length) % herbs.length;
    const h = herbs[idx];
    const b = document.createElement("button");
    b.type = "button";
    b.className = "film" + (k === 0 ? " is-current" : "");
    b.dataset.index = idx;
    b.dataset.offset = k;
    b.style.setProperty("--tint", catOf(h).color);
    b.setAttribute("aria-label", h.name);
    if (k === 0) b.setAttribute("aria-current", "true");
    b.innerHTML = '<img src="' + materialSrc(h) + '" alt="" loading="lazy" decoding="async"><span class="film-tip">' + escapeHTML(h.name) + "</span>";
    frag.append(b);
  }
  strip.replaceChildren(frag);
  if (dir && motionOK()) {
    const first = strip.children[0];
    const step = first ? first.getBoundingClientRect().width + 8 : 60;
    strip.animate([{ transform: `translateX(${dir * step}px)` }, { transform: "none" }], { duration: 480, easing: EASE });
  }
}

function moveStage(delta, absolute) {
  const prev = stageIndex;
  stageIndex = absolute !== undefined ? absolute : (stageIndex + delta + herbs.length) % herbs.length;
  if (stageIndex === prev) return;
  stageView = "material";
  const dir = absolute !== undefined ? Math.sign(absolute - prev) || 1 : Math.sign(delta);
  renderStage(dir);
}

/* =========================================================
   Catalog
   ========================================================= */
function currentQuery() { return searchEl.value.trim(); }

function computeMatches() {
  const q = normalize(currentQuery());
  const base = sorted[state.sort];
  const pool = base.filter((h) => (!state.collectionMode || collection.has(h.id)) && (!q || h._search.includes(q)));
  const counts = { all: pool.length };
  for (const h of pool) counts[h.category] = (counts[h.category] || 0) + 1;
  const matches = state.category === "all" ? pool : pool.filter((h) => h.category === state.category);
  return { matches, counts };
}

function highlight(text, q) {
  const safe = escapeHTML(text);
  if (!q) return safe;
  const i = text.indexOf(q);
  if (i < 0) return safe;
  return escapeHTML(text.slice(0, i)) + "<mark>" + escapeHTML(text.slice(i, i + q.length)) + "</mark>" + escapeHTML(text.slice(i + q.length));
}

function buildCard(h, i) {
  const cat = catOf(h);
  const saved = collection.has(h.id);
  const q = currentQuery();
  const pSrc = plantSrc(h);
  const a = document.createElement("article");
  a.className = "card" + (revealObserver ? " reveal" : "") + (h === herbs[stageIndex] ? " is-current" : "");
  a.dataset.herb = h.id;
  a.style.setProperty("--tint", cat.color);
  const name = escapeHTML(h.name);
  a.innerHTML =
    '<div class="card-visual' + (pSrc ? " has-plant" : "") + '">' +
      '<button class="card-open" type="button" tabindex="-1" aria-label="查看' + name + '标本大图">' +
        '<img class="card-img" src="' + materialSrc(h) + '" alt="' + name + '药材" loading="' + (i < 8 ? "eager" : "lazy") + '" decoding="async"></button>' +
      '<span class="card-code">' + codeOf(h) + "</span>" +
      (pSrc ? '<button class="card-plant" type="button" aria-label="查看' + escapeHTML(h.plant.name) + '基原植物图" title="基原植物：' + escapeHTML(h.plant.name) + '"><img src="' + pSrc + '" alt="" loading="lazy" decoding="async"><span>基原植物</span></button>' : "") +
    "</div>" +
    '<button class="bookmark" type="button" data-save="' + h.id + '" aria-pressed="' + saved + '" aria-label="收藏' + name + '" title="' + (saved ? "取消收藏" : "收藏") + '"><svg><use href="#i-bookmark"/></svg></button>' +
    '<button class="card-body" type="button" aria-label="查看' + name + '详情">' +
      '<span class="card-title"><span class="card-name">' + highlight(h.name, q) + '</span><span class="chip" style="--dot:' + (DOTS[h.category] || "currentColor") + '">' + escapeHTML(cat.label) + "</span></span>" +
      '<span class="latin">' + escapeHTML(h.latin) + "</span>" +
      '<span class="card-effect">' + highlight(h._effects.join(" · "), q) + "</span>" +
    "</button>";
  return a;
}

const revealObserver = motionOK() && "IntersectionObserver" in window
  ? new IntersectionObserver((entries, obs) => {
      const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
      visible.forEach((e, i) => {
        e.target.style.setProperty("--d", Math.min(i, 12) * 45 + "ms");
        e.target.classList.add("is-in");
        obs.unobserve(e.target);
        setTimeout(() => { e.target.classList.remove("reveal", "is-in"); e.target.style.removeProperty("--d"); }, 1300 + Math.min(i, 12) * 45);
      });
    }, { rootMargin: "0px 0px -6% 0px", threshold: .05 })
  : null;

function renderCatalog({ reset = true } = {}) {
  const { matches, counts } = computeMatches();
  state.matches = matches;
  const slice = matches.slice(0, state.limit);
  if (reset) {
    if (revealObserver) revealObserver.disconnect();
    cardsEl.replaceChildren(...slice.map(buildCard));
    if (revealObserver) for (const c of cardsEl.children) revealObserver.observe(c);
  } else {
    const start = cardsEl.children.length;
    const extra = slice.slice(start).map((h, i) => buildCard(h, start + i));
    cardsEl.append(...extra);
    if (revealObserver) extra.forEach((c) => revealObserver.observe(c));
  }
  cardsEl.classList.toggle("is-list", state.layout === "list");
  renderMeta(counts);
}

function renderMeta(counts) {
  const matches = state.matches;
  const q = currentQuery();
  $("catalog-title").textContent = state.collectionMode ? "我的收藏" : "药材标本";
  $("catalog-eyebrow").textContent = state.collectionMode ? "藏一页草木" : "草木 · 物候 · 性用";
  const filtered = q || state.category !== "all";
  $("count").innerHTML = state.collectionMode
    ? "已收藏 <b>" + collection.size + "</b> 味" + (filtered ? " · 显示 <b>" + matches.length + "</b> 味" : "")
    : filtered ? "显示 <b>" + matches.length + "</b> / " + herbs.length + " 味" : "共 <b>" + herbs.length + "</b> 味药材";
  if (counts) for (const btn of filtersEl.children) {
    const id = btn.dataset.category;
    const n = counts[id] || 0;
    btn.querySelector("i").textContent = n;
    btn.setAttribute("aria-pressed", String(id === state.category));
    btn.disabled = n === 0 && id !== "all" && id !== state.category;
  }
  for (const t of $("effect-tags").children) t.setAttribute("aria-pressed", String(t.dataset.effect === q));
  const remaining = Math.max(0, matches.length - state.limit);
  const more = $("load-more");
  more.hidden = remaining === 0;
  more.textContent = "继续浏览（还剩 " + remaining + " 味）";
  const isEmpty = matches.length === 0;
  $("empty").hidden = !isEmpty;
  const emptyCollection = state.collectionMode && collection.size === 0;
  $("empty-title").textContent = emptyCollection ? "收藏册还是空的" : "没找到匹配的药材";
  $("empty-copy").textContent = emptyCollection ? "点标本卡片上的书签，把喜欢的草木收进册子。" : "试试其他药名、别名、拼音或功效关键词。";
  $("reset").textContent = emptyCollection ? "去翻翻图鉴" : "显示全部药材";
  $("search").closest(".search").classList.toggle("has-value", !!searchEl.value);
  $("search-clear").hidden = !searchEl.value;
  $("effect-row").hidden = state.collectionMode && collection.size === 0;
}

function refresh() {
  state.limit = PAGE;
  renderCatalog();
}

function keepCatalogInView() {
  const top = $("catalog").getBoundingClientRect().top;
  if (top < 0) $("catalog").scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" });
}

/* Filters & effect tags */
for (const [id, info] of [["all", { label: "全部" }], ...Object.entries(categories)]) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "filter";
  b.dataset.category = id;
  b.innerHTML = (id === "all" ? "" : '<span class="swatch" style="--sw:' + (DOTS[id] || "#999") + '"></span>') + escapeHTML(info.label) + "<i>0</i>";
  b.addEventListener("click", () => {
    if (state.category === id) return;
    state.category = id;
    refresh();
    keepCatalogInView();
  });
  filtersEl.append(b);
}
(() => {
  const freq = new Map();
  for (const h of herbs) for (const e of h._effects) freq.set(e, (freq.get(e) || 0) + 1);
  const top = [...freq.entries()].filter(([e]) => e.length <= 6).sort((a, b) => b[1] - a[1]).slice(0, 14);
  const wrap = $("effect-tags");
  for (const [e, n] of top) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "effect-tag";
    b.dataset.effect = e;
    b.title = n + " 味药材";
    b.textContent = e;
    b.addEventListener("click", () => {
      searchEl.value = searchEl.value.trim() === e ? "" : e;
      refresh();
      keepCatalogInView();
    });
    wrap.append(b);
  }
})();

/* Card interactions (delegated) */
let detailReturnFocus = null;
cardsEl.addEventListener("click", (event) => {
  const card = event.target.closest(".card");
  if (!card) return;
  const h = herbs[herbIndex.get(card.dataset.herb)];
  const save = event.target.closest(".bookmark");
  if (save) return toggleCollection(h, save);
  const plantBtn = event.target.closest(".card-plant");
  if (plantBtn) return swapCardView(card, h, plantBtn);
  if (event.target.closest(".card-open, .card-body")) {
    detailReturnFocus = card.querySelector(".card-body");
    pendingOrigin = card.querySelector(".card-img").getBoundingClientRect();
    location.hash = "herb/" + h.id;
  }
});
cardsEl.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "mouse") return;
  const card = event.target.closest(".card");
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", event.clientX - r.left + "px");
  card.style.setProperty("--my", event.clientY - r.top + "px");
});

function swapCardView(card, h, btn) {
  const plantView = card.dataset.view !== "plant";
  card.dataset.view = plantView ? "plant" : "material";
  const big = card.querySelector(".card-img");
  const small = btn.querySelector("img");
  big.alt = plantView ? h.plant.name + "基原植物" : h.name + "药材";
  animateSwap(big, plantView ? plantSrc(h) : materialSrc(h), [
    { opacity: 0, transform: "scale(.75) rotate(-5deg)" }, { opacity: 1, transform: "none" }
  ], { duration: 460, easing: SPRING });
  animateSwap(small, plantView ? materialSrc(h) : plantSrc(h), [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "none" }], { duration: 360, easing: EASE });
  btn.querySelector("span").textContent = plantView ? "药材" : "基原植物";
  btn.setAttribute("aria-label", plantView ? "切回药材图" : "查看" + h.plant.name + "基原植物图");
}

/* =========================================================
   Collection
   ========================================================= */
function syncSave(btn, saved, offText, onText) {
  btn.setAttribute("aria-pressed", String(saved));
  const label = btn.querySelector("span");
  if (label) label.textContent = saved ? onText : offText;
}

function updateNavCount(bump) {
  const el = $("nav-count");
  el.textContent = collection.size;
  el.classList.toggle("is-zero", collection.size === 0);
  if (bump && motionOK()) {
    el.classList.remove("bump");
    void el.offsetWidth;
    el.classList.add("bump");
  }
}

function toggleCollection(h, sourceEl) {
  const added = !collection.has(h.id);
  if (added) { collection.add(h.id); storedCollection.add(h.id); }
  else { collection.delete(h.id); storedCollection.delete(h.id); }
  const persisted = store.set(KEYS.collection, JSON.stringify([...storedCollection]));
  if (added) burst(sourceEl);
  if (sourceEl && motionOK()) sourceEl.animate([{ transform: "scale(.8)" }, { transform: "scale(1.15)" }, { transform: "scale(1)" }], { duration: 420, easing: SPRING });

  for (const b of cardsEl.querySelectorAll('[data-save="' + h.id + '"]')) {
    b.setAttribute("aria-pressed", String(added));
    b.title = added ? "取消收藏" : "收藏";
  }
  if (herbs[stageIndex] === h) syncSave($("stage-save"), added, "收藏", "已收藏");
  if (detailHerb === h) syncSave($("detail-save"), added, "收藏标本", "已收藏");
  updateNavCount(true);
  toast(persisted ? (added ? "已收藏「" + h.name + "」" : "已取消收藏「" + h.name + "」") : "收藏已更新，但浏览器未能保存", materialSrc(h));

  if (state.collectionMode) {
    if (!added) {
      const card = cardsEl.querySelector('[data-herb="' + h.id + '"]');
      const finish = () => { card?.remove(); renderCatalog({ reset: false }); };
      if (card && motionOK()) { card.classList.add("is-leaving"); setTimeout(finish, 340); }
      else finish();
    } else renderCatalog();
  } else renderMeta();
}

/* =========================================================
   Detail sheet
   ========================================================= */
let detailHerb = null;
let detailView = "material";
let detailList = herbs;
let pendingOrigin = null;
const detailImage = $("detail-image");
const detailVisual = $("detail-visual");

function showDetail(h, { dir = 0 } = {}) {
  const changed = detailHerb !== h;
  detailHerb = h;
  if (changed) detailView = "material";
  detailList = state.matches.includes(h) ? state.matches : herbs;
  const pos = detailList.indexOf(h);
  const cat = catOf(h);
  const pSrc = plantSrc(h);

  $("detail-code").textContent = codeOf(h) + " · 药材详情";
  $("detail-pos").textContent = pos + 1 + " / " + detailList.length;
  $("detail-prev").disabled = detailList.length < 2;
  $("detail-next").disabled = detailList.length < 2;
  detailVisual.style.setProperty("--tint", cat.color);
  renderDetailImage(false);

  $("detail-views").hidden = !pSrc;
  const chip = $("detail-category");
  chip.textContent = cat.label;
  chip.style.setProperty("--dot", DOTS[h.category] || "currentColor");
  $("detail-title").textContent = h.name;
  $("detail-latin").textContent = h.latin;
  $("detail-effects").innerHTML = h._effects.map((e) => '<li><button type="button" data-effect="' + escapeHTML(e) + '" title="查找具有「' + escapeHTML(e) + '」功效的药材">' + escapeHTML(e) + "</button></li>").join("");
  $("detail-part-label").textContent = h.partLabel || "入药部位";
  $("detail-part").textContent = h.part;
  $("detail-plant-row").hidden = !h.plant;
  $("detail-plant").textContent = h.plant ? h.plant.name : "";
  const aliases = (h.aliases || []).filter(Boolean);
  $("detail-alias-row").hidden = aliases.length === 0;
  $("detail-aliases").textContent = aliases.join("、");
  renderDetailOrigin(h);
  syncSave($("detail-save"), collection.has(h.id), "收藏标本", "已收藏");
  renderHerbFormulas(h);
  renderRelated(h);

  const body = $("detail-body");
  body.classList.remove("slide-next", "slide-prev");
  if (dir && motionOK()) { void body.offsetWidth; body.classList.add(dir > 0 ? "slide-next" : "slide-prev"); }
  if (changed) detail.querySelector(".sheet-scroll").scrollTop = 0;

  if (!detail.open) {
    detail.classList.remove("is-closing");
    detail.showModal();
    detail.querySelector(".close").focus({ preventScroll: true });
    const origin = pendingOrigin;
    pendingOrigin = null;
    if (origin && motionOK() && !mobileSheet.matches) {
      const r = detail.getBoundingClientRect();
      const ox = origin.left + origin.width / 2 - r.left;
      const oy = origin.top + origin.height / 2 - r.top;
      detail.style.transformOrigin = ox + "px " + oy + "px";
      detail.animate([{ opacity: 0, transform: "scale(.35)" }, { opacity: 1, transform: "scale(1)" }], { duration: 520, easing: EASE })
        .finished.then(() => { detail.style.transformOrigin = ""; }).catch(() => {});
    }
  }
}

function renderDetailImage(animate) {
  const h = detailHerb;
  const plant = detailView === "plant" && h.plant;
  for (const b of $("detail-views").children) b.setAttribute("aria-pressed", String(b.dataset.view === (plant ? "plant" : "material")));
  detailImage.alt = plant ? h.plant.name + "基原植物" : h.name + "药材";
  animateSwap(detailImage, plant ? plantSrc(h) : materialSrc(h), animate ? [
    { opacity: 0, transform: "scale(.72) rotate(-6deg)", filter: "blur(4px)" },
    { opacity: 1, transform: "none", filter: "blur(0)" }
  ] : null, { duration: 520, easing: SPRING });
}

function relatedFor(h) {
  const mine = h._effects;
  const scored = [];
  for (const x of herbs) {
    if (x === h) continue;
    let s = 0;
    for (const e of x._effects) for (const m of mine) {
      if (e === m) s += 3;
      else if (e.length > 1 && m.length > 1 && (e.includes(m) || m.includes(e))) s += 1.5;
    }
    if (s >= 3) scored.push({ x, s: s + (x.category === h.category ? .5 : 0) });
  }
  scored.sort((a, b) => b.s - a.s || herbIndex.get(a.x.id) - herbIndex.get(b.x.id));
  let list = scored.slice(0, 10).map((o) => o.x);
  let title = "功效相近";
  if (list.length < 4) {
    title = list.length ? "功效相近 · 同类药材" : "同类药材";
    const same = herbs.filter((x) => x !== h && x.category === h.category && !list.includes(x));
    const start = Math.max(0, same.findIndex((x) => herbIndex.get(x.id) > herbIndex.get(h.id)));
    list = list.concat(same.slice(start, start + 10 - list.length));
  }
  return { list, title };
}

function renderRelated(h) {
  const { list, title } = relatedFor(h);
  $("related-title").textContent = title;
  $("related").innerHTML = list.map((x, i) =>
    '<button class="related-item" type="button" data-id="' + x.id + '" style="--tint:' + catOf(x).color + ";--d:" + i * 40 + 'ms">' +
    '<span class="ri-img"><img src="' + materialSrc(x) + '" alt="" loading="lazy" decoding="async"></span>' +
    "<b>" + escapeHTML(x.name) + "</b><small>" + escapeHTML(x._effects.slice(0, 2).join("、")) + "</small></button>"
  ).join("");
}

function stepDetail(delta) {
  if (!detailHerb || detailList.length < 2) return;
  const i = detailList.indexOf(detailHerb);
  const next = detailList[(i + delta + detailList.length) % detailList.length];
  history.replaceState(null, "", "#herb/" + next.id);
  showDetail(next, { dir: delta });
}

function requestCloseDetail() {
  history.replaceState(null, "", state.lastPage || location.pathname + location.search);
  applyRoute();
}

$("detail-prev").addEventListener("click", () => stepDetail(-1));
$("detail-next").addEventListener("click", () => stepDetail(1));
detail.querySelector(".close").addEventListener("click", requestCloseDetail);
detail.addEventListener("cancel", (e) => { e.preventDefault(); requestCloseDetail(); });
detail.addEventListener("click", (e) => { if (e.target === detail) requestCloseDetail(); });
$("detail-views").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-view]");
  if (!b || b.dataset.view === detailView) return;
  detailView = b.dataset.view;
  renderDetailImage(true);
});
$("detail-save").addEventListener("click", (e) => toggleCollection(detailHerb, e.currentTarget));
$("detail-share").addEventListener("click", async () => {
  const url = location.href;
  const h = detailHerb;
  if (navigator.share && mobileSheet.matches) {
    try { await navigator.share({ title: h.name + " · 本草图鉴", text: h.name + "：" + h.effect, url }); return; } catch { /* fall through */ }
  }
  let ok = false;
  try { await navigator.clipboard.writeText(url); ok = true; } catch {
    const t = document.createElement("textarea");
    t.value = url; t.style.position = "fixed"; t.style.opacity = "0";
    detail.append(t); t.select();
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    t.remove();
  }
  toast(ok ? "已复制「" + h.name + "」的链接" : "复制失败，请手动复制地址栏");
});
$("detail-effects").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-effect]");
  if (!b) return;
  searchEl.value = b.dataset.effect;
  state.category = "all";
  if (state.collectionMode) state.lastPage = "#catalog";
  requestCloseDetail();
  setTimeout(() => $("catalog").scrollIntoView({ behavior: motionOK() ? "smooth" : "auto" }), 60);
});
$("related").addEventListener("click", (e) => {
  const b = e.target.closest(".related-item");
  if (!b) return;
  const h = herbs[herbIndex.get(b.dataset.id)];
  history.replaceState(null, "", "#herb/" + h.id);
  showDetail(h, { dir: 1 });
});
attachSwipe(detailVisual, (dir) => stepDetail(dir));

/* =========================================================
   Quiz
   ========================================================= */
const quiz = { herb: null, answered: false, streak: 0, total: 0, correct: 0, best: Number(store.get(KEYS.quiz, "0")) || 0, recent: [] };

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

function nextQuestion() {
  let h;
  do { h = herbs[Math.floor(Math.random() * herbs.length)]; } while (quiz.recent.includes(h.id));
  quiz.recent = [h.id, ...quiz.recent].slice(0, 30);
  quiz.herb = h;
  quiz.answered = false;
  const sameCat = shuffle(herbs.filter((x) => x !== h && x.category === h.category));
  const others = shuffle(herbs.filter((x) => x !== h && x.category !== h.category));
  const options = shuffle([h, ...sameCat.slice(0, 2), ...others].filter((x, i, a) => a.indexOf(x) === i).slice(0, 4));
  if (!options.includes(h)) options[0] = h;
  const visual = $("quiz-visual");
  visual.classList.remove("is-right");
  visual.style.setProperty("--tint", catOf(h).color);
  const hint = $("quiz-hint");
  hint.className = "chip quiz-hint";
  hint.style.setProperty("--dot", DOTS[h.category] || "currentColor");
  hint.textContent = "提示 · " + catOf(h).label;
  animateSwap($("quiz-image"), materialSrc(h), [{ opacity: 0, transform: "scale(.6) rotate(-8deg)" }, { opacity: 1, transform: "none" }], { duration: 560, easing: SPRING });
  const opts = $("quiz-options");
  opts.innerHTML = shuffle(options.slice()).map((x, i) => '<button class="quiz-option" type="button" data-id="' + x.id + '" style="--d:' + i * 50 + 'ms"><kbd>' + (i + 1) + "</kbd>" + escapeHTML(x.name) + "</button>").join("");
  $("quiz-feedback").textContent = "";
  $("quiz-next").textContent = "跳过";
  $("quiz-learn").hidden = true;
  renderQuizScore();
}

function renderQuizScore() {
  $("quiz-score").innerHTML = "连对 <b>" + quiz.streak + "</b> · 正确 " + quiz.correct + "/" + quiz.total + " · 最佳 " + quiz.best;
}

function answerQuiz(btn) {
  if (quiz.answered) return;
  quiz.answered = true;
  const right = btn.dataset.id === quiz.herb.id;
  quiz.total++;
  const buttons = [...$("quiz-options").children];
  for (const b of buttons) {
    b.disabled = true;
    if (b.dataset.id === quiz.herb.id) b.classList.add("is-right");
    else if (b !== btn) b.classList.add("is-dim");
  }
  const h = quiz.herb;
  if (right) {
    quiz.correct++;
    quiz.streak++;
    if (quiz.streak > quiz.best) { quiz.best = quiz.streak; store.set(KEYS.quiz, String(quiz.best)); }
    $("quiz-visual").classList.add("is-right");
    burst(btn);
    $("quiz-feedback").innerHTML = (quiz.streak >= 3 ? "连对 " + quiz.streak + " 题！" : "答对了！") + "<b>" + escapeHTML(h.name) + "</b> · " + escapeHTML(h._effects.slice(0, 2).join("、"));
  } else {
    quiz.streak = 0;
    btn.classList.add("is-wrong");
    $("quiz-feedback").innerHTML = "正确答案是 <b>" + escapeHTML(h.name) + "</b>";
  }
  $("quiz-next").textContent = "下一题";
  $("quiz-learn").hidden = false;
  renderQuizScore();
  $("quiz-next").focus({ preventScroll: true });
}

$("open-quiz").addEventListener("click", () => {
  nextQuestion();
  quizDialog.classList.remove("is-closing");
  quizDialog.showModal();
});
$("quiz-options").addEventListener("click", (e) => { const b = e.target.closest(".quiz-option"); if (b) answerQuiz(b); });
$("quiz-next").addEventListener("click", () => {
  if (!quiz.answered) { quiz.streak = 0; }
  nextQuestion();
});
$("quiz-learn").addEventListener("click", async () => {
  const h = quiz.herb;
  await closeSheet(quizDialog);
  location.hash = "herb/" + h.id;
});
quizDialog.querySelector(".close").addEventListener("click", () => closeSheet(quizDialog));
quizDialog.addEventListener("cancel", (e) => { e.preventDefault(); closeSheet(quizDialog); });
quizDialog.addEventListener("click", (e) => { if (e.target === quizDialog) closeSheet(quizDialog); });
quizDialog.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const n = Number(e.key);
  if (n >= 1 && n <= 4) {
    const b = $("quiz-options").children[n - 1];
    if (b && !quiz.answered) { e.preventDefault(); answerQuiz(b); }
  }
});

/* =========================================================
   Routing
   ========================================================= */
function applyRoute() {
  if (ingredientDialog.open) ingredientDialog.close();
  const hash = location.hash.slice(1);
  if (hash.startsWith("herb/")) {
    const h = herbs[herbIndex.get(hash.slice(5))];
    if (h) {
      if (quizDialog.open) quizDialog.close();
      if (formulaDialog.open) formulaDialog.close();
      showDetail(h);
      return;
    }
  }
  if (hash.startsWith("formula/")) {
    const f = formulaMap.get(hash.slice(8));
    if (f) {
      if (quizDialog.open) quizDialog.close();
      if (detail.open) detail.close();
      showFormulaDetail(f);
      return;
    }
  }
  const nextCollection = hash === "collection";
  const nextFormulas = hash === "formulas";
  const modeChanged = nextCollection !== state.collectionMode || nextFormulas !== state.formulasMode;
  if (modeChanged && !nextFormulas) { state.category = "all"; searchEl.value = ""; }
  state.collectionMode = nextCollection;
  state.formulasMode = nextFormulas;
  state.lastPage = nextFormulas ? "#formulas" : nextCollection ? "#collection" : hash === "catalog" ? "#catalog" : "";
  const wasDetail = detail.open;
  if (wasDetail) closeSheet(detail).then(() => {
    if (detailReturnFocus?.isConnected) detailReturnFocus.focus({ preventScroll: true });
    detailReturnFocus = null;
  });
  if (formulaDialog.open) closeSheet(formulaDialog);
  detailHerb = null;
  openFormula = null;

  document.querySelector(".hero").hidden = state.formulasMode;
  $("catalog").hidden = state.formulasMode;
  $("formulas").hidden = !state.formulasMode;
  updateNav();

  if (state.formulasMode) {
    renderFormulas();
    if (modeChanged) scrollTo({ top: 0, behavior: motionOK() ? "smooth" : "auto" });
  } else {
    if (modeChanged || !wasDetail || state.matches.length === 0 || searchEl.value) refresh();
    else renderMeta(computeMatches().counts);
    if (modeChanged && hash) requestAnimationFrame(() => $("catalog").scrollIntoView({ behavior: motionOK() ? "smooth" : "auto" }));
  }
}

function updateNav() {
  const browse = $("browse");
  const fnav = $("formulas-nav");
  const saved = $("saved");
  browse.removeAttribute("aria-current");
  fnav.removeAttribute("aria-current");
  saved.removeAttribute("aria-current");
  (state.formulasMode ? fnav : state.collectionMode ? saved : browse).setAttribute("aria-current", "page");
  positionNavPill();
}

function positionNavPill() {
  const pill = document.querySelector(".nav-pill");
  const active = document.querySelector(".nav a[aria-current]");
  if (!pill || !active) return;
  pill.style.width = active.offsetWidth + "px";
  pill.style.transform = "translateX(" + active.offsetLeft + "px)";
}

/* =========================================================
   Gestures, keyboard, scroll
   ========================================================= */
function attachSwipe(el, onSwipe) {
  let start = null;
  el.addEventListener("pointerdown", (e) => {
    if (!e.isPrimary || e.target.closest("button")) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId, t: performance.now() };
  });
  el.addEventListener("pointerup", (e) => {
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    start = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) onSwipe(dx < 0 ? 1 : -1);
  });
  el.addEventListener("pointercancel", () => { start = null; });
}

attachSwipe(stageVisual, (dir) => moveStage(dir));
$("stage-prev").addEventListener("click", () => moveStage(-1));
$("stage-next").addEventListener("click", () => moveStage(1));
stageSwap.addEventListener("click", () => {
  stageView = stageView === "plant" ? "material" : "plant";
  renderStage(0, true);
});
$("stage-detail").addEventListener("click", () => {
  detailReturnFocus = $("stage-detail");
  pendingOrigin = stageImage.getBoundingClientRect();
  location.hash = "herb/" + herbs[stageIndex].id;
});
$("stage-save").addEventListener("click", (e) => toggleCollection(herbs[stageIndex], e.currentTarget));
$("filmstrip").addEventListener("click", (e) => {
  const b = e.target.closest(".film");
  if (!b) return;
  const off = Number(b.dataset.offset);
  if (off) moveStage(off);
});
stage.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  moveStage(e.key === "ArrowRight" ? 1 : -1);
});
stageVisual.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || !motionOK()) return;
  const r = stageVisual.getBoundingClientRect();
  stageVisual.style.setProperty("--px", ((e.clientX - r.left) / r.width - .5) * 2);
  stageVisual.style.setProperty("--py", ((e.clientY - r.top) / r.height - .5) * 2);
});
stageVisual.addEventListener("pointerleave", () => { stageVisual.style.setProperty("--px", 0); stageVisual.style.setProperty("--py", 0); });

let searchTimer;
searchEl.addEventListener("input", () => {
  clearTimeout(searchTimer);
  $("search-clear").hidden = !searchEl.value;
  searchTimer = setTimeout(refresh, 120);
});
searchEl.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && searchEl.value) { e.preventDefault(); searchEl.value = ""; refresh(); }
});
$("search-clear").addEventListener("click", () => { searchEl.value = ""; refresh(); searchEl.focus(); });
$("sort").value = state.sort;
$("sort").addEventListener("change", (e) => { state.sort = e.target.value; store.set(KEYS.sort, state.sort); refresh(); });
for (const b of document.querySelectorAll("[data-layout]")) {
  b.setAttribute("aria-pressed", String(b.dataset.layout === state.layout));
  b.addEventListener("click", () => {
    if (state.layout === b.dataset.layout) return;
    state.layout = b.dataset.layout;
    store.set(KEYS.layout, state.layout);
    for (const x of document.querySelectorAll("[data-layout]")) x.setAttribute("aria-pressed", String(x === b));
    renderCatalog();
  });
}
$("reset").addEventListener("click", () => {
  state.category = "all";
  searchEl.value = "";
  if (state.collectionMode) location.hash = "catalog";
  else refresh();
});
$("load-more").addEventListener("click", () => { state.limit += PAGE; renderCatalog({ reset: false }); });
if ("IntersectionObserver" in window) {
  new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting) && state.matches.length > state.limit) {
      state.limit += PAGE;
      renderCatalog({ reset: false });
    }
  }, { rootMargin: "900px 0px" }).observe($("sentinel"));
}

document.addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const typing = e.target.closest("input, textarea, select, [contenteditable]");
  if (detail.open) {
    if (!typing && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); stepDetail(e.key === "ArrowRight" ? 1 : -1); }
    return;
  }
  if (formulaDialog.open) {
    if (!typing && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); stepFormula(e.key === "ArrowRight" ? 1 : -1); }
    return;
  }
  if (quizDialog.open) return;
  if (e.key === "/" && !typing) { e.preventDefault(); (state.formulasMode ? $("f-search") : searchEl).focus(); }
});

/* Theme */
$("theme-toggle").addEventListener("click", (e) => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  const apply = () => { document.documentElement.dataset.theme = next; store.set(KEYS.theme, next); };
  if (!document.startViewTransition || !motionOK()) return apply();
  const r = e.currentTarget.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => {
    document.documentElement.animate(
      { clipPath: ["circle(0px at " + x + "px " + y + "px)", "circle(" + radius + "px at " + x + "px " + y + "px)"] },
      { duration: 650, easing: "cubic-bezier(.65,0,.35,1)", pseudoElement: "::view-transition-new(root)" }
    );
  }).catch(() => {});
});

/* Scroll-linked chrome */
const toTop = $("to-top");
const progressRing = $("to-top-progress");
const progressBar = $("scroll-progress");
let scrollQueued = false;
function onScroll() {
  scrollQueued = false;
  const y = scrollY;
  const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
  const p = Math.min(1, y / max);
  topbar.classList.toggle("is-scrolled", y > 8);
  progressBar.style.transform = "scaleX(" + p + ")";
  progressRing.style.strokeDashoffset = String(132 * (1 - p));
  toTop.classList.toggle("is-visible", y > innerHeight * .9);
  const headerH = topbar.offsetHeight;
  toolbar.classList.toggle("is-stuck", toolbar.getBoundingClientRect().top <= headerH + 9 && $("catalog").getBoundingClientRect().top < headerH);
}
addEventListener("scroll", () => { if (!scrollQueued) { scrollQueued = true; requestAnimationFrame(onScroll); } }, { passive: true });
addEventListener("resize", () => { positionNavPill(); onScroll(); });
toTop.addEventListener("click", () => scrollTo({ top: 0, behavior: motionOK() ? "smooth" : "auto" }));
addEventListener("hashchange", applyRoute);

/* =========================================================
   Bamboo-slip Classical Formulas (竹简方谱)
   ========================================================= */
const formulaList = typeof formulas !== "undefined" ? formulas : [];
const formulaMap = new Map(formulaList.map((f) => [f.id, f]));
const herbToFormulas = new Map();
const BOOKS = ["伤寒论", "金匮要略", "太平惠民和剂局方", "小儿药证直诀", "景岳全书", "其他典籍"];

function bookOf(source) {
  for (const b of BOOKS.slice(0, -1)) if (source.includes(b)) return b;
  return "其他典籍";
}
for (const f of formulaList) {
  f._book = bookOf(f.source);
  f._search = normalize([f.name, f.source, f.effect, f.indication, ...f.herbs.map((h) => h.name)].join("|"));
  for (const h of f.herbs) {
    if (!h.herbId) continue;
    const arr = herbToFormulas.get(h.herbId) || [];
    if (!arr.includes(f)) arr.push(f);
    herbToFormulas.set(h.herbId, arr);
  }
}

const formulaDialog = $("formula-detail");
const ingredientDialog = $("ingredient-detail");
let openFormula = null;
$("formulas-count").textContent = formulaList.length;

const findHerb = (id) => herbs[herbIndex.get(id)];
const ingredientOptions = (h) => (h.options || []).map(findHerb).filter(Boolean);

function slipHTML(h, { full = false, index = 0 } = {}) {
  const matched = findHerb(h.herbId);
  const image = (src, alt = "") => '<img class="slip-img" src="' + escapeHTML(src) + '" alt="' + escapeHTML(alt) + '" loading="lazy" decoding="async">';
  const alternatives = ingredientOptions(h);
  const src = h.image || (matched && materialSrc(matched));
  const imgHTML = alternatives.length
    ? '<span class="slip-art-pair">' + alternatives.map((herb) => image(materialSrc(herb), herb.name)).join("") + "</span>"
    : src ? image(src) : "";
  const specHTML = full && h.spec ? '<span class="slip-spec" title="' + escapeHTML(h.spec) + '">' + escapeHTML(h.spec.slice(0, 6)) + "</span>" : "";
  const inner = imgHTML + '<span class="slip-name">' + escapeHTML(h.name) + "</span>" + specHTML;
  if (full && matched) {
    return '<button class="slip" type="button" data-herb-id="' + matched.id + '" style="--d:' + index * 45 + 'ms" title="查看「' + escapeHTML(matched.name) + '」详情">' + inner + "</button>";
  }
  if (full && (src || alternatives.length)) {
    return '<button class="slip" type="button" data-ingredient-index="' + index + '" style="--d:' + index * 45 + 'ms" aria-label="查看' + escapeHTML(h.name) + '">' + inner + "</button>";
  }
  return '<div class="slip" style="--d:' + index * 45 + 'ms">' + inner + "</div>";
}

function showIngredient(h) {
  $("ingredient-title").textContent = h.name;
  $("ingredient-formula").textContent = openFormula.name;
  const spec = h.spec?.trim();
  $("ingredient-facts").hidden = !spec || /^[\s—–-]+$/.test(spec);
  $("ingredient-spec").textContent = spec || "";
  const visual = $("ingredient-visual");
  visual.replaceChildren();
  const alternatives = ingredientOptions(h);
  for (const item of alternatives.length ? alternatives : [h]) {
    const image = new Image();
    image.alt = alternatives.length ? "" : h.name;
    image.src = alternatives.length ? materialSrc(item) : h.image;
    if (alternatives.length) {
      const link = document.createElement("a");
      link.href = "#herb/" + item.id;
      link.append(image, item.name);
      visual.append(link);
    } else {
      visual.append(image);
    }
  }
  ingredientDialog.querySelector(".sheet-scroll").scrollTop = 0;
  ingredientDialog.showModal();
  ingredientDialog.querySelector(".close").focus({ preventScroll: true });
}

function renderHerbFormulas(h) {
  const list = herbToFormulas.get(h.id) || [];
  const wrap = $("herb-formulas-wrap");
  wrap.hidden = list.length === 0;
  if (!list.length) return;
  $("herb-formulas").innerHTML = list.map((f) =>
    '<button class="hf-pill" type="button" data-formula-id="' + f.id + '"><b>' + escapeHTML(f.name) + "</b><small>" + escapeHTML(f.source.replace(/（.*?）/g, "")) + "</small></button>"
  ).join("");
}
$("herb-formulas").addEventListener("click", (e) => {
  const b = e.target.closest("[data-formula-id]");
  if (!b) return;
  location.hash = "formula/" + b.dataset.formulaId;
});

function buildFormulaFilters() {
  const wrap = $("f-filters");
  wrap.innerHTML = "";
  for (const b of ["all", ...BOOKS]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter";
    btn.dataset.book = b;
    btn.innerHTML = escapeHTML(b === "all" ? "全部典籍" : b === "其他典籍" ? "其他典籍" : "《" + b + "》") + "<i>0</i>";
    btn.addEventListener("click", () => {
      state.formulaBook = b;
      renderFormulas();
    });
    wrap.append(btn);
  }
}
buildFormulaFilters();

function renderFormulas() {
  const q = normalize($("f-search").value.trim());
  const pool = formulaList.filter((f) => !q || f._search.includes(q));
  const counts = { all: pool.length };
  for (const f of pool) counts[f._book] = (counts[f._book] || 0) + 1;
  const matches = state.formulaBook === "all" ? pool : pool.filter((f) => f._book === state.formulaBook);
  state.formulaMatches = matches;

  $("f-count").innerHTML = (q || state.formulaBook !== "all")
    ? "显示 <b>" + matches.length + "</b> / " + formulaList.length + " 首官方名方"
    : "共 <b>" + formulaList.length + "</b> 首官方经典名方 · 严格据原件收录";
  for (const btn of $("f-filters").children) {
    const b = btn.dataset.book;
    const n = counts[b] || 0;
    btn.querySelector("i").textContent = n;
    btn.setAttribute("aria-pressed", String(b === state.formulaBook));
    btn.disabled = n === 0 && b !== "all" && b !== state.formulaBook;
  }
  $("f-search-clear").hidden = !$("f-search").value;
  $("f-empty").hidden = matches.length > 0;

  const grid = $("f-cards");
  grid.innerHTML = matches.map((f) => {
    return '<article class="f-card" data-formula-id="' + f.id + '" tabindex="0" role="button" aria-label="查看' + escapeHTML(f.name) + '竹简方谱">' +
      '<div class="f-card-head"><h3 class="f-card-name">' + escapeHTML(f.name) + '</h3><span class="f-card-source">' + escapeHTML(f.source) + "</span></div>" +
      '<p class="f-card-effect">' + escapeHTML(f.effect) + "</p>" +
      '<div class="bamboo-scroll is-mini">' + f.herbs.map((h, i) => slipHTML(h, { full: false, index: i })).join("") + "</div>" +
      '<div class="f-card-foot"><span>' + escapeHTML(f.batch) + "</span><span>共 " + f.herbs.length + " 味</span></div>" +
    "</article>";
  }).join("");
}

$("f-cards").addEventListener("click", (e) => {
  const c = e.target.closest(".f-card");
  if (c) location.hash = "formula/" + c.dataset.formulaId;
});
$("f-cards").addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const c = e.target.closest(".f-card");
  if (c) { e.preventDefault(); location.hash = "formula/" + c.dataset.formulaId; }
});
let fSearchTimer;
$("f-search").addEventListener("input", () => {
  clearTimeout(fSearchTimer);
  $("f-search-clear").hidden = !$("f-search").value;
  fSearchTimer = setTimeout(renderFormulas, 120);
});
$("f-search-clear").addEventListener("click", () => { $("f-search").value = ""; renderFormulas(); $("f-search").focus(); });
$("f-reset").addEventListener("click", () => { state.formulaBook = "all"; $("f-search").value = ""; renderFormulas(); });

function showFormulaDetail(f) {
  openFormula = f;
  const list = state.formulaMatches.includes(f) ? state.formulaMatches : formulaList;
  const pos = list.indexOf(f);
  $("fd-code").textContent = f.id.toUpperCase() + " · 古代经典名方";
  $("fd-pos").textContent = (pos + 1) + " / " + list.length;
  $("fd-title").textContent = f.name;
  $("fd-source").textContent = "出处：" + f.source;
  $("fd-batch").textContent = "国家中医药管理局 · " + f.batch;

  const lead = '<div class="slip is-lead" style="--d:0ms"><span class="slip-lead-seal">经典名方</span><span class="slip-name">' + escapeHTML(f.name) + "</span></div>";
  $("fd-slips").innerHTML = lead + f.herbs.map((h, i) => slipHTML(h, { full: true, index: i + 1 })).join("");
  $("fd-effect").textContent = f.effect || "见原文";
  $("fd-ind-row").hidden = !f.indication;
  $("fd-indication").textContent = f.indication || "";
  $("fd-orig-row").hidden = !f.originText;
  $("fd-origin").textContent = f.originText || "";
  formulaDialog.querySelector(".sheet-scroll").scrollTop = 0;

  if (!formulaDialog.open) {
    formulaDialog.classList.remove("is-closing");
    formulaDialog.showModal();
    formulaDialog.querySelector(".close").focus({ preventScroll: true });
  }
}

function stepFormula(delta) {
  if (!openFormula) return;
  const list = state.formulaMatches.includes(openFormula) ? state.formulaMatches : formulaList;
  const i = list.indexOf(openFormula);
  const next = list[(i + delta + list.length) % list.length];
  history.replaceState(null, "", "#formula/" + next.id);
  showFormulaDetail(next);
}

function requestCloseFormula() {
  history.replaceState(null, "", state.lastPage || "#formulas");
  applyRoute();
}

$("fd-prev").addEventListener("click", () => stepFormula(-1));
$("fd-next").addEventListener("click", () => stepFormula(1));
formulaDialog.querySelector(".close").addEventListener("click", requestCloseFormula);
formulaDialog.addEventListener("cancel", (e) => { e.preventDefault(); requestCloseFormula(); });
formulaDialog.addEventListener("click", (e) => { if (e.target === formulaDialog) requestCloseFormula(); });
$("fd-slips").addEventListener("click", (e) => {
  const b = e.target.closest("button.slip");
  if (!b) return;
  if (b.dataset.herbId) {
    location.hash = "herb/" + b.dataset.herbId;
    return;
  }
  const h = openFormula?.herbs[Number(b.dataset.ingredientIndex) - 1];
  if (h) showIngredient(h);
});
ingredientDialog.querySelector(".close").addEventListener("click", () => ingredientDialog.close());
ingredientDialog.addEventListener("click", (e) => { if (e.target === ingredientDialog) ingredientDialog.close(); });

/* =========================================================
   Interactive Dispensing Bench (互动抓药案)
   ========================================================= */
const benchDialog = $("bench");
const benchPicked = []; // array of herb IDs
// 《中国药典》十八反、十九畏核心配伍禁忌规则
const INCOMPATIBLE = [
  { type: "十八反", a: ["甘草", "炙甘草"], b: ["甘遂", "京大戟", "红大戟", "海藻", "芫花"], note: "甘草反甘遂、大戟、海藻、芫花（《中国药典》）" },
  { type: "十八反", a: ["制川乌", "川乌", "草乌", "制附子", "附子"], b: ["半夏", "瓜蒌", "川贝母", "浙贝母", "平贝母", "土贝母", "白蔹", "白及"], note: "乌头（附子）反半夏、瓜蒌、贝母、白蔹、白及（《中国药典》）" },
  { type: "十八反", a: ["藜芦"], b: ["人参", "西洋参", "红参", "党参", "南沙参", "北沙参", "丹参", "玄参", "苦参", "细辛", "白芍", "赤芍"], note: "藜芦反诸参、细辛、芍药（《中国药典》）" },
  { type: "十九畏", a: ["硫黄"], b: ["芒硝", "玄明粉"], note: "硫黄畏朴硝（芒硝）（《中国药典》）" },
  { type: "十九畏", a: ["丁香"], b: ["郁金"], note: "丁香畏郁金（《中国药典》）" },
  { type: "十九畏", a: ["人参", "红参"], b: ["五灵脂"], note: "人参畏五灵脂（《中国药典》）" },
  { type: "十九畏", a: ["肉桂", "桂枝"], b: ["赤石脂"], note: "官桂畏赤石脂（《中国药典》）" },
  { type: "十九畏", a: ["巴豆"], b: ["牵牛子"], note: "巴豆畏牵牛子（《中国药典》）" },
  { type: "十九畏", a: ["制川乌", "川乌", "草乌"], b: ["水牛角"], note: "川乌、草乌畏犀角（《中国药典》）" },
  { type: "十九畏", a: ["牙硝", "芒硝"], b: ["三棱"], note: "牙硝畏三棱（《中国药典》）" }
];

// Prioritize herbs that appear most frequently in official NATCM formulas for the default drawer
const benchFreqHerbs = herbs.slice().sort((a, b) => (herbToFormulas.get(b.id)?.length || 0) - (herbToFormulas.get(a.id)?.length || 0));

function checkBenchConflicts() {
  const names = benchPicked.map((id) => herbs[herbIndex.get(id)].name);
  const alerts = [];
  const conflictNames = new Set();
  for (const rule of INCOMPATIBLE) {
    const hitA = names.filter((n) => rule.a.includes(n));
    const hitB = names.filter((n) => rule.b.includes(n));
    if (hitA.length && hitB.length) {
      alerts.push("【" + rule.type + "】" + hitA.join("、") + " 与 " + hitB.join("、") + " — " + rule.note);
      hitA.forEach((n) => conflictNames.add(n));
      hitB.forEach((n) => conflictNames.add(n));
    }
  }
  return { alerts, conflictNames };
}

function renderBench() {
  const { alerts, conflictNames } = checkBenchConflicts();
  $("bench-count").textContent = benchPicked.length + " 味";
  $("bench-clear").hidden = benchPicked.length === 0;

  const tray = $("bench-tray");
  if (benchPicked.length === 0) {
    tray.innerHTML = '<p class="bench-empty-tip">从下方药斗中点选药材，逐味落入竹简药盘，实时校验十八反十九畏并匹配官方经典名方。</p>';
  } else {
    tray.innerHTML = benchPicked.map((id) => {
      const h = herbs[herbIndex.get(id)];
      const bad = conflictNames.has(h.name) ? " is-conflict" : "";
      return '<button class="slip' + bad + '" type="button" data-remove-id="' + h.id + '" title="点击撤回「' + escapeHTML(h.name) + '」">' +
        '<img class="slip-img" src="' + materialSrc(h) + '" alt="' + escapeHTML(h.name) + '">' +
        '<span class="slip-name">' + escapeHTML(h.name) + "</span></button>";
    }).join("");
  }

  const alertEl = $("bench-alert");
  alertEl.hidden = alerts.length === 0;
  if (alerts.length) {
    alertEl.innerHTML = "<strong>⚠ 触发《中国药典》配伍禁忌提醒</strong>" + alerts.map((a) => "<div>" + escapeHTML(a) + "</div>").join("");
  }

  const pickedSet = new Set(benchPicked);
  const matchWrap = $("bench-matches-wrap");
  if (benchPicked.length === 0) {
    matchWrap.hidden = true;
  } else {
    const scored = [];
    for (const f of formulaList) {
      const uniqueIds = [...new Set(f.herbs.map((h) => h.herbId).filter(Boolean))];
      const hit = uniqueIds.filter((id) => pickedSet.has(id)).length;
      if (hit === 0) continue;
      const missing = f.herbs.filter((h) => !h.herbId || !pickedSet.has(h.herbId));
      const complete = missing.length === 0;
      scored.push({ f, hit, total: f.herbs.length, missing, complete, score: (complete ? 100 : 0) + hit * 3 + hit / f.herbs.length });
    }
    scored.sort((a, b) => b.score - a.score);
    const top = scored.slice(0, 6);
    matchWrap.hidden = top.length === 0;
    $("bench-matches").innerHTML = top.map((m) => {
      const missHTML = m.complete
        ? '<div class="bm-missing">✨ 已完整集齐官方原方组成！</div>'
        : '<div class="bm-missing"><span>差：</span>' + m.missing.slice(0, 4).map((h) =>
            h.herbId
              ? '<button class="bm-add" type="button" data-add-id="' + h.herbId + '">+ ' + escapeHTML(h.name) + "</button>"
              : "<span>" + escapeHTML(h.name) + "</span>"
          ).join("") + (m.missing.length > 4 ? "<span>等 " + m.missing.length + " 味</span>" : "") + "</div>";
      return '<div class="bm-item' + (m.complete ? " is-complete" : "") + '">' +
        '<div class="bm-head"><button class="bm-name" type="button" data-open-formula="' + m.f.id + '">' + escapeHTML(m.f.name) + '</button><span class="bm-ratio">' + m.hit + " / " + m.total + " 味</span></div>" +
        '<div class="bm-source">' + escapeHTML(m.f.source) + "</div>" + missHTML + "</div>";
    }).join("");
  }
  renderBenchPicker();
}

function renderBenchPicker() {
  const q = normalize($("bench-search").value.trim());
  const pool = q ? benchFreqHerbs.filter((h) => h._search.includes(q)) : benchFreqHerbs;
  const pickedSet = new Set(benchPicked);
  $("bench-picker").innerHTML = pool.slice(0, 40).map((h) =>
    '<button class="bp-btn" type="button" data-pick-id="' + h.id + '" aria-pressed="' + pickedSet.has(h.id) + '">' +
    '<img src="' + materialSrc(h) + '" alt="" loading="lazy" decoding="async"><span>' + escapeHTML(h.name) + "</span></button>"
  ).join("");
}

function toggleBenchHerb(id, sourceEl) {
  const idx = benchPicked.indexOf(id);
  if (idx >= 0) benchPicked.splice(idx, 1);
  else {
    if (benchPicked.length >= 12) { toast("药盘最多同时放入 12 味药材"); return; }
    benchPicked.push(id);
    burst(sourceEl);
  }
  renderBench();
}

$("open-bench").addEventListener("click", () => {
  renderBench();
  benchDialog.classList.remove("is-closing");
  benchDialog.showModal();
});
$("bench-clear").addEventListener("click", () => { benchPicked.length = 0; renderBench(); });
$("bench-search").addEventListener("input", renderBenchPicker);
$("bench-picker").addEventListener("click", (e) => {
  const b = e.target.closest("[data-pick-id]");
  if (b) toggleBenchHerb(b.dataset.pickId, b);
});
$("bench-tray").addEventListener("click", (e) => {
  const b = e.target.closest("[data-remove-id]");
  if (b) toggleBenchHerb(b.dataset.removeId);
});
$("bench-matches").addEventListener("click", async (e) => {
  const add = e.target.closest("[data-add-id]");
  if (add) { toggleBenchHerb(add.dataset.addId, add); return; }
  const open = e.target.closest("[data-open-formula]");
  if (open) {
    await closeSheet(benchDialog);
    location.hash = "formula/" + open.dataset.openFormula;
  }
});
benchDialog.querySelector(".close").addEventListener("click", () => closeSheet(benchDialog));
benchDialog.addEventListener("cancel", (e) => { e.preventDefault(); closeSheet(benchDialog); });
benchDialog.addEventListener("click", (e) => { if (e.target === benchDialog) closeSheet(benchDialog); });

/* =========================================================
   Classical Formula Constellation Map (经方关系星图) · r2
   ========================================================= */
const graphDialog = $("graph-dialog");
const graphStage = $("graph-stage");
const graphCanvas = $("graph-canvas");
const graphCtx = graphCanvas.getContext("2d");
const graphHud = $("graph-hud");
const graphSearch = $("graph-search");
const graphSuggest = $("graph-suggest");
const graphTip = $("graph-tip");
const G_TAU = Math.PI * 2;
const gClamp = (v, a, b) => Math.min(b, Math.max(a, v));
const DYNASTIES = ["汉", "唐", "宋", "金", "明", "清"];
const DYN_NAMES = { "汉": "汉代", "唐": "唐代", "宋": "宋代", "金": "金元", "明": "明代", "清": "清代" };
const GRAPH_PALETTE = {
  dyn: {
    light: { "汉": "#3d6a50", "唐": "#b5853b", "宋": "#3f7489", "金": "#84557a", "明": "#b4452e", "清": "#6c7a35" },
    dark: { "汉": "#8ec4a1", "唐": "#dfb674", "宋": "#7bb6c7", "金": "#c49bbb", "明": "#e88a70", "清": "#bcc77e" }
  },
  book: {
    light: { "伤寒论": "#3d6a50", "金匮要略": "#b5853b", "太平惠民和剂局方": "#b4452e", "小儿药证直诀": "#3f7489", "景岳全书": "#84557a", "其他典籍": "#857a62" },
    dark: { "伤寒论": "#8ec4a1", "金匮要略": "#dfb674", "太平惠民和剂局方": "#e88a70", "小儿药证直诀": "#7bb6c7", "景岳全书": "#c49bbb", "其他典籍": "#ada48f" }
  }
};
const GRAPH_SANS = '"PingFang SC","Microsoft YaHei",sans-serif';
const GRAPH_BRUSH = '"Bencao Brush Kai","Kaiti SC",STKaiti,KaiTi,serif';

/* Per-formula dynasty / book / herb ids, per-herb dynasty spread (official data only) */
const herbDynCount = new Map();
const herbFormulaTotal = new Map();
for (const f of formulaList) {
  const d = (f.source.match(/（\s*([^•·\s（）]+)\s*[•·]/) || [])[1];
  f._dyn = DYNASTIES.includes(d) ? d : "清";
  f._bookName = (f.source.match(/《([^》]+)》/) || [])[1] || f.source;
  f._hids = [...new Set(f.herbs.map((h) => h.herbId).filter((id) => id && herbIndex.has(id)))];
  for (const id of f._hids) {
    let m = herbDynCount.get(id);
    if (!m) herbDynCount.set(id, (m = {}));
    m[f._dyn] = (m[f._dyn] || 0) + 1;
    herbFormulaTotal.set(id, (herbFormulaTotal.get(id) || 0) + 1);
  }
}

const graphImgCache = new Map();
function getGraphImg(src) {
  let img = graphImgCache.get(src);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.src = src;
    img.onload = () => { graph.dirty = true; };
    graphImgCache.set(src, img);
  }
  return img;
}

const graph = {
  group: "dyn", filter: "all",
  nodes: [], edges: [], ghosts: [], nodeMap: new Map(), adj: new Map(), active: [],
  anchors: new Map(), groupCounts: new Map(),
  cam: { x: 0, y: 0, k: 1, tx: 0, ty: 0, tk: 1 },
  selected: null, hovered: null, preview: null,
  dragNode: null, panning: false, pointerDown: null, moved: false, pinch: null,
  raf: 0, alpha: 0, dirty: true, focusMix: 0, autoFit: 0,
  last: 0, frame: 0, dpr: 1, stars: null
};

const graphDark = () => document.documentElement.dataset.theme === "dark";
const groupOf = (f) => (graph.group === "dyn" ? f._dyn : f._book);
const groupKeys = () => (graph.group === "dyn" ? DYNASTIES : BOOKS);
const groupLabel = (k) => (graph.group === "dyn" ? DYN_NAMES[k] : k === "其他典籍" ? k : "《" + k + "》");
const groupColor = (k, dark = graphDark()) => GRAPH_PALETTE[graph.group][dark ? "dark" : "light"][k] || "#888";
const dynColor = (k, dark = graphDark()) => GRAPH_PALETTE.dyn[dark ? "dark" : "light"][k] || "#888";
const herbRadius = (deg) => Math.min(25, 11 + Math.sqrt(deg) * 2.2);
const easeOutBack = (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };

function buildGraphFilters() {
  const wrap = $("graph-filters");
  wrap.innerHTML = "";
  for (const k of ["all", ...groupKeys()]) {
    const n = k === "all" ? formulaList.length : formulaList.filter((f) => groupOf(f) === k).length;
    if (!n) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "filter";
    btn.dataset.gkey = k;
    btn.innerHTML = (k === "all" ? "" : '<span class="swatch" style="--sw:' + groupColor(k, false) + '"></span>') +
      escapeHTML(k === "all" ? "全部经方" : groupLabel(k)) + "<i>" + n + "</i>";
    btn.setAttribute("aria-pressed", String(k === graph.filter));
    btn.addEventListener("click", () => setGraphFilter(k));
    wrap.append(btn);
  }
}
function setGraphFilter(k) {
  if (graph.filter === k) return;
  graph.filter = k;
  for (const x of $("graph-filters").children) x.setAttribute("aria-pressed", String(x.dataset.gkey === k));
  initGraphData("morph");
}
buildGraphFilters();

function makeGraphNode(o) {
  return Object.assign({ vx: 0, vy: 0, vis: 0, tVis: 1, lit: 1, act: 0, born: 0, ox: 0, oy: 0, px: o.x, py: o.y, seed: Math.random(), deg: 0 }, o);
}

function initGraphData(mode = "morph") {
  const now = performance.now();
  const anim = motionOK();
  const active = graph.filter === "all" ? formulaList : formulaList.filter((f) => groupOf(f) === graph.filter);
  graph.active = active;
  const freq = new Map();
  for (const f of active) for (const id of f._hids) freq.set(id, (freq.get(id) || 0) + 1);
  const minFreq = graph.filter === "all" ? 3 : 1;
  const prev = new Map(graph.nodeMap);
  for (const g of graph.ghosts) if (!prev.has(g.id)) prev.set(g.id, g);
  const nodes = [], nodeMap = new Map(), adj = new Map();

  // Sector anchors: each group owns an arc of the outer sky proportional to its size
  const counts = new Map();
  for (const f of active) counts.set(groupOf(f), (counts.get(groupOf(f)) || 0) + 1);
  const anchors = new Map();
  let acc = 0;
  for (const k of groupKeys()) {
    const c = counts.get(k);
    if (!c) continue;
    anchors.set(k, -Math.PI / 2 + ((acc + c / 2) / active.length) * G_TAU);
    acc += c;
  }
  graph.anchors = anchors;
  graph.groupCounts = counts;

  const kept = [...freq].filter(([, n]) => n >= minFreq).sort((a, b) => b[1] - a[1]);
  kept.forEach(([id, deg], i) => {
    const h = herbs[herbIndex.get(id)];
    const nid = "h:" + id;
    let n = prev.get(nid);
    if (n) n.tVis = 1;
    else {
      const a = i * 2.39996, rad = 16 + Math.sqrt(i) * 38;
      n = makeGraphNode({
        id: nid, kind: "herb", ref: h, label: h.name, x: Math.cos(a) * rad, y: Math.sin(a) * rad,
        img: getGraphImg(materialSrc(h)), key: normalize([h.name, h.pinyin, ...(h.aliases || [])].join("|"))
      });
      n.ox = n.x * 0.3; n.oy = n.y * 0.3; n.born = now + 120 + i * 5;
    }
    n.deg = deg;
    n.r = herbRadius(deg);
    nodes.push(n); nodeMap.set(nid, n); adj.set(nid, new Set());
  });

  active.forEach((f, i) => {
    const nid = "f:" + f.id;
    let n = prev.get(nid);
    if (n) n.tVis = 1;
    else {
      const a = (anchors.get(groupOf(f)) ?? 0) + (Math.random() - 0.5) * 0.6;
      const rad = 260 + Math.random() * 80;
      n = makeGraphNode({ id: nid, kind: "formula", ref: f, label: f.name, x: Math.cos(a) * rad, y: Math.sin(a) * rad, key: normalize(f.name + "|" + f._bookName) });
      const hub = f._hids.map((id) => nodeMap.get("h:" + id)).find(Boolean);
      n.ox = hub ? hub.x : n.x * 0.4; n.oy = hub ? hub.y : n.y * 0.4;
      n.born = now + 260 + i * 6;
    }
    n.r = 8.5; n.deg = 0;
    nodes.push(n); nodeMap.set(nid, n); adj.set(nid, new Set());
  });

  const edges = [];
  for (const f of active) {
    const fn = nodeMap.get("f:" + f.id);
    for (const hid of f._hids) {
      const hn = nodeMap.get("h:" + hid);
      if (!hn) continue;
      edges.push({ a: hn, b: fn, hl: 0, seed: Math.random(), mx: 0, my: 0 });
      adj.get(hn.id).add(fn.id);
      adj.get(fn.id).add(hn.id);
      fn.deg++;
    }
  }

  graph.ghosts = [...prev.values()].filter((n) => !nodeMap.has(n.id));
  for (const g of graph.ghosts) { g.tVis = 0; g.born = 0; g.ox = g.x * 0.75; g.oy = g.y * 0.75; }
  graph.nodes = nodes;
  graph.edges = edges;
  graph.nodeMap = nodeMap;
  graph.adj = adj;
  graph.selected = graph.hovered = graph.preview = null;
  graphSearch.value = "";
  hideGraphSuggest();
  renderGraphHud(null);
  $("graph-stats").textContent = active.length + " 方 · " + kept.length + " 味 · " + edges.length + " 条配伍线";

  if (mode === "intro" || !anim) {
    for (let t = 0; t < 220; t++) stepGraphPhysics(1 - t * 0.0042);
    graph.alpha = 0.1;
    graph.ghosts = anim ? graph.ghosts : [];
    playGraphIntro();
    fitGraphView(true);
  } else {
    graph.alpha = 1;
    graph.autoFit = 95;
  }
  graph.dirty = true;
}

function playGraphIntro() {
  const now = performance.now();
  if (!motionOK()) {
    for (const n of graph.nodes) { n.vis = n.tVis = 1; n.born = 0; n.px = n.x; n.py = n.y; }
    return;
  }
  for (const n of graph.nodes) {
    n.vis = 0;
    n.ox = n.x * 0.12; n.oy = n.y * 0.12;
    n.born = now + 60 + Math.hypot(n.x, n.y) * 1.2 + (n.kind === "herb" ? 0 : 80) + Math.random() * 70;
  }
}

function stepGraphPhysics(alpha) {
  const nodes = graph.nodes;
  const n = nodes.length;
  const all = graph.filter === "all";
  const repel = all ? 5800 : 5200;
  for (let i = 0; i < n; i++) {
    const a = nodes[i];
    for (let j = i + 1; j < n; j++) {
      const b = nodes[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.1;
      const nx = dx / dist, ny = dy / dist;
      const minD = a.r + b.r + (a.kind === "herb" && b.kind === "herb" ? 42 : 30);
      let f = (repel / (dist * dist + 25)) * alpha;
      if (dist < minD) f += (minD - dist) * 0.24 * alpha;
      a.vx -= nx * f; a.vy -= ny * f;
      b.vx += nx * f; b.vy += ny * f;
    }
  }
  const rest = all ? 185 : 175;
  for (const e of graph.edges) {
    const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    const pull = (d - rest) * 0.015 * alpha;
    const fx = (dx / d) * pull, fy = (dy / d) * pull;
    e.a.vx += fx * 0.32; e.a.vy += fy * 0.32;
    e.b.vx -= fx * 0.85; e.b.vy -= fy * 0.85;
  }
  for (const nd of nodes) {
    if (nd === graph.dragNode) { nd.vx = 0; nd.vy = 0; continue; }
    const g = (nd.kind === "herb" ? 0.0065 : 0.0025) * alpha;
    nd.vx -= nd.x * g;
    nd.vy -= nd.y * g;
    if (all && nd.kind === "formula") {
      const a = graph.anchors.get(groupOf(nd.ref));
      if (a !== undefined) {
        nd.vx += (Math.cos(a) * 480 - nd.x) * 0.0045 * alpha;
        nd.vy += (Math.sin(a) * 480 - nd.y) * 0.0045 * alpha;
      }
    }
    nd.vx *= 0.82; nd.vy *= 0.82;
    nd.x += nd.vx; nd.y += nd.vy;
  }
}

function graphStageSize() {
  return { w: Math.max(300, graphStage.clientWidth), h: Math.max(240, graphStage.clientHeight) };
}
function fitGraphView(instant = false) {
  if (!graph.nodes.length) return;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const n of graph.nodes) {
    x0 = Math.min(x0, n.x - n.r); x1 = Math.max(x1, n.x + n.r);
    y0 = Math.min(y0, n.y - n.r); y1 = Math.max(y1, n.y + n.r + 14);
  }
  const { w, h } = graphStageSize();
  const k = gClamp(Math.min((w - 70) / Math.max(100, x1 - x0), (h - 84) / Math.max(100, y1 - y0)), 0.26, 1.2);
  const c = graph.cam;
  c.tk = k; c.tx = -((x0 + x1) / 2) * k; c.ty = -((y0 + y1) / 2) * k + 8;
  if (instant) { c.x = c.tx; c.y = c.ty; c.k = c.tk; }
  graph.dirty = true;
}

function resizeGraphCanvas() {
  graph.dpr = Math.min(2, window.devicePixelRatio || 1);
  graphCanvas.width = Math.max(1, Math.round(graphStage.clientWidth * graph.dpr));
  graphCanvas.height = Math.max(1, Math.round(graphStage.clientHeight * graph.dpr));
  graph.dirty = true;
}

function screenToWorld(sx, sy) {
  return {
    x: (sx - graphStage.clientWidth / 2 - graph.cam.x) / graph.cam.k,
    y: (sy - graphStage.clientHeight / 2 - graph.cam.y) / graph.cam.k
  };
}
function pickGraphNode(sx, sy) {
  const w = screenToWorld(sx, sy);
  let best = null, bestD = Infinity;
  for (const n of graph.nodes) {
    if (n.vis < 0.5) continue;
    const hitR = Math.max(n.r + 5, 13 / graph.cam.k);
    const d = Math.hypot(w.x - n.px, w.y - n.py);
    if (d <= hitR && d < bestD) { best = n; bestD = d; }
  }
  return best;
}

/* ---------- Per-frame update: physics, tweens, camera ---------- */
function graphTick(now) {
  const dt = Math.min(64, now - (graph.last || now));
  graph.last = now;
  const anim = motionOK();
  const ease = anim ? 1 - Math.pow(0.84, dt / 16.7) : 1;
  const visEase = anim ? 1 - Math.pow(0.88, dt / 16.7) : 1;
  const tw = (cur, target, e) => (Math.abs(target - cur) < 0.004 ? target : cur + (target - cur) * e);
  let busy = false;

  if (graph.alpha > 0.006 || graph.dragNode) {
    stepGraphPhysics(Math.max(0.05, graph.alpha));
    if (!graph.dragNode) graph.alpha *= 0.968;
    busy = true;
  }
  const focus = graph.hovered || graph.preview || graph.selected;
  const nb = focus ? graph.adj.get(focus.id) : null;
  const fm = focus ? 1 : 0;
  if (graph.focusMix !== fm) { graph.focusMix = tw(graph.focusMix, fm, ease); busy = true; }

  const upd = (n) => {
    if (now >= n.born && n.vis !== n.tVis) { n.vis = tw(n.vis, n.tVis, visEase); busy = true; }
    const lt = !focus || n === focus || (nb && nb.has(n.id)) ? 1 : 0;
    if (n.lit !== lt) { n.lit = tw(n.lit, lt, ease); busy = true; }
    const at = n === graph.selected || n === graph.hovered || n === graph.preview ? 1 : 0;
    if (n.act !== at) { n.act = tw(n.act, at, ease); busy = true; }
    if (n.vis >= 1) { n.px = n.x; n.py = n.y; }
    else {
      const e = 1 - Math.pow(1 - Math.max(0, n.vis), 3);
      n.px = n.ox + (n.x - n.ox) * e;
      n.py = n.oy + (n.y - n.oy) * e;
    }
  };
  for (const n of graph.nodes) upd(n);
  for (const n of graph.ghosts) upd(n);
  if (graph.ghosts.length) graph.ghosts = graph.ghosts.filter((g) => g.vis > 0.01 || g.tVis > 0);
  for (const e of graph.edges) {
    const t = focus && (e.a === focus || e.b === focus) ? 1 : 0;
    if (e.hl !== t) { e.hl = tw(e.hl, t, ease); busy = true; }
  }

  if (graph.autoFit > 0) { graph.autoFit--; fitGraphView(false); }
  const c = graph.cam;
  if (Math.abs(c.x - c.tx) > 0.2 || Math.abs(c.y - c.ty) > 0.2 || Math.abs(c.k - c.tk) > 0.001) {
    const ce = anim ? 1 - Math.pow(0.86, dt / 16.7) : 1;
    c.x += (c.tx - c.x) * ce; c.y += (c.ty - c.y) * ce; c.k += (c.tk - c.k) * ce;
    busy = true;
  } else { c.x = c.tx; c.y = c.ty; c.k = c.tk; }
  return busy;
}

/* ---------- Rendering ---------- */
const graphTextWidth = new Map();
function measureGraphText(ctx, font, text) {
  const key = font + "|" + text;
  let v = graphTextWidth.get(key);
  if (v === undefined) { ctx.font = font; v = ctx.measureText(text).width; graphTextWidth.set(key, v); }
  return v;
}

function drawGraphStars(ctx, w, h, now, dark, anim) {
  if (!graph.stars) {
    graph.stars = Array.from({ length: 150 }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + 0.35, a: Math.random() * 0.6 + 0.25,
      sp: Math.random() * 0.0018 + 0.0005, ph: Math.random() * G_TAU, z: Math.random() * 0.22 + 0.04
    }));
  }
  ctx.fillStyle = dark ? "#f4e7c8" : "#6b5a3a";
  for (const s of graph.stars) {
    const x = (((s.x * w + graph.cam.x * s.z) % w) + w) % w;
    const y = (((s.y * h + graph.cam.y * s.z) % h) + h) % h;
    const tw = anim ? 0.55 + 0.45 * Math.sin(now * s.sp + s.ph) : 0.8;
    ctx.globalAlpha = s.a * tw * (dark ? 0.75 : 0.17);
    ctx.beginPath();
    ctx.arc(x, y, s.r, 0, G_TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawGraph(now) {
  const dpr = graph.dpr;
  const w = graphCanvas.width / dpr, h = graphCanvas.height / dpr;
  const ctx = graphCtx;
  const dark = graphDark();
  const anim = motionOK();
  const cam = graph.cam, k = cam.k;
  const focus = graph.hovered || graph.preview || graph.selected;
  const fm = graph.focusMix;
  const ink = dark ? "226,214,186" : "96,80,48";
  const paper = dark ? "#151a16" : "#fbf8f0";

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  drawGraphStars(ctx, w, h, now, dark, anim);

  ctx.save();
  ctx.translate(w / 2 + cam.x, h / 2 + cam.y);
  ctx.scale(k, k);

  // Astrolabe: concentric rings + slowly turning tick dial
  ctx.lineWidth = 1 / k;
  ctx.strokeStyle = "rgba(" + ink + "," + (dark ? 0.07 : 0.08) + ")";
  for (const rad of [210, 410, 620]) { ctx.beginPath(); ctx.arc(0, 0, rad, 0, G_TAU); ctx.stroke(); }
  const R = 760, rot = anim ? now * 0.000012 : 0;
  ctx.beginPath();
  for (let i = 0; i < 144; i++) {
    const a = rot + (i / 144) * G_TAU, len = i % 12 === 0 ? 16 : i % 4 === 0 ? 9 : 5;
    ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R);
    ctx.lineTo(Math.cos(a) * (R - len), Math.sin(a) * (R - len));
  }
  ctx.arc(0, 0, R, 0, G_TAU);
  ctx.strokeStyle = "rgba(" + ink + "," + (dark ? 0.14 : 0.15) + ")";
  ctx.stroke();

  // Edges: faint group-tinted threads, focused ones glow
  const bw = 1 / Math.max(0.6, k);
  for (const e of graph.edges) {
    const a = e.a, b = e.b;
    const v = Math.min(a.vis, b.vis);
    e.mx = (a.px + b.px) / 2 + (b.py - a.py) * 0.08;
    e.my = (a.py + b.py) / 2 - (b.px - a.px) * 0.08;
    if (v <= 0.01) continue;
    const col = groupColor(groupOf(b.ref), dark);
    const base = (dark ? 0.24 : 0.2) * (1 - 0.85 * fm) * (1 - e.hl);
    ctx.strokeStyle = col;
    if (base > 0.008) {
      ctx.globalAlpha = base * v;
      ctx.lineWidth = 0.9 * bw;
      ctx.beginPath(); ctx.moveTo(a.px, a.py); ctx.quadraticCurveTo(e.mx, e.my, b.px, b.py); ctx.stroke();
    }
    if (e.hl > 0.01) {
      ctx.globalAlpha = e.hl * v * (dark ? 0.85 : 0.72);
      ctx.lineWidth = 1.9 * bw;
      ctx.beginPath(); ctx.moveTo(a.px, a.py); ctx.quadraticCurveTo(e.mx, e.my, b.px, b.py); ctx.stroke();
    }
  }
  // Flowing qi particles along focused edges
  if (anim && focus) {
    for (const e of graph.edges) {
      if (e.hl < 0.4) continue;
      const from = e.a === focus ? e.a : e.b, to = from === e.a ? e.b : e.a;
      ctx.fillStyle = groupColor(groupOf(e.b.ref), dark);
      for (const off of [0, 0.5]) {
        const t = (now * 0.00038 + e.seed + off) % 1, u = 1 - t;
        const x = u * u * from.px + 2 * u * t * e.mx + t * t * to.px;
        const y = u * u * from.py + 2 * u * t * e.my + t * t * to.py;
        ctx.globalAlpha = e.hl * Math.sin(t * Math.PI) * 0.95;
        ctx.beginPath(); ctx.arc(x, y, 2.3 * bw, 0, G_TAU); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;

  const labels = [];
  const drawList = graph.ghosts.length ? graph.ghosts.concat(graph.nodes) : graph.nodes;
  const pulse = anim ? Math.sin(now * 0.004) : 0;

  // Formula diamonds
  for (const n of drawList) {
    if (n.kind !== "formula" || n.vis <= 0.01) continue;
    const s = easeOutBack(gClamp(n.vis, 0, 1));
    const alpha = Math.min(1, n.vis * 1.4) * (0.12 + 0.88 * n.lit);
    const col = groupColor(groupOf(n.ref), dark);
    const r = n.r * Math.max(0, s) * (1 + 0.38 * n.act);
    if (n.act > 0.01) {
      ctx.globalAlpha = alpha * 0.2 * n.act;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(n.px, n.py, r + 9 + pulse * 1.5, 0, G_TAU); ctx.fill();
      ctx.globalAlpha = alpha * 0.85 * n.act;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2 / Math.max(0.7, k);
      ctx.setLineDash([3, 4]);
      ctx.lineDashOffset = anim ? -now * 0.012 : 0;
      ctx.beginPath(); ctx.arc(n.px, n.py, r + 7, 0, G_TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = alpha;
    ctx.save();
    ctx.translate(n.px, n.py);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(-r * 0.78, -r * 0.78, r * 1.56, r * 1.56, 2.5);
    ctx.fill();
    ctx.strokeStyle = paper;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.restore();
    const showLabel = n.act > 0.05 || (fm > 0.05 && n.lit > 0.5) || k > 0.92;
    if (showLabel && n.vis > 0.4 && !(fm > 0.5 && n.lit < 0.5)) {
      labels.push({ n, wy: n.py + r, alpha, big: n.act > 0.5, pr: 60 + n.deg + 600 * n.lit * fm + 3000 * n.act + (n._shown ? 40 : 0) });
    }
  }

  // Herb medallions with HD pixel art
  for (const n of drawList) {
    if (n.kind !== "herb" || n.vis <= 0.01) continue;
    const s = easeOutBack(gClamp(n.vis, 0, 1));
    const alpha = Math.min(1, n.vis * 1.4) * (0.13 + 0.87 * n.lit);
    const r = n.r * Math.max(0, s) * (1 + 0.16 * n.act);
    const lit = fm > 0.05 && n.lit > 0.5;
    if (n.act > 0.01) {
      ctx.globalAlpha = alpha * 0.22 * n.act;
      ctx.fillStyle = dark ? "#93c3a1" : "#3d6a50";
      ctx.beginPath(); ctx.arc(n.px, n.py, r + 7 + pulse * 2.4, 0, G_TAU); ctx.fill();
    }
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(n.px, n.py, r, 0, G_TAU);
    ctx.fillStyle = dark ? "#222924" : "#fbf8f0";
    ctx.fill();
    ctx.strokeStyle = n.act > 0.3 || lit ? (dark ? "#93c3a1" : "#3d6a50") : (dark ? "rgba(214,178,120,0.5)" : "rgba(167,129,74,0.55)");
    ctx.lineWidth = n.act > 0.3 ? 2.4 : 1.4;
    ctx.stroke();
    if (n.img && n.img.complete && n.img.naturalWidth) {
      const sz = r * 1.48;
      ctx.drawImage(n.img, n.px - sz / 2, n.py - sz / 2, sz, sz);
    }
    if (n.vis > 0.4 && !(fm > 0.5 && n.lit < 0.5)) {
      labels.push({ n, wy: n.py + r, alpha, big: n.act > 0.5, pr: 200 + n.deg * 6 + 600 * n.lit * fm + 3000 * n.act + (n._shown ? 40 : 0) });
    }
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // Screen-space collision-free node labels
  const placed = [];
  const halo = dark ? "rgba(14,18,15,.88)" : "rgba(248,244,234,.92)";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  const toScreen = (x, y) => [w / 2 + cam.x + x * k, h / 2 + cam.y + y * k];
  labels.sort((a, b) => b.pr - a.pr);
  for (const L of labels) {
    const n = L.n;
    const font = L.big ? "400 19px " + GRAPH_BRUSH : (n.kind === "herb" ? "500 12px " : "500 11.5px ") + GRAPH_SANS;
    const tw = measureGraphText(ctx, font, n.label);
    const [sx, s0] = toScreen(n.px, L.wy);
    const sy = s0 + 4;
    const lh = L.big ? 20 : 14;
    const rect = [sx - tw / 2 - 3, sy - 1, sx + tw / 2 + 3, sy + lh];
    n._shown = false;
    if (rect[2] < 0 || rect[0] > w || rect[3] < 0 || rect[1] > h) continue;
    if (!L.big && placed.some((p) => rect[0] < p[2] && rect[2] > p[0] && rect[1] < p[3] && rect[3] > p[1])) continue;
    placed.push(rect);
    n._shown = true;
    ctx.font = font;
    ctx.globalAlpha = L.alpha;
    ctx.lineWidth = 3.2; ctx.strokeStyle = halo; ctx.strokeText(n.label, sx, sy);
    ctx.fillStyle = L.big ? (dark ? "#f3ecd9" : "#1f2a21") : (dark ? "#e4dccb" : "#2d342b");
    ctx.fillText(n.label, sx, sy);
  }
  ctx.globalAlpha = 1;
}

/* ---------- HUD (detail card) ---------- */
let hudToken = 0;
const hudSec = (title, extra = "") => '<p class="gh-sec">' + title + (extra ? "<small>" + extra + "</small>" : "") + "</p>";
function hudNodePill(n, extra = "") {
  const col = n.kind === "formula" ? groupColor(groupOf(n.ref)) : null;
  return '<button class="gh-link" type="button" data-focus-node="' + n.id + '">' +
    (col ? '<i class="gh-dot" style="--c:' + col + '"></i>' : "") + escapeHTML(n.label) + extra + "</button>";
}
function renderGraphHud(node) {
  if (!node) { hideGraphHud(); return; }
  hudToken++;
  const wasHidden = graphHud.hidden;
  let html;
  if (node.kind === "herb") {
    const h = node.ref;
    const order = groupKeys();
    const rel = [...graph.adj.get(node.id)].map((id) => graph.nodeMap.get(id)).filter(Boolean)
      .sort((a, b) => order.indexOf(groupOf(a.ref)) - order.indexOf(groupOf(b.ref)));
    const dyn = herbDynCount.get(h.id) || {};
    const total = herbFormulaTotal.get(h.id) || 0;
    const ds = DYNASTIES.filter((d) => dyn[d]);
    const co = new Map();
    for (const f of graph.active) if (f._hids.includes(h.id)) for (const id of f._hids) if (id !== h.id) co.set(id, (co.get(id) || 0) + 1);
    const top = [...co].sort((a, b) => b[1] - a[1]).slice(0, 6);
    html =
      '<div class="gh-head"><img class="gh-img" src="' + materialSrc(h) + '" alt="">' +
      '<div class="gh-meta"><h3 class="gh-title">' + escapeHTML(h.name) + "</h3>" +
      '<p class="gh-sub">核心药材 · 当前星图入 ' + rel.length + " 方 · 88 首中共见 " + total + " 方</p></div></div>" +
      '<p class="gh-desc">' + escapeHTML(h.effect) + "</p>" +
      hudSec("历代传承", "汉 → 清") +
      '<div class="gh-dynbar">' + ds.map((d) => '<span style="--c:' + dynColor(d) + ";flex:" + dyn[d] + '" title="' + DYN_NAMES[d] + " " + dyn[d] + ' 首"></span>').join("") + "</div>" +
      '<div class="gh-dynleg">' + ds.map((d) => '<span><i style="--c:' + dynColor(d) + '"></i>' + DYN_NAMES[d] + " " + dyn[d] + "</span>").join("") + "</div>" +
      (top.length ? hudSec("常伴药对", "同方共现次数") + '<div class="gh-links">' + top.map(([id, c]) => {
        const nn = graph.nodeMap.get("h:" + id);
        const name = escapeHTML(herbs[herbIndex.get(id)].name);
        return nn ? '<button class="gh-link" type="button" data-focus-node="' + nn.id + '">' + name + "<sup>" + c + "</sup></button>"
          : '<span class="gh-link is-static">' + name + "<sup>" + c + "</sup></span>";
      }).join("") + "</div>" : "") +
      hudSec("所入经方", rel.length + " 首") +
      '<div class="gh-links">' + rel.slice(0, 16).map((n) => hudNodePill(n)).join("") + (rel.length > 16 ? '<span class="gh-more">等 ' + rel.length + " 首</span>" : "") + "</div>" +
      '<div class="gh-actions"><button class="btn btn-primary" type="button" data-jump-herb="' + h.id + '">查看药材详情</button>' +
      '<button class="btn btn-ghost" type="button" data-clear-focus>取消选中</button></div>';
  } else {
    const f = node.ref;
    const col = groupColor(groupOf(f));
    const mine = new Set(f._hids);
    const sims = formulaList.filter((o) => o !== f).map((o) => {
      const shared = o._hids.filter((id) => mine.has(id));
      return { o, shared, score: shared.length / (mine.size + o._hids.length - shared.length || 1) };
    }).filter((s) => s.shared.length >= 2).sort((a, b) => b.score - a.score || b.shared.length - a.shared.length).slice(0, 3);
    html =
      '<div class="gh-head"><span class="gh-dia" style="--c:' + col + '"></span>' +
      '<div class="gh-meta"><h3 class="gh-title">' + escapeHTML(f.name) + "</h3>" +
      '<p class="gh-sub">' + DYN_NAMES[f._dyn] + " · " + escapeHTML(f.source) + " · 共 " + f.herbs.length + " 味</p></div></div>" +
      '<p class="gh-desc">' + escapeHTML(f.effect) + "</p>" +
      hudSec("方药组成") +
      '<div class="gh-links">' + f.herbs.map((x) => {
        const nn = x.herbId && graph.nodeMap.get("h:" + x.herbId);
        return nn ? '<button class="gh-link" type="button" data-focus-node="' + nn.id + '">' + escapeHTML(x.name) + "</button>"
          : '<span class="gh-link is-static">' + escapeHTML(x.name) + "</span>";
      }).join("") + "</div>" +
      (sims.length ? hudSec("相似经方", "按共用药味") + '<div class="gh-sims">' + sims.map((s) =>
        '<button class="gh-sim" type="button" data-formula-focus="' + s.o.id + '"><i class="gh-dot" style="--c:' + groupColor(groupOf(s.o)) + '"></i>' +
        "<b>" + escapeHTML(s.o.name) + "</b><small>共用 " + s.shared.length + " 味 · " +
        escapeHTML(s.shared.slice(0, 4).map((id) => herbs[herbIndex.get(id)].name).join("、")) + (s.shared.length > 4 ? "…" : "") + "</small></button>"
      ).join("") + "</div>" : "") +
      '<div class="gh-actions"><button class="btn btn-primary" type="button" data-jump-formula="' + f.id + '">展开竹简方谱</button>' +
      '<button class="btn btn-ghost" type="button" data-clear-focus>取消选中</button></div>';
  }
  graphHud.getAnimations().forEach((a) => a.cancel());
  graphHud.innerHTML = html;
  graphHud.scrollTop = 0;
  if (wasHidden) graphHud.hidden = false;
  else if (motionOK()) graphHud.animate([{ opacity: 0.3, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 280, easing: EASE });
}
function hideGraphHud() {
  if (graphHud.hidden) return;
  const token = ++hudToken;
  if (!motionOK()) { graphHud.hidden = true; return; }
  graphHud.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(12px) scale(.98)" }], { duration: 180, easing: "ease-in", fill: "forwards" })
    .finished.then(() => {
      if (token !== hudToken) return;
      graphHud.hidden = true;
      graphHud.getAnimations().forEach((a) => a.cancel());
    }).catch(() => {});
}

function focusGraphNode(node, pan = true) {
  graph.selected = node;
  graph.preview = null;
  graph.autoFit = 0;
  renderGraphHud(node);
  if (node && pan) {
    const pts = [node, ...[...graph.adj.get(node.id)].map((id) => graph.nodeMap.get(id)).filter(Boolean)];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) {
      x0 = Math.min(x0, p.x - p.r - 30); x1 = Math.max(x1, p.x + p.r + 30);
      y0 = Math.min(y0, p.y - p.r - 10); y1 = Math.max(y1, p.y + p.r + 24);
    }
    const { w, h } = graphStageSize();
    const wide = w > 760;
    const hudW = wide ? graphHud.offsetWidth + 28 : 0;
    const hudH = !wide ? graphHud.offsetHeight + 16 : 0;
    const k = gClamp(Math.min((w - hudW - 60) / (x1 - x0), (h - hudH - 60) / (y1 - y0)), 0.45, 1.6);
    graph.cam.tk = k;
    graph.cam.tx = -((x0 + x1) / 2) * k + hudW / 2;
    graph.cam.ty = -((y0 + y1) / 2) * k - hudH / 2;
  }
  graph.dirty = true;
}

/* ---------- Search with suggestions ---------- */
let gSugItems = [], gSugIndex = 0;
function hideGraphSuggest() {
  graphSuggest.hidden = true;
  graphSearch.setAttribute("aria-expanded", "false");
  gSugItems = [];
}
function updateGraphSuggest() {
  const q = normalize(graphSearch.value.trim());
  if (!q) { hideGraphSuggest(); graph.preview = null; graph.dirty = true; return; }
  const hits = graph.nodes.filter((n) => n.key.includes(q)).sort((a, b) =>
    (b.label.startsWith(graphSearch.value.trim()) - a.label.startsWith(graphSearch.value.trim())) ||
    (a.kind === b.kind ? b.deg - a.deg : a.kind === "herb" ? -1 : 1)
  ).slice(0, 8);
  gSugItems = hits;
  gSugIndex = 0;
  graphSuggest.hidden = false;
  graphSearch.setAttribute("aria-expanded", "true");
  if (!hits.length) {
    graphSuggest.innerHTML = '<li class="gs-empty">当前星图中没有匹配的药材或经方' + (graph.filter !== "all" ? "，可切换到「全部经方」再试" : "") + "</li>";
    graph.preview = null;
    graph.dirty = true;
    return;
  }
  graphSuggest.innerHTML = hits.map((n, i) =>
    '<li class="gs-item" role="option" data-i="' + i + '" aria-selected="' + (i === 0) + '">' +
    (n.kind === "herb" ? '<img src="' + materialSrc(n.ref) + '" alt="">' : '<i class="gs-dia" style="--c:' + groupColor(groupOf(n.ref)) + '"></i>') +
    "<b>" + escapeHTML(n.label) + "</b><small>" +
    (n.kind === "herb" ? "药材 · 入 " + n.deg + " 方" : DYN_NAMES[n.ref._dyn] + " · 《" + escapeHTML(n.ref._bookName) + "》") +
    "</small></li>"
  ).join("");
  graph.preview = hits[0];
  graph.dirty = true;
}
function moveGraphSuggest(d) {
  if (!gSugItems.length) return;
  gSugIndex = (gSugIndex + d + gSugItems.length) % gSugItems.length;
  for (const li of graphSuggest.children) li.setAttribute("aria-selected", String(+li.dataset.i === gSugIndex));
  graphSuggest.children[gSugIndex]?.scrollIntoView({ block: "nearest" });
  graph.preview = gSugItems[gSugIndex];
  graph.dirty = true;
}
function chooseGraphSuggest(i) {
  const n = gSugItems[i];
  if (!n) return;
  graphSearch.value = n.label;
  hideGraphSuggest();
  focusGraphNode(n);
}

/* ---------- Loop & lifecycle ---------- */
function graphLoop(now) {
  if (!graphDialog.open) { graph.raf = 0; return; }
  const busy = graphTick(now);
  graph.frame++;
  const focused = graph.selected || graph.hovered || graph.preview;
  if (busy || graph.dirty || (motionOK() && (focused || graph.frame % 2 === 0))) {
    drawGraph(now);
    graph.dirty = false;
  }
  graph.raf = requestAnimationFrame(graphLoop);
}

let graphTipTimer = 0;
function markGraphInteracted() { graphTip.classList.add("is-faded"); clearTimeout(graphTipTimer); }

function openGraphDialog() {
  graphDialog.classList.remove("is-closing");
  graphDialog.showModal();
  resizeGraphCanvas();
  graphTip.classList.remove("is-faded");
  clearTimeout(graphTipTimer);
  graphTipTimer = setTimeout(markGraphInteracted, 7000);
  if (!graph.nodes.length) initGraphData("intro");
  else {
    graphSearch.value = "";
    hideGraphSuggest();
    focusGraphNode(null, false);
    playGraphIntro();
    fitGraphView(true);
  }
  graph.last = 0;
  if (!graph.raf) graph.raf = requestAnimationFrame(graphLoop);
}

function zoomGraphAt(mx, my, nk, instant = false) {
  const c = graph.cam;
  nk = gClamp(nk, 0.25, 2.8);
  const ratio = nk / c.tk;
  c.tx = mx - (mx - c.tx) * ratio;
  c.ty = my - (my - c.ty) * ratio;
  c.tk = nk;
  if (instant) { c.x = c.tx; c.y = c.ty; c.k = c.tk; }
  graph.autoFit = 0;
  graph.dirty = true;
}

$("open-graph").addEventListener("click", openGraphDialog);
$("hero-open-graph").addEventListener("click", openGraphDialog);
graphDialog.querySelector(".close").addEventListener("click", () => closeSheet(graphDialog));
graphDialog.addEventListener("cancel", (e) => {
  e.preventDefault();
  if (!graphSuggest.hidden) { hideGraphSuggest(); return; }
  if (graph.selected) { focusGraphNode(null, false); return; }
  closeSheet(graphDialog);
});
graphDialog.addEventListener("click", (e) => { if (e.target === graphDialog) closeSheet(graphDialog); });
graphDialog.addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "+" || e.key === "=") { zoomGraphAt(0, 0, graph.cam.tk * 1.25); e.preventDefault(); }
  else if (e.key === "-" || e.key === "_") { zoomGraphAt(0, 0, graph.cam.tk / 1.25); e.preventDefault(); }
  else if (e.key === "0") { $("graph-reset").click(); e.preventDefault(); }
  else if (e.key === "/") { graphSearch.focus(); e.preventDefault(); }
});
$("graph-zoom-in").addEventListener("click", () => zoomGraphAt(0, 0, graph.cam.tk * 1.3));
$("graph-zoom-out").addEventListener("click", () => zoomGraphAt(0, 0, graph.cam.tk / 1.3));
$("graph-reset").addEventListener("click", () => {
  graphSearch.value = "";
  hideGraphSuggest();
  focusGraphNode(null, false);
  fitGraphView(false);
});
for (const btn of $("graph-group").querySelectorAll("[data-group]")) {
  btn.addEventListener("click", () => {
    if (graph.group === btn.dataset.group) return;
    graph.group = btn.dataset.group;
    for (const b of $("graph-group").children) b.setAttribute("aria-pressed", String(b === btn));
    graph.filter = "all";
    buildGraphFilters();
    initGraphData("morph");
  });
}

graphSearch.addEventListener("input", updateGraphSuggest);
graphSearch.addEventListener("focus", () => { if (graphSearch.value.trim()) updateGraphSuggest(); });
graphSearch.addEventListener("blur", () => setTimeout(() => {
  if (document.activeElement === graphSearch) return;
  hideGraphSuggest();
  graph.preview = null;
  graph.dirty = true;
}, 140));
graphSearch.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") { moveGraphSuggest(1); e.preventDefault(); }
  else if (e.key === "ArrowUp") { moveGraphSuggest(-1); e.preventDefault(); }
  else if (e.key === "Enter") { chooseGraphSuggest(gSugIndex); e.preventDefault(); }
  else if (e.key === "Escape" && !graphSuggest.hidden) { hideGraphSuggest(); graph.preview = null; e.preventDefault(); e.stopPropagation(); }
});
graphSuggest.addEventListener("pointerdown", (e) => e.preventDefault());
graphSuggest.addEventListener("click", (e) => {
  const li = e.target.closest("[data-i]");
  if (li) chooseGraphSuggest(+li.dataset.i);
});
graphSuggest.addEventListener("pointerover", (e) => {
  const li = e.target.closest("[data-i]");
  if (li && +li.dataset.i !== gSugIndex) moveGraphSuggest(+li.dataset.i - gSugIndex);
});

graphHud.addEventListener("click", async (e) => {
  const f = e.target.closest("[data-focus-node]");
  if (f) { const nd = graph.nodeMap.get(f.dataset.focusNode); if (nd) focusGraphNode(nd); return; }
  const ff = e.target.closest("[data-formula-focus]");
  if (ff) {
    const id = "f:" + ff.dataset.formulaFocus;
    let nd = graph.nodeMap.get(id);
    if (nd) { focusGraphNode(nd); return; }
    setGraphFilter("all");
    nd = graph.nodeMap.get(id);
    if (nd) setTimeout(() => focusGraphNode(nd), motionOK() ? 700 : 0);
    return;
  }
  if (e.target.closest("[data-clear-focus]")) { focusGraphNode(null, false); return; }
  const jh = e.target.closest("[data-jump-herb]");
  if (jh) { await closeSheet(graphDialog); location.hash = "herb/" + jh.dataset.jumpHerb; return; }
  const jf = e.target.closest("[data-jump-formula]");
  if (jf) { await closeSheet(graphDialog); location.hash = "formula/" + jf.dataset.jumpFormula; }
});

/* ---------- Pointer: pan, drag, pinch, hover ---------- */
const gPointers = new Map();
const canvasPoint = (e) => { const r = graphCanvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
graphCanvas.addEventListener("pointerdown", (e) => {
  graphCanvas.setPointerCapture(e.pointerId);
  gPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  markGraphInteracted();
  if (gPointers.size === 2) {
    const [p1, p2] = [...gPointers.values()];
    graph.pinch = { d: Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1, k: graph.cam.tk };
    graph.dragNode = null; graph.panning = false; graph.pointerDown = null; graph.moved = true;
    return;
  }
  if (gPointers.size > 2) return;
  const [sx, sy] = canvasPoint(e);
  const hit = pickGraphNode(sx, sy);
  graph.pointerDown = { x: e.clientX, y: e.clientY, cx: graph.cam.tx, cy: graph.cam.ty, hit };
  graph.moved = false;
  graph.autoFit = 0;
  if (hit) graph.dragNode = null;
  else { graph.panning = true; graphCanvas.classList.add("is-dragging"); }
});
graphCanvas.addEventListener("pointermove", (e) => {
  if (gPointers.has(e.pointerId)) gPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (graph.pinch && gPointers.size >= 2) {
    const [p1, p2] = [...gPointers.values()];
    const r = graphCanvas.getBoundingClientRect();
    const d = Math.hypot(p1.x - p2.x, p1.y - p2.y) || 1;
    zoomGraphAt((p1.x + p2.x) / 2 - r.left - r.width / 2, (p1.y + p2.y) / 2 - r.top - r.height / 2, graph.pinch.k * (d / graph.pinch.d), true);
    graph.pinch.k = graph.cam.tk; graph.pinch.d = d;
    return;
  }
  const [sx, sy] = canvasPoint(e);
  const pd = graph.pointerDown;
  if (pd && pd.hit) {
    if (!graph.dragNode && Math.hypot(e.clientX - pd.x, e.clientY - pd.y) > 4) {
      graph.dragNode = pd.hit;
      graph.moved = true;
      graphCanvas.classList.add("is-dragging");
    }
    if (graph.dragNode) {
      const w = screenToWorld(sx, sy);
      graph.dragNode.x = w.x; graph.dragNode.y = w.y;
      graph.alpha = Math.max(graph.alpha, 0.3);
      graph.dirty = true;
    }
    return;
  }
  if (graph.panning && pd) {
    const dx = e.clientX - pd.x, dy = e.clientY - pd.y;
    if (Math.hypot(dx, dy) > 4) graph.moved = true;
    graph.cam.x = graph.cam.tx = pd.cx + dx;
    graph.cam.y = graph.cam.ty = pd.cy + dy;
    graph.dirty = true;
    return;
  }
  if (e.pointerType === "touch") return;
  const hit = pickGraphNode(sx, sy);
  if (hit !== graph.hovered) {
    graph.hovered = hit;
    graphCanvas.classList.toggle("is-pointer", !!hit);
    graph.dirty = true;
  }
});
function endGraphPointer(e) {
  const hadPinch = !!graph.pinch;
  gPointers.delete(e.pointerId);
  if (gPointers.size < 2) graph.pinch = null;
  if (e.type === "pointerup" && !hadPinch && !graph.moved && graph.pointerDown) {
    const hit = graph.pointerDown.hit;
    if (hit) focusGraphNode(hit);
    else if (graph.selected) focusGraphNode(null, false);
  }
  if (gPointers.size === 0) {
    graph.dragNode = null;
    graph.panning = false;
    graph.pointerDown = null;
    graphCanvas.classList.remove("is-dragging");
  }
}
graphCanvas.addEventListener("pointerup", endGraphPointer);
graphCanvas.addEventListener("pointercancel", endGraphPointer);
graphCanvas.addEventListener("pointerleave", () => {
  if (graph.hovered && !graph.dragNode) { graph.hovered = null; graphCanvas.classList.remove("is-pointer"); graph.dirty = true; }
});
graphCanvas.addEventListener("dblclick", async (e) => {
  const [sx, sy] = canvasPoint(e);
  const hit = pickGraphNode(sx, sy);
  if (!hit) { focusGraphNode(null, false); fitGraphView(false); return; }
  await closeSheet(graphDialog);
  location.hash = (hit.kind === "herb" ? "herb/" : "formula/") + hit.ref.id;
});
graphCanvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  markGraphInteracted();
  const r = graphCanvas.getBoundingClientRect();
  const delta = gClamp(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY, -240, 240);
  zoomGraphAt(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2, graph.cam.tk * Math.exp(-delta * 0.0016));
}, { passive: false });
new ResizeObserver(() => { if (graphDialog.open) resizeGraphCanvas(); }).observe(graphStage);
new MutationObserver(() => { graph.dirty = true; }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

/* =========================================================
   China Herbal Origin & DaoDi Atlas (Offline Vector Map)
   ========================================================= */
const MAP_DATA = window.CHINA_MAP_DATA;
const mapDialog = $("map-dialog");
const mapSvg = $("map-svg");
const mapZoneBar = $("map-zone-bar");
const mapZoneBanner = $("map-zone-banner");
const mapTooltip = $("map-tooltip");
const mapLegend = $("map-legend");
const mapHerbList = $("map-herb-list");
const mapSearchInput = $("map-search");
const mapOfficialCb = $("map-official-only");
const mapResetSelBtn = $("map-reset-sel");

const mapState = {
  mode: "zone",        // "zone" | "heat"
  officialOnly: false,
  activeZone: null,    // zone id or null
  activeProv: null,    // short province name or null
  query: "",
  built: false
};

const zoneById = new Map((MAP_DATA?.zones || []).map((z) => [z.id, z]));
const provByName = new Map((MAP_DATA?.provinces || []).map((p) => [p.name, p]));
const herbsWithOrigin = herbs.filter((h) => h.origin && Array.isArray(h.origin.provinces) && h.origin.provinces.length);

function getMapPool() {
  return mapState.officialOnly
    ? herbsWithOrigin.filter((h) => h.origin.official)
    : herbsWithOrigin;
}

function renderDetailOrigin(h) {
  const row = $("detail-origin-row");
  const box = $("detail-origin");
  if (!row || !box) return;
  if (!h.origin || !h.origin.provinces?.length) {
    row.hidden = true;
    box.innerHTML = "";
    return;
  }
  row.hidden = false;
  const provBtns = h.origin.provinces.map((pn) => {
    const pv = provByName.get(pn);
    const zc = pv ? (zoneById.get(pv.zone)?.color || "#3d6b59") : "#3d6b59";
    return '<button class="origin-prov-btn" type="button" data-jump-prov="' + escapeHTML(pn) + '" style="--zc:' + zc + '">' + escapeHTML(pn) + "</button>";
  }).join("");
  box.innerHTML =
    '<div class="origin-wrap">' +
      '<div class="origin-head">' +
        (h.origin.daodi ? '<span class="origin-daodi">' + escapeHTML(h.origin.daodi) + "</span>" : "") +

      "</div>" +
      '<div class="origin-provs">' + provBtns + "</div>" +
      '<span class="origin-src">依据：' + escapeHTML(h.origin.source || "传统本草产区") + "</span>" +
    "</div>";
}

$("detail-origin")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-jump-prov]");
  if (!btn) return;
  const provName = btn.dataset.jumpProv;
  closeSheet(detail);
  openMapDialog({ prov: provName });
});

function buildChinaMapSvg() {
  if (mapState.built || !MAP_DATA || !mapSvg) return;
  const NS = "http://www.w3.org/2000/svg";
  mapSvg.innerHTML = "";

  const gProvs = document.createElementNS(NS, "g");
  gProvs.setAttribute("id", "map-g-provs");
  const gLabels = document.createElementNS(NS, "g");
  gLabels.setAttribute("id", "map-g-labels");

  for (const pv of MAP_DATA.provinces) {
    if (!pv.d) continue;
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", pv.d);
    path.setAttribute("class", "map-prov");
    path.dataset.prov = pv.name;
    path.dataset.zone = pv.zone;
    path.setAttribute("tabindex", "0");
    path.setAttribute("role", "button");
    path.setAttribute("aria-label", pv.fullName);
    gProvs.append(path);

    const txt = document.createElementNS(NS, "text");
    txt.setAttribute("x", pv.lx);
    txt.setAttribute("y", pv.ly);
    txt.setAttribute("class", "map-label");
    txt.dataset.prov = pv.name;
    txt.dataset.zone = pv.zone;
    txt.textContent = pv.name;
    gLabels.append(txt);
  }

  // Official South China Sea Inset Box (南海诸岛)
  const ins = MAP_DATA.inset;
  const gInset = document.createElementNS(NS, "g");
  gInset.setAttribute("class", "map-inset-group");

  const clip = document.createElementNS(NS, "clipPath");
  clip.setAttribute("id", "map-inset-clip");
  const clipRect = document.createElementNS(NS, "rect");
  clipRect.setAttribute("x", ins.x + 2);
  clipRect.setAttribute("y", ins.y + 2);
  clipRect.setAttribute("width", ins.w - 4);
  clipRect.setAttribute("height", ins.h - 4);
  clipRect.setAttribute("rx", "4");
  clip.append(clipRect);
  const defs = document.createElementNS(NS, "defs");
  defs.append(clip);
  mapSvg.append(defs);

  const frame = document.createElementNS(NS, "rect");
  frame.setAttribute("x", ins.x); frame.setAttribute("y", ins.y);
  frame.setAttribute("width", ins.w); frame.setAttribute("height", ins.h);
  frame.setAttribute("class", "map-inset-frame");
  gInset.append(frame);

  const inner = document.createElementNS(NS, "rect");
  inner.setAttribute("x", ins.x + 3); inner.setAttribute("y", ins.y + 3);
  inner.setAttribute("width", ins.w - 6); inner.setAttribute("height", ins.h - 6);
  inner.setAttribute("class", "map-inset-inner");
  gInset.append(inner);

  const gClipped = document.createElementNS(NS, "g");
  gClipped.setAttribute("clip-path", "url(#map-inset-clip)");
  for (const item of MAP_DATA.insetPaths) {
    const pth = document.createElementNS(NS, "path");
    pth.setAttribute("d", item.d);
    pth.setAttribute("class", item.type === "dash" ? "map-inset-dash" : "map-inset-land");
    gClipped.append(pth);
  }
  gInset.append(gClipped);

  const title = document.createElementNS(NS, "text");
  title.setAttribute("x", ins.x + ins.w / 2);
  title.setAttribute("y", ins.y + ins.h - 10);
  title.setAttribute("class", "map-inset-title");
  title.textContent = "南海诸岛";
  gInset.append(title);

  mapSvg.append(gProvs, gLabels, gInset);
  mapState.built = true;
}

function heatFill(count, maxCount) {
  const isDark = document.documentElement.dataset.theme === "dark";
  if (count <= 0) return isDark ? "#232a25" : "#eae4d8";
  const t = Math.pow(count / Math.max(1, maxCount), 0.62);
  if (isDark) {
    const h = 152, s = Math.round(22 + t * 28), l = Math.round(19 + t * 34);
    return "hsl(" + h + " " + s + "% " + l + "%)";
  }
  const h = 152, s = Math.round(18 + t * 26), l = Math.round(87 - t * 50);
  return "hsl(" + h + " " + s + "% " + l + "%)";
}

function zoneFill(zoneId, hasHerbs) {
  const isDark = document.documentElement.dataset.theme === "dark";
  if (!hasHerbs) return isDark ? "#232a25" : "#e8e2d6";
  const z = zoneById.get(zoneId);
  const base = z ? z.color : "#3d6b59";
  return isDark
    ? "color-mix(in srgb, " + base + " 64%, #1a211c)"
    : "color-mix(in srgb, " + base + " 56%, #f4efe4)";
}

function renderMapZoneBar(pool) {
  if (!MAP_DATA || !mapZoneBar) return;
  const counts = {};
  for (const h of pool) {
    for (const zid of h.origin.zones) counts[zid] = (counts[zid] || 0) + 1;
  }
  const allBtn =
    '<button class="map-zone-pill' + (!mapState.activeZone && !mapState.activeProv ? " is-active" : "") + '" type="button" data-zone="">' +
    '<span>全部产区</span><span class="map-zone-cnt">' + pool.length + "</span></button>";
  const zoneBtns = MAP_DATA.zones.map((z) => {
    const active = mapState.activeZone === z.id && !mapState.activeProv;
    return '<button class="map-zone-pill' + (active ? " is-active" : "") + '" type="button" data-zone="' + z.id + '" style="--zc:' + z.color + '">' +
      '<span class="map-zone-dot" aria-hidden="true"></span>' +
      "<span>" + escapeHTML(z.name) + '</span><span class="map-zone-cnt">' + (counts[z.id] || 0) + "</span></button>";
  }).join("");
  mapZoneBar.innerHTML = allBtn + zoneBtns;
}

function renderMapAll() {
  if (!MAP_DATA || !mapState.built) return;
  const pool = getMapPool();
  const provCounts = {};
  const provOfficial = {};
  const provSamples = {};
  let maxCount = 1;

  for (const h of pool) {
    for (const pn of h.origin.provinces) {
      provCounts[pn] = (provCounts[pn] || 0) + 1;
      if (h.origin.official) provOfficial[pn] = (provOfficial[pn] || 0) + 1;
      if (!provSamples[pn]) provSamples[pn] = [];
      if (provSamples[pn].length < 4) provSamples[pn].push(h.name);
      if (provCounts[pn] > maxCount) maxCount = provCounts[pn];
    }
  }

  // Update subtitle
  $("map-sub").textContent = "34 省级行政区 · 收录 " + herbsWithOrigin.length + " 味本草产区";

  // Update zone pills
  renderMapZoneBar(pool);

  // Update SVG province fills & highlight states
  const hasFilter = !!(mapState.activeZone || mapState.activeProv);
  mapSvg.querySelectorAll(".map-prov").forEach((el) => {
    const pn = el.dataset.prov;
    const zid = el.dataset.zone;
    const cnt = provCounts[pn] || 0;
    const fill = zoneFill(zid, cnt > 0);
    el.style.setProperty("--zfill", fill);
    el.style.removeProperty("fill");

    const isProvMatch = mapState.activeProv === pn;
    const isZoneMatch = !mapState.activeProv && mapState.activeZone === zid;
    const dim = hasFilter && !isProvMatch && !isZoneMatch;
    el.classList.toggle("is-active", isProvMatch);
    el.classList.toggle("is-zone-hl", isZoneMatch);
    el.classList.toggle("is-dim", dim);
    el.dataset.cnt = String(cnt);
    el.dataset.off = String(provOfficial[pn] || 0);
    el.dataset.samples = (provSamples[pn] || []).join("、");
  });

  mapSvg.querySelectorAll(".map-label").forEach((el) => {
    const pn = el.dataset.prov;
    const zid = el.dataset.zone;
    const isProvMatch = mapState.activeProv === pn;
    const isZoneMatch = !mapState.activeProv && mapState.activeZone === zid;
    el.classList.toggle("is-active", isProvMatch);
    el.classList.toggle("is-dim", hasFilter && !isProvMatch && !isZoneMatch);
  });

  // Update zone description banner
  if (mapState.activeZone && !mapState.activeProv) {
    const z = zoneById.get(mapState.activeZone);
    if (z) {
      mapZoneBanner.hidden = false;
      mapZoneBanner.innerHTML = "<b>" + escapeHTML(z.name) + "</b>" + escapeHTML(z.desc);
    }
  } else {
    mapZoneBanner.hidden = true;
  }

  // Update right drawer
  let list = pool;
  if (mapState.activeProv) {
    const pv = provByName.get(mapState.activeProv);
    const z = pv ? zoneById.get(pv.zone) : null;
    list = pool.filter((h) => h.origin.provinces.includes(mapState.activeProv));
    $("map-drawer-kicker").textContent = (z ? z.name + " · " : "") + "省级产区";
    $("map-drawer-title").textContent = (pv ? pv.fullName : mapState.activeProv) + "（" + list.length + " 味）";
    $("map-drawer-desc").textContent = z ? z.desc : "该省主产与道地药材名录，点击任意药材查看详细标本卡片。";
    mapResetSelBtn.hidden = false;
  } else if (mapState.activeZone) {
    const z = zoneById.get(mapState.activeZone);
    list = pool.filter((h) => h.origin.zones.includes(mapState.activeZone));
    $("map-drawer-kicker").textContent = "传统道地大区";
    $("map-drawer-title").textContent = (z ? z.name : "") + "（" + list.length + " 味）";
    $("map-drawer-desc").textContent = z ? ("涵盖：" + z.provinces.join("、") + "。" + z.desc) : "";
    mapResetSelBtn.hidden = false;
  } else {
    $("map-drawer-kicker").textContent = "全国总览";
    $("map-drawer-title").textContent = "权威产区药材（" + list.length + " 味）";
    $("map-drawer-desc").textContent = "点击地图任意省份或上方传统道地大区，高亮对应产区并查阅收录药材。";
    mapResetSelBtn.hidden = true;
  }

  const q = mapState.query.trim().toLowerCase();
  if (q) {
    list = list.filter((h) =>
      h.name.toLowerCase().includes(q) ||
      (h.origin.daodi || "").toLowerCase().includes(q) ||
      (h.effect || "").toLowerCase().includes(q) ||
      h.origin.provinces.some((pn) => pn.includes(q))
    );
  }

  // Sort: official plan herbs first, then by name
  list = list.slice().sort((a, b) => Number(b.origin.official) - Number(a.origin.official) || a.name.localeCompare(b.name, "zh-Hans-CN"));

  if (!list.length) {
    mapHerbList.innerHTML = '<div class="map-empty">当前筛选条件下暂无匹配药材，可尝试清空搜索词。</div>';
    return;
  }

  mapHerbList.innerHTML = list.map((h) =>
    '<button class="map-herb-card" type="button" data-map-herb="' + escapeHTML(h.id) + '">' +
      '<span class="map-herb-thumb"><img src="' + materialSrc(h) + '" alt="" loading="lazy" draggable="false"></span>' +
      '<span class="map-herb-meta">' +
        '<span class="map-herb-top"><b>' + escapeHTML(h.name) + "</b>" +

        "</span>" +
        '<span class="map-herb-daodi">' + escapeHTML(h.origin.daodi || h.origin.provinces.join("·")) + "</span>" +
        '<span class="map-herb-eff">' + escapeHTML(h.effect || "") + "</span>" +
      "</span>" +
    "</button>"
  ).join("");
}

function openMapDialog(opts = {}) {
  if (!mapDialog || !MAP_DATA) return;
  buildChinaMapSvg();
  if (opts.prov) {
    mapState.activeProv = opts.prov;
    const pv = provByName.get(opts.prov);
    mapState.activeZone = pv ? pv.zone : null;
  } else if (opts.zone !== undefined) {
    mapState.activeZone = opts.zone;
    mapState.activeProv = null;
  }
  mapDialog.classList.remove("is-closing");
  mapDialog.showModal();
  renderMapAll();
}

$("open-map")?.addEventListener("click", () => openMapDialog());
$("hero-open-map")?.addEventListener("click", () => openMapDialog());
mapDialog?.querySelector(".close")?.addEventListener("click", () => closeSheet(mapDialog));
mapDialog?.addEventListener("cancel", (e) => { e.preventDefault(); closeSheet(mapDialog); });
mapDialog?.addEventListener("click", (e) => { if (e.target === mapDialog) closeSheet(mapDialog); });

$("map-mode")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-mode]");
  if (!btn) return;
  mapState.mode = btn.dataset.mode;
  $("map-mode").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
  renderMapAll();
});

mapOfficialCb?.addEventListener("change", () => {
  mapState.officialOnly = mapOfficialCb.checked;
  renderMapAll();
});

mapZoneBar?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-zone]");
  if (!btn) return;
  const zid = btn.dataset.zone || null;
  mapState.activeProv = null;
  mapState.activeZone = mapState.activeZone === zid ? null : zid;
  renderMapAll();
});

mapResetSelBtn?.addEventListener("click", () => {
  mapState.activeProv = null;
  mapState.activeZone = null;
  renderMapAll();
});

mapSearchInput?.addEventListener("input", () => {
  mapState.query = mapSearchInput.value;
  renderMapAll();
});

mapHerbList?.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-map-herb]");
  if (!btn) return;
  const id = btn.dataset.mapHerb;
  await closeSheet(mapDialog);
  location.hash = "herb/" + id;
});

// Province hover tooltip & click selection
mapSvg?.addEventListener("pointermove", (e) => {
  const provEl = e.target.closest(".map-prov");
  if (!provEl) { mapTooltip.hidden = true; return; }
  const pn = provEl.dataset.prov;
  const pv = provByName.get(pn);
  const z = pv ? zoneById.get(pv.zone) : null;
  const cnt = provEl.dataset.cnt || "0";
  const off = provEl.dataset.off || "0";
  const samples = provEl.dataset.samples || "";
  mapTooltip.innerHTML =
    '<div class="map-tt-head"><b>' + escapeHTML(pv ? pv.fullName : pn) + "</b>" +
    (z ? '<span class="map-tt-zone" style="background:' + z.color + '">' + escapeHTML(z.name) + "</span>" : "") + "</div>" +
    '<div class="map-tt-stat">收录药材 <strong>' + cnt + "</strong> 味</div>" +
    (samples ? '<div class="map-tt-herbs">代表：' + escapeHTML(samples) + " 等</div>" : "");
  mapTooltip.hidden = false;
  const wr = $("map-canvas-wrap").getBoundingClientRect();
  let x = e.clientX - wr.left + 16;
  let y = e.clientY - wr.top - 12;
  const tw = mapTooltip.offsetWidth || 180;
  const th = mapTooltip.offsetHeight || 72;
  if (x + tw > wr.width - 10) x = e.clientX - wr.left - tw - 14;
  if (y + th > wr.height - 10) y = wr.height - th - 10;
  mapTooltip.style.left = Math.max(8, x) + "px";
  mapTooltip.style.top = Math.max(8, y) + "px";
});
mapSvg?.addEventListener("pointerleave", () => { mapTooltip.hidden = true; });
mapSvg?.addEventListener("click", (e) => {
  const provEl = e.target.closest(".map-prov");
  if (!provEl) return;
  const pn = provEl.dataset.prov;
  if (mapState.activeProv === pn) {
    mapState.activeProv = null;
  } else {
    mapState.activeProv = pn;
    mapState.activeZone = provEl.dataset.zone || null;
  }
  renderMapAll();
});
mapSvg?.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const provEl = e.target.closest(".map-prov");
  if (!provEl) return;
  e.preventDefault();
  provEl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});

// Re-render map colors if user toggles day/night theme
$("theme-toggle")?.addEventListener("click", () => {
  if (mapDialog?.open) setTimeout(renderMapAll, 30);
});

/* =========================================================
   Boot
   ========================================================= */
countUp($("stat-herbs"), herbs.length, 350);
countUp($("stat-plants"), herbs.filter((h) => h.plant).length, 450);
countUp($("stat-cats"), Object.keys(categories).length, 550);
updateNavCount(false);
renderStage();
applyRoute();
onScroll();
document.fonts?.ready.then(positionNavPill);
requestAnimationFrame(() => document.querySelector(".nav-pill")?.offsetWidth);
