import {
  USES, USE_BY_ID, MAX_SIZE, MIN_SIZE, ZONE_FIELDS, cellAcres, citySummary, cityStats, emptyCity,
  fillRect, floodFill, formatNumber, getCell, paintLine, parseCity, resizeCity, sampleCity, serializeCity,
  statsToCsv, walkLabel, parseBuildingType, applyBuildingType, addCatalogEntry, usesFor, useByCode, useById,
  BUILDING_LIBRARY_KEY, captureScenario, compareScenarios, scenarioReport, scenarioToCity, parseScenario,
} from "./city.js";
import { createView3D } from "./view3d.js";

const STORAGE_KEY = "city-planner:v1";
const SCENARIO_KEY = "city-planner:scenarios";
const $ = (sel) => document.querySelector(sel);
const canvas = $("#map");
const ctx = canvas.getContext("2d");
const wrap = $("#canvas-wrap");
const statusEl = $("#status");

let city = loadSaved() || sampleCity();
syncLibrary(city);
let code = "L";
let tool = "paint";
let brush = 1;
let showWalk = false;
let hoverCell = null;
let drag = null; // { type: "paint"|"rect", last, start, before, dirty }
let undoStack = [];
let redoStack = [];
let cell = 24;
let cssW = 600;
let cssH = 400;
let saveTimer = 0;
let stats = cityStats(city);
let mode3d = false;
const canvas3d = $("#view3d");
const view3d = createView3D(canvas3d);
const mapPanel = canvas.closest(".panel");

// ---------- storage / history ----------
function loadSaved() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseCity(raw) : null;
  } catch {
    return null;
  }
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORAGE_KEY, serializeCity(city));
    } catch {
      setStatus("Could not save in this browser. Use Save JSON to keep your map.");
    }
  }, 150);
}
const snapshot = () => serializeCity(city);
function pushUndo(before = snapshot()) {
  undoStack.push(before);
  if (undoStack.length > 100) undoStack.shift();
  redoStack = [];
  updateUndo();
}
function restore(json) {
  city = parseCity(json);
  buildPalette();
  changed();
  syncInputs();
  layout();
}
function undo() {
  if (!undoStack.length) return;
  redoStack.push(snapshot());
  restore(undoStack.pop());
}
function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  restore(redoStack.pop());
}
function updateUndo() {
  $("#undo").disabled = !undoStack.length;
  $("#redo").disabled = !redoStack.length;
}
function setStatus(msg) {
  statusEl.textContent = msg;
}

// ---------- layout / drawing ----------
function layout() {
  const w = Math.floor(wrap.getBoundingClientRect().width) || 600;
  cell = w / city.cols;
  cssW = w;
  cssH = Math.round(cell * city.rows);
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssW * dpr);
  canvas.height = Math.round(cssH * dpr);
  canvas.style.height = `${cssH}px`;
  canvas3d.style.height = `${cssH}px`;
  if (mode3d) view3d.resize();
  else draw();
}

const VIEW3D_STATUS = "Basic 3D preview. Drag to orbit, scroll or pinch to zoom, shift-drag or two fingers to pan. Double-click to reset. Switch back to Map to paint.";

function setView(next) {
  const want3d = next === "3d";
  if (want3d && !view3d.ok()) {
    setStatus("3D view needs WebGL in this browser. Staying on the map.");
    return;
  }
  mode3d = want3d;
  wrap.classList.toggle("is-3d", mode3d);
  if (mapPanel) mapPanel.classList.toggle("is-3d", mode3d);
  $("#view-2d").setAttribute("aria-pressed", String(!mode3d));
  $("#view-3d").setAttribute("aria-pressed", String(mode3d));
  if (mode3d) {
    drag = null;
    hoverCell = null;
    view3d.setCity(city);
    view3d.resize();
    view3d.start();
    setStatus(VIEW3D_STATUS);
    $("#cursor-readout").textContent = "3D preview";
  } else {
    view3d.stop();
    setStatus("Pick a land use, then drag across the grid to paint.");
    $("#cursor-readout").textContent = "";
    draw();
  }
}

function scoreColor(score) {
  // red (0) through amber to green (100)
  const hue = (score / 100) * 120;
  return `hsl(${hue}, 62%, 46%)`;
}

function draw() {
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderMap(ctx, cell, { interactive: true });
}

