import assert from "node:assert/strict";
import {
  USES, emptyCity, setCell, getCell, fillRect, paintBrush, paintLine, floodFill, resizeCity,
  defaultAssumptions, cellAcres, cellYield, countUses, distanceField, distanceScore, walkability,
  cityStats, sampleCity, serializeCity, parseCity, statsToCsv, csvCell, walkLabel, WALK_WEIGHTS,
} from "./city.js";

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

// grid editing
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
assert.equal(paintBrush(g, 0, 0, 3, "R"), 4); // 3x3 brush hanging off the corner paints only the 2x2 on the map
assert.equal(paintBrush(g, 1, 6, 1, "I"), 1);
// line paint leaves no gaps
const l = emptyCity(10, 8);
assert.equal(paintLine(l, 0, 0, 9, 0, 1, "R"), 10);
assert.equal(paintLine(l, 0, 5, 9, 5, 2, "R"), 20); // a 2-wide brush paints two rows

// flood fill
const f = emptyCity(6, 6);
fillRect(f, 2, 0, 2, 5, "R"); // a wall splits the map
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
assert.equal(resizeCity(r, 2, 2).cols, 4); // clamped to the minimum size

// acres and yields
close(cellAcres({ cellFeet: ONE_ACRE_FEET }), 1);
close(cellAcres(defaultAssumptions()), 40000 / 43560);
const a = acreCity(4, 4).assumptions;
close(cellYield("res_low", a).units, 5);
close(cellYield("res_low", a).population, 5 * 2.7);
close(cellYield("commercial", a).jobs, 30);
assert.deepEqual(cellYield("park", a), { units: 0, population: 0, jobs: 0 });

// stats on a hand-built map: 4x4 = 16 parcels
const s = acreCity(4, 4);
fillRect(s, 0, 0, 3, 0, "R"); // 4 road
fillRect(s, 0, 1, 3, 1, "L"); // 4 low
fillRect(s, 0, 2, 1, 2, "H"); // 2 high
setCell(s, 2, 2, "C");
setCell(s, 3, 2, "P");
setCell(s, 0, 3, "I");
const st = cityStats(s);
assert.equal(st.totalCells, 16);
close(st.totalAcres, 16);
close(st.population, 4 * 5 * 2.7 + 2 * 60 * 1.9); // 54 + 228 = 282
close(st.housingUnits, 4 * 5 + 2 * 60);
close(st.jobs, 30 + 12);
close(st.roadShare, 25);
close(st.parkAcres, 1);
close(st.parkSqFtPerResident, 43560 / 282);
close(st.parkAcresPer1000, 1000 / 282);
close(st.mix.find((m) => m.id === "road").percent, 25);
close(st.mix.reduce((n, m) => n + m.percent, 0), 100);
close(st.jobsPerResident, 42 / 282);
// editing an assumption changes the result
s.assumptions.density.res_high.unitsPerAcre = 30;
close(cityStats(s).population, 54 + 2 * 30 * 1.9);

// no residents -> ratios are null, not NaN
const none = cityStats(emptyCity(5, 5));
assert.equal(none.population, 0);
assert.equal(none.parkSqFtPerResident, null);
assert.equal(none.walk.score, null);
assert.equal(walkLabel(null), "n/a");

// distance field
const d = emptyCity(6, 4);
setCell(d, 0, 0, "C");
const df = distanceField(d, "C", 200);
assert.equal(df[0], 0);
assert.equal(df[3], 600);
assert.equal(df[2 * 6 + 2], 800);
assert.equal(distanceField(emptyCity(5, 5), "C", 200)[0], Infinity);

// distance score
assert.equal(distanceScore(0, 400, 2600), 100);
assert.equal(distanceScore(400, 400, 2600), 100);
assert.equal(distanceScore(2600, 400, 2600), 0);
assert.equal(distanceScore(Infinity, 400, 2600), 0);
close(distanceScore(1500, 400, 2600), 50);

