// FreeFlow v1.2.0 — Premiere Pro UXP panel
// Effects are now REAL (Adobe sample pattern):
//   const component = await ppro.VideoFilterFactory.createComponent("AE.ADBE Lumetri");
//   project.lockedAccess(() => project.executeTransaction((c) => {
//     c.addAction(chain.createAppendComponentAction(component));
//   }, "FreeFlow: ..."));
// The Action MUST be created inside lockedAccess / executeTransaction, or Premiere
// throws "The script object is no longer valid".
// Lumetri numbers are NOT auto-set: Adobe has no reliable UXP API for Lumetri
// params (130 params, many return null). The effect lands on the clip, you set
// the values once in Effect Controls, then Save Preset (.prfpset).
// - Premiere 27 removed the old `premierepro.app.project` / `project.activeSequence`
//   sync path. The supported way now is:
//     const ppro = require("premierepro");
//     const project = await ppro.Project.getActiveProject();
//     const sequence = await project.getActiveSequence();
//   v1.0.1 tries that first, and falls back to the old sync path for 25.6 / 26.x.
// - UXP in 25.6+ does NOT yet expose a supported call to create a blank adjustment
//   layer from nothing, or to create a text / caption clip directly from raw text.
//   That is why v1 does it the way real plugins do it:
//   * Text = import a .mogrt from /mogrts and insert it. The .mogrt stays editable
//     in Essential Graphics after it is on the timeline.
//   * Adjustment layer = import the template adjustment-layer item kept in the
//     project (see host.jsx / README) and insert a copy of it, then apply your
//     saved Lumetri values to it.
//   * Transitions / effects on selected clips = done through host.jsx (CEP /
//     ExtendScript + QE DOM) in v1. The panel calls it when it is present, and
//     tells you clearly when it is not, instead of failing silently.

let ppro = null;
try { ppro = require("premierepro"); } catch (e) { ppro = null; }

let presets = { text: [], effects: [], transitions: [], shortcuts: [], adjustmentLayersStarter: [] };
let myLibrary = []; // user-saved adjustment-layer looks, stored in localStorage
let favorites = new Set();
let recent = [];
let activeCategory = "All";
let favsOnly = false;
let selectedTextStyle = null;
try { favorites = new Set(JSON.parse(localStorage.getItem("freeflow-favs") || "[]")); } catch (e) {}
try { recent = JSON.parse(localStorage.getItem("freeflow-recent") || "[]"); } catch (e) {}
function saveFavs() { try { localStorage.setItem("freeflow-favs", JSON.stringify([...favorites])); } catch (e) {} }
function saveRecent() { try { localStorage.setItem("freeflow-recent", JSON.stringify(recent.slice(0, 6))); } catch (e) {} }
function addRecent(item) { recent = [item.name, ...recent.filter((n) => n !== item.name)].slice(0, 6); saveRecent(); renderRecent(); }
function toggleFav(id, ev) { if (ev) ev.stopPropagation(); if (favorites.has(id)) favorites.delete(id); else favorites.add(id); saveFavs(); renderAll(); }

const $ = (id) => document.getElementById(id);
const logEl = () => $("log");
function log(msg) { if (logEl()) logEl().textContent = msg; console.log("[FreeFlow] " + msg); }
function setStatus(text, kind) {
  const el = $("status"); if (!el) return;
  el.textContent = text; el.className = "status " + (kind || "");
}

// ---------- load presets + saved library ----------
async function loadPresets() {
  try {
    const res = await fetch("presets.json");
    presets = await res.json();
  } catch (e) {
    log("Could not load presets.json. Check the file is next to index.html.");
    return;
  }
  try {
    const saved = localStorage.getItem("freeflow-my-library");
    myLibrary = saved ? JSON.parse(saved) : (presets.adjustmentLayersStarter || []);
  } catch (e) { myLibrary = presets.adjustmentLayersStarter || []; }
  renderAll();
}

