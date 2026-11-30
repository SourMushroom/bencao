
"use strict";

const byId = (id) => document.getElementById(id);
const list = byId("cards");
const search = byId("search");
const filters = byId("filters");
const dialog = byId("detail");
const storageKey = "bencao-collection-v1";
const ids = new Set(herbs.map((herb) => herb.id));

function readCollection() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

const storedCollection = readCollection();
const collection = new Set([...storedCollection].filter((id) => ids.has(id)));
let collectionMode = false;
let category = "all";
let openHerb = null;
let lastPage = "";
let toastTimer;
let focusAfterDetail = null;

let visorIndex = 0;
let visorView = "material";
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const visorScreen = byId("visor-screen");
const visorPreview = byId("visor-preview");
const consolePanel = document.querySelector(".console");
const screenFrames = new WeakMap();
const revealObserver = !reduceMotion.matches && "IntersectionObserver" in window
  ? new IntersectionObserver((entries, observer) => {
      for (const entry of entries) if (entry.isIntersecting) {
        entry.target.classList.add("is-revealed");
        observer.unobserve(entry.target);
      }
    }, { threshold: .06 }) : null;


function imageFile(herb, plant = false) {
  const item = plant ? herb.plant : herb;
  const file = item.image || (plant ? "assets/plants/" + item.asset + ".png" : "assets/" + item.id + ".png");
  return Promise.resolve(file);
}

function loadHerbImage(image, herb, plant = false) {
  const token = {};
  image._request = token;
  imageFile(herb, plant).then((file) => {
    if (image._request === token) image.src = file;
  });
}

let visibleLimit = 48;

function pulseScreen(screen, image, direction, frame, scan) {
  const beam = screen.querySelector(".screen-beam");
  const pulse = screen.querySelector(".screen-pulse");
  image.decode().then(() => {
    if (!screen.isConnected || screenFrames.get(screen) !== frame || reduceMotion.matches) return;
    image.animate([
      { opacity: 0, transform: "translate(" + direction * 16 + "px, 9px) scale(.94)" },
      { opacity: 1, transform: "translate(0, -2px) scale(1.015)", offset: .72 },
      { opacity: 1, transform: "translate(0, 0) scale(1)" }
    ], { duration: 440, easing: "cubic-bezier(.22,.72,.25,1)" });
    if (!scan) return;
    beam.animate([
      { opacity: 0, transform: "translateY(0)" },
      { opacity: .82, offset: .19 },
      { opacity: .55, offset: .78 },
      { opacity: 0, transform: "translateY(var(--scan-travel))" }
    ], { duration: 550, easing: "ease-out" });
    pulse.animate([
      { opacity: 0, transform: "scale(.64)" },
      { opacity: .77, transform: "scale(.82)", offset: .27 },
      { opacity: 0, transform: "scale(1.42)" }
    ], { duration: 580, easing: "ease-out" });
  }).catch(() => {
    // A newer selection can cancel an in-progress decode.
  });
}

function showSpecimen(screen, preview, herb, view, motion = false, direction = 0) {
  const plant = view === "plant" ? herb.plant : null;
  const materialFile = herb.image || "assets/" + herb.id + ".png";
  const plantFile = herb.plant && (herb.plant.image || "assets/plants/" + herb.plant.asset + ".png");
  const file = plant ? plantFile : materialFile;
  const image = screen.querySelector(".specimen-image");
  const name = screen.querySelector(".visor-plant-name");
  screen.dataset.view = plant ? "plant" : "material";
  name.hidden = !plant;
  name.textContent = plant?.name || "";
  preview.hidden = !plantFile;
  if (plantFile) {
    const thumbnail = preview.querySelector("img");
      loadHerbImage(thumbnail, herb, !plant);
    preview.querySelector("span").textContent = plant ? "药材" : "基原植物";
    preview.setAttribute("aria-label", plant ? "切回药材图" : "查看" + herb.plant.name + "基原植物图");
  }
  image.alt = (plant ? plant.name + "基原植物" : herb.name + "药材") + "像素图";
  const changed = image.dataset.file !== file;
  image.dataset.file = file;
  if (!changed && !(motion && direction)) return;
  const frame = {};
  screenFrames.set(screen, frame);

  for (const item of screen.querySelectorAll(".specimen-image, .screen-beam, .screen-pulse")) {
    for (const animation of item.getAnimations()) animation.cancel();
  }
  imageFile(herb, !!plant).then((rendered) => {
    if (screenFrames.get(screen) !== frame) return;
    if (changed) image.src = rendered;
    if (motion && !reduceMotion.matches) pulseScreen(screen, image, direction, frame, direction === 0);
  });
}