function renderMap(c, size, { interactive }) {
  const w = size * city.cols;
  const h = size * city.rows;
  c.clearRect(0, 0, w, h);
  for (let y = 0; y < city.rows; y += 1) {
    for (let x = 0; x < city.cols; x += 1) {
      const use = useByCode(city, city.cells[y * city.cols + x]);
      if (!use) continue;
      c.fillStyle = use.color;
      c.fillRect(x * size, y * size, Math.ceil(size), Math.ceil(size));
    }
  }
  // road centre lines
  c.save();
  c.strokeStyle = "rgba(246, 241, 232, 0.55)";
  c.lineWidth = Math.max(1, size * 0.06);
  c.setLineDash([size * 0.18, size * 0.14]);
  c.beginPath();
  for (let y = 0; y < city.rows; y += 1) {
    for (let x = 0; x < city.cols; x += 1) {
      if (getCell(city, x, y) !== "R") continue;
      const cx = (x + 0.5) * size;
      const cy = (y + 0.5) * size;
      if (getCell(city, x + 1, y) === "R") {
        c.moveTo(cx, cy);
        c.lineTo(cx + size, cy);
      }
      if (getCell(city, x, y + 1) === "R") {
        c.moveTo(cx, cy);
        c.lineTo(cx, cy + size);
      }
    }
  }
  c.stroke();
  c.restore();

  if (showWalk) {
    for (let y = 0; y < city.rows; y += 1) {
      for (let x = 0; x < city.cols; x += 1) {
        const i = y * city.cols + x;
        const info = stats.walk.cells[i];
        if (info) {
          c.globalAlpha = 0.72;
          c.fillStyle = scoreColor(info.score);
          c.fillRect(x * size, y * size, Math.ceil(size), Math.ceil(size));
          c.globalAlpha = 1;
          if (size >= 30) {
            c.fillStyle = "#fff";
            c.font = `700 ${Math.min(14, size * 0.4)}px "Source Sans 3", system-ui, sans-serif`;
            c.textAlign = "center";
            c.textBaseline = "middle";
            c.fillText(String(Math.round(info.score)), (x + 0.5) * size, (y + 0.5) * size);
          }
        } else {
          c.fillStyle = "rgba(255, 253, 248, 0.6)";
          c.fillRect(x * size, y * size, Math.ceil(size), Math.ceil(size));
        }
      }
    }
  } else if (size >= 22) {
    c.font = `700 ${Math.min(13, size * 0.38)}px "Source Sans 3", system-ui, sans-serif`;
    c.textAlign = "center";
    c.textBaseline = "middle";
    for (let y = 0; y < city.rows; y += 1) {
      for (let x = 0; x < city.cols; x += 1) {
        const use = useByCode(city, city.cells[y * city.cols + x]);
        if (!use || !use.short) continue;
        c.fillStyle = use.id === "res_low" ? "rgba(26,23,20,0.55)" : "rgba(255,255,255,0.88)";
        c.fillText(use.short, (x + 0.5) * size, (y + 0.5) * size);
      }
    }
  }

  if (size >= 8) {
    c.strokeStyle = "rgba(26, 23, 20, 0.16)";
    c.lineWidth = 1;
    c.beginPath();
    for (let x = 0; x <= city.cols; x += 1) {
      const px = Math.round(x * size) + 0.5;
      c.moveTo(px, 0);
      c.lineTo(px, h);
    }
    for (let y = 0; y <= city.rows; y += 1) {
      const py = Math.round(y * size) + 0.5;
      c.moveTo(0, py);
      c.lineTo(w, py);
    }
    c.stroke();
  }

  if (!interactive) return;
  // previews
  c.strokeStyle = "#8a3b1c";
  c.lineWidth = 2.5;
  if (drag && drag.type === "rect") {
    const x0 = Math.min(drag.start.x, drag.last.x);
    const x1 = Math.max(drag.start.x, drag.last.x);
    const y0 = Math.min(drag.start.y, drag.last.y);
    const y1 = Math.max(drag.start.y, drag.last.y);
    c.fillStyle = hexToRgba((useByCode(city, code) || { color: '#888' }).color, 0.7);
    c.fillRect(x0 * size, y0 * size, (x1 - x0 + 1) * size, (y1 - y0 + 1) * size);
    c.strokeRect(x0 * size + 1, y0 * size + 1, (x1 - x0 + 1) * size - 2, (y1 - y0 + 1) * size - 2);
  } else if (hoverCell && !drag) {
    const n = tool === "paint" ? brush : 1;
    const off = Math.floor((n - 1) / 2);
    c.strokeRect((hoverCell.x - off) * size + 1, (hoverCell.y - off) * size + 1, n * size - 2, n * size - 2);
  }
}

function hexToRgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// ---------- input ----------
function cellAt(e) {
  const r = canvas.getBoundingClientRect();
  const x = Math.floor(((e.clientX - r.left) / r.width) * city.cols);
  const y = Math.floor(((e.clientY - r.top) / r.height) * city.rows);
  return { x: Math.max(0, Math.min(city.cols - 1, x)), y: Math.max(0, Math.min(city.rows - 1, y)) };
}

