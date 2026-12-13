import assert from "node:assert/strict";
import {
  USES, emptyCity, setCell, getCell, fillRect, paintBrush, paintLine, floodFill, resizeCity,
  defaultAssumptions, cellAcres, zoneYield, countUses, distanceField, distanceScore, walkability,
  cityStats, sampleCity, serializeCity, parseCity, statsToCsv, csvCell, walkLabel, WALK_WEIGHTS,
  streetNetwork, citySummary, SQFT_PER_ACRE, parseBuildingType, applyBuildingType,
  captureScenario, scenarioReport, compareScenarios, parseScenario, scenarioToCity, SCENARIO_COMPARISON_SCHEMA,
} from "./city.js";

let passed = 0;
for (const key of ["equal", "ok", "deepEqual", "throws"]) {
  const fn = assert[key].bind(assert);
  assert[key] = (...args) => {
    fn(...args);
    passed += 1;
  };
}

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
// A parcel size that makes exactly 1 acre, so density numbers read straight through.
const ONE_ACRE_FEET = Math.sqrt(43560);
function acreCity(cols, rows) {
  const c = emptyCity(cols, rows);
  c.assumptions.cellFeet = ONE_ACRE_FEET;
  return c;
}

// unique codes
assert.equal(new Set(USES.map((u) => u.code)).size, USES.length);

// ---- grid editing ----
const g = emptyCity(10, 8);
assert.equal(g.cells.length, 80);
assert.equal(setCell(g, 2, 3, "L"), true);
assert.equal(setCell(g, 2, 3, "L"), false);
assert.equal(setCell(g, 99, 3, "L"), false);
assert.equal(setCell(g, 1, 1, "?"), false);
assert.equal(getCell(g, 2, 3), "L");
assert.equal(getCell(g, -1, 0), null);
assert.equal(fillRect(g, 5, 5, 3, 3, "P"), 9); // corners in any order
assert.equal(fillRect(g, 8, 6, 20, 20, "C"), 4); // clipped to the map
assert.equal(paintBrush(g, 0, 0, 3, "R"), 4); // brush hanging off the corner paints only what is on the map
assert.equal(paintBrush(g, 1, 6, 1, "I"), 1);
const l = emptyCity(10, 8);
assert.equal(paintLine(l, 0, 0, 9, 0, 1, "R"), 10); // no gaps on a fast drag
assert.equal(paintLine(l, 0, 5, 9, 5, 2, "R"), 20); // a 2-wide brush paints two rows

// flood fill
const f = emptyCity(6, 6);
fillRect(f, 2, 0, 2, 5, "R");
assert.equal(floodFill(f, 0, 0, "L"), 12);
assert.equal(getCell(f, 4, 4), ".");
assert.equal(floodFill(f, 0, 0, "L"), 0);
assert.equal(floodFill(f, 99, 0, "L"), 0);
assert.equal(floodFill(f, 3, 3, "P"), 18);

// resize keeps what fits
const r = emptyCity(6, 6);
setCell(r, 5, 5, "H");
setCell(r, 1, 1, "M");
const r2 = resizeCity(r, 4, 8);
assert.equal(r2.cols, 4);
assert.equal(r2.rows, 8);
assert.equal(getCell(r2, 1, 1), "M");
assert.equal(countUses(r2).res_high, 0);
assert.equal(resizeCity(r, 2, 2).cols, 4);

// ---- yields, hand-derived ----
close(cellAcres({ cellFeet: ONE_ACRE_FEET }), 1);
close(cellAcres(defaultAssumptions()), 40000 / 43560);
const A = defaultAssumptions();
// residential: 2 acres of low density at 5 DU/ac, 2.7 people/DU, FAR 0.3
let y = zoneYield("res_low", 2, A);
close(y.units, 10);
close(y.population, 27);
close(y.gfa, 2 * 43560 * 0.3);
assert.equal(y.jobs, 0);
// commercial: 1 acre, FAR 0.5, 400 sq ft per job -> 21,780 sq ft -> 54.45 jobs
y = zoneYield("commercial", 1, A);
close(y.gfa, 21780);
close(y.jobs, 21780 / 400);
assert.equal(y.units, 0);
// mixed use: 1 acre, 40 DU/ac, 1.8 ppl, FAR 2.5, 25% non-residential, 350 sq ft/job
y = zoneYield("mixed", 1, A);
close(y.units, 40);
close(y.population, 72);
close(y.gfa, 108900);
close(y.nonResGfa, 27225);
close(y.jobs, 27225 / 350);
// parks, streets, undeveloped add nothing; zero or negative acres add nothing
assert.deepEqual(zoneYield("park", 5, A), { units: 0, population: 0, jobs: 0, gfa: 0, nonResGfa: 0 });
assert.equal(zoneYield("res_low", -3, A).units, 0);
assert.equal(zoneYield("res_low", NaN, A).units, 0);