function renderVisor(motion = false, direction = 0) {
  const herb = herbs[visorIndex];
  const saved = collection.has(herb.id);
  byId("visor-code").textContent = labelCode(herb);
  byId("visor-index").textContent = String(visorIndex + 1).padStart(2, "0") + " / " + herbs.length;
  showSpecimen(visorScreen, visorPreview, herb, visorView, motion, direction);
  byId("visor-category").textContent = categories[herb.category].label;
  byId("visor-name").textContent = herb.name;
  byId("visor-latin").textContent = herb.latin;
  byId("visor-effect").textContent = herb.effect;
  byId("visor-save").setAttribute("aria-pressed", String(saved));
  byId("visor-save-text").textContent = saved ? "已收藏" : "收藏";
  for (const item of list.children) item.classList.toggle("is-in-visor", item.dataset.herb === herb.id);

  if (motion && direction && !reduceMotion.matches) {
    const readout = document.querySelector(".readout-data");
    for (const animation of readout.getAnimations()) animation.cancel();
    readout.animate(
      [{ opacity: .42, transform: "translateX(" + direction * 10 + "px)" }, { opacity: 1, transform: "translateX(0)" }],
      { duration: 260, easing: "ease-out" }
    );
  }
}

function moveVisor(delta) {
  visorIndex = (visorIndex + delta + herbs.length) % herbs.length;
  visorView = "material";
  renderVisor(true, delta);
}

function labelCode(herb) {
  return "BC-" + String(herbs.indexOf(herb) + 1).padStart(3, "0");
}

function announce(message) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 1800);
}

function toggleCollection(herb) {
  const added = !collection.has(herb.id);
  if (added) collection.add(herb.id);
  else collection.delete(herb.id);
  try {
    if (added) storedCollection.add(herb.id);
    else storedCollection.delete(herb.id);
    localStorage.setItem(storageKey, JSON.stringify([...storedCollection]));
    if (!dialog.open) announce(added ? "已收藏 " + herb.name : "已取消收藏 " + herb.name);
  } catch {
    if (!dialog.open) announce("收藏已更新。当前浏览器仅能在本次访问中保留。");
  }
  const focusedId = document.activeElement.dataset.save;
  render();
  if (focusedId) {
    const focused = list.querySelector('[data-save="' + focusedId + '"]');
    (focused || list.querySelector("button") || byId("reset")).focus();
  }
  if (openHerb) updateDetailSave();
}