canvas.addEventListener("pointerdown", (e) => {
  if (mode3d) return;
  if (e.button !== undefined && e.button > 0) return;
  canvas.setPointerCapture(e.pointerId);
  canvas.focus({ preventScroll: true });
  const p = cellAt(e);
  const before = snapshot();
  if (tool === "fill") {
    const n = floodFill(city, p.x, p.y, code);
    if (n) {
      pushUndo(before);
      changed();
      setStatus(`Filled ${n} parcel${n === 1 ? "" : "s"} with ${useLabel(useByCode(city, code))}.`);
    }
    return;
  }
  if (tool === "rect") {
    drag = { type: "rect", start: p, last: p };
    draw();
    return;
  }
  drag = { type: "paint", last: p, before, dirty: false };
  if (paintLine(city, p.x, p.y, p.x, p.y, brush, code)) drag.dirty = true;
  statsLive();
});

canvas.addEventListener("pointermove", (e) => {
  if (mode3d) return;
  const p = cellAt(e);
  hoverCell = p;
  const use = useByCode(city, getCell(city, p.x, p.y));
  $("#cursor-readout").textContent = `Parcel ${p.x + 1}, ${p.y + 1} · ${use ? useLabel(use) : "Unknown"}`;
  if (drag) {
    if (drag.type === "paint") {
      if (paintLine(city, drag.last.x, drag.last.y, p.x, p.y, brush, code)) drag.dirty = true;
      drag.last = p;
      statsLive();
    } else {
      drag.last = p;
      draw();
    }
  } else {
    draw();
  }
});

function endDrag(cancelled) {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.type === "rect" && !cancelled) {
    const before = snapshot();
    const n = fillRect(city, d.start.x, d.start.y, d.last.x, d.last.y, code);
    if (n) {
      pushUndo(before);
      setStatus(`Filled ${n} parcel${n === 1 ? "" : "s"} with ${useLabel(useByCode(city, code))}.`);
    }
  } else if (d.type === "paint" && d.dirty) {
    pushUndo(d.before);
  }
  changed();
}
canvas.addEventListener("pointerup", () => endDrag(false));
canvas.addEventListener("pointercancel", () => endDrag(true));
canvas.addEventListener("pointerleave", () => {
  hoverCell = null;
  $("#cursor-readout").textContent = "";
  if (!drag) draw();
});

// while dragging, recompute the stats at most once per frame
let rafPending = false;
function statsLive() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    stats = cityStats(city);
    renderStats();
    draw();
  });
}

function changed() {
  stats = cityStats(city);
  renderStats();
  renderDerived();
  updateUndo();
  save();
  if (mode3d) view3d.setCity(city);
  else draw();
}