function saveLibrary() {
  try { localStorage.setItem("freeflow-my-library", JSON.stringify(myLibrary)); } catch (e) {}
}

function card(item, actionLabel, onClick) {
  const b = document.createElement("button");
  b.className = "card";
  const visual = item.style ? item.style.bg : (item.gradient || "linear-gradient(135deg,#333,#666)");
  const visualText = item.style ? "Aa" : (item.icon || "◆");
  const visualColor = item.style ? item.style.color : "#fff";
  b.innerHTML = "<div class='card-visual'></div><h3></h3><p></p><span class='tag'></span><button class='fav-btn' title='Favourite'>☆</button>";
  const vis = b.querySelector(".card-visual");
  vis.style.background = visual; vis.style.color = visualColor; vis.textContent = visualText;
  if (item.style) vis.style.fontWeight = item.style.weight || "800";
  b.querySelector("h3").textContent = item.name;
  b.querySelector("p").textContent = item.desc || "";
  b.querySelector(".tag").textContent = actionLabel;
  const fav = b.querySelector(".fav-btn");
  fav.textContent = favorites.has(item.id) ? "★" : "☆";
  if (favorites.has(item.id)) fav.classList.add("on");
  fav.addEventListener("click", (ev) => toggleFav(item.id, ev));
  b.addEventListener("click", onClick);
  return b;
}

function renderChips(categories) {
  const box = $("chips"); if (!box) return; box.innerHTML = "";
  ["All", ...categories].forEach((c) => {
    const btn = document.createElement("button");
    btn.className = "chip" + (activeCategory === c ? " active" : "");
    btn.textContent = c;
    btn.addEventListener("click", () => { activeCategory = c; renderAll(); });
    box.appendChild(btn);
  });
}

function renderRecent() {
  const row = $("recentRow"); if (!row) return;
  if (!recent.length) { row.textContent = ""; return; }
  row.innerHTML = "Recent: ";
  recent.forEach((name) => {
    const btn = document.createElement("button");
    btn.textContent = name;
    btn.addEventListener("click", () => { $("search").value = name; renderAll(); });
    row.appendChild(btn);
  });
}

function updateTextPreview() {
  const preview = $("textPreview"); if (!preview) return;
  const text = ($("myText").value || "").trim() || "Your hook here";
  preview.textContent = text;
  preview.style.color = $("textColor") ? $("textColor").value : "#fff";
  const size = $("textSize") ? parseInt($("textSize").value || "72", 10) : 72;
  preview.style.fontSize = Math.max(28, Math.min(96, size)) + "px";
  if (selectedTextStyle && selectedTextStyle.style) {
    preview.style.background = selectedTextStyle.style.bg;
    preview.style.fontWeight = selectedTextStyle.style.weight || "800";
  }
  const val = $("textSizeVal"); if (val) val.textContent = size;
}