// ---- street network ----
// 6x5 map, one full-width street on row 2: 6 squares, ends at the map edges
const s1 = emptyCity(6, 5);
fillRect(s1, 0, 2, 5, 2, "R");
let sn = streetNetwork(s1);
assert.equal(sn.squares, 6);
assert.equal(sn.lengthFt, 6 * 200); // 1,200 ft of street across a 1,200 ft wide map
assert.equal(sn.intersections, 0);
close(sn.rowAcres, (1200 * 60) / 43560); // 60 ft right-of-way, not the full 200 ft square
// add a crossing street on column 3 -> one 4-way intersection
fillRect(s1, 3, 0, 3, 4, "R");
sn = streetNetwork(s1);
assert.equal(sn.squares, 10);
assert.equal(sn.intersections, 1);
assert.equal(sn.lengthFt, 1200 + 1000); // 1,200 ft east-west + 1,000 ft north-south
close(sn.rowAcres, (2200 * 60 - 60 * 60) / 43560); // crossing counted once
close(sn.miles, 2200 / 5280);
// a T junction: 1.5 lengths in the junction square, half a crossing overlap
const t = emptyCity(5, 5);
fillRect(t, 0, 0, 4, 0, "R");
fillRect(t, 2, 1, 2, 4, "R");
sn = streetNetwork(t);
assert.equal(sn.intersections, 1);
assert.equal(sn.lengthFt, 1000 + 4 * 200 + 100); // through street 1,000 + stem 4 squares + the half square inside the junction
close(sn.rowAcres, (1900 * 60 - 1800) / 43560);
// ROW wider than the square is capped at the square
const wide = emptyCity(4, 4);
wide.assumptions.rowWidthFt = 500;
setCell(wide, 1, 1, "R");
close(streetNetwork(wide).rowAcres, 40000 / 43560);

// ---- full stats on a hand-built 1-acre-parcel map ----
const s = acreCity(4, 4);
fillRect(s, 0, 0, 3, 0, "R"); // 4 street squares in a row, both ends at the map edge
fillRect(s, 0, 1, 3, 1, "L"); // 4 acres low
fillRect(s, 0, 2, 1, 2, "H"); // 2 acres high
setCell(s, 2, 2, "C");
setCell(s, 3, 2, "P");
setCell(s, 0, 3, "I");
setCell(s, 1, 3, "X");
const st = cityStats(s);
const rowAcres = (4 * ONE_ACRE_FEET * 60) / 43560;
const gross = 10 + rowAcres + 2; // 10 painted non-street acres + ROW + 2 undeveloped
close(st.grossAcres, gross);
const units = 4 * 5 + 2 * 60 + 40;
const pop = 4 * 5 * 2.7 + 2 * 60 * 1.9 + 40 * 1.8;
const jobs = 21780 / 400 + (43560 * 0.4) / 1000 + 27225 / 350;
close(st.housingUnits, units);
close(st.population, pop);
close(st.jobs, jobs);
close(st.gfa, 43560 * (4 * 0.3 + 2 * 2 + 0.5 + 0.4 + 2.5));
close(st.homeAcres, 7);
close(st.netDevAcres, 9); // 4 L + 2 H + C + I + X
close(st.grossDensityDUA, units / gross);
close(st.netResDensityDUA, units / 7);
close(st.netFar, st.gfa / (9 * 43560));
close(st.jobsPerUnit, jobs / units);
close(st.parkAcres, 1);
close(st.parkSqFtPerResident, 43560 / pop);
close(st.parkAcresPer1000, 1000 / pop);
close(st.roadShare, (100 * rowAcres) / gross);
close(st.mix.reduce((n, m) => n + m.percent, 0), 100);
close(st.mix.find((m) => m.id === "road").acres, rowAcres);
// editing an assumption changes the result
s.assumptions.zones.res_high.unitsPerAcre = 30;
close(cityStats(s).housingUnits, units - 60);