// ---------- palette / tools ----------
function useColor(id) {
  const u = useById(city, id) || USE_BY_ID[id];
  return u ? u.color : "#888888";
}
function useLabel(u) {
  if (!u) return "Unknown";
  const z = city.assumptions.zones[u.id];
  if (u.building && z && z.name) return z.name;
  return u.label;
}
function escapeHtml(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function landUses() {
  return usesFor(city).filter((u) => !u.building);
}
function buildingUses() {
  return usesFor(city).filter((u) => u.building);
}
function refreshBuildingLabels() {
  for (const u of buildingUses()) {
    for (const el of document.querySelectorAll(`[data-use="${u.id}"].use-label`)) el.textContent = useLabel(u);
  }
}
function fillPalette(el, list, withKeys) {
  if (!el) return;
  el.innerHTML = "";
  list.forEach((u, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch-btn";
    b.setAttribute("role", "radio");
    b.dataset.code = u.code;
    const key = withKeys && i <= 9 ? `<kbd>${i}</kbd>` : "";
    b.innerHTML = `<span class="swatch" style="background:${u.color}"></span><span class="use-label" data-use="${u.id}">${escapeHtml(useLabel(u))}</span>${key}`;
    b.addEventListener("click", () => setCode(u.code));
    el.appendChild(b);
  });
}
function buildPalette() {
  fillPalette($("#palette"), landUses(), true);
  fillPalette($("#building-palette"), buildingUses(), false);
  setCode(useByCode(city, code) ? code : "L");
}
function setCode(next) {
  const u = useByCode(city, next);
  if (!u) return;
  code = next;
  for (const b of document.querySelectorAll(".swatch-btn")) b.setAttribute("aria-checked", String(b.dataset.code === next));
  setStatus(`Painting with ${useLabel(u)}.`);
}
function persistToLibrary(bt) {
  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(BUILDING_LIBRARY_KEY) || "[]");
  } catch {
    list = [];
  }
  if (!Array.isArray(list)) list = [];
  const entry = {
    schema: "urban-dev/building-type",
    version: 1,
    source: "home-design-planner",
    name: bt.name,
    footprintSqFt: bt.footprintSqFt,
    floors: bt.floors,
    units: bt.unitsPerBuilding,
    estimatedCost: bt.costPerBuilding || 0,
  };
  const i = list.findIndex((x) => x && x.name === entry.name);
  if (i >= 0) list[i] = entry;
  else {
    if (list.length >= 20) list.shift();
    list.push(entry);
  }
  try {
    localStorage.setItem(BUILDING_LIBRARY_KEY, JSON.stringify(list));
  } catch {
    /* quota */
  }
}
function syncLibrary(target) {
  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(BUILDING_LIBRARY_KEY) || "[]");
  } catch {
    list = [];
  }
  if (!Array.isArray(list)) return;
  for (const raw of list) {
    try {
      addCatalogEntry(target, parseBuildingType(raw));
    } catch {
      /* skip a bad library entry */
    }
  }
}
$("#tools").addEventListener("click", (e) => {
  const b = e.target.closest(".tool");
  if (b) setTool(b.dataset.tool);
});
function setTool(next) {
  tool = next;
  for (const b of document.querySelectorAll("#tools .tool")) b.setAttribute("aria-pressed", String(b.dataset.tool === next));
  draw();
}
$("#brush").addEventListener("change", (e) => {
  brush = Number(e.target.value) || 1;
});
$("#show-walk").addEventListener("change", (e) => {
  showWalk = e.target.checked;
  if (!mode3d) draw();
});
$("#view-2d").addEventListener("click", () => setView("2d"));
$("#view-3d").addEventListener("click", () => setView("3d"));
$("#undo").addEventListener("click", undo);
$("#redo").addEventListener("click", redo);
window.addEventListener("keydown", (e) => {
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[0-9]$/.test(e.key) && landUses()[Number(e.key)]) setCode(landUses()[Number(e.key)].code);
  else if (e.key === "b") setTool("paint");
  else if (e.key === "r") setTool("rect");
  else if (e.key === "f") setTool("fill");
});

// ---------- stats ----------
const pct = (n, d = 0) => `${formatNumber(n, d)}%`;
function renderStats() {
  const s = stats;
  const a = city.assumptions;
  $("#hero-pop").textContent = formatNumber(s.population, 0);
  $("#hero-jobs").textContent = `${formatNumber(s.jobs, 0)} jobs`;

  const w = s.walk;
  $("#walk-score").textContent = w.score === null ? "n/a" : String(Math.round(w.score));
  $("#walk-label").textContent = w.score === null ? "Walkability (heuristic)" : `${walkLabel(w.score)} (heuristic)`;
  $("#walk-detail").textContent =
    w.score === null
      ? "Paint some homes plus shops or a park."
      : `${formatNumber(w.pctNearShops)}% of residents are within ${formatNumber(a.walk.zeroScoreFeet)} ft of shops (commercial or mixed use), ${formatNumber(w.pctNearParks)}% of a park.`;
  $("#walk-score").style.color = w.score === null ? "" : scoreColor(w.score);

  const shown = s.mix.filter((m) => m.acres > 0);
  $("#mixbar").innerHTML = shown
    .map((m) => `<span title="${m.label}: ${m.percent.toFixed(1)}%" style="width:${m.percent}%;background:${useColor(m.id)}"></span>`)
    .join("");
  $("#mixbar").setAttribute("aria-label", "Land-use mix by acres: " + shown.map((m) => `${m.label} ${m.percent.toFixed(0)}%`).join(", "));
  $("#mixlist").innerHTML = shown
    .map((m) => `<li><span class="dot" style="background:${useColor(m.id)}"></span>${m.label}<span class="pct">${m.percent.toFixed(1)}%</span></li>`)
    .join("");

  const na = (v, d = 1, unit = "") => (v === null ? "n/a" : `${formatNumber(v, d)}${unit}`);
  const groups = [
    ["Land", [
      ["Gross land area", `${formatNumber(s.grossAcres, 1)} ac`],
      ["Net developed area", `${formatNumber(s.netDevAcres, 1)} ac`],
      ["Street right-of-way", `${pct(s.roadShare, 1)} of land`],
      ["Street length (approx.)", `${formatNumber(s.streets.lengthFt)} ft · ${formatNumber(s.streets.miles, 2)} mi`],
      ["Intersections", formatNumber(s.streets.intersections)],
    ]],
    ["Housing and jobs", [
      ["Dwelling units", formatNumber(s.housingUnits)],
      ...(s.counts.building > 0 ? [[`Buildings: ${escapeHtml(city.assumptions.zones.building.name)}`, `${formatNumber(s.buildingCount, 1)} · $${formatNumber(s.buildingCost / 1e6, 1)}M (EXAMPLE)`]] : []),
      ["Gross density", na(s.grossDensityDUA, 1, " DU/ac")],
      ["Net residential density", na(s.netResDensityDUA, 1, " DU/ac")],
      ["Building floor area", `${formatNumber(s.gfa / 1e6, 2)}M sq ft`],
      ["Net FAR", na(s.netFar, 2)],
      ["Jobs per dwelling unit", na(s.jobsPerUnit, 2)],
    ]],
    ["Open space", [
      ["Parks per 1,000 residents", na(s.parkAcresPer1000, 1, " ac")],
      ["Park space per resident", na(s.parkSqFtPerResident, 0, " sq ft")],
    ]],
  ];
  $("#stats").innerHTML = groups
    .map(([title, rows]) => `<li class="group">${title}</li>` + rows.map(([k, v]) => `<li><span class="k">${k}</span><span class="v">${v}</span></li>`).join(""))
    .join("");
  $("#acre-hint").textContent = `One parcel square is ${formatNumber(cellAcres(a), 2)} acres at ${formatNumber(a.cellFeet)} ft per side. A street square counts as ${formatNumber(a.cellFeet)} ft of street with a ${formatNumber(a.rowWidthFt)} ft right-of-way.`;
}

