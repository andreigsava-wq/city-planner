/**
 * Land-use block planner math for early urban-development studies.
 * Pure functions only: no DOM, no storage.
 * Scenario comparison freezes two plans and reports the change in land use,
 * population, jobs, and the street quantities the Infrastructure Estimator prices.
 * Every density, FAR, job and walking number is an EXAMPLE assumption the user edits.
 * None of it is real planning data, a standard, or a forecast.
 */

export const SQFT_PER_ACRE = 43560;
export const FEET_PER_MILE = 5280;
export const MIN_SIZE = 4;
export const MAX_SIZE = 60;
export const DEFAULT_COLS = 24;
export const DEFAULT_ROWS = 16;

/**
 * Land uses. `code` is the single character stored in saved files.
 * kind: residential (homes only), mixed (homes + jobs, also a shopping destination), jobs, park, road, none.
 */
export const USES = [
  { id: "none", code: ".", label: "Undeveloped", short: "", color: "#efe9dc", kind: "none" },
  { id: "res_low", code: "L", label: "Residential, low", short: "RL", color: "#f1d9a0", kind: "residential" },
  { id: "res_med", code: "M", label: "Residential, medium", short: "RM", color: "#e3a857", kind: "residential" },
  { id: "res_high", code: "H", label: "Residential, high", short: "RH", color: "#c26a2b", kind: "residential" },
  { id: "mixed", code: "X", label: "Mixed use", short: "MU", color: "#a2557f", kind: "mixed" },
  { id: "commercial", code: "C", label: "Commercial", short: "C", color: "#c95a5a", kind: "jobs" },
  { id: "industrial", code: "I", label: "Industrial", short: "I", color: "#8a8f98", kind: "jobs" },
  { id: "park", code: "P", label: "Park / open space", short: "P", color: "#7fae6b", kind: "park" },
  { id: "civic", code: "V", label: "Civic / institutional", short: "V", color: "#6f8fc4", kind: "jobs" },
  { id: "house", code: "S", label: "Single-family house", short: "SF", color: "#e8c47a", kind: "residential", building: true, roof: "pitch" },
  { id: "duplex", code: "D", label: "Duplex / townhome", short: "TH", color: "#d4924a", kind: "residential", building: true, roof: "pitch" },
  { id: "apartment", code: "A", label: "Apartment building", short: "APT", color: "#b5523a", kind: "residential", building: true, roof: "flat" },
  { id: "mixbuild", code: "U", label: "Mixed-use building", short: "MXB", color: "#8a4a6e", kind: "mixed", building: true, roof: "flat" },
  { id: "building", code: "B", label: "Building type", short: "BT", color: "#4f8a72", kind: "residential", building: true, roof: "flat" },
  { id: "road", code: "R", label: "Street right-of-way", short: "", color: "#4a4640", kind: "road" },
];
export const USE_BY_ID = Object.fromEntries(USES.map((u) => [u.id, u]));
export const USE_BY_CODE = Object.fromEntries(USES.map((u) => [u.code, u]));
export const BUILDING_LIBRARY_KEY = "thaeta.urban-dev.building-types";
export const IMPORT_CODES = "23456789".split("");
const IMPORT_COLORS = ["#3d7a6a", "#5a7d4e", "#6b5c8a", "#7a5a3a", "#2f6f7a", "#7a3f55", "#4a6b8a", "#6a7a38"];

export function isBuildingUse(u) {
  if (!u) return false;
  return !!(u.building || (u.id && (u.footprintSqFt || (u.id === "building"))));
}

/** Land uses plus any buildings imported into this city. */
export function usesFor(city) {
  return USES.concat(Array.isArray(city && city.catalog) ? city.catalog : []);
}
export function useByCode(city, code) {
  if (USE_BY_CODE[code]) return USE_BY_CODE[code];
  const cat = city && Array.isArray(city.catalog) ? city.catalog : [];
  return cat.find((u) => u.code === code) || null;
}
export function useById(city, id) {
  if (USE_BY_ID[id]) return USE_BY_ID[id];
  const cat = city && Array.isArray(city.catalog) ? city.catalog : [];
  return cat.find((u) => u.id === id) || null;
}
export const NONE = ".";
export const HOME_KINDS = new Set(["residential", "mixed"]);
export const SHOP_CODES = ["C", "X"]; // commercial and mixed use count as places to shop

/**
 * Editable fields per zone, with limits. Residential intensity is set in dwelling units per acre (DU/ac);
 * non-residential intensity is set as floor-area ratio (FAR) and floor area per job.
 */