// empty map: ratios are null, never NaN or Infinity
const none = cityStats(emptyCity(5, 5));
assert.equal(none.population, 0);
assert.equal(none.parkSqFtPerResident, null);
assert.equal(none.netResDensityDUA, null);
assert.equal(none.jobsPerUnit, null);
assert.equal(none.netFar, null);
assert.equal(none.walk.score, null);
assert.equal(walkLabel(null), "n/a");
for (const v of Object.values(none)) if (typeof v === "number") assert.ok(Number.isFinite(v));

// ---- walkability ----
const d = emptyCity(6, 4);
setCell(d, 0, 0, "C");
const df = distanceField(d, ["C"], 200);
assert.equal(df[0], 0);
assert.equal(df[3], 600);
assert.equal(df[2 * 6 + 2], 800);
assert.equal(distanceField(emptyCity(5, 5), ["C"], 200)[0], Infinity);
assert.equal(distanceScore(0, 400, 2600), 100);
assert.equal(distanceScore(400, 400, 2600), 100);
assert.equal(distanceScore(2600, 400, 2600), 0);
assert.equal(distanceScore(Infinity, 400, 2600), 0);
close(distanceScore(1500, 400, 2600), 50);

const w = emptyCity(6, 4);
w.assumptions.walk = { fullScoreFeet: 400, zeroScoreFeet: 2600 };
fillRect(w, 0, 0, 5, 3, "L");
setCell(w, 0, 0, "C");
setCell(w, 5, 3, "P");
const wk = walkability(w);
assert.equal(wk.cells[0], null);
const cell = wk.cells[1];
assert.equal(cell.shopFeet, 200);
assert.equal(cell.parkFeet, 7 * 200);
close(cell.score, WALK_WEIGHTS.shops * 100 + WALK_WEIGHTS.park * distanceScore(1400, 400, 2600));
assert.ok(wk.score > 0 && wk.score < 100);
assert.equal(wk.pctNearShops, 100);
close(WALK_WEIGHTS.shops + WALK_WEIGHTS.park, 1);
// mixed use is both a home and a place to shop: a lone mixed-use square next to a park scores 100
const mx = emptyCity(4, 4);
setCell(mx, 1, 1, "X");
setCell(mx, 2, 1, "P");
mx.assumptions.walk = { fullScoreFeet: 400, zeroScoreFeet: 2640 };
close(walkability(mx).score, 100);
// no shops at all: only the park share can score
const noShops = emptyCity(6, 4);
fillRect(noShops, 0, 0, 5, 3, "L");
setCell(noShops, 0, 0, "P");
const ns = walkability(noShops);
assert.ok(ns.score <= WALK_WEIGHTS.park * 100 + 1e-9);
assert.equal(ns.pctNearShops, 0);
assert.equal(walkLabel(85), "Very walkable");
assert.equal(walkLabel(5), "Car-only");

// ---- sample city ----
const sample = sampleCity();
const ss = cityStats(sample);
assert.equal(ss.totalCells, 24 * 16);
assert.equal(ss.streets.lengthFt, 2 * 4800 + 2 * 3200); // two 4,800 ft streets + two 3,200 ft streets
assert.equal(ss.streets.intersections, 4);
assert.ok(ss.population > 1000 && ss.population < 20000);
assert.ok(ss.jobs > 100);
assert.ok(ss.walk.score > 20 && ss.walk.score < 100);
assert.ok(ss.parkAcres > 0);

// ---- save / load ----
const text = serializeCity(sample);
const back = parseCity(text);
assert.deepEqual(back.cells, sample.cells);
assert.equal(back.cols, 24);
assert.deepEqual(back.assumptions, sample.assumptions);
const rows = JSON.parse(text).cells;
assert.equal(rows.length, 16);
assert.ok(rows.every((row) => row.length === 24));
// version 1 files (old "density" key, no ROW width) still load; unknown keys are ignored
const v1 = parseCity({ version: 1, cols: 4, rows: 4, cells: ["LLLL", "RRRR", "CCCC", "PPPP"], assumptions: { cellFeet: 150, density: { res_low: { unitsPerAcre: 8, personsPerUnit: 3 }, commercial: { jobsPerAcre: 30 } } } });
assert.equal(v1.assumptions.cellFeet, 150);
assert.equal(v1.assumptions.zones.res_low.unitsPerAcre, 8);
assert.equal(v1.assumptions.zones.commercial.far, defaultAssumptions().zones.commercial.far);
assert.equal(v1.assumptions.rowWidthFt, 60);