// ---------- assumptions form ----------
const FIELD_LABELS = {
  unitsPerAcre: ["DU / acre", 1],
  personsPerUnit: ["People / DU", 0.1],
  far: ["FAR", 0.05],
  nonResSharePct: ["Non-res. floor %", 1],
  sqftPerJob: ["Sq ft / job", 10],
  footprintSqFt: ["Footprint sq ft", 10],
  floors: ["Floors", 1],
  unitsPerBuilding: ["DU / building", 1],
  coveragePct: ["Lot coverage %", 1],
  costPerBuilding: ["Cost / bldg $", 1000],
};

function buildDensity() {
  const el = $("#density");
  el.innerHTML = "";
  const fieldsById = { ...ZONE_FIELDS };
  for (const u of buildingUses()) {
    if (!fieldsById[u.id]) fieldsById[u.id] = ZONE_FIELDS.building;
  }
  for (const [id, fields] of Object.entries(fieldsById)) {
    const use = useById(city, id) || USE_BY_ID[id];
    if (!use) continue;
    const row = document.createElement("div");
    row.className = "density-row";
    row.innerHTML =
      `<div class="name"><span class="swatch" style="background:${use.color}"></span><span class="use-label" data-use="${id}">${escapeHtml(useLabel(use))}</span></div>` +
      Object.entries(fields)
        .map(([key, [lo, hi]]) => {
          const [label, step] = FIELD_LABELS[key];
          return `<div class="field"><label for="d-${id}-${key}">${label}</label><div class="field-control"><input id="d-${id}-${key}" data-use="${id}" data-key="${key}" type="number" inputmode="decimal" min="${lo}" max="${hi}" step="${step}"></div></div>`;
        })
        .join("") +
      `<p class="derived" id="derived-${id}"></p>`;
    el.appendChild(row);
  }
  el.addEventListener("input", (e) => {
    const input = e.target.closest("input[data-use]");
    if (!input) return;
    const fields = ZONE_FIELDS[input.dataset.use] || ZONE_FIELDS.building;
    const [lo, hi] = fields[input.dataset.key];
    const n = Number(input.value);
    const valid = input.value !== "" && Number.isFinite(n) && n >= lo && n <= hi;
    input.classList.toggle("invalid", !valid);
    if (!valid) return;
    city.assumptions.zones[input.dataset.use][input.dataset.key] = n;
    changed();
  });
}

/** Per-zone rule-of-thumb readouts so a user can sanity-check their own assumptions. */
function renderDerived() {
  const a = city.assumptions;
  for (const [id, z] of Object.entries(a.zones)) {
    const el = document.getElementById(`derived-${id}`);
    if (!el) continue;
    if (z.footprintSqFt) {
      const perAcre = z.footprintSqFt > 0 ? (43560 * z.coveragePct) / 100 / z.footprintSqFt : 0;
      el.textContent = `${formatNumber(perAcre, 1)} buildings/ac · ${formatNumber(perAcre * z.unitsPerBuilding, 1)} DU/ac · FAR ${formatNumber((perAcre * z.footprintSqFt * z.floors) / 43560, 2)}` + (z.source === "home-design-planner" ? " · from Home Design Planner" : " · EXAMPLE building");
      continue;
    }
    const gfaPerAcre = 43560 * z.far;
    const bits = [];
    if (z.unitsPerAcre !== undefined) {
      const resFloor = gfaPerAcre * (1 - (z.nonResSharePct ?? 0) / 100);
      bits.push(`${formatNumber(z.unitsPerAcre * z.personsPerUnit, 0)} people/ac`);
      if (z.unitsPerAcre > 0) bits.push(`≈ ${formatNumber(resFloor / z.unitsPerAcre, 0)} sq ft of floor per DU`);
    }
    if (z.sqftPerJob) {
      const share = (z.nonResSharePct ?? 100) / 100;
      bits.push(`${formatNumber((gfaPerAcre * share) / z.sqftPerJob, 0)} jobs/ac`);
    }
    bits.push(`${formatNumber(gfaPerAcre, 0)} sq ft floor/ac`);
    el.textContent = bits.join(" · ");
  }
}