function card(herb, index) {
  const info = categories[herb.category];
  const article = document.createElement("article");
  article.className = herb === herbs[visorIndex] ? "card is-in-visor" : "card";
  article.dataset.herb = herb.id;
  article.style.setProperty("--reveal-delay", (index % 4) * 40 + "ms");
  article.style.setProperty("--tray", info.color);
  const main = document.createElement("button");
  main.className = "card-main";
  main.type = "button";
  main.setAttribute("aria-label", "查看" + herb.name + "详情");
  main.innerHTML = '<span class="card-visual' + (herb.plant ? ' has-plant' : '') + '"><span class="code">' + labelCode(herb) +
    '</span><img src="' + (herb.image || "assets/" + herb.id + ".png") + '" alt="" loading="' + (index < 4 ? "eager" : "lazy") +
    '"></span><span class="card-label"><span class="card-meta"><span class="card-name">' + herb.name +
    '</span><span class="tag">' + info.label + '</span></span><span class="latin">' + herb.latin + '</span></span>';
  const art = document.createElement("div");
  art.className = "card-art";
  const imageOpen = document.createElement("button");
  imageOpen.type = "button";
  imageOpen.className = "card-image-open";
  imageOpen.tabIndex = -1;
  imageOpen.setAttribute("aria-label", "查看" + herb.name + "标本大图");
  const visual = main.querySelector(".card-visual");
  imageOpen.append(visual);
  art.append(imageOpen);
  if (herb.plant) {
    const preview = document.createElement("button");
    preview.type = "button";
    preview.className = "card-plant";
    preview.title = "基原植物：" + herb.plant.name;
    const image = document.createElement("img");
    image.alt = herb.plant.name + "基原植物像素图";
    image.loading = "lazy";
    loadHerbImage(image, herb, true);
    const label = document.createElement("span");
    label.textContent = "基原植物";
    preview.append(image, label);
    preview.setAttribute("aria-label", "查看" + herb.plant.name + "基原植物图");
    let plantView = false;
    preview.addEventListener("click", () => {
      plantView = !plantView;
      const large = visual.querySelector("img");
      loadHerbImage(large, herb, plantView);
      large.alt = (plantView ? herb.plant.name + "基原植物" : herb.name + "药材") + "像素图";
      loadHerbImage(image, herb, !plantView);
      label.textContent = plantView ? "药材" : "基原植物";
      preview.setAttribute("aria-label", plantView ? "切回药材图" : "查看" + herb.plant.name + "基原植物图");
      visual.dataset.view = plantView ? "plant" : "material";
      for (const animation of large.getAnimations()) animation.cancel();
      if (!reduceMotion.matches) large.animate([{opacity:.2,scale:.93},{opacity:1,scale:1}],{duration:360,easing:"ease-out"});
    });
    art.append(preview);
  }
  const openDetail = () => {
    focusAfterDetail = herb.id;
    location.hash = "herb/" + herb.id;
  };
  main.addEventListener("click", openDetail);
  imageOpen.addEventListener("click", openDetail);


  const bookmark = document.createElement("button");
  const isSaved = collection.has(herb.id);
  bookmark.type = "button";
  bookmark.className = "bookmark";
  bookmark.dataset.save = herb.id;
  bookmark.setAttribute("aria-label", "收藏" + herb.name);
  bookmark.setAttribute("aria-pressed", String(isSaved));
  bookmark.title = isSaved ? "取消收藏" : "收藏";
  bookmark.innerHTML = '<img src="assets/' + (isSaved ? "bookmark-filled" : "bookmark") + '.png" alt="">';
  bookmark.addEventListener("click", () => toggleCollection(herb));
  art.append(bookmark);
  article.append(art, main);
  return article;
}

function normalize(value) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/\s+/g, "");
}

function render() {
  renderVisor();
  const query = normalize(search.value);
  const matches = herbs.filter((herb) => {
    if (collectionMode && !collection.has(herb.id)) return false;
    if (category !== "all" && herb.category !== category) return false;
    return [herb.name, herb.pinyin, herb.latin, ...herb.aliases].some((name) => normalize(name).includes(query));
  });
  byId("catalog-title").textContent = collectionMode ? "我的收藏" : "药材标本";
  byId("count").textContent = collectionMode
    ? "已收藏 " + collection.size + " / " + herbs.length + " 味 · 显示 " + matches.length + " 味"
    : "共 " + herbs.length + " 味 · 显示 " + matches.length + " 味";
  byId("nav-count").textContent = collection.size;
  byId("browse").toggleAttribute("aria-current", !collectionMode);
  byId("saved").toggleAttribute("aria-current", collectionMode);
  (collectionMode ? byId("saved") : byId("browse")).setAttribute("aria-current", "page");
  for (const filter of filters.children) filter.setAttribute("aria-pressed", String(filter.dataset.category === category));

  if (revealObserver) revealObserver.disconnect();
  list.replaceChildren(...matches.slice(0, visibleLimit).map(card));
  if (revealObserver) for (const item of list.children) revealObserver.observe(item);
  byId("load-more").hidden = matches.length <= visibleLimit;
  byId("load-more").textContent = "继续浏览（还剩 " + Math.max(0, matches.length - visibleLimit) + " 味）";
  byId("empty").hidden = matches.length > 0;
  const emptyCollection = collectionMode && collection.size === 0;
  byId("empty-title").textContent = emptyCollection ? "收藏册还是空的" : "没找到匹配的药材";
  byId("empty-copy").textContent = emptyCollection ? "点标本卡片右上角的书签，把它收进收藏册。" : "试试其他名称、别名或拼音。";
}

function updateDetailSave() {
  const button = byId("detail-save");
  const saved = collection.has(openHerb.id);
  button.textContent = saved ? "已收藏 · 点击取消" : "收藏标本";
  button.setAttribute("aria-pressed", String(saved));
}