assert.throws(() => parseCity("nope"));
assert.throws(() => parseCity({}));
assert.throws(() => parseCity({ cols: 5, rows: 5 }));
assert.throws(() => parseCity({ cols: 9999, rows: "x", cells: [] }));
assert.throws(() => parseCity({ cols: null, rows: 5, cells: [] })); // null used to slip through as 0 -> clamped to 4
const messy = parseCity({
  cols: 5, rows: 4,
  cells: ["LLZ??", 7, "RRRRRRRRRRRR"],
  assumptions: {
    cellFeet: -50, rowWidthFt: "",
    zones: { res_low: { unitsPerAcre: "lots", personsPerUnit: 5, far: true }, mixed: { nonResSharePct: 300, sqftPerJob: 0 } },
    walk: { fullScoreFeet: 900, zeroScoreFeet: 100 },
  },
});
assert.equal(messy.cells.length, 20);
assert.equal(messy.cells[0], "L");
assert.equal(messy.cells[2], ".");
assert.equal(messy.cells[5], ".");
assert.equal(messy.cells[10], "R");
assert.equal(messy.cells[15], ".");
assert.equal(messy.assumptions.cellFeet, 20);
assert.equal(messy.assumptions.rowWidthFt, 60); // empty string falls back instead of becoming 0
assert.equal(messy.assumptions.zones.res_low.unitsPerAcre, 5);
assert.equal(messy.assumptions.zones.res_low.personsPerUnit, 5);
assert.equal(messy.assumptions.zones.res_low.far, 0.3); // a boolean is not a number
assert.equal(messy.assumptions.zones.mixed.nonResSharePct, 100);
assert.equal(messy.assumptions.zones.mixed.sqftPerJob, 1); // never divide by zero
assert.ok(messy.assumptions.walk.zeroScoreFeet > messy.assumptions.walk.fullScoreFeet);

// ---- summary for the Infrastructure Estimator ----
const sum = citySummary(sample);
assert.equal(sum.schema, "urban-dev/site-summary");
assert.equal(sum.version, 1);
assert.equal(sum.streetLengthFt, 16000);
assert.equal(sum.intersections, 4);
assert.equal(sum.dwellingUnits, Math.round(ss.housingUnits));
close(sum.grossAcres, Math.round(ss.grossAcres * 100) / 100);
assert.ok(sum.note.includes("EXAMPLE"));
assert.ok(sum.buildingTypes.length >= 4); // sample places houses, duplexes, apartments, mixed-use (and the example type)
assert.ok(sum.buildingTypes.some((t) => t.name === "Single-family house"));
assert.ok(sum.buildingTypes.some((t) => t.name === "Apartment building"));
assert.equal(citySummary(emptyCity(4, 4)).buildingTypes.length, 0);

// ---- building type zone, hand-derived ----
// 1 acre, 3,000 sq ft footprint, 35% coverage -> 43,560 x 0.35 / 3,000 = 5.082 buildings
const B = defaultAssumptions();
y = zoneYield("building", 1, B);
const bldgs = (43560 * 0.35) / 3000;
close(y.buildings, bldgs);
close(y.units, bldgs * 4);
close(y.population, bldgs * 4 * 2.2);
close(y.gfa, bldgs * 3000 * 2);
close(y.cost, bldgs * 1200000);
assert.equal(y.jobs, 0);

