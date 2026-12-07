# City Planner

Build your city from scratch.

Lay out a development site on a grid of parcels: zones, streets, parks and buildings. Live numbers in real planning units: **dwelling units, DU per acre (gross and net), floor area and FAR, jobs, park acres per 1,000 residents, street right-of-way share and street length**, plus a simple walkability score. Export a **site summary** for the Infrastructure Estimator.

I look at buildings all day as a drywall estimator. This is the site and neighborhood scale of a small urban development toolkit.

**Try it live:** https://andreigsava-wq.github.io/city-planner/

![The planner in a browser: a 24 by 16 parcel site in color, with planning stats on the right.](screenshot.png)

<img src="screenshot-phone.png" alt="The same planner on a phone." width="280">

![A basic 3D preview of the same plan, with buildings and streets extruded.](screenshot-3d.png)

## Part of a three-app urban development toolkit

| Step | App | Hands on |
| --- | --- | --- |
| 1 | [Home Design Planner](https://andreigsava-wq.github.io/home-design-planner/): design one building type | `building-type.json` → City Planner |
| 2 | [City Planner](https://andreigsava-wq.github.io/city-planner/): lay out zones, streets and parks on a site | `site-summary.json` → Infrastructure Estimator |
| 3 | [Infrastructure Estimator](https://andreigsava-wq.github.io/infrastructure-estimator/): price the streets and utilities | cost per dwelling unit and per acre |

Each app links to the other two in its header. The files are plain JSON with a `schema` name and a `version` number, checked on import. The formats are in [SCHEMA.md](SCHEMA.md). Every app also works on its own.

## Features

- A grid of parcels (4 to 60 per side). Paint with **Brush**, **Rectangle** or **Fill**. Undo and redo.
- Land uses: residential low / medium / high, **mixed use**, commercial, industrial, civic, park, street right-of-way, and **Building**, a building type imported from the Home Design Planner.
- Stats in groups: land (gross and net acres, street right-of-way share, street length, intersections), housing and jobs (DU, gross and net DU/ac, floor area, net FAR, jobs per DU), open space (park acres per 1,000 residents, sq ft per resident), and walkability.
- Each zone's assumptions are editable, with rule-of-thumb readouts (people per acre, floor sq ft per DU, jobs per acre). Out-of-range entries are flagged and not used.
- **Import from Home Design Planner** and **Export for Infrastructure Estimator** (see [SCHEMA.md](SCHEMA.md)).
- Saves in your browser. Save / load map JSON, export PNG, export stats CSV.
- **3D view:** a basic preview that extrudes parcels, buildings and streets. Orbit, zoom and pan on desktop and touch.

## How to use it

1. Press **Start from scratch** for an empty grid, or **Load sample** to try a finished layout. Pick a land use and drag across the grid.
2. Paint streets as connected lines of street squares.
3. Optional: **Import from Home Design Planner**, then paint parcels with the green **Building** use.
4. Change the assumptions to match the place you are thinking about.
5. **Export for Infrastructure Estimator**, then in the estimator press **Import from City Planner**.
6. Optional: switch to **3D view** to walk around a basic extrusion of the plan. Switch back to **Map** to keep painting.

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

## 3D view

A basic 3D preview of the plan you painted. Switch on **3D view** to extrude parcels, buildings and streets, then orbit, zoom and pan (drag to orbit, scroll or pinch to zoom, shift-drag or two fingers to pan; double-click or double-tap to reset). Heights are a simple estimate from each zone's FAR, assuming typical lot coverage, or from an imported building type's floors (12 ft per floor). Streets use the right-of-way width you set. It is a sketch, not a massing study or a photo-real render. Switch back to **Map** to keep painting.

## Limitations

- A schematic grid, not a survey or a parcel map. One parcel square holds one use.
- Street length and right-of-way are approximations from the grid pattern. No traffic, transit, grades or curves.
- Walkability uses straight grid distances between parcel centres, not the street network. It is not the commercial Walk Score.
- One imported building type at a time. Building counts can be fractional (a density estimate, not a lot layout).
- The 3D view is a schematic extrusion, not a massing study, sun study or photoreal render.
- Not a zoning proposal, a forecast, or a fiscal or traffic study.
- localStorage is per browser and per device. Save JSON if you want a backup.

## Run it locally

No build step and no dependencies. From this folder:

```
python3 -m http.server
```

Open http://localhost:8000. Run the logic tests with `npm test` (or `node test-city.mjs`). The header links to the other two apps are relative (`../city-planner/` and so on). They work on GitHub Pages, or locally if you serve the folder that holds all three repos.

## Files

- `city.js`: the pure logic (land uses, zone yields, street network, stats, walkability, building-type import, site-summary export, save/load validation, CSV).
- `app.js`: the canvas, input and UI.
- `view3d.js`: the basic WebGL 3D preview (no extra libraries).
- `test-city.mjs`: tests for `city.js`, including the import / export round trip.
- `SCHEMA.md`: the shared file formats.

Fonts (Source Sans 3 and Source Serif 4) are self-hosted under the SIL Open Font License, in `fonts/`.

Built by Andrei Sava. [thaeta.us](https://thaeta.us)