export const ZONE_FIELDS = {
  res_low: { unitsPerAcre: [0, 500], personsPerUnit: [0, 20], far: [0, 30] },
  res_med: { unitsPerAcre: [0, 500], personsPerUnit: [0, 20], far: [0, 30] },
  res_high: { unitsPerAcre: [0, 500], personsPerUnit: [0, 20], far: [0, 30] },
  mixed: { unitsPerAcre: [0, 500], personsPerUnit: [0, 20], far: [0, 30], nonResSharePct: [0, 100], sqftPerJob: [1, 100000] },
  commercial: { far: [0, 30], sqftPerJob: [1, 100000] },
  industrial: { far: [0, 30], sqftPerJob: [1, 100000] },
  civic: { far: [0, 30], sqftPerJob: [1, 100000] },
  // Placeable buildings (EXAMPLE footprints and floors). "building" is the generic / first imported type.
  house: { footprintSqFt: [1, 1000000], floors: [1, 200], unitsPerBuilding: [0, 5000], coveragePct: [0, 100], personsPerUnit: [0, 20], costPerBuilding: [0, 1e10] },
  duplex: { footprintSqFt: [1, 1000000], floors: [1, 200], unitsPerBuilding: [0, 5000], coveragePct: [0, 100], personsPerUnit: [0, 20], costPerBuilding: [0, 1e10] },
  apartment: { footprintSqFt: [1, 1000000], floors: [1, 200], unitsPerBuilding: [0, 5000], coveragePct: [0, 100], personsPerUnit: [0, 20], costPerBuilding: [0, 1e10] },
  mixbuild: { footprintSqFt: [1, 1000000], floors: [1, 200], unitsPerBuilding: [0, 5000], coveragePct: [0, 100], personsPerUnit: [0, 20], costPerBuilding: [0, 1e10], nonResSharePct: [0, 100], sqftPerJob: [1, 100000] },
  building: { footprintSqFt: [1, 1000000], floors: [1, 200], unitsPerBuilding: [0, 5000], coveragePct: [0, 100], personsPerUnit: [0, 20], costPerBuilding: [0, 1e10] },
};

/** EXAMPLE assumptions. Placeholders to edit, not data. */
export function defaultAssumptions() {
  return {
    cellFeet: 200, // one parcel square is this many feet on a side
    rowWidthFt: 60, // a street square counts as one parcel-length of street this wide
    zones: {
      res_low: { unitsPerAcre: 5, personsPerUnit: 2.7, far: 0.3 },
      res_med: { unitsPerAcre: 18, personsPerUnit: 2.4, far: 0.8 },
      res_high: { unitsPerAcre: 60, personsPerUnit: 1.9, far: 2 },
      mixed: { unitsPerAcre: 40, personsPerUnit: 1.8, far: 2.5, nonResSharePct: 25, sqftPerJob: 350 },
      commercial: { far: 0.5, sqftPerJob: 400 },
      industrial: { far: 0.4, sqftPerJob: 1000 },
      civic: { far: 0.5, sqftPerJob: 600 },
      // EXAMPLE building types you can place on parcels. Figures are starting points to edit, not market data.
      house: { name: "Single-family house", footprintSqFt: 1600, floors: 2, unitsPerBuilding: 1, coveragePct: 25, personsPerUnit: 2.7, costPerBuilding: 400000 },
      duplex: { name: "Duplex / townhome", footprintSqFt: 1400, floors: 2, unitsPerBuilding: 2, coveragePct: 35, personsPerUnit: 2.4, costPerBuilding: 550000 },
      apartment: { name: "Apartment building", footprintSqFt: 8000, floors: 6, unitsPerBuilding: 24, coveragePct: 50, personsPerUnit: 1.9, costPerBuilding: 4800000 },
      mixbuild: { name: "Mixed-use building", footprintSqFt: 6000, floors: 5, unitsPerBuilding: 16, coveragePct: 55, personsPerUnit: 1.8, costPerBuilding: 4200000, nonResSharePct: 20, sqftPerJob: 350 },
      building: { name: "Example fourplex", footprintSqFt: 3000, floors: 2, unitsPerBuilding: 4, coveragePct: 35, personsPerUnit: 2.2, costPerBuilding: 1200000 },
    },
    walk: {
      fullScoreFeet: 400, // at or inside this distance a destination scores 100
      zeroScoreFeet: 2640, // at or beyond this distance it scores 0 (1/2 mile)
    },
  };
}

/** Weights for the walkability heuristic. Not Walk Score. */
export const WALK_WEIGHTS = { shops: 0.6, park: 0.4 };

export function emptyCity(cols = DEFAULT_COLS, rows = DEFAULT_ROWS) {
  const c = clampInt(cols, MIN_SIZE, MAX_SIZE, DEFAULT_COLS);
  const r = clampInt(rows, MIN_SIZE, MAX_SIZE, DEFAULT_ROWS);
  return { version: 3, cols: c, rows: r, cells: new Array(c * r).fill(NONE), assumptions: defaultAssumptions(), catalog: [] };
}

