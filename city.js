/**
 * Land-use block planner math.
 * Pure functions only: no DOM, no storage.
 * Every density and walking number is an EXAMPLE assumption the user edits. None is market data.
 */

export const SQFT_PER_ACRE = 43560;
export const MIN_SIZE = 4;
export const MAX_SIZE = 60;
export const DEFAULT_COLS = 24;
export const DEFAULT_ROWS = 16;

/** Land uses. `code` is the single character stored in saved files. */
export const USES = [
  { id: "none", code: ".", label: "Undeveloped", short: "", color: "#efe9dc", kind: "none" },
  { id: "res_low", code: "L", label: "Residential, low", short: "RL", color: "#f1d9a0", kind: "residential" },
  { id: "res_med", code: "M", label: "Residential, medium", short: "RM", color: "#e3a857", kind: "residential" },
  { id: "res_high", code: "H", label: "Residential, high", short: "RH", color: "#c26a2b", kind: "residential" },
  { id: "commercial", code: "C", label: "Commercial", short: "C", color: "#c95a5a", kind: "jobs" },
  { id: "industrial", code: "I", label: "Industrial", short: "I", color: "#8a8f98", kind: "jobs" },
  { id: "park", code: "P", label: "Park / open space", short: "P", color: "#7fae6b", kind: "park" },
  { id: "civic", code: "V", label: "Civic / institutional", short: "V", color: "#6f8fc4", kind: "jobs" },
  { id: "road", code: "R", label: "Road", short: "", color: "#4a4640", kind: "road" },
];
export const USE_BY_ID = Object.fromEntries(USES.map((u) => [u.id, u]));
export const USE_BY_CODE = Object.fromEntries(USES.map((u) => [u.code, u]));
export const NONE = ".";

/** EXAMPLE assumptions. Residential: dwelling units per acre and people per unit. Jobs: jobs per acre. */
export function defaultAssumptions() {
  return {
    cellFeet: 200, // one parcel is a square this many feet on a side
    density: {
      res_low: { unitsPerAcre: 5, personsPerUnit: 2.7 },
      res_med: { unitsPerAcre: 18, personsPerUnit: 2.3 },
      res_high: { unitsPerAcre: 60, personsPerUnit: 1.9 },
      commercial: { jobsPerAcre: 30 },
      industrial: { jobsPerAcre: 12 },
      civic: { jobsPerAcre: 20 },
    },
    walk: {
      fullScoreFeet: 400, // at or inside this distance a destination scores 100
      zeroScoreFeet: 2640, // at or beyond this distance it scores 0 (1/2 mile)
    },
  };
}

/** Weights for the walkability score. A simple heuristic, not Walk Score. */
export const WALK_WEIGHTS = { commercial: 0.6, park: 0.4 };

export function emptyCity(cols = DEFAULT_COLS, rows = DEFAULT_ROWS) {
  const c = clampInt(cols, MIN_SIZE, MAX_SIZE, DEFAULT_COLS);
  const r = clampInt(rows, MIN_SIZE, MAX_SIZE, DEFAULT_ROWS);
  return { version: 1, cols: c, rows: r, cells: new Array(c * r).fill(NONE), assumptions: defaultAssumptions() };
}