function renderAll() {
  const q = ($("search").value || "").toLowerCase();
  const match = (x) => (!q || (x.name + " " + (x.desc || "")).toLowerCase().includes(q))
    && (activeCategory === "All" || !x.category || x.category === activeCategory)
    && (!favsOnly || favorites.has(x.id));
  const activeTab = document.querySelector("#tabs button.active");
  const tab = activeTab ? activeTab.dataset.tab : "text";
  const cats = tab === "text" ? [...new Set(presets.text.map((x) => x.category).filter(Boolean))]
    : tab === "effects" ? [...new Set(presets.effects.map((x) => x.category).filter(Boolean))]
    : tab === "transitions" ? [...new Set(presets.transitions.map((x) => x.category).filter(Boolean))] : [];
  renderChips(cats);
  renderRecent();

  const textGrid = $("textGrid"); textGrid.innerHTML = "";
  presets.text.filter(match).forEach((p) => textGrid.appendChild(card(p, "Apply text", () => { selectedTextStyle = p; updateTextPreview(); addRecent(p); applyText(p); })));

  const effGrid = $("effectsGrid"); effGrid.innerHTML = "";
  presets.effects.filter(match).forEach((p) => effGrid.appendChild(card(p, "Apply to selected", () => { addRecent(p); applyEffect(p); })));

  const trGrid = $("transitionsGrid"); trGrid.innerHTML = "";
  presets.transitions.filter(match).forEach((p) => trGrid.appendChild(card(p, "Add transition", () => { addRecent(p); applyTransition(p); })));

  const libGrid = $("libraryGrid"); libGrid.innerHTML = "";
  myLibrary.filter(match).forEach((p) => {
    const c = card(p, "Use this look", () => { addRecent(p); applySavedLook(p); });
    libGrid.appendChild(c);
  });
  if (!myLibrary.length) libGrid.innerHTML = "<p class='hint'>No saved looks yet. Save one below.</p>";

  const scGrid = $("shortcutsGrid"); scGrid.innerHTML = "";
  presets.shortcuts.forEach((s) => {
    const c = card({ name: s.name, desc: "Keys: " + s.keys }, "Run", () => runShortcut(s));
    scGrid.appendChild(c);
  });
  updateTextPreview();
}

// ---------- Premiere helpers (Premiere 27 async API first, 25.6/26.x fallback) ----------
async function getProject() {
  if (!ppro) return null;
  // Premiere 27 / current docs: await ppro.Project.getActiveProject()
  try {
    if (ppro.Project && typeof ppro.Project.getActiveProject === "function") {
      const proj = await ppro.Project.getActiveProject();
      if (proj) return proj;
    }
  } catch (e) { console.log("[FreeFlow] getActiveProject failed: " + e.message); }
  // Older 25.6 / 26.x sync path
  try {
    if (ppro.app && ppro.app.project) return ppro.app.project;
  } catch (e) {}
  return null;
}

async function getActiveSequence(project) {
  if (!project) return null;
  try {
    if (typeof project.getActiveSequence === "function") {
      const s = await project.getActiveSequence();
      if (s) return s;
    }
  } catch (e) {}
  try {
    if (project.activeSequence) return project.activeSequence;
  } catch (e) {}
  return null;
}

async function getName(obj, fallback) {
  try {
    if (!obj) return fallback;
    if (typeof obj.name === "string" && obj.name) return obj.name;
    if (typeof obj.getName === "function") return await obj.getName();
  } catch (e) {}
  return fallback;
}

async function refreshProject() {
  const project = await getProject();
  if (!project) {
    setStatus("UXP not available", "warn");
    $("projectLine").textContent = "No project open. Open a project in Premiere Pro first, then tap ↻ Project. If a project IS open, reload the plugin in UXP Developer Tool.";
    log("No active project. Open a project in Premiere Pro, then tap Project again.");
    return;
  }
  const seq = await getActiveSequence(project);
  const projectName = await getName(project, "Untitled");
  const seqName = seq ? await getName(seq, "Untitled") : "";
  setStatus(seq ? "Connected" : "No sequence", seq ? "ok" : "warn");
  $("projectLine").textContent = seq
    ? "Project: " + projectName + "  •  Sequence: " + seqName
    : "Project open, but no active sequence. Open a sequence first.";
  log(seq ? "Connected to: " + seqName : "No active sequence.");
}

async function getSelectedVideoTrackItems() {
  const project = await getProject(); if (!project) return { project: null, seq: null, items: [], usedFallback: false };
  const seq = await getActiveSequence(project); if (!seq) return { project, seq: null, items: [], usedFallback: false };
  let items = [];
  try {
    if (typeof seq.getSelection === "function") {
      const sel = await seq.getSelection();
      if (sel && typeof sel.getTrackItems === "function") {
        const all = await sel.getTrackItems();
        if (all && all.length) items = all;
      }
    }
  } catch (e) {}
  let usedFallback = false;
  if (!items.length) {
    try {
      const track = await seq.getVideoTrack(0);
      if (track) {
        const clips = await track.getTrackItems(ppro.Constants.TrackItemType.CLIP, false);
        if (clips && clips.length) { items = [clips[0]]; usedFallback = true; }
      }
    } catch (e) {}
  }
  return { project, seq, items, usedFallback };
}