// ---- Home Design Planner -> City Planner round trip ----
const bt = {
  schema: "urban-dev/building-type", version: 1, source: "home-design-planner",
  name: "Sample duplex", footprintSqFt: 780, floors: 2, grossFloorAreaSqFt: 1560, units: 2, estimatedCost: 171600,
  costBasis: { note: "EXAMPLE" },
};
const pbt = parseBuildingType(JSON.stringify(bt));
assert.deepEqual(pbt, { name: "Sample duplex", footprintSqFt: 780, floors: 2, unitsPerBuilding: 2, costPerBuilding: 171600 });
const site = acreCity(4, 4);
applyBuildingType(site, pbt);
fillRect(site, 0, 0, 1, 0, "B"); // 2 acres of the duplex
const sst = cityStats(site);
const perAcre = (43560 * 0.35) / 780;
close(sst.buildingCount, 2 * perAcre);
close(sst.housingUnits, 2 * perAcre * 2);
close(sst.buildingCost, 2 * perAcre * 171600);
close(sst.homeAcres, 2);
const siteSum = citySummary(site);
assert.equal(siteSum.buildingTypes[0].name, "Sample duplex");
assert.equal(siteSum.buildingTypes[0].source, "home-design-planner");
assert.equal(siteSum.buildingTypes[0].units, Math.round(2 * perAcre * 2));
assert.equal(siteSum.buildingTypes[0].estimatedCost, Math.round(2 * perAcre * 171600));
// the imported type survives save / load
const siteBack = parseCity(serializeCity(site));
assert.equal(siteBack.assumptions.zones.building.name, "Sample duplex");
assert.equal(siteBack.assumptions.zones.building.footprintSqFt, 780);
assert.equal(siteBack.assumptions.zones.building.source, "home-design-planner");
assert.equal(site.catalog.length, 1);
assert.equal(site.catalog[0].code, "2");
assert.equal(site.catalog[0].label, "Sample duplex");
assert.equal(site.catalog[0].roof, "pitch");
assert.equal(siteBack.catalog.length, 1);
assert.equal(siteBack.catalog[0].code, "2");
assert.equal(siteBack.assumptions.zones.imp_2.footprintSqFt, 780);
assert.equal(JSON.parse(serializeCity(sample)).version, 3);
// invalid building files are rejected with a reason
assert.throws(() => parseBuildingType({ ...bt, schema: "urban-dev/site-summary" }));
assert.throws(() => parseBuildingType({ ...bt, version: 2 }), /version 2/);
assert.throws(() => parseBuildingType({ ...bt, version: "1" }));
assert.throws(() => parseBuildingType({ ...bt, footprintSqFt: 0 }), /footprint/);
assert.throws(() => parseBuildingType("not json"));
const odd = parseBuildingType({ ...bt, name: "  ", floors: -3, units: "x", estimatedCost: -1 });
assert.equal(odd.name, "Imported building");
assert.equal(odd.floors, 1);
assert.equal(odd.unitsPerBuilding, 0);
assert.equal(odd.costPerBuilding, 0);

// ---- CSV ----
assert.equal(csvCell("=SUM(A1)"), "'=SUM(A1)");
assert.equal(csvCell("-1+2"), "'-1+2");
assert.equal(csvCell("a,b"), '"a,b"');
assert.equal(csvCell('say "hi"'), '"say ""hi"""');
assert.equal(csvCell(12.5), "12.5");
assert.equal(csvCell(-3), "-3"); // a negative number is data, not a formula (was exported as '-3)
assert.equal(csvCell(NaN), "");
const csv = statsToCsv(sample);
assert.ok(csv.startsWith("Section,Item,Value,Unit\n"));
assert.ok(csv.includes("EXAMPLE"));
assert.ok(csv.includes("Dwelling units"));
assert.ok(csv.includes("DU per gross acre"));
assert.ok(csv.endsWith("\n"));
assert.ok(!statsToCsv(emptyCity(4, 4)).includes("NaN"));

// ---- land use on the site summary (older readers ignore the extra field) ----
const mixMap = acreCity(4, 4); // 16 one-acre parcels, no streets, so percents are exact
fillRect(mixMap, 0, 0, 3, 0, "L"); // 4 acres low density
fillRect(mixMap, 0, 1, 1, 1, "C"); // 2 acres commercial
const mixSum = citySummary(mixMap);
const mixById = Object.fromEntries(mixSum.landUse.map((row) => [row.id, row]));
assert.equal(mixSum.schema, "urban-dev/site-summary");
assert.equal(mixSum.version, 1);
assert.equal(mixById.res_low.acres, 4);
assert.equal(mixById.res_low.percent, 25);
assert.equal(mixById.res_low.cells, 4);
assert.equal(mixById.commercial.acres, 2);
assert.equal(mixById.commercial.percent, 12.5);
assert.equal(mixById.none.acres, 10);
assert.equal(mixById.none.percent, 62.5);
assert.equal(mixSum.landUse.reduce((n, row) => n + row.percent, 0), 100);
assert.equal(citySummary(sampleCity()).landUse.reduce((n, row) => n + row.percent, 0), 100);
assert.equal(mixSum.population, 4 * 5 * 2.7);
assert.equal(mixSum.jobs, Math.round((2 * 43560 * 0.5) / 400));
assert.equal(citySummary(emptyCity(4, 4)).landUse.length, 1); // undeveloped only

