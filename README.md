# City Planner

[![Tests](https://github.com/andreigsava-wq/city-planner/actions/workflows/test.yml/badge.svg)](https://github.com/andreigsava-wq/city-planner/actions/workflows/test.yml)

**Live demo:** https://andreigsava-wq.github.io/city-planner/

Lay out a development site on a grid of parcels: zones, streets, parks and buildings. Live numbers in real planning units: **dwelling units, DU per acre (gross and net), floor area and FAR, jobs, park acres per 1,000 residents, street right-of-way share and street length**, plus a simple walkability score. Save two plans and compare them. Export a **site summary** the Infrastructure Estimator can price as road, water, sewer and storm.

I look at buildings all day as a drywall estimator. This is the site and neighborhood scale of a small urban development toolkit. Every density below is an example you edit.

![The planner in a browser: a 24 by 16 parcel site in color, with planning stats on the right.](screenshot.png)

<img src="screenshot-phone.png" alt="The same planner on a phone." width="280">

![A basic 3D preview of the same plan, with buildings and streets extruded.](screenshot-3d.png)

![Scenario comparison of the sample plan against an empty grid. The change column is the alternative minus the baseline. Street length is the quantity the Infrastructure Estimator prices as road, water, sewer and storm.](screenshot-compare.png)

## Part of a four-app toolkit

Three of the apps hand each other a JSON file. [SCHEMA.md](SCHEMA.md) is the contract: a `schema` name and a `version`, checked on import. Nothing is uploaded.

```
Home Design Planner ──building-type.json──▶ City Planner ──site-summary.json──▶ Infrastructure Estimator
   one building type                          zones, streets, units, jobs         streets and utilities
```

| Step | App | What moves |
| --- | --- | --- |
| | [Drywall Estimator](https://andreigsava-wq.github.io/drywall-estimator/) ([repo](https://github.com/andreigsava-wq/drywall-estimator)) | Stands on its own: sheet, mud, tape and screw takeoff from room sizes or a plan. It does not read the shared schema. |
| 1 | [Home Design Planner](https://andreigsava-wq.github.io/home-design-planner/) ([repo](https://github.com/andreigsava-wq/home-design-planner)) | `building-type.json` into City Planner |
| 2 | [City Planner](https://andreigsava-wq.github.io/city-planner/) (this repo) | `site-summary.json` into the Infrastructure Estimator. A scenario comparison carries two of those summaries. |
| 3 | [Infrastructure Estimator](https://andreigsava-wq.github.io/infrastructure-estimator/) ([repo](https://github.com/andreigsava-wq/infrastructure-estimator)) | Street length becomes road, water, sewer and storm length. Cost per dwelling unit and per acre. |

Each of the three urban apps links to the other two in its header. The links are relative (`../home-design-planner/` and so on). They work on GitHub Pages, or locally if you serve the folder that holds the repos. Every app also works on its own.

## Features

- A grid of parcels (4 to 60 per side). Paint with **Brush**, **Rectangle** or **Fill**. Undo and redo.
- Land uses: residential low / medium / high, **mixed use**, commercial, industrial, civic, park, street right-of-way, and buildings (a house, duplex, apartment, mixed-use building, or a type imported from the Home Design Planner).
- Stats in groups: land (gross and net acres, street right-of-way share, street length, intersections), housing and jobs (DU, gross and net DU/ac, floor area, net FAR, jobs per DU), open space (park acres per 1,000 residents, sq ft per resident), and walkability.
- Each zone's assumptions are editable, with rule-of-thumb readouts (people per acre, floor sq ft per DU, jobs per acre). Out-of-range entries are flagged and not used.
- **Compare scenarios.** Freeze the current plan as a baseline, change the map, freeze an alternative. The table is alternative minus baseline: residents, jobs, dwelling units, land-use acres, park acres, walk score, and street length. Street length is the quantity the Infrastructure Estimator turns into road, water, sewer and storm. Export writes `scenario-comparison.json` (`urban-dev/scenario-comparison` in [SCHEMA.md](SCHEMA.md)). Each side's `siteSummary` is a normal site summary, and **Export summary** downloads that file alone.
- **Import from Home Design Planner** and **Export for Infrastructure Estimator**. The site summary includes the land-use mix as an extra field. Older readers ignore it.
- Saves in this browser. Save / load map JSON, export PNG, export stats CSV.
- **3D view:** a basic preview that extrudes parcels, buildings and streets. Orbit, zoom and pan on desktop and touch. No 3D library.

## How to use it

1. Press **Start from scratch** for an empty grid, or **Load sample** to try a finished layout. Pick a land use and drag across the grid.
2. Paint streets as connected lines of street squares.
3. Optional: **Import from Home Design Planner**, then paint parcels with that building.
4. Change the assumptions to match the place you are thinking about.
5. Optional: **Save baseline**, edit the plan, **Save alternative**, and read the change in residents, jobs, land use and street length. **Export comparison** keeps both site summaries in one file.
6. **Export for Infrastructure Estimator**, then in the estimator press **Import from City Planner**. To price a saved scenario rather than the map on screen, use **Export summary** on that side.
7. Optional: switch to **3D view** to walk around a basic extrusion of the plan. Switch back to **Map** to keep painting.

Keyboard: `0` to `9` choose a land use, `B` brush, `R` rectangle, `F` fill, `Ctrl+Z` undo.

## The numbers are examples

**Every density, floor-area ratio, household size, job density and distance here is an EXAMPLE assumption that you edit. None of it is real planning data, a zoning standard, or advice.**

| Land use | Example assumption |
| --- | --- |
| Residential, low | 5 DU/ac, 2.7 people/DU, FAR 0.3 |
| Residential, medium | 18 DU/ac, 2.4 people/DU, FAR 0.8 |
| Residential, high | 60 DU/ac, 1.9 people/DU, FAR 2.0 |
| Mixed use | 40 DU/ac, 1.8 people/DU, FAR 2.5, 25% of floor area non-residential at 350 sq ft/job |
| Commercial | FAR 0.5, 400 sq ft/job |
| Industrial | FAR 0.4, 1,000 sq ft/job |
| Civic | FAR 0.5, 600 sq ft/job |
| Building (until you import one) | "Example fourplex": 3,000 sq ft footprint, 2 floors, 4 DU, $1.2M each, 35% lot coverage, 2.2 people/DU |
| Parcel square | 200 ft × 200 ft (about 0.92 acre) |
| Street right-of-way | 60 ft wide |
| Walk score | Full marks within 400 ft, zero beyond 2,640 ft |

How it is calculated:

- Dwelling units = acres × DU/ac. Residents = DU × people per DU. Floor area = acres × 43,560 × FAR. Jobs = non-residential floor area ÷ sq ft per job.
- Building use: buildings = acres × 43,560 × lot coverage ÷ footprint; then DU, floor area and cost per building.
- Streets: each street square is a strip of right-of-way along its centreline, not a whole parcel. Street length = square side × max(1, connected neighbours ÷ 2). Right-of-way area = length × width, minus the overlap where streets cross. The rest of the square is not counted as land for any use.
- Gross density = DU ÷ all acres. Net residential density = DU ÷ residential, mixed-use and building acres. Net FAR = floor area ÷ net developed acres.
- Park acres per 1,000 residents = park acres × 1,000 ÷ residents.
- Walkability: for each home parcel, the grid distance to the nearest shop (commercial or mixed use) and the nearest park. Each scores 100 inside the "full" distance and falls in a straight line to 0 at the "zero" distance. Shops 60%, parks 40%, weighted by residents.
- Scenario change = alternative − baseline, using the same rounded counts the site summary exports. A missing ratio (no homes, so no walk score) stays blank instead of becoming zero.

## 3D view

A basic 3D preview of the plan you painted. Switch on **3D view** to extrude parcels, buildings and streets, then orbit, zoom and pan (drag to orbit, scroll or pinch to zoom, shift-drag or two fingers to pan; double-click or double-tap to reset). Heights are a simple estimate from each zone's FAR, assuming typical lot coverage, or from an imported building type's floors (12 ft per floor). Streets use the right-of-way width you set. It is a sketch, not a massing study or a photo-real render. Switch back to **Map** to keep painting.

## Architecture

Static files. GitHub Pages serves them as they are. There is no build step, no bundler, and no runtime dependency. Fonts are self-hosted (SIL Open Font License, in `fonts/`). The page does not call an API, and it has no analytics.

| File | Role |
| --- | --- |
| `city.js` | Pure functions: land uses, zone yields, the street network, stats, walkability, building-type import, `citySummary()` (the site-summary writer), scenario capture and comparison, save/load checks, CSV. No DOM. |
| `app.js` | Canvas, pointer and keyboard input, the assumptions form, localStorage. |
| `view3d.js` | The WebGL preview. No library. |
| `test-city.mjs` | Node's built-in `assert`. Grid edits, hand-derived yields, streets, walkability, the building-type round trip, the site summary, and scenario deltas. |
| `SCHEMA.md` | The shared JSON. The same text lives in the other urban-app repos; this copy adds `landUse` on the site summary and the scenario-comparison file. |

A scenario snapshot is a copy. Editing the map after **Save baseline** does not move the baseline. The comparison file does not contain the parcel grid; **Load onto map** uses the copy kept in this browser. **Export summary** on a saved side downloads that copy's `urban-dev/site-summary`, which is what the Infrastructure Estimator imports.

## Limitations

- A schematic grid, not a survey or a parcel map. One parcel square holds one use.
- Street length and right-of-way are approximations from the grid pattern. No traffic, transit, grades or curves.
- Walkability uses straight grid distances between parcel centres, not the street network. It is not the commercial Walk Score.
- One generic imported slot plus up to eight named imports. Building counts can be fractional (a density estimate, not a lot layout).
- The comparison holds two snapshots. It is not a model run, a phasing plan, or a sensitivity sweep.
- The 3D view is a schematic extrusion, not a massing study, sun study or photoreal render.
- Not a zoning proposal, a forecast, or a fiscal or traffic study.
- localStorage is per browser and per device. Save JSON if you want a backup. Clearing site data clears the map and the two scenarios.

## Run it locally

No build step and no install. From this folder:

```bash
python3 -m http.server
```

Open http://localhost:8000.

## Tests

No install and no network. From this folder:

```bash
node test-city.mjs
```

`npm test` runs the same file. [GitHub Actions](https://github.com/andreigsava-wq/city-planner/actions/workflows/test.yml) runs it on Node LTS for every pull request, and for every push to `main` (`.github/workflows/test.yml`). The job checks out the repo and runs the test file. It does not install packages.

Built by Andrei Sava. [thaeta.us](https://thaeta.us)