function syncInputs() {
  $("#cols").value = city.cols;
  $("#rows").value = city.rows;
  $("#cellFeet").value = city.assumptions.cellFeet;
  $("#walkFull").value = city.assumptions.walk.fullScoreFeet;
  $("#walkZero").value = city.assumptions.walk.zeroScoreFeet;
  $("#rowWidth").value = city.assumptions.rowWidthFt;
  for (const input of document.querySelectorAll("#density input")) {
    input.value = city.assumptions.zones[input.dataset.use][input.dataset.key];
    input.classList.remove("invalid");
  }
  refreshBuildingLabels();
  renderStats();
}
function bindSimple(id, lo, hi, apply) {
  $(id).addEventListener("input", (e) => {
    const n = Number(e.target.value);
    const ok = e.target.value !== "" && Number.isFinite(n) && n >= lo && n <= hi;
    e.target.classList.toggle("invalid", !ok);
    if (!ok) return;
    apply(n);
    changed();
  });
}
bindSimple("#cellFeet", 20, 2000, (n) => (city.assumptions.cellFeet = n));
bindSimple("#rowWidth", 1, 1000, (n) => (city.assumptions.rowWidthFt = n));
bindSimple("#walkFull", 0, 20000, (n) => {
  city.assumptions.walk.fullScoreFeet = n;
  if (city.assumptions.walk.zeroScoreFeet <= n) {
    city.assumptions.walk.zeroScoreFeet = n + 1;
    $("#walkZero").value = n + 1;
  }
});
bindSimple("#walkZero", 1, 40000, (n) => {
  city.assumptions.walk.zeroScoreFeet = Math.max(city.assumptions.walk.fullScoreFeet + 1, n);
});
for (const id of ["#cols", "#rows"]) {
  $(id).addEventListener("change", () => {
    const c = Number($("#cols").value);
    const r = Number($("#rows").value);
    if (!(c >= MIN_SIZE && c <= MAX_SIZE && r >= MIN_SIZE && r <= MAX_SIZE)) {
      setStatus(`Columns and rows must be between ${MIN_SIZE} and ${MAX_SIZE}.`);
      syncInputs();
      return;
    }
    pushUndo();
    city = resizeCity(city, c, r);
    changed();
    layout();
  });
}

// ---------- actions ----------
function loadCity(next, message) {
  pushUndo();
  city = next;
  if (!city.catalog) city.catalog = [];
  syncLibrary(city);
  syncInputs();
  buildPalette();
  layout();
  changed();
  setStatus(message);
}
$("#sample").addEventListener("click", () => loadCity(sampleCity(), "Sample city loaded. Undo brings your last map back."));
$("#clear").addEventListener("click", () => {
  const fresh = emptyCity(city.cols, city.rows);
  fresh.assumptions = JSON.parse(JSON.stringify(city.assumptions));
  fresh.catalog = JSON.parse(JSON.stringify(city.catalog || []));
  if (mode3d) setView("2d");
  loadCity(fresh, "Empty grid. Paint blocks, buildings and streets, then open 3D view to see them. Undo brings your last map back.");
});

// ---------- scenario comparison ----------
let scenarios = loadStoredScenarios();

function loadStoredScenarios() {
  const empty = { baseline: null, alternative: null };
  try {
    const raw = JSON.parse(localStorage.getItem(SCENARIO_KEY) || "null");
    if (!raw || typeof raw !== "object") return empty;
    const one = (value) => {
      if (!value) return null;
      try {
        return parseScenario(value);
      } catch {
        return null;
      }
    };
    return { baseline: one(raw.baseline), alternative: one(raw.alternative) };
  } catch {
    return empty;
  }
}

function persistScenarios() {
  try {
    localStorage.setItem(SCENARIO_KEY, JSON.stringify(scenarios));
  } catch {
    setStatus("This browser blocked saving the comparison. It still shows until you reload.");
  }
}

