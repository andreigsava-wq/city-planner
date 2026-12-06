import {
  USES, USE_BY_CODE, USE_BY_ID, MAX_SIZE, MIN_SIZE, NONE, cellAcres, cityStats, defaultAssumptions, emptyCity,
  fillRect, floodFill, formatNumber, getCell, paintLine, parseCity, resizeCity, sampleCity, serializeCity,
  statsToCsv, walkLabel,
} from "./city.js";

const STORAGE_KEY = "city-planner:v1";
const $ = (sel) => document.querySelector(sel);
const canvas = $("#map");
const ctx = canvas.getContext("2d");
const wrap = $("#canvas-wrap");
const statusEl = $("#status");

let city = loadSaved() || sampleCity();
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
  draw();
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
      const use = USE_BY_CODE[city.cells[y * city.cols + x]];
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
        const use = USE_BY_CODE[city.cells[y * city.cols + x]];
        if (!use.short) continue;
        c.fillStyle = use.kind === "residential" && use.id === "res_low" ? "rgba(26,23,20,0.55)" : "rgba(255,255,255,0.8)";
        if (use.id === "res_med" || use.id === "res_high" || use.id === "commercial" || use.id === "industrial" || use.id === "civic" || use.id === "park") c.fillStyle = "rgba(255,255,255,0.88)";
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
    c.fillStyle = hexToRgba(USE_BY_CODE[code].color, 0.7);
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
      setStatus(`Filled ${n} parcel${n === 1 ? "" : "s"} with ${USE_BY_CODE[code].label}.`);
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
  const p = cellAt(e);
  hoverCell = p;
  const use = USE_BY_CODE[getCell(city, p.x, p.y)];
  $("#cursor-readout").textContent = `Parcel ${p.x + 1}, ${p.y + 1} · ${use.label}`;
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
      setStatus(`Filled ${n} parcel${n === 1 ? "" : "s"} with ${USE_BY_CODE[code].label}.`);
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
  updateUndo();
  save();
  draw();
}

// ---------- palette / tools ----------
function buildPalette() {
  const el = $("#palette");
  el.innerHTML = "";
  USES.forEach((u, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch-btn";
    b.setAttribute("role", "radio");
    b.dataset.code = u.code;
    b.innerHTML = `<span class="swatch" style="background:${u.color}"></span><span>${u.label}</span><kbd>${i === 0 ? "0" : i}</kbd>`;
    b.addEventListener("click", () => setCode(u.code));
    el.appendChild(b);
  });
  setCode(code);
}
function setCode(next) {
  code = next;
  for (const b of document.querySelectorAll(".swatch-btn")) b.setAttribute("aria-checked", String(b.dataset.code === next));
  setStatus(`Painting with ${USE_BY_CODE[next].label}.`);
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
  draw();
});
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
  if (/^[0-8]$/.test(e.key)) setCode(USES[Number(e.key)].code);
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
  $("#walk-label").textContent = w.score === null ? "Walkability" : walkLabel(w.score);
  $("#walk-detail").textContent =
    w.score === null
      ? "Paint some homes plus a shop or park."
      : `${formatNumber(w.pctNearShops)}% of residents are within ${formatNumber(a.walk.zeroScoreFeet)} ft of a shop, ${formatNumber(w.pctNearParks)}% of a park.`;
  $("#walk-score").style.color = w.score === null ? "" : scoreColor(w.score);

  $("#mixbar").innerHTML = s.mix
    .filter((m) => m.cells)
    .map((m) => `<span title="${m.label}: ${m.percent.toFixed(1)}%" style="width:${m.percent}%;background:${USE_BY_ID[m.id].color}"></span>`)
    .join("");
  $("#mixbar").setAttribute("aria-label", "Land-use mix: " + s.mix.filter((m) => m.cells).map((m) => `${m.label} ${m.percent.toFixed(0)}%`).join(", "));
  $("#mixlist").innerHTML = s.mix
    .filter((m) => m.cells)
    .map((m) => `<li><span class="dot" style="background:${USE_BY_ID[m.id].color}"></span>${m.label}<span class="pct">${m.percent.toFixed(1)}%</span></li>`)
    .join("");

  const parkLine =
    s.parkSqFtPerResident === null
      ? "n/a"
      : `${formatNumber(s.parkSqFtPerResident)} sq ft (${formatNumber(s.parkAcresPer1000, 1)} ac / 1,000)`;
  const rows = [
    ["Housing units (est.)", formatNumber(s.housingUnits)],
    ["Jobs per resident", s.jobsPerResident === null ? "n/a" : formatNumber(s.jobsPerResident, 2)],
    ["Park space per resident", parkLine],
    ["Road share", pct(s.roadShare, 1)],
    ["Map size", `${formatNumber(s.totalAcres, 0)} acres (${city.cols} × ${city.rows})`],
  ];
  $("#stats").innerHTML = rows.map(([k, v]) => `<li><span class="k">${k}</span><span class="v">${v}</span></li>`).join("");
  $("#acre-hint").textContent = `One parcel is ${formatNumber(cellAcres(a), 2)} acres at ${formatNumber(a.cellFeet)} ft per side.`;
}