function clampInt(v, lo, hi, fallback) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}
function clampNum(v, lo, hi, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

export const idx = (city, x, y) => y * city.cols + x;
export const inBounds = (city, x, y) => x >= 0 && y >= 0 && x < city.cols && y < city.rows;
export function getCell(city, x, y) {
  return inBounds(city, x, y) ? city.cells[idx(city, x, y)] : null;
}
export function setCell(city, x, y, code) {
  if (!inBounds(city, x, y) || !USE_BY_CODE[code]) return false;
  const i = idx(city, x, y);
  if (city.cells[i] === code) return false;
  city.cells[i] = code;
  return true;
}
export function fillRect(city, x0, y0, x1, y1, code) {
  let n = 0;
  for (let y = Math.max(0, Math.min(y0, y1)); y <= Math.min(city.rows - 1, Math.max(y0, y1)); y += 1) {
    for (let x = Math.max(0, Math.min(x0, x1)); x <= Math.min(city.cols - 1, Math.max(x0, x1)); x += 1) {
      if (setCell(city, x, y, code)) n += 1;
    }
  }
  return n;
}
/** Paint a square brush of `size` cells centred (as near as possible) on x,y. */
export function paintBrush(city, x, y, size, code) {
  const off = Math.floor((size - 1) / 2);
  return fillRect(city, x - off, y - off, x - off + size - 1, y - off + size - 1, code);
}
/** Paint a straight line of brush stamps between two cells (so fast drags leave no gaps). */
export function paintLine(city, x0, y0, x1, y1, size, code) {
  let n = 0;
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let s = 0; s <= steps; s += 1) {
    n += paintBrush(city, Math.round(x0 + ((x1 - x0) * s) / steps), Math.round(y0 + ((y1 - y0) * s) / steps), size, code);
  }
  return n;
}
/** Bucket fill: replace the connected region (4-neighbour) of the clicked cell's use. */
export function floodFill(city, x, y, code) {
  if (!inBounds(city, x, y) || !USE_BY_CODE[code]) return 0;
  const target = getCell(city, x, y);
  if (target === code) return 0;
  const stack = [[x, y]];
  let n = 0;
  while (stack.length) {
    const [cx, cy] = stack.pop();
    if (!inBounds(city, cx, cy) || city.cells[idx(city, cx, cy)] !== target) continue;
    city.cells[idx(city, cx, cy)] = code;
    n += 1;
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  return n;
}
export function resizeCity(city, cols, rows) {
  const c = clampInt(cols, MIN_SIZE, MAX_SIZE, city.cols);
  const r = clampInt(rows, MIN_SIZE, MAX_SIZE, city.rows);
  const cells = new Array(c * r).fill(NONE);
  for (let y = 0; y < Math.min(r, city.rows); y += 1) {
    for (let x = 0; x < Math.min(c, city.cols); x += 1) cells[y * c + x] = city.cells[idx(city, x, y)];
  }
  return { ...city, cols: c, rows: r, cells };
}
export function cloneCity(city) {
  return JSON.parse(JSON.stringify({ ...city, cells: city.cells }));
}

export function cellAcres(assumptions) {
  return (assumptions.cellFeet * assumptions.cellFeet) / SQFT_PER_ACRE;
}

export function countUses(city) {
  const counts = Object.fromEntries(USES.map((u) => [u.id, 0]));
  for (const code of city.cells) counts[USE_BY_CODE[code].id] += 1;
  return counts;
}

/** Population, jobs, housing units for one cell's use. */
export function cellYield(useId, assumptions) {
  const acres = cellAcres(assumptions);
  const d = assumptions.density[useId];
  if (!d) return { units: 0, population: 0, jobs: 0 };
  if (d.unitsPerAcre !== undefined) {
    const units = acres * d.unitsPerAcre;
    return { units, population: units * d.personsPerUnit, jobs: 0 };
  }
  return { units: 0, population: 0, jobs: acres * (d.jobsPerAcre || 0) };
}

/** Distance in feet from every cell to the nearest cell of `code` (Manhattan, cell centres). Infinity if none. */
export function distanceField(city, code, cellFeet) {
  const dist = new Array(city.cells.length).fill(Infinity);
  const queue = [];
  for (let i = 0; i < city.cells.length; i += 1) {
    if (city.cells[i] === code) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  for (let head = 0; head < queue.length; head += 1) {
    const i = queue[head];
    const x = i % city.cols;
    const y = (i - x) / city.cols;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!inBounds(city, nx, ny)) continue;
      const j = idx(city, nx, ny);
      if (dist[j] === Infinity) {
        dist[j] = dist[i] + cellFeet;
        queue.push(j);
      }
    }
  }
  return dist;
}

/** 100 inside fullFeet, 0 at or beyond zeroFeet, straight line between. */
export function distanceScore(feet, fullFeet, zeroFeet) {
  if (!Number.isFinite(feet)) return 0;
  if (feet <= fullFeet) return 100;
  if (feet >= zeroFeet) return 0;
  return (100 * (zeroFeet - feet)) / (zeroFeet - fullFeet);
}