function showDetail(herb) {
  openHerb = herb;
  if (herb !== herbs[visorIndex]) visorView = "material";
  visorIndex = herbs.indexOf(herb);
  renderVisor();
  byId("detail-code").textContent = labelCode(herb) + " / 药材详情";
  const info = categories[herb.category];
  byId("detail-body").innerHTML = '<div class="detail-media">' +
    '<div id="detail-screen" class="detail-visual specimen-screen" style="--tray:' + info.color + '">' +
    '<div class="screen-pulse" aria-hidden="true"></div><div class="screen-beam" aria-hidden="true"></div>' +
    '<img class="specimen-image" alt=""><span class="visor-plant-name" hidden></span>' +
    '<button class="preview-toggle" id="detail-preview" type="button" hidden><img alt=""><span></span></button></div></div>' +
    '<div class="detail-text"><span class="tag">' + info.label + '</span>' +
    '<h2 id="detail-title">' + herb.name + '</h2><span class="latin">' + herb.latin + '</span>' +
    '<dl><dt>功效</dt><dd>' + herb.effect + '</dd><dt>' + (herb.partLabel || '入药部位') + '</dt><dd>' + herb.part + '</dd></dl>' +
    '<button class="primary detail-save" id="detail-save" type="button"></button></div>';
  const screen = byId("detail-screen");
  const preview = byId("detail-preview");
  showSpecimen(screen, preview, herb, visorView);
  preview.addEventListener("click", () => {
    visorView = visorView === "plant" ? "material" : "plant";
    showSpecimen(screen, preview, herb, visorView, true);
    renderVisor();
  });
  byId("detail-save").addEventListener("click", () => toggleCollection(herb));
  updateDetailSave();
  if (!dialog.open) dialog.showModal();
}

function applyRoute() {
  const hash = location.hash.slice(1);
  if (hash.startsWith("herb/")) {
    const herb = herbs.find((entry) => entry.id === hash.slice(5));
    if (herb) {
      showDetail(herb);
      return;
    }
  }
  const nextCollectionMode = hash === "collection";
  if (collectionMode !== nextCollectionMode) {
    category = "all";
    search.value = "";
  }
  collectionMode = nextCollectionMode;
  lastPage = collectionMode ? "#collection" : hash === "catalog" ? "#catalog" : "";
  if (dialog.open) dialog.close();
  openHerb = null;
  render();
  if (collectionMode) byId("catalog").scrollIntoView();
  if (focusAfterDetail) {
    const previous = list.querySelector('[data-save="' + focusAfterDetail + '"]');
    (previous?.previousElementSibling || (collectionMode ? byId("saved") : byId("browse"))).focus();
    focusAfterDetail = null;
  }
}

function requestClose() {
  // Replace the detail hash so browser Back does not reopen the closed modal.
  history.replaceState(null, "", lastPage || "#");
  applyRoute();
}

for (const [id, info] of [["all", {label: "全部"}], ...Object.entries(categories)]) {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.category = id;
  button.className = "filter";
  button.textContent = info.label;
  button.addEventListener("click", () => {
    category = id;
    visibleLimit = 48;
    render();
  });
  filters.append(button);
}
byId("reset").addEventListener("click", () => {
  category = "all";
  search.value = "";
  if (collectionMode) location.hash = "catalog";
  else render();
});
search.addEventListener("input", () => { visibleLimit = 48; render(); });
byId("load-more").addEventListener("click", () => { visibleLimit += 48; render(); });
dialog.querySelector(".close").addEventListener("click", requestClose);
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  requestClose();
});
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) requestClose();
});

byId("previous-herb").addEventListener("click", () => moveVisor(-1));
byId("next-herb").addEventListener("click", () => moveVisor(1));
byId("visor-detail").addEventListener("click", () => {
  location.hash = "herb/" + herbs[visorIndex].id;
});
byId("visor-save").addEventListener("click", () => toggleCollection(herbs[visorIndex]));


visorPreview.addEventListener("click", () => {
  visorView = visorView === "plant" ? "material" : "plant";
  renderVisor(true);
});

consolePanel.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target.closest(".preview-toggle")) return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  moveVisor(event.key === "ArrowRight" ? 1 : -1);
});

let swipeStart = null;
visorScreen.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse" || !event.isPrimary || event.target.closest(".preview-toggle")) return;
  swipeStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
  visorScreen.setPointerCapture(event.pointerId);
});
visorScreen.addEventListener("pointerup", (event) => {
  if (swipeStart?.id !== event.pointerId) return;
  const dx = event.clientX - swipeStart.x;
  const dy = event.clientY - swipeStart.y;
  swipeStart = null;
  if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.35) moveVisor(dx < 0 ? 1 : -1);
});
visorScreen.addEventListener("pointercancel", () => { swipeStart = null; });

window.addEventListener("hashchange", applyRoute);
render();
applyRoute();