function showCount(n, digits = 0) {
  if (n === null || n === undefined) return "n/a";
  return formatNumber(n, digits);
}
function showDelta(n, digits = 0) {
  if (n === null || n === undefined) return "n/a";
  if (n > 0) return `+${formatNumber(n, digits)}`;
  return formatNumber(n, digits);
}

const COMPARE_ROWS = [
  ["Residents", "population", 0],
  ["Jobs", "jobs", 0],
  ["Dwelling units", "dwellingUnits", 0],
  ["Street length (ft)", "streetLengthFt", 0],
  ["Intersections", "intersections", 0],
  ["Gross acres", "grossAcres", 2],
  ["Park acres", "parkAcres", 2],
  ["Walk score", "walkScore", 0],
];

function scenarioSide(snap, side) {
  const report = scenarioReport(snap);
  return `<div class="scenario-side"><strong>${escapeHtml(snap.name)}</strong><span>${showCount(report.population)} residents · ${showCount(report.jobs)} jobs · ${showCount(report.streetLengthFt)} ft of street</span><span class="scenario-buttons"><button type="button" class="btn-ghost" data-act="load" data-side="${side}">Load onto map</button><button type="button" class="btn-ghost" data-act="export" data-side="${side}" title="Download this saved plan as a site summary">Export summary</button></span></div>`;
}

function renderCompare() {
  const body = $("#compare-body");
  if (!body) return;
  const ready = !!(scenarios.baseline && scenarios.alternative);
  $("#export-compare").disabled = !ready;
  $("#clear-scenarios").disabled = !scenarios.baseline && !scenarios.alternative;
  let html = "";
  if (scenarios.baseline) html += scenarioSide(scenarios.baseline, "baseline");
  if (scenarios.alternative) html += scenarioSide(scenarios.alternative, "alternative");
  if (ready) {
    const cmp = compareScenarios(scenarios.baseline, scenarios.alternative);
    const rows = COMPARE_ROWS.map(([label, key, digits]) => `<tr><td>${label}</td><td>${showCount(cmp.baseline[key], digits)}</td><td>${showCount(cmp.alternative[key], digits)}</td><td>${showDelta(cmp.delta[key], digits)}</td></tr>`).join("");
    const changedUses = cmp.landUse.filter((row) => row.deltaAcres !== 0);
    const land = changedUses.length
      ? `<h3 class="mini-title">Land-use change</h3><ul class="mixlist">${changedUses.map((row) => `<li>${escapeHtml(row.label)}<span class="pct">${showDelta(row.deltaAcres, 2)} ac</span></li>`).join("")}</ul>`
      : `<p class="hint">Land-use acres match in both plans.</p>`;
    html += `<table class="compare-table"><caption>Change is the alternative minus the baseline. Street length is the road, water, sewer and storm quantity. A street square counts only its right-of-way, so removing streets can raise gross acres.</caption><thead><tr><th>Item</th><th>Base</th><th>Alt</th><th>Change</th></tr></thead><tbody>${rows}</tbody></table>${land}`;
  }
  body.innerHTML = html;
}

function saveSide(side) {
  const name = side === "baseline" ? "Baseline" : "Alternative";
  scenarios[side] = captureScenario(city, name);
  persistScenarios();
  renderCompare();
  if (scenarios.baseline && scenarios.alternative) {
    const cmp = compareScenarios(scenarios.baseline, scenarios.alternative);
    setStatus(`Saved this plan as the ${name.toLowerCase()}. Change from the other plan: ${showDelta(cmp.delta.population)} residents, ${showDelta(cmp.delta.jobs)} jobs, ${showDelta(cmp.delta.streetLengthFt)} ft of street.`);
    return;
  }
  setStatus(`Saved this plan as the ${name.toLowerCase()}. Save the other version to compare them.`);
}