// walkability: all-residential strip with a shop at one end and a park at the other
const w = emptyCity(6, 4);
w.assumptions.cellFeet = 200;
w.assumptions.walk = { fullScoreFeet: 400, zeroScoreFeet: 2600 };
fillRect(w, 0, 0, 5, 3, "L");
setCell(w, 0, 0, "C");
setCell(w, 5, 3, "P");
const wk = walkability(w);
assert.equal(wk.cells[0], null); // the shop itself is not residential
const cell = wk.cells[1]; // right next to the shop, far from the park
assert.equal(cell.shopFeet, 200);
assert.equal(cell.parkFeet, 7 * 200);
close(cell.score, WALK_WEIGHTS.commercial * 100 + WALK_WEIGHTS.park * distanceScore(1400, 400, 2600));
assert.ok(wk.score > 0 && wk.score < 100);
assert.equal(wk.pctNearShops, 100); // everything is within 2600 ft
// weights sum to 1 so a perfect spot scores 100
close(WALK_WEIGHTS.commercial + WALK_WEIGHTS.park, 1);
// no commercial at all: only the park part can score
const noShops = emptyCity(6, 4);
fillRect(noShops, 0, 0, 5, 3, "L");
setCell(noShops, 0, 0, "P");
const ns = walkability(noShops);
assert.ok(ns.score <= WALK_WEIGHTS.park * 100 + 1e-9);
assert.equal(ns.pctNearShops, 0);
// moving the shop away lowers the score
const w2 = JSON.parse(JSON.stringify(w));
setCell(w2, 0, 0, "L");
setCell(w2, 5, 0, "C");
assert.notEqual(walkability(w2).score, wk.score);
assert.equal(walkLabel(85), "Very walkable");
assert.equal(walkLabel(5), "Car-only");

// sample city is sensible
const sample = sampleCity();
const ss = cityStats(sample);
assert.equal(ss.totalCells, 24 * 16);
assert.ok(ss.population > 1000 && ss.population < 20000);
assert.ok(ss.jobs > 100);
assert.ok(ss.roadShare > 10 && ss.roadShare < 50);
assert.ok(ss.walk.score > 20 && ss.walk.score < 100);
assert.ok(ss.parkAcres > 0);

// save / load round trip
const text = serializeCity(sample);
const back = parseCity(text);
assert.deepEqual(back.cells, sample.cells);
assert.equal(back.cols, 24);
assert.deepEqual(back.assumptions, sample.assumptions);
const rows = JSON.parse(text).cells;
assert.equal(rows.length, 16);
assert.ok(rows.every((row) => row.length === 24));

// bad / hostile input
assert.throws(() => parseCity("nope"));
assert.throws(() => parseCity({}));
assert.throws(() => parseCity({ cols: 5, rows: 5 }));
assert.throws(() => parseCity({ cols: 9999, rows: "x", cells: [] }));
const messy = parseCity({
  cols: 5, rows: 4,
  cells: ["LLZ??", 7, "RRRRRRRRRRRR"],
  assumptions: { cellFeet: -50, density: { res_low: { unitsPerAcre: "lots", personsPerUnit: 5 } }, walk: { fullScoreFeet: 900, zeroScoreFeet: 100 } },
});
assert.equal(messy.cells.length, 20);
assert.equal(messy.cells[0], "L");
assert.equal(messy.cells[2], "."); // unknown letter becomes undeveloped
assert.equal(messy.cells[5], "."); // a non-string row is blank
assert.equal(messy.cells[10], "R");
assert.equal(messy.cells[15], ".");
assert.equal(messy.assumptions.cellFeet, 20); // clamped
assert.equal(messy.assumptions.density.res_low.unitsPerAcre, 5); // junk falls back to the default
assert.equal(messy.assumptions.density.res_low.personsPerUnit, 5);
assert.ok(messy.assumptions.walk.zeroScoreFeet > messy.assumptions.walk.fullScoreFeet);

// CSV
assert.equal(csvCell("=SUM(A1)"), "'=SUM(A1)");
assert.equal(csvCell("a,b"), '"a,b"');
assert.equal(csvCell('say "hi"'), '"say ""hi"""');
assert.equal(csvCell(12.5), "12.5");
const csv = statsToCsv(sample);
assert.ok(csv.startsWith("Section,Item,Value,Unit\n"));
assert.ok(csv.includes("EXAMPLE"));
assert.ok(csv.includes("Population"));
assert.ok(csv.endsWith("\n"));

console.log("All city tests passed.");