/** Per-cell walkability for residential cells (null elsewhere), plus a population-weighted city score. */
export function walkability(city) {
  const a = city.assumptions;
  const full = a.walk.fullScoreFeet;
  const zero = Math.max(a.walk.zeroScoreFeet, full + 1);
  const toShops = distanceField(city, USE_BY_ID.commercial.code, a.cellFeet);
  const toParks = distanceField(city, USE_BY_ID.park.code, a.cellFeet);
  const cells = new Array(city.cells.length).fill(null);
  let weighted = 0;
  let pop = 0;
  let nearShops = 0;
  let nearParks = 0;
  let shopFeetSum = 0;
  let parkFeetSum = 0;
  let shopFeetPop = 0;
  let parkFeetPop = 0;
  for (let i = 0; i < city.cells.length; i += 1) {
    const use = USE_BY_CODE[city.cells[i]];
    if (use.kind !== "residential") continue;
    const sc = distanceScore(toShops[i], full, zero);
    const pk = distanceScore(toParks[i], full, zero);
    const score = WALK_WEIGHTS.commercial * sc + WALK_WEIGHTS.park * pk;
    cells[i] = { score, shopFeet: toShops[i], parkFeet: toParks[i] };
    const p = cellYield(use.id, a).population;
    weighted += score * p;
    pop += p;
    if (toShops[i] <= zero) nearShops += p;
    if (toParks[i] <= zero) nearParks += p;
    if (Number.isFinite(toShops[i])) {
      shopFeetSum += toShops[i] * p;
      shopFeetPop += p;
    }
    if (Number.isFinite(toParks[i])) {
      parkFeetSum += toParks[i] * p;
      parkFeetPop += p;
    }
  }
  return {
    cells,
    score: pop > 0 ? weighted / pop : null,
    pctNearShops: pop > 0 ? (100 * nearShops) / pop : null,
    pctNearParks: pop > 0 ? (100 * nearParks) / pop : null,
    avgShopFeet: shopFeetPop > 0 ? shopFeetSum / shopFeetPop : null,
    avgParkFeet: parkFeetPop > 0 ? parkFeetSum / parkFeetPop : null,
  };
}

export function walkLabel(score) {
  if (score === null || score === undefined) return "n/a";
  if (score >= 80) return "Very walkable";
  if (score >= 60) return "Walkable";
  if (score >= 40) return "Some errands on foot";
  if (score >= 20) return "Car-dependent";
  return "Car-only";
}

export function cityStats(city) {
  const a = city.assumptions;
  const counts = countUses(city);
  const total = city.cells.length;
  const acres = cellAcres(a);
  let units = 0;
  let population = 0;
  let jobs = 0;
  for (const u of USES) {
    const y = cellYield(u.id, a);
    units += y.units * counts[u.id];
    population += y.population * counts[u.id];
    jobs += y.jobs * counts[u.id];
  }
  const parkAcres = counts.park * acres;
  const mix = USES.map((u) => ({
    id: u.id,
    label: u.label,
    cells: counts[u.id],
    acres: counts[u.id] * acres,
    percent: total ? (100 * counts[u.id]) / total : 0,
  }));
  const developed = total - counts.none;
  const walk = walkability(city);
  return {
    totalCells: total,
    totalAcres: total * acres,
    developedCells: developed,
    mix,
    counts,
    housingUnits: units,
    population,
    jobs,
    jobsPerResident: population > 0 ? jobs / population : null,
    parkAcres,
    parkSqFtPerResident: population > 0 ? (parkAcres * SQFT_PER_ACRE) / population : null,
    parkAcresPer1000: population > 0 ? (parkAcres * 1000) / population : null,
    roadShare: total ? (100 * counts.road) / total : 0,
    walk,
  };
}

/** Deterministic example city (24 x 16), written out as a picture so it is easy to read and tweak. */
const SAMPLE_ROWS = [
  "LLLLLLLRMMMMMMMRHHHHCCCC",
  "LLLLLLLRMMMMMMMRHHHHCCCC",
  "LLLLLLLRMMMMMMMRHHHHCCCC",
  "LLLLLLLRMMPPPMMRHHHHCCCC",
  "LLLLLLLRMMPPPMMRHHHHCCCC",
  "RRRRRRRRRRRRRRRRRRRRRRRR",
  "LLLLLLLRCCCCCCCRMMMMMMMM",
  "LLLLLLLRCVVCCCCRMMMMMMMM",
  "LLLLLLLRCVVCCCCRMMPPPPMM",
  "LLLLLLLRCCCCCCCRMMPPPPMM",
  "RRRRRRRRRRRRRRRRRRRRRRRR",
  "MMMMMMMRLLLLLLLRIIIIIIII",
  "MMMMMMMRLLLLLLLRIIIIIIII",
  "MMMMMMMRLLLLPPPRIIIIIIII",
  "MMMMMMMRLLLLPPPRIIIIIIII",
  "MMMMMMMRLLLLPPPRIIIIIIII",
];