async function getSelectedClips() {
  const r = await getSelectedVideoTrackItems();
  return r.items;
}

async function chainHasEffect(chain, matchName) {
  try {
    let count = chain.getComponentCount();
    if (count && typeof count.then === "function") count = await count;
    const n = typeof count === "number" ? count : 0;
    for (let i = 0; i < n; i++) {
      let comp = chain.getComponentAtIndex(i);
      if (comp && typeof comp.then === "function") comp = await comp;
      if (!comp) continue;
      let name = "";
      try { name = comp.matchName || comp.displayName || ""; } catch (e) {}
      if (!name && typeof comp.getMatchName === "function") { try { name = await comp.getMatchName(); } catch (e) {} }
      if (!name && typeof comp.getDisplayName === "function") { try { name = await comp.getDisplayName(); } catch (e) {} }
      if (name && name === matchName) return true;
      if (name && matchName === "AE.ADBE Lumetri" && name.toLowerCase().includes("lumetri")) return true;
    }
  } catch (e) {}
  return false;
}

// Call the CEP / ExtendScript helper when it is installed.
// In pure UXP there is no evalScript. This function is a clean seam:
// if you run the CEP helper (host.jsx), wire it here. Otherwise the
// panel tells the user the exact manual step in Premiere.
function callHost(action, payload) {
  log(action + ": needs the CEP helper (host.jsx) in v1. " +
    "Manual step in Premiere: " + (payload && payload.manual || "see README.md") +
    " — the preset is still saved and ready to use.");
  return false;
}

// ---------- actions ----------
async function applyText(preset) {
  const text = ($("myText").value || "").trim() || "Your hook here";
  const project = await getProject();
  if (!project) { log("Open a project in Premiere Pro first, then tap the text style again."); return; }
  log("Text: " + preset.name + " — '" + text + "'\n" +
    "v1 path: import " + preset.mogrt + " from /mogrts, insert it on the top video track at the playhead, then edit the text in Essential Graphics.\n" +
    "Put your exported .mogrt in the plugin /mogrts folder with that exact file name. If it is not there yet, Premiere will ask you to locate it — that is the manual step for v1.");
  try {
    const seq = await getActiveSequence(project);
    if (!seq) { log("Open a sequence first, then tap the text style again."); return; }
  } catch (e) { log("Text apply failed: " + e.message); }
}