// ---- scenario comparison ----
// Baseline: those 4 acres of low density. Alternative: half of them become commercial.
const baseLive = acreCity(4, 4);
fillRect(baseLive, 0, 0, 3, 0, "L");
const altLive = acreCity(4, 4);
fillRect(altLive, 0, 0, 1, 0, "L");
fillRect(altLive, 2, 0, 3, 0, "C");
const baseSnap = captureScenario(baseLive, "  Low density  ");
const altSnap = captureScenario(altLive, "n".repeat(80));
assert.equal(baseSnap.name, "Low density");
assert.equal(altSnap.name.length, 60);
assert.equal(captureScenario(baseLive, "   ").name, "Scenario");
assert.equal(captureScenario(baseLive, 12).name, "Scenario");
assert.notEqual(baseSnap.cells, baseLive.cells);
// Editing the live plan leaves the frozen snapshot on the numbers it was saved with.
baseLive.assumptions.zones.res_low.unitsPerAcre = 80;
baseLive.cells[0] = "C";
const baseReport = scenarioReport(baseSnap);
assert.equal(baseReport.dwellingUnits, 20);
assert.equal(baseReport.population, 54);
assert.equal(baseReport.jobs, 0);
assert.equal(baseReport.grossAcres, 16);
assert.equal(baseReport.jobsPerDwellingUnit, 0);
assert.equal(baseReport.grossDensityDUA, 1.25);
assert.equal(baseReport.siteSummary.schema, "urban-dev/site-summary");
assert.equal(baseReport.landUse.find((row) => row.id === "res_low").acres, 4);

const cmp = compareScenarios(baseSnap, altSnap);
assert.equal(cmp.schema, SCENARIO_COMPARISON_SCHEMA);
assert.equal(cmp.version, 1);
assert.equal(cmp.source, "city-planner");
assert.ok(cmp.note.includes("EXAMPLE"));
assert.ok(cmp.note.includes("streetLengthFt"));
assert.equal(cmp.delta.population, 27 - 54);
assert.equal(cmp.delta.dwellingUnits, 10 - 20);
assert.equal(cmp.delta.jobs, Math.round((2 * 43560 * 0.5) / 400));
assert.equal(cmp.delta.streetLengthFt, 0);
assert.equal(cmp.delta.intersections, 0);
assert.equal(cmp.delta.grossAcres, 0);
assert.equal(cmp.delta.jobsPerDwellingUnit, 10.9);
assert.equal(cmp.delta.grossDensityDUA, -0.62);
assert.equal(cmp.baseline.siteSummary.dwellingUnits, 20);
assert.equal(cmp.alternative.siteSummary.dwellingUnits, 10);
assert.equal(cmp.alternative.siteSummary.jobs, 109);
assert.equal(cmp.infrastructure.streetLengthFt.baseline, cmp.baseline.siteSummary.streetLengthFt);
assert.equal(cmp.infrastructure.dwellingUnits.delta, cmp.delta.dwellingUnits);
assert.equal(cmp.infrastructure.grossAcres.alternative, cmp.alternative.siteSummary.grossAcres);
const low = cmp.landUse.find((row) => row.id === "res_low");
const shops = cmp.landUse.find((row) => row.id === "commercial");
const emptyUse = cmp.landUse.find((row) => row.id === "none");
assert.equal(low.baselineAcres, 4);
assert.equal(low.alternativeAcres, 2);
assert.equal(low.deltaAcres, -2);
assert.equal(low.baselinePercent, 25);
assert.equal(low.alternativePercent, 12.5);
assert.equal(shops.baselineAcres, 0);
assert.equal(shops.deltaAcres, 2);
assert.equal(shops.alternativePercent, 12.5);
assert.equal(emptyUse.deltaAcres, 0);
assert.equal(cmp.landUse[0].id, "none");
assert.equal(cmp.landUse[1].id, "res_low");