// ---------- assumptions form ----------
const DENSITY_FIELDS = {
  res_low: [["unitsPerAcre", "Units / acre", 1], ["personsPerUnit", "People / unit", 0.1]],
  res_med: [["unitsPerAcre", "Units / acre", 1], ["personsPerUnit", "People / unit", 0.1]],
  res_high: [["unitsPerAcre", "Units / acre", 1], ["personsPerUnit", "People / unit", 0.1]],
  commercial: [["jobsPerAcre", "Jobs / acre", 1]],
  industrial: [["jobsPerAcre", "Jobs / acre", 1]],
  civic: [["jobsPerAcre", "Jobs / acre", 1]],
};

function buildDensity() {
  const el = $("#density");
  el.innerHTML = "";
  for (const [id, fields] of Object.entries(DENSITY_FIELDS)) {
    const use = USE_BY_ID[id];
    const row = document.createElement("div");
    row.className = "density-row";
    row.innerHTML =
      `<div class="name"><span class="swatch" style="background:${use.color}"></span>${use.label}</div>` +
      fields
        .map(
          ([key, label, step]) =>
            `<div class="field"><label for="d-${id}-${key}">${label}</label><div class="field-control"><input id="d-${id}-${key}" data-use="${id}" data-key="${key}" type="number" inputmode="decimal" min="0" step="${step}"></div></div>`,
        )
        .join("");
    el.appendChild(row);
  }
  el.addEventListener("input", (e) => {
    const input = e.target.closest("input[data-use]");
    if (!input) return;
    const n = Number(input.value);
    const valid = input.value !== "" && Number.isFinite(n) && n >= 0;
    input.parentElement.parentElement.classList.toggle("invalid", !valid);
    if (!valid) return;
    city.assumptions.density[input.dataset.use][input.dataset.key] = n;
    changed();
  });
}
function syncInputs() {
  $("#cols").value = city.cols;
  $("#rows").value = city.rows;
  $("#cellFeet").value = city.assumptions.cellFeet;
  $("#walkFull").value = city.assumptions.walk.fullScoreFeet;
  $("#walkZero").value = city.assumptions.walk.zeroScoreFeet;
  for (const input of document.querySelectorAll("#density input")) {
    input.value = city.assumptions.density[input.dataset.use][input.dataset.key];
  }
  renderStats();
}
function bindSimple(id, apply) {
  $(id).addEventListener("input", (e) => {
    const n = Number(e.target.value);
    if (e.target.value === "" || !Number.isFinite(n)) return;
    apply(n);
  });
}
bindSimple("#cellFeet", (n) => {
  city.assumptions.cellFeet = Math.max(20, Math.min(2000, n));
  changed();
});
bindSimple("#walkFull", (n) => {
  city.assumptions.walk.fullScoreFeet = Math.max(0, n);
  if (city.assumptions.walk.zeroScoreFeet <= n) city.assumptions.walk.zeroScoreFeet = n + 1;
  changed();
});
bindSimple("#walkZero", (n) => {
  city.assumptions.walk.zeroScoreFeet = Math.max(city.assumptions.walk.fullScoreFeet + 1, n);
  changed();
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
  syncInputs();
  layout();
  changed();
  setStatus(message);
}
$("#sample").addEventListener("click", () => loadCity(sampleCity(), "Sample city loaded. Undo brings your last map back."));
$("#clear").addEventListener("click", () => {
  const fresh = emptyCity(city.cols, city.rows);
  fresh.assumptions = JSON.parse(JSON.stringify(city.assumptions));
  loadCity(fresh, "Map cleared. Your assumptions were kept. Undo brings the map back.");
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
    c.fillStyle = USE_BY_ID[m.id].color;
    c.fillRect(lx, mapH + 48, 12, 12);
    c.fillStyle = "#f6f1e8";
    const text = `${m.label} ${m.percent.toFixed(0)}%`;
    c.fillText(text, lx + 18, mapH + 55);
    lx += 18 + c.measureText(text).width + 18;
    if (lx > mapW - 160) break;
  }
  c.fillStyle = "#c2b8a8";
  c.font = '500 13px "Source Sans 3", system-ui, sans-serif';
  c.fillText("EXAMPLE density assumptions, not market data. Sketch for discussion only.", 16, mapH + 92);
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
if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
window.__city = () => city;