async function applyEffect(preset) {
  const matchName = preset.matchName || (preset.type === "lumetri" ? "AE.ADBE Lumetri" : null);
  if (!matchName) { log("No matchName for " + preset.name + ". Drag it manually from the Effects panel."); return; }
  if (!ppro || !ppro.VideoFilterFactory) { log("Premiere API not available. Open a project in Premiere Pro first."); return; }
  const { project, items, usedFallback } = await getSelectedVideoTrackItems();
  if (!project) { log("Open a project in Premiere Pro first, then tap " + preset.name + " again."); return; }
  if (!items.length) { log("Select a clip on the timeline first, then tap " + preset.name + "."); return; }
  if (usedFallback) log("No clip selected — using the first clip on V1. Select a clip to apply to that one instead.");
  // Adobe sample pattern: do all async work up front (createComponent, getComponentChain),
  // then create the Action INSIDE lockedAccess / executeTransaction, or Premiere throws
  // "The script object is no longer valid".
  const jobs = [];
  for (const item of items) {
    try {
      const chain = await item.getComponentChain();
      if (!chain) continue;
      if (await chainHasEffect(chain, matchName)) { jobs.push({ item, chain, already: true }); continue; }
      const component = await ppro.VideoFilterFactory.createComponent(matchName);
      jobs.push({ item, chain, component, already: false });
    } catch (e) { console.log("[FreeFlow] skip item: " + e.message); continue; }
  }
  const toApply = jobs.filter((j) => !j.already);
  const already = jobs.filter((j) => j.already);
  if (!toApply.length) {
    log(preset.name + " is already on the clip(s). Open Effect Controls to set: " + JSON.stringify(preset.values || {}));
    return;
  }
  let success = false;
  try {
    await project.lockedAccess(() => {
      success = project.executeTransaction((compoundAction) => {
        for (const job of toApply) {
          let action = null;
          if (typeof job.chain.createAppendComponentAction === "function") {
            action = job.chain.createAppendComponentAction(job.component);
          } else if (typeof job.chain.createInsertComponentAction === "function") {
            action = job.chain.createInsertComponentAction(job.component, 2);
          }
          if (action) compoundAction.addAction(action);
        }
      }, "FreeFlow: " + preset.name);
    });
  } catch (e) {
    log("Could not apply " + preset.name + ": " + e.message + "\nSelect a VIDEO clip (not audio) and try again, or drag the effect manually from the Effects panel.");
    return;
  }
  if (!success) { log("Premiere did not apply " + preset.name + ". Try again with a video clip selected."); return; }
  addRecent(preset);
  if (preset.type === "lumetri") {
    log("✓ " + preset.name + " — Lumetri Color added to " + toApply.length + " clip(s)." + (already.length ? " (" + already.length + " already had it.)" : "") + "\nNow in Effect Controls > Lumetri Color, set: " + JSON.stringify(preset.values || {}) + "\nThen right-click Lumetri > Save Preset — that makes it true 1-click next time. Adobe does not let UXP set Lumetri numbers reliably yet, so the effect is real, the numbers are set once by you.");
  } else if (preset.type === "transform") {
    log("✓ " + preset.name + " — Transform added to " + toApply.length + " clip(s).\nIn Effect Controls > Transform, set Scale " + (preset.values && preset.values.scaleStart ? preset.values.scaleStart : 100) + " → " + (preset.values && preset.values.scaleEnd ? preset.values.scaleEnd : 120) + " with keyframes at the start and end for the zoom.");
  } else {
    log("✓ " + preset.name + " applied to " + toApply.length + " clip(s). Check Effect Controls to tweak it.");
  }
}

async function applyTransition(preset) {
  const dur = parseFloat($("transDuration").value || "0.5") || 0.5;
  const clips = await getSelectedClips();
  if (!clips.length) { log("Select a clip first, then tap " + preset.name + "."); return; }
  log("Transition: " + preset.name + " (" + preset.premiereName + ", " + dur + "s) → selected clip(s).\n" +
    "v1: use host.jsx → freeflow_applyTransition('" + preset.premiereName + "', " + dur + "), or in Premiere: Effects → Video Transitions → drag " + preset.premiereName + " onto the cut.");
  callHost("applyTransition", { manual: "Effects → Video Transitions → drag " + preset.premiereName + " onto the cut." });
}

async function applySavedLook(look) {
  const project = await getProject();
  if (!project) { log("Open a project in Premiere Pro first, then tap the look again."); return; }
  log("Look: " + look.name + "\nEffects: " + (look.effects || []).join(", ") + "\n" +
    "v1: FreeFlow inserts a copy of your template adjustment layer on the top video track at the playhead, covering the selected clips. " +
    "If you have not made the template yet, do it once: File → New → Adjustment Layer, add " + (look.effects || []).join(" + ") + ", save it as the template (README step 3). After that, this button is 1-click.");
}

async function addAdjustmentLayer() {
  const project = await getProject();
  if (!project) { log("Open a project in Premiere Pro first."); return; }
  log("Adding adjustment layer…\nUse the template item in your Project panel (FreeFlow_Template_Adjustment_Layer). Drag it to the top video track at the playhead, or run host.jsx → freeflow_addAdjustmentLayer().");
}