$("#save-baseline").addEventListener("click", () => saveSide("baseline"));
$("#save-alternative").addEventListener("click", () => saveSide("alternative"));
$("#compare-body").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-act]");
  if (!btn) return;
  const side = btn.dataset.side === "alternative" ? "alternative" : "baseline";
  const snap = scenarios[side];
  if (!snap) return;
  if (btn.dataset.act === "load") {
    loadCity(scenarioToCity(snap), `Loaded "${snap.name}" onto the map. The saved comparison is still there.`);
    return;
  }
  if (btn.dataset.act === "export") {
    const summary = scenarioReport(snap).siteSummary;
    download(`${side}-site-summary.json`, new Blob([JSON.stringify(summary, null, 2)], { type: "application/json" }));
    setStatus(`Exported ${side}-site-summary.json from "${snap.name}". In the Infrastructure Estimator, use "Import from City Planner".`);
  }
});
$("#export-compare").addEventListener("click", () => {
  if (!scenarios.baseline || !scenarios.alternative) return;
  const report = compareScenarios(scenarios.baseline, scenarios.alternative);
  download("scenario-comparison.json", new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  setStatus("Exported scenario-comparison.json. Each siteSummary in that file is a site summary the Infrastructure Estimator can import.");
});
$("#clear-scenarios").addEventListener("click", () => {
  scenarios = { baseline: null, alternative: null };
  persistScenarios();
  renderCompare();
  setStatus("Cleared the saved baseline and alternative. The map is unchanged.");
});

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("#export-json").addEventListener("click", () => {
  download("city-map.json", new Blob([serializeCity(city)], { type: "application/json" }));
  setStatus("Saved city-map.json.");
});
$("#export-csv").addEventListener("click", () => {
  download("city-stats.csv", new Blob([statsToCsv(city)], { type: "text/csv" }));
  setStatus("Exported city-stats.csv.");
});
$("#export-summary").addEventListener("click", () => {
  download("site-summary.json", new Blob([JSON.stringify(citySummary(city), null, 2)], { type: "application/json" }));
  setStatus('Exported site-summary.json. In the Infrastructure Estimator, use "Import from City Planner".');
});
$("#import-building").addEventListener("click", () => $("#building-file").click());
$("#building-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    if (file.size > 200_000) throw new Error("That file is too large to be a building type.");
    const bt = parseBuildingType(await file.text());
    pushUndo();
    applyBuildingType(city, bt);
    persistToLibrary(bt);
    syncInputs();
    buildPalette();
    changed();
    const entry = (city.catalog || []).find((c) => c.label === bt.name);
    setCode(entry ? entry.code : "B");
    setStatus(`Imported "${bt.name}" (${formatNumber(bt.footprintSqFt)} sq ft footprint, ${bt.floors} floor${bt.floors === 1 ? "" : "s"}, ${bt.unitsPerBuilding} DU). It is in the Buildings palette. Undo reverses the import.`);
  } catch (err) {
    setStatus(`Could not import: ${err.message}`);
  }
});
$("#import-json").addEventListener("click", () => $("#import-file").click());
$("#import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    if (file.size > 2_000_000) throw new Error("That file is too large to be a map.");
    loadCity(parseCity(await file.text()), `Loaded ${file.name}.`);
  } catch (err) {
    setStatus(`Could not load: ${err.message}`);
  }
});

$("#export-png").addEventListener("click", () => {
  const scale = 2;
  const size = Math.max(16, Math.min(40, Math.floor(1400 / city.cols)));
  const mapW = size * city.cols;
  const mapH = size * city.rows;
  const footer = 118;
  const off = document.createElement("canvas");
  off.width = mapW * scale;
  off.height = (mapH + footer) * scale;
  const c = off.getContext("2d");
  c.scale(scale, scale);
  renderMap(c, size, { interactive: false });
  const s = stats;
  c.fillStyle = "#1c1916";
  c.fillRect(0, mapH, mapW, footer);
  c.textBaseline = "middle";
  c.textAlign = "left";
  c.fillStyle = "#f6f1e8";
  c.font = '600 20px "Source Serif 4", Georgia, serif';
  const walk = s.walk.score === null ? "n/a" : Math.round(s.walk.score);
  c.fillText(`${formatNumber(s.population)} residents · ${formatNumber(s.jobs)} jobs · walkability ${walk} · roads ${s.roadShare.toFixed(1)}%`, 16, mapH + 24);
  // legend
  let lx = 16;
  c.font = '600 13px "Source Sans 3", system-ui, sans-serif';
  for (const m of s.mix) {
    if (!m.cells) continue;
    c.fillStyle = useColor(m.id);
    c.fillRect(lx, mapH + 48, 12, 12);
    c.fillStyle = "#f6f1e8";
    const text = `${m.label} ${m.percent.toFixed(0)}%`;
    c.fillText(text, lx + 18, mapH + 55);
    lx += 18 + c.measureText(text).width + 18;
    if (lx > mapW - 160) break;
  }
  c.fillStyle = "#c2b8a8";
  c.font = '500 13px "Source Sans 3", system-ui, sans-serif';
  c.fillText("EXAMPLE density, FAR and job assumptions, not real data. Schematic sketch for discussion only.", 16, mapH + 92);
  off.toBlob((blob) => {
    if (blob) {
      download("city-map.png", blob);
      setStatus("Exported city-map.png.");
    }
  }, "image/png");
});

// ---------- start ----------
new ResizeObserver(layout).observe(wrap);
buildPalette();
buildDensity();
syncInputs();
layout();
changed();
renderCompare();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