function clampInt(v, lo, hi, fallback) {
  const n = Math.round(Number(v));
  if (v === null || v === "" || !Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}
function clampNum(v, lo, hi, fallback) {
  const n = Number(v);
  if (v === null || v === "" || typeof v === "boolean" || !Number.isFinite(n)) return fallback;
  return Math.min(hi, Math.max(lo, n));
}

export const idx = (city, x, y) => y * city.cols + x;
export const inBounds = (city, x, y) => x >= 0 && y >= 0 && x < city.cols && y < city.rows;
export function getCell(city, x, y) {
  return inBounds(city, x, y) ? city.cells[idx(city, x, y)] : null;
}
export function setCell(city, x, y, code) {
  if (!inBounds(city, x, y) || !useByCode(city, code)) return false;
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


export function cellAcres(assumptions) {
  return (assumptions.cellFeet * assumptions.cellFeet) / SQFT_PER_ACRE;
}

export function countUses(city) {
  const list = usesFor(city);
  const counts = Object.fromEntries(list.map((u) => [u.id, 0]));
  for (const code of city.cells) {
    const u = useByCode(city, code);
    if (u) counts[u.id] += 1;
  }
  return counts;
}

/**
 * Dwelling units, residents, building floor area (GFA) and jobs for a given land area of one zone.
 * Residential: units = acres x DU/ac; residents = units x persons/unit; GFA = acres x 43,560 x FAR.
 * Non-residential: GFA = acres x 43,560 x FAR; jobs = GFA / floor area per job.
 * Mixed use: homes from DU/ac, plus jobs from the non-residential share of its GFA.
 */
export function zoneYield(useId, acres, assumptions) {
  const z = assumptions.zones[useId];
  const out = { units: 0, population: 0, jobs: 0, gfa: 0, nonResGfa: 0 };
  if (!z || !(acres > 0)) return out;
  if (z.footprintSqFt) {
    // buildings per acre = (43,560 x lot coverage) / footprint; then units, people, floor area and cost per building
    const buildings = (acres * SQFT_PER_ACRE * ((z.coveragePct || 0) / 100)) / z.footprintSqFt;
    out.buildings = buildings;
    out.units = buildings * (z.unitsPerBuilding || 0);
    out.population = out.units * (z.personsPerUnit || 0);
    out.gfa = buildings * z.footprintSqFt * (z.floors || 1);
    out.cost = buildings * (z.costPerBuilding || 0);
    if (z.sqftPerJob) {
      const share = z.nonResSharePct === undefined ? 0 : z.nonResSharePct / 100;
      out.nonResGfa = out.gfa * share;
      out.jobs = z.sqftPerJob ? out.nonResGfa / z.sqftPerJob : 0;
    }
    return out;
  }
  out.gfa = acres * SQFT_PER_ACRE * (z.far || 0);
  if (z.unitsPerAcre !== undefined) {
    out.units = acres * z.unitsPerAcre;
    out.population = out.units * z.personsPerUnit;
  }
  if (z.sqftPerJob) {
    const share = z.nonResSharePct === undefined ? 1 : z.nonResSharePct / 100;
    out.nonResGfa = out.gfa * share;
    out.jobs = out.nonResGfa / z.sqftPerJob;
  }
  return out;
}

/** Number of street squares touching each street square (4-neighbour). */
export function roadNeighbours(city, x, y) {
  let n = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (getCell(city, x + dx, y + dy) === "R") n += 1;
  return n;
}

/**
 * Street network from the painted squares. A street square is one parcel-length of street; where streets
 * cross, a square carries both directions (4-way = 2 lengths, T = 1.5). Right-of-way area = length x ROW width,
 * less the doubled-up crossing area, capped at the square's own area. Intersections are street squares with 3 or more street neighbours.
 */
export function streetNetwork(city) {
  const a = city.assumptions;
  const cellArea = a.cellFeet * a.cellFeet;
  let lengthFt = 0;
  let rowSqFt = 0;
  let intersections = 0;
  let squares = 0;
  for (let y = 0; y < city.rows; y += 1) {
    for (let x = 0; x < city.cols; x += 1) {
      if (getCell(city, x, y) !== "R") continue;
      squares += 1;
      const n = roadNeighbours(city, x, y);
      if (n >= 3) intersections += 1;
      const len = a.cellFeet * Math.max(1, n / 2);
      lengthFt += len;
      // where streets cross, the crossing square of pavement would be counted twice: take it off once
      const w = Math.min(a.rowWidthFt, a.cellFeet);
      const overlap = n >= 3 ? ((n - 2) * w * w) / 2 : 0;
      rowSqFt += Math.min(cellArea, Math.max(0, len * w - overlap));
    }
  }
  return { squares, lengthFt, miles: lengthFt / FEET_PER_MILE, rowAcres: rowSqFt / SQFT_PER_ACRE, intersections };
}

/** Distance in feet from every cell to the nearest cell whose code is in `codes` (grid steps). Infinity if none. */
export function distanceField(city, codes, cellFeet) {
  const want = new Set(Array.isArray(codes) ? codes : [codes]);
  const dist = new Array(city.cells.length).fill(Infinity);
  const queue = [];
  for (let i = 0; i < city.cells.length; i += 1) {
    if (want.has(city.cells[i])) {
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

/** Per-cell walkability for home cells (null elsewhere), plus a resident-weighted map score. A heuristic. */
export function walkability(city) {
  const a = city.assumptions;
  const full = a.walk.fullScoreFeet;
  const zero = Math.max(a.walk.zeroScoreFeet, full + 1);
  const toShops = distanceField(city, SHOP_CODES, a.cellFeet);
  const toParks = distanceField(city, ["P"], a.cellFeet);
  const acres = cellAcres(a);
  const cells = new Array(city.cells.length).fill(null);
  let weighted = 0;
  let pop = 0;
  let nearShops = 0;
  let nearParks = 0;
  for (let i = 0; i < city.cells.length; i += 1) {
    const use = USE_BY_CODE[city.cells[i]];
    if (!HOME_KINDS.has(use.kind)) continue;
    const sc = distanceScore(toShops[i], full, zero);
    const pk = distanceScore(toParks[i], full, zero);
    const score = WALK_WEIGHTS.shops * sc + WALK_WEIGHTS.park * pk;
    cells[i] = { score, shopFeet: toShops[i], parkFeet: toParks[i] };
    const p = zoneYield(use.id, acres, a).population;
    weighted += score * p;
    pop += p;
    if (toShops[i] <= zero) nearShops += p;
    if (toParks[i] <= zero) nearParks += p;
  }
  return {
    cells,
    score: pop > 0 ? weighted / pop : null,
    pctNearShops: pop > 0 ? (100 * nearShops) / pop : null,
    pctNearParks: pop > 0 ? (100 * nearParks) / pop : null,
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

const ratio = (num, den) => (den > 0 ? num / den : null);

/**
 * All map statistics. Land area counts every non-street square in full plus the street right-of-way
 * (not the whole street square), so totals are in real acres even though the drawing is schematic.
 */
export function cityStats(city) {
  const a = city.assumptions;
  const counts = countUses(city);
  const acres = cellAcres(a);
  const streets = streetNetwork(city);
  const list = usesFor(city);
  const areaOf = (id) => (id === "road" ? streets.rowAcres : (counts[id] || 0) * acres);
  const grossAcres = list.reduce((n, u) => n + areaOf(u.id), 0);
  let units = 0;
  let population = 0;
  let jobs = 0;
  let gfa = 0;
  let buildingCount = 0;
  let buildingCost = 0;
  for (const u of list) {
    const y = zoneYield(u.id, areaOf(u.id), a);
    buildingCount += y.buildings || 0;
    buildingCost += y.cost || 0;
    units += y.units;
    population += y.population;
    jobs += y.jobs;
    gfa += y.gfa;
  }
  const homeAcres = list.filter((u) => HOME_KINDS.has(u.kind)).reduce((n, u) => n + areaOf(u.id), 0);
  const parkAcres = areaOf("park");
  const netDevAcres = grossAcres - streets.rowAcres - parkAcres - areaOf("none");
  const mix = list.map((u) => ({
    id: u.id,
    label: (a.zones[u.id] && a.zones[u.id].name) || u.label,
    cells: counts[u.id] || 0,
    acres: areaOf(u.id),
    percent: grossAcres > 0 ? (100 * areaOf(u.id)) / grossAcres : 0,
  }));
  return {
    totalCells: city.cells.length,
    grossAcres,
    homeAcres,
    parkAcres,
    netDevAcres,
    mix,
    counts,
    housingUnits: units,
    buildingCount,
    buildingCost,
    population,
    jobs,
    gfa,
    grossDensityDUA: ratio(units, grossAcres), // dwelling units per gross acre
    netResDensityDUA: ratio(units, homeAcres), // dwelling units per residential + mixed-use acre
    residentsPerGrossAcre: ratio(population, grossAcres),
    jobsPerAcreDeveloped: ratio(jobs, netDevAcres),
    netFar: ratio(gfa, netDevAcres * SQFT_PER_ACRE), // floor area over developed land
    jobsPerUnit: ratio(jobs, units), // jobs-housing ratio
    parkSqFtPerResident: ratio(parkAcres * SQFT_PER_ACRE, population),
    parkAcresPer1000: ratio(parkAcres * 1000, population),
    roadShare: grossAcres > 0 ? (100 * streets.rowAcres) / grossAcres : 0,
    streets,
    walk: walkability(city),
  };
}

/** Deterministic example city (24 x 16), drawn as text so it is easy to read and tweak. */
const SAMPLE_ROWS = [
  "SSSSLLLRMMMMMMMRHHHHCCCC",
  "SSSSLLLRMMMMMMMRHHHHCCCC",
  "SSSSLLLRMMMMMMMRHHXXCCCC",
  "DDDDLLLRMMPPPMMRAAXXCCCC",
  "DDDDLLLRMMPPPMMRAAAACCCC",
  "RRRRRRRRRRRRRRRRRRRRRRRR",
  "LLLLLLLRXXCCCXXRMMMMMMMM",
  "LLLLLLLRXVVCCXXRMMMMMMMM",
  "LLLLLLLRXVVCCXXRMMPPPPMM",
  "LLLLLLLRXXCCCXXRMMPPPPMM",
  "RRRRRRRRRRRRRRRRRRRRRRRR",
  "MMMMMMMRLLLLLLLRIIIIIIII",
  "UUUUMMMRLLLLLLLRIIIIIIII",
  "MMMMMMMRBBBBPPPRIIIIIIII",
  "MMMMMMMRBBBBPPPRIIIIIIII",
  "MMMMMMMRBBBBPPPRIIIIIIII",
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
  return JSON.stringify({ version: 3, cols: city.cols, rows: city.rows, cells: rows, assumptions: city.assumptions, catalog: city.catalog || [] }, null, 2);
}

/** Validate and normalise untrusted JSON. Throws on garbage. Accepts version 1 files (old density keys). */
export function parseCity(input) {
  const raw = typeof input === "string" ? JSON.parse(input) : input;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.cells)) throw new Error("This file is not a City Planner map.");
  const cols = clampInt(raw.cols, MIN_SIZE, MAX_SIZE, NaN);
  const rows = clampInt(raw.rows, MIN_SIZE, MAX_SIZE, NaN);
  if (!Number.isFinite(cols) || !Number.isFinite(rows)) throw new Error("Map size is missing or out of range (4 to 60).");
  const city = emptyCity(cols, rows);
  if (Array.isArray(raw.catalog)) {
    for (const item of raw.catalog) {
      if (!item || typeof item !== "object") continue;
      const code = typeof item.code === "string" && item.code.length === 1 ? item.code : "";
      if (!code || USE_BY_CODE[code] || city.catalog.some((c) => c.code === code)) continue;
      const id = typeof item.id === "string" && item.id.startsWith("imp_") ? item.id.slice(0, 12) : `imp_${code}`;
      city.catalog.push({
        id,
        code,
        label: typeof item.label === "string" && item.label.trim() ? item.label.trim().slice(0, 60) : "Imported building",
        color: typeof item.color === "string" && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : IMPORT_COLORS[city.catalog.length % IMPORT_COLORS.length],
        kind: item.kind === "mixed" ? "mixed" : "residential",
        building: true,
        roof: item.roof === "flat" ? "flat" : "pitch",
        source: item.source === "home-design-planner" ? "home-design-planner" : "city-planner",
      });
    }
  }
  for (let y = 0; y < rows; y += 1) {
    const line = typeof raw.cells[y] === "string" ? raw.cells[y] : "";
    for (let x = 0; x < cols; x += 1) {
      const ch = line[x];
      city.cells[y * cols + x] = useByCode(city, ch) ? ch : NONE;
    }
  }
  const a = defaultAssumptions();
  const ra = raw.assumptions && typeof raw.assumptions === "object" ? raw.assumptions : {};
  a.cellFeet = clampNum(ra.cellFeet, 20, 2000, a.cellFeet);
  a.rowWidthFt = clampNum(ra.rowWidthFt, 1, 1000, a.rowWidthFt);
  const rz = ra.zones && typeof ra.zones === "object" ? ra.zones : ra.density && typeof ra.density === "object" ? ra.density : {};
  for (const [id, fields] of Object.entries(ZONE_FIELDS)) {
    const src = rz[id] && typeof rz[id] === "object" ? rz[id] : {};
    for (const [key, [lo, hi]] of Object.entries(fields)) a.zones[id][key] = clampNum(src[key], lo, hi, a.zones[id][key]);
  }
  const rb = rz.building && typeof rz.building === "object" ? rz.building : {};
  a.zones.building.name = typeof rb.name === "string" && rb.name.trim() ? rb.name.trim().slice(0, 60) : a.zones.building.name;
  if (rb.source === "home-design-planner") a.zones.building.source = "home-design-planner";
  for (const entry of city.catalog) {
    const src = rz[entry.id] && typeof rz[entry.id] === "object" ? rz[entry.id] : {};
    const fields = ZONE_FIELDS.building;
    a.zones[entry.id] = {
      name: typeof src.name === "string" && src.name.trim() ? src.name.trim().slice(0, 60) : entry.label,
      footprintSqFt: clampNum(src.footprintSqFt, fields.footprintSqFt[0], fields.footprintSqFt[1], 1600),
      floors: Math.round(clampNum(src.floors, fields.floors[0], fields.floors[1], 2)),
      unitsPerBuilding: Math.round(clampNum(src.unitsPerBuilding, fields.unitsPerBuilding[0], fields.unitsPerBuilding[1], 1)),
      coveragePct: clampNum(src.coveragePct, fields.coveragePct[0], fields.coveragePct[1], 35),
      personsPerUnit: clampNum(src.personsPerUnit, fields.personsPerUnit[0], fields.personsPerUnit[1], 2.2),
      costPerBuilding: clampNum(src.costPerBuilding, fields.costPerBuilding[0], fields.costPerBuilding[1], 0),
      source: src.source === "home-design-planner" ? "home-design-planner" : entry.source,
    };
  }
  const rw = ra.walk && typeof ra.walk === "object" ? ra.walk : {};
  a.walk.fullScoreFeet = clampNum(rw.fullScoreFeet, 0, 20000, a.walk.fullScoreFeet);
  a.walk.zeroScoreFeet = clampNum(rw.zeroScoreFeet, 1, 40000, a.walk.zeroScoreFeet);
  if (a.walk.zeroScoreFeet <= a.walk.fullScoreFeet) a.walk.zeroScoreFeet = a.walk.fullScoreFeet + 1;
  city.assumptions = a;
  return city;
}

export const SITE_SUMMARY_SCHEMA = "urban-dev/site-summary";
export const BUILDING_TYPE_SCHEMA = "urban-dev/building-type";
export const SCHEMA_VERSION = 1;

/** Site summary for the Infrastructure Estimator (schema "urban-dev/site-summary", see SCHEMA.md). */
export function citySummary(city) {
  const s = cityStats(city);
  const r = (n, d = 2) => (n === null ? null : Math.round(n * 10 ** d) / 10 ** d);
  const buildingTypes = [];
  for (const u of usesFor(city)) {
    if (!u.building) continue;
    const cells = s.counts[u.id] || 0;
    if (cells <= 0) continue;
    const z = city.assumptions.zones[u.id] || {};
    const y = zoneYield(u.id, cells * cellAcres(city.assumptions), city.assumptions);
    buildingTypes.push({
      name: z.name || u.label,
      source: z.source || "city-planner",
      count: r(y.buildings || 0, 1),
      units: Math.round(y.units || 0),
      footprintSqFt: z.footprintSqFt,
      floors: z.floors,
      unitsPerBuilding: z.unitsPerBuilding,
      estimatedCost: Math.round(y.cost || 0),
    });
  }
  return {
    schema: SITE_SUMMARY_SCHEMA,
    version: SCHEMA_VERSION,
    source: "city-planner",
    note: "Estimates from EXAMPLE assumptions in City Planner. Not real data.",
    grossAcres: r(s.grossAcres),
    netDevelopedAcres: r(s.netDevAcres),
    parkAcres: r(s.parkAcres),
    streetLengthFt: Math.round(s.streets.lengthFt),
    streetRowWidthFt: city.assumptions.rowWidthFt,
    intersections: s.streets.intersections,
    dwellingUnits: Math.round(s.housingUnits),
    population: Math.round(s.population),
    jobs: Math.round(s.jobs),
    buildingFloorAreaSqFt: Math.round(s.gfa),
    // Extra field. Older readers, including the Infrastructure Estimator, ignore it.
    landUse: sharePercents(s.mix
      .filter((m) => m.acres > 0 || m.cells > 0)
      .map((m) => ({
        id: m.id,
        label: m.label,
        acres: r(m.acres),
        percent: m.percent,
        cells: m.cells,
      }))),
    buildingTypes,
  };
}

export const SCENARIO_COMPARISON_SCHEMA = "urban-dev/scenario-comparison";

function scenarioName(name, fallback = "Scenario") {
  const text = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  return text ? text.slice(0, 60) : fallback;
}

/**
 * Freeze a plan so later edits to the live map do not change it.
 * The result is plain data: a name plus the map parseCity already understands.
 */
export function captureScenario(city, name) {
  const frozen = parseCity(serializeCity(city));
  return {
    name: scenarioName(name),
    cols: frozen.cols,
    rows: frozen.rows,
    cells: frozen.cells.slice(),
    assumptions: frozen.assumptions,
    catalog: frozen.catalog.map((entry) => ({ ...entry })),
  };
}

function scenarioRows(scenario) {
  const { cols, rows, cells } = scenario;
  if (!Array.isArray(cells)) throw new Error("This is not a saved scenario.");
  const alreadyRows = cells.length === rows && typeof cells[0] === "string" && cells[0].length !== 1;
  if (alreadyRows) return cells;
  const out = [];
  for (let y = 0; y < rows; y += 1) {
    let line = "";
    for (let x = 0; x < cols; x += 1) {
      const ch = cells[y * cols + x];
      line += typeof ch === "string" && ch.length === 1 ? ch : NONE;
    }
    out.push(line);
  }
  return out;
}

/** Turn a saved scenario (or a scenario JSON object) back into a city map. */
export function scenarioToCity(scenario) {
  if (!scenario || typeof scenario !== "object") throw new Error("This is not a saved scenario.");
  return parseCity({
    version: 3,
    cols: scenario.cols,
    rows: scenario.rows,
    cells: scenarioRows(scenario),
    assumptions: scenario.assumptions,
    catalog: scenario.catalog,
  });
}

/** Read a scenario snapshot. Throws on garbage. A blank name becomes "Scenario". */
export function parseScenario(input) {
  const raw = typeof input === "string" ? JSON.parse(input) : input;
  if (!raw || typeof raw !== "object") throw new Error("This is not a saved scenario.");
  return captureScenario(scenarioToCity(raw), raw.name);
}

/**
 * One side of a comparison. Counts match citySummary(), which is the file the
 * Infrastructure Estimator imports (street length becomes road, water, sewer and storm).
 */
export function scenarioReport(scenario) {
  const city = scenarioToCity(scenario);
  const summary = citySummary(city);
  const stats = cityStats(city);
  const per = (num, den) => (den > 0 ? round(num / den, 2) : null);
  return {
    name: scenarioName(scenario && scenario.name),
    population: summary.population,
    jobs: summary.jobs,
    dwellingUnits: summary.dwellingUnits,
    grossAcres: summary.grossAcres,
    netDevelopedAcres: summary.netDevelopedAcres,
    parkAcres: summary.parkAcres,
    streetLengthFt: summary.streetLengthFt,
    streetRowWidthFt: summary.streetRowWidthFt,
    intersections: summary.intersections,
    buildingFloorAreaSqFt: summary.buildingFloorAreaSqFt,
    jobsPerDwellingUnit: per(summary.jobs, summary.dwellingUnits),
    grossDensityDUA: per(summary.dwellingUnits, summary.grossAcres),
    parkAcresPer1000: summary.population > 0 ? round((summary.parkAcres * 1000) / summary.population, 2) : null,
    walkScore: stats.walk.score === null ? null : Math.round(stats.walk.score),
    landUse: summary.landUse,
    siteSummary: summary,
  };
}

const REPORT_DELTAS = [
  "population", "jobs", "dwellingUnits", "grossAcres", "netDevelopedAcres", "parkAcres",
  "streetLengthFt", "intersections", "buildingFloorAreaSqFt", "jobsPerDwellingUnit",
  "grossDensityDUA", "parkAcresPer1000", "walkScore",
];

function subtract(baseline, alternative) {
  if (baseline === null || alternative === null) return null;
  return round(alternative - baseline, 2);
}

function landUseDelta(baseline, alternative) {
  const order = [];
  const seen = new Set();
  for (const row of baseline.landUse.concat(alternative.landUse)) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    order.push(row.id);
  }
  return order.map((id) => {
    const left = baseline.landUse.find((row) => row.id === id);
    const right = alternative.landUse.find((row) => row.id === id);
    const baselineAcres = left ? left.acres : 0;
    const alternativeAcres = right ? right.acres : 0;
    return {
      id,
      label: (right || left).label,
      baselineAcres,
      alternativeAcres,
      deltaAcres: round(alternativeAcres - baselineAcres, 2),
      baselinePercent: left ? left.percent : 0,
      alternativePercent: right ? right.percent : 0,
    };
  });
}

/**
 * Compare two saved plans. Change is alternative minus baseline.
 * A null change means one side has no ratio (no homes, so no jobs per home or walk score).
 * Each side's siteSummary is a complete urban-dev/site-summary.
 */
export function compareScenarios(baseline, alternative) {
  if (!baseline || !alternative) throw new Error("Compare needs a baseline and an alternative.");
  const base = scenarioReport(baseline);
  const alt = scenarioReport(alternative);
  const delta = {};
  for (const key of REPORT_DELTAS) delta[key] = subtract(base[key], alt[key]);
  const pack = (key) => ({ baseline: base[key], alternative: alt[key], delta: delta[key] });
  return {
    schema: SCENARIO_COMPARISON_SCHEMA,
    version: SCHEMA_VERSION,
    source: "city-planner",
    note: "Two plans compared from EXAMPLE assumptions in City Planner. Not a forecast. streetLengthFt is the length the Infrastructure Estimator uses for road, water, sewer and storm. Each siteSummary is an urban-dev/site-summary that app can import.",
    baseline: base,
    alternative: alt,
    delta,
    landUse: landUseDelta(base, alt),
    infrastructure: {
      streetLengthFt: pack("streetLengthFt"),
      intersections: pack("intersections"),
      dwellingUnits: pack("dwellingUnits"),
      grossAcres: pack("grossAcres"),
    },
  };
}

/** Read a building type from the Home Design Planner (schema "urban-dev/building-type"). Throws if invalid. */
export function parseBuildingType(input) {
  const raw = typeof input === "string" ? JSON.parse(input) : input;
  if (!raw || raw.schema !== BUILDING_TYPE_SCHEMA) throw new Error("This is not a Home Design Planner building type (urban-dev/building-type).");
  if (!Number.isInteger(raw.version) || raw.version < 1) throw new Error("The building type has no valid version.");
  if (raw.version > SCHEMA_VERSION) throw new Error(`This building type is version ${raw.version}; this app reads version ${SCHEMA_VERSION}. Update the app.`);
  const f = ZONE_FIELDS.building;
  const footprint = clampNum(raw.footprintSqFt, 0, f.footprintSqFt[1], 0);
  if (!(footprint > 0)) throw new Error("The building type has no footprint. Draw rooms in the Home Design Planner first.");
  return {
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.trim().slice(0, 60) : "Imported building",
    footprintSqFt: footprint,
    floors: Math.round(clampNum(raw.floors, 1, 200, 1)),
    unitsPerBuilding: Math.round(clampNum(raw.units, 0, 5000, 0)),
    costPerBuilding: clampNum(raw.estimatedCost, 0, 1e10, 0),
  };
}

/** Put an imported building type into the "Building type" zone. Lot coverage and people per unit are kept. */
export function applyBuildingType(city, bt) {
  const z = city.assumptions.zones.building;
  Object.assign(z, bt, { source: "home-design-planner" });
  addCatalogEntry(city, bt);
  return city;
}

function roofFor(bt) {
  const floors = bt.floors || 1;
  const units = bt.unitsPerBuilding || bt.units || 1;
  return floors <= 3 && units <= 4 ? "pitch" : "flat";
}

/** Add or update an imported design in the city's building palette. Reuses a slot if the name matches. */
export function addCatalogEntry(city, bt) {
  if (!city.catalog) city.catalog = [];
  const name = bt.name || "Imported building";
  const existing = city.catalog.find((c) => c.label === name && c.source === "home-design-planner");
  const zone = {
    name,
    footprintSqFt: bt.footprintSqFt,
    floors: bt.floors,
    unitsPerBuilding: bt.unitsPerBuilding,
    coveragePct: 35,
    personsPerUnit: 2.2,
    costPerBuilding: bt.costPerBuilding || 0,
    source: "home-design-planner",
  };
  if (existing) {
    existing.roof = roofFor(bt);
    existing.label = name;
    const prev = city.assumptions.zones[existing.id] || {};
    city.assumptions.zones[existing.id] = { ...zone, coveragePct: prev.coveragePct ?? 35, personsPerUnit: prev.personsPerUnit ?? 2.2 };
    return existing;
  }
  const used = new Set(city.catalog.map((c) => c.code));
  const code = IMPORT_CODES.find((c) => !used.has(c));
  if (!code) throw new Error("The building palette is full (8 imported designs). Send one with the same name to replace it.");
  const id = `imp_${code}`;
  const entry = {
    id,
    code,
    label: name,
    color: IMPORT_COLORS[city.catalog.length % IMPORT_COLORS.length],
    kind: "residential",
    building: true,
    roof: roofFor(bt),
    source: "home-design-planner",
  };
  city.catalog.push(entry);
  city.assumptions.zones[id] = zone;
  return entry;
}


/** Stop spreadsheet apps from running a cell that starts with = + - or @. */
export function csvCell(v) {
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : ""; // numbers (even negative) are safe
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const blank = (v, d = 1) => (v === null || v === undefined ? "" : round(v, d));

export function statsToCsv(city) {
  const s = cityStats(city);
  const a = city.assumptions;
  const rows = [
    ["Section", "Item", "Value", "Unit"],
    ["Note", "All densities, FARs, job and walking figures are EXAMPLE assumptions, not real data", "", ""],
    ["Map", "Columns x rows", `${city.cols} x ${city.rows}`, "parcel squares"],
    ["Map", "Parcel size", a.cellFeet, "ft per side"],
    ["Map", "Street right-of-way width", a.rowWidthFt, "ft"],
    ["Map", "Gross land area", round(s.grossAcres, 2), "acres"],
    ["Map", "Net developed area", round(s.netDevAcres, 2), "acres (excl. streets, parks, undeveloped)"],
  ];
  for (const m of s.mix) rows.push(["Land use", m.label, round(m.percent, 1), `% of gross (${m.cells} squares, ${round(m.acres, 2)} acres)`]);
  rows.push(["Estimate", "Dwelling units", Math.round(s.housingUnits), "DU"]);
  rows.push(["Estimate", "Residents", Math.round(s.population), "people"]);
  rows.push(["Estimate", "Jobs", Math.round(s.jobs), "jobs"]);
  rows.push(["Estimate", "Building floor area", Math.round(s.gfa), "sq ft"]);
  if (s.counts.building > 0) {
    rows.push(["Estimate", `Buildings of type "${a.zones.building.name}"`, round(s.buildingCount, 1), "buildings"]);
    rows.push(["Estimate", `Building cost, "${a.zones.building.name}" (EXAMPLE)`, Math.round(s.buildingCost), "$"]);
  }
  rows.push(["Density", "Gross residential density", blank(s.grossDensityDUA), "DU per gross acre"]);
  rows.push(["Density", "Net residential density", blank(s.netResDensityDUA), "DU per residential + mixed-use acre"]);
  rows.push(["Density", "Net FAR", blank(s.netFar, 2), "floor area / developed land"]);
  rows.push(["Density", "Jobs per dwelling unit", blank(s.jobsPerUnit, 2), "ratio"]);
  rows.push(["Open space", "Park acres per 1,000 residents", blank(s.parkAcresPer1000, 2), "acres"]);
  rows.push(["Open space", "Park space per resident", blank(s.parkSqFtPerResident, 0), "sq ft"]);
  rows.push(["Streets", "Street right-of-way share", round(s.roadShare, 1), "% of gross"]);
  rows.push(["Streets", "Street length (approx.)", Math.round(s.streets.lengthFt), "ft"]);
  rows.push(["Streets", "Intersections", s.streets.intersections, "count"]);
  rows.push(["Walkability", "Score (simple heuristic, not Walk Score)", blank(s.walk.score, 0), "0-100"]);
  for (const [id, z] of Object.entries(a.zones)) {
    rows.push(["Assumption", `${USE_BY_ID[id].label}`, Object.entries(z).filter(([k]) => k !== "source").map(([k, v]) => `${k}=${v}`).join("; "), "EXAMPLE"]);
  }
  rows.push(["Assumption", "Walk score full / zero distance", `${a.walk.fullScoreFeet} / ${a.walk.zeroScoreFeet}`, "ft"]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\n") + "\n";
}

/** Percents to 0.1, adjusted on the largest share so a rounded mix still adds to 100. */
function sharePercents(rows) {
  const total = rows.reduce((n, row) => n + row.percent, 0);
  if (!(total > 0)) return rows.map((row) => ({ ...row, percent: 0 }));
  const tenths = rows.map((row) => Math.round((row.percent / total) * 1000));
  const drift = 1000 - tenths.reduce((n, value) => n + value, 0);
  let largest = 0;
  rows.forEach((row, i) => {
    if (row.percent > rows[largest].percent) largest = i;
  });
  tenths[largest] += drift;
  return rows.map((row, i) => ({ ...row, percent: tenths[i] / 10 }));
}

function round(n, d) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

export function formatNumber(n, digits = 0) {
  if (!Number.isFinite(n)) return "0";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