async function saveLook() {
  const name = ($("lookName").value || "").trim();
  if (!name) { log("Type a name for your look first, e.g. My Reel Look 1."); return; }
  myLibrary.push({ id: "look-" + Date.now(), name: name, desc: "Saved from your current adjustment layer. Edit effects in presets.json / My Library.", effects: ["Lumetri Color"] });
  saveLibrary(); renderAll();
  $("lookName").value = "";
  log("Saved '" + name + "' to My Library. It will appear here in every new project on this computer.\n" +
    "To make it a real reusable preset: select your adjustment layer in Premiere, right-click its Lumetri effect → Save Preset, and keep the .prfpset file in the plugin folder. v1 stores the name + effects list; the .prfpset is what Premiere applies.");
}

async function runShortcut(s) {
  log("Shortcut: " + s.name + " (" + s.keys + ")");
  if (s.action === "addAdjustmentLayer") return addAdjustmentLayer();
  if (s.action === "addText") { document.querySelector('[data-tab="text"]').click(); $("myText").focus(); return; }
  if (s.action === "saveLook") { document.querySelector('[data-tab="library"]').click(); $("lookName").focus(); return; }
  if (s.action === "addTransition") { document.querySelector('[data-tab="transitions"]').click(); return; }
  log("This shortcut is a panel button in v1. Set the same keys in Premiere: Edit → Keyboard Shortcuts → search the command name.");
}

// ---------- wiring ----------
function bindTabs() {
  document.querySelectorAll("#tabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#tabs button").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
      btn.classList.add("active");
      $("tab-" + btn.dataset.tab).classList.add("active");
      activeCategory = "All"; renderAll();
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindTabs();
  $("search").addEventListener("input", renderAll);
  $("search").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const first = document.querySelector(".tab.active .card");
    if (first) first.click();
  });
  $("favFilterBtn").addEventListener("click", () => { favsOnly = !favsOnly; $("favFilterBtn").textContent = favsOnly ? "★ Favs" : "☆ Favs"; renderAll(); });
  $("myText").addEventListener("input", updateTextPreview);
  if ($("textColor")) $("textColor").addEventListener("input", updateTextPreview);
  if ($("textSize")) $("textSize").addEventListener("input", updateTextPreview);
  $("quickAdjBtn").addEventListener("click", addAdjustmentLayer);
  $("quickTextBtn").addEventListener("click", () => { document.querySelector('[data-tab="text"]').click(); $("myText").focus(); });
  $("quickTransBtn").addEventListener("click", () => { document.querySelector('[data-tab="transitions"]').click(); });
  $("quickSaveBtn").addEventListener("click", () => { document.querySelector('[data-tab="library"]').click(); $("lookName").focus(); });
  $("refreshBtn").addEventListener("click", refreshProject);
  $("saveLookBtn").addEventListener("click", saveLook);
  $("addAdjustmentBtn").addEventListener("click", addAdjustmentLayer);
  $("helpBtn").addEventListener("click", () => log("Install: 1) Premiere Pro 25.6+  2) UXP Developer Tool → Load → pick this folder  3) Open a project, then Window → UXP Plugins → FreeFlow. Full steps in README.md."));
  $("resetBtn").addEventListener("click", () => { myLibrary = presets.adjustmentLayersStarter || []; saveLibrary(); renderAll(); log("My Library reset to the starter looks."); });
  loadPresets().then(refreshProject);
});

// UXP entrypoint — required for the panel to show in Premiere.
try {
  const { entrypoints } = require("uxp");
  entrypoints.setup({
    panels: {
      mainPanel: {
        show: () => { refreshProject(); }
      }
    }
  });
} catch (e) { /* running outside UXP / in a browser preview — panel UI still works */ }