// Street length is the quantity the estimator turns into road, water, sewer and storm.
const quiet = emptyCity(6, 5);
const crossed = emptyCity(6, 5);
fillRect(crossed, 0, 2, 5, 2, "R");
fillRect(crossed, 3, 0, 3, 4, "R");
const streets = compareScenarios(captureScenario(quiet, "No streets"), captureScenario(crossed, "Cross streets"));
assert.equal(streets.infrastructure.streetLengthFt.delta, 2200);
assert.equal(streets.infrastructure.intersections.delta, 1);
assert.equal(streets.infrastructure.streetLengthFt.alternative, 2200);
assert.equal(streets.alternative.siteSummary.intersections, 1);
assert.ok(streets.delta.grossAcres < 0); // right-of-way is narrower than the parcel square it replaces
assert.equal(streets.baseline.siteSummary.schema, "urban-dev/site-summary");
assert.equal(streets.alternative.siteSummary.version, 1);
assert.ok(Array.isArray(streets.alternative.siteSummary.buildingTypes));

// A plan compared with itself changes nothing. Missing ratios stay null instead of becoming 0.
const same = compareScenarios(captureScenario(sampleCity(), "Sample"), captureScenario(sampleCity(), "Sample again"));
assert.ok(Object.values(same.delta).every((value) => value === 0));
assert.ok(same.landUse.every((row) => row.deltaAcres === 0));
assert.ok(same.baseline.population > 0);
const blanks = compareScenarios(captureScenario(emptyCity(4, 4), "Empty"), captureScenario(emptyCity(4, 4), "Also empty"));
assert.equal(blanks.delta.walkScore, null);
assert.equal(blanks.delta.jobsPerDwellingUnit, null);
assert.equal(blanks.delta.parkAcresPer1000, null);
assert.equal(blanks.delta.population, 0);
const walkable = emptyCity(4, 4);
setCell(walkable, 1, 1, "X");
setCell(walkable, 2, 1, "P");
walkable.assumptions.walk = { fullScoreFeet: 400, zeroScoreFeet: 2640 };
const walkCmp = compareScenarios(captureScenario(emptyCity(4, 4), "Empty"), captureScenario(walkable, "Corner shop"));
assert.equal(walkCmp.baseline.walkScore, null);
assert.equal(walkCmp.alternative.walkScore, 100);
assert.equal(walkCmp.delta.walkScore, null);

// An imported building type stays inside the frozen site summary after the live map changes.
const typed = acreCity(4, 4);
applyBuildingType(typed, {
  name: "Sample duplex", footprintSqFt: 780, floors: 2, unitsPerBuilding: 2, costPerBuilding: 171600,
});
setCell(typed, 0, 0, "B");
const typedSnap = captureScenario(typed, "Duplex block");
typed.assumptions.zones.building.name = "Changed after save";
setCell(typed, 0, 0, ".");
const typedReport = scenarioReport(typedSnap);
assert.equal(typedReport.siteSummary.buildingTypes[0].name, "Sample duplex");
assert.equal(typedReport.siteSummary.buildingTypes[0].source, "home-design-planner");
assert.ok(typedReport.dwellingUnits > 0);
assert.equal(typedReport.landUse.some((row) => row.id === "building"), true);

// Snapshots round-trip through JSON and reload as the same map.
const restored = parseScenario(JSON.stringify(baseSnap));
assert.equal(restored.name, "Low density");
assert.deepEqual(restored.cells, baseSnap.cells);
assert.deepEqual(restored.assumptions, baseSnap.assumptions);
assert.deepEqual(scenarioToCity(restored).cells, scenarioToCity(baseSnap).cells);
assert.throws(() => compareScenarios(null, baseSnap));
assert.throws(() => compareScenarios(baseSnap, null));
assert.throws(() => parseScenario({ schema: "urban-dev/site-summary", version: 1 }));
assert.throws(() => parseScenario("not json"));
assert.throws(() => scenarioReport(null));

console.log(`All city tests passed (${passed}).`);