export function sampleCity() {
  const city = emptyCity(24, 16);
  SAMPLE_ROWS.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) setCell(city, x, y, row[x]);
  });
  return city;
}

export function serializeCity(city) {
  const rows = [];
  for (let y = 0; y < city.rows; y += 1) rows.push(city.cells.slice(y * city.cols, (y + 1) * city.cols).join(""));
  return JSON.stringify({ version: 1, cols: city.cols, rows: city.rows, cells: rows, assumptions: city.assumptions }, null, 2);
}

/** Validate and normalise untrusted JSON. Throws on garbage. */
export function parseCity(input) {
  const raw = typeof input === "string" ? JSON.parse(input) : input;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.cells)) throw new Error("This file is not a City Planner map.");
  const cols = clampInt(raw.cols, MIN_SIZE, MAX_SIZE, NaN);
  const rows = clampInt(raw.rows, MIN_SIZE, MAX_SIZE, NaN);
  if (!Number.isFinite(cols) || !Number.isFinite(rows)) throw new Error("Map size is missing or out of range (4 to 60).");
  const city = emptyCity(cols, rows);
  for (let y = 0; y < rows; y += 1) {
    const line = typeof raw.cells[y] === "string" ? raw.cells[y] : "";
    for (let x = 0; x < cols; x += 1) {
      const ch = line[x];
      city.cells[y * cols + x] = USE_BY_CODE[ch] ? ch : NONE;
    }
  }
  const a = defaultAssumptions();
  const ra = raw.assumptions && typeof raw.assumptions === "object" ? raw.assumptions : {};
  a.cellFeet = clampNum(ra.cellFeet, 20, 2000, a.cellFeet);
  for (const id of Object.keys(a.density)) {
    const rd = (ra.density && ra.density[id]) || {};
    for (const key of Object.keys(a.density[id])) {
      a.density[id][key] = clampNum(rd[key], 0, key === "personsPerUnit" ? 20 : 2000, a.density[id][key]);
    }
  }
  const rw = ra.walk || {};
  a.walk.fullScoreFeet = clampNum(rw.fullScoreFeet, 0, 20000, a.walk.fullScoreFeet);
  a.walk.zeroScoreFeet = clampNum(rw.zeroScoreFeet, 1, 40000, a.walk.zeroScoreFeet);
  if (a.walk.zeroScoreFeet <= a.walk.fullScoreFeet) a.walk.zeroScoreFeet = a.walk.fullScoreFeet + 1;
  city.assumptions = a;
  return city;
}

/** Stop spreadsheet apps from running a cell that starts with = + - or @. */
export function csvCell(v) {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function statsToCsv(city) {
  const s = cityStats(city);
  const a = city.assumptions;
  const rows = [
    ["Section", "Item", "Value", "Unit"],
    ["Note", "All densities and walking limits are EXAMPLE assumptions, not market data", "", ""],
    ["Map", "Columns x rows", `${city.cols} x ${city.rows}`, "parcels"],
    ["Map", "Parcel size", a.cellFeet, "ft per side"],
    ["Map", "Total area", round(s.totalAcres, 1), "acres"],
  ];
  for (const m of s.mix) rows.push(["Land use", m.label, round(m.percent, 1), `% (${m.cells} parcels, ${round(m.acres, 1)} acres)`]);
  rows.push(["Estimate", "Housing units", Math.round(s.housingUnits), "units"]);
  rows.push(["Estimate", "Population", Math.round(s.population), "people"]);
  rows.push(["Estimate", "Jobs", Math.round(s.jobs), "jobs"]);
  rows.push(["Estimate", "Park space per resident", s.parkSqFtPerResident === null ? "" : Math.round(s.parkSqFtPerResident), "sq ft"]);
  rows.push(["Estimate", "Road share", round(s.roadShare, 1), "% of parcels"]);
  rows.push(["Walkability", "Score (simple heuristic)", s.walk.score === null ? "" : Math.round(s.walk.score), "0-100"]);
  for (const u of USES) {
    const d = a.density[u.id];
    if (d) rows.push(["Assumption", `${u.label} density`, Object.entries(d).map(([k, v]) => `${k}=${v}`).join("; "), "EXAMPLE"]);
  }
  rows.push(["Assumption", "Walk score full / zero distance", `${a.walk.fullScoreFeet} / ${a.walk.zeroScoreFeet}`, "ft"]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

function round(n, d) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

export function formatNumber(n, digits = 0) {
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
