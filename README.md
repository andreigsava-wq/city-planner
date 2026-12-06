# City Planner

A zoning and land-use block planner that runs in the browser. Paint a grid of parcels with land uses and watch the land-use mix, estimated residents and jobs, park space per resident, road share and a simple walkability score update live.

I look at buildings all day as a drywall estimator. This is me zooming out to the block and the neighborhood: what happens when you put apartments next to a park, or leave the shops on the far side of the map?

**Try it live:** https://andreigsava-wq.github.io/city-planner/

![The planner in a browser: a 24 by 16 parcel map in color, with city stats on the right.](screenshot.png)

<img src="screenshot-phone.png" alt="The same planner on a phone." width="280">

## Features

- A grid of parcels (4 to 60 per side). Paint with **Brush** (1×1, 2×2 or 3×3), **Rectangle**, or **Fill**. Undo and redo.
- Land uses: residential low / medium / high, commercial, industrial, park, civic, and roads.
- Live stats: **land-use mix %**, **estimated residents and jobs**, housing units, jobs per resident, **park space per resident**, **road share**.
- A **walkability score** (0 to 100) with an optional heat map over the residential parcels.
- Every density and walking number is **editable**.
- Saves automatically in your browser. **Save / load JSON**, **export PNG** (map plus a stats strip), and **export stats CSV**.
- Phone friendly: big targets, touch painting.

## How to use it

1. Pick a land use, then drag across the grid. Or press **Load sample** to see a worked example.
2. Use **Rectangle** to block in a district, and **Fill** to repaint a connected area.
3. Open **Assumptions** and change the densities and parcel size to match the place you are thinking about.
4. Turn on the **walkability heat map** to see which homes are far from shops and parks.

Keyboard: `0` to `8` choose a land use, `B` brush, `R` rectangle, `F` fill, `Ctrl+Z` undo.

## The numbers are examples

**Every density, household size and distance here is an EXAMPLE assumption that you edit. None of it is real planning data, a standard, or advice.**

| Land use | Example assumption |
| --- | --- |
| Residential, low | 5 units/acre, 2.7 people/unit |
| Residential, medium | 18 units/acre, 2.3 people/unit |
| Residential, high | 60 units/acre, 1.9 people/unit |
| Commercial | 30 jobs/acre |
| Industrial | 12 jobs/acre |
| Civic | 20 jobs/acre |
| Parcel size | 200 ft × 200 ft (about 0.92 acre) |
| Walk score | Full marks within 400 ft, zero beyond 2,640 ft (half a mile) |

How it is calculated:

- Residents = parcel acres × units per acre × people per unit. Jobs = parcel acres × jobs per acre.
- Park space per resident = park acres in square feet ÷ residents.
- Road share = road parcels ÷ all parcels.
- Walkability: for each residential parcel, the grid distance to the nearest commercial parcel and the nearest park. Each scores 100 inside the "full" distance and falls in a straight line to 0 at the "zero" distance. Shops count 60% and parks 40%. The city score is weighted by how many people live in each parcel.

## Limitations

- Walkability is a simple heuristic. Distances are straight grid distances between parcel centers. They don't follow streets, hills, barriers or crossings, and it isn't the commercial Walk Score.
- Roads are just parcels. There is no street network, traffic, transit, or utilities.
- One parcel holds one use. Mixed-use buildings, lot coverage, height limits, floor-area ratio and setbacks aren't modelled.
- Parks and roads don't add jobs or people. Houses and jobs don't depend on each other.
- It's a thinking tool for comparing ideas, not a zoning proposal or a forecast.
- localStorage is per browser and per device. Save JSON if you want a backup.

## Run it locally

No build step and no dependencies. From this folder:

```
python3 -m http.server
```

Open http://localhost:8000. Run the logic tests with `node test-city.mjs` (or `npm test`).

## Files

- `city.js`: the pure logic (land uses, painting, stats, walkability, save/load validation, CSV).
- `app.js`: the canvas, input and UI.
- `test-city.mjs`: tests for `city.js`.

Fonts (Source Sans 3 and Source Serif 4) are self-hosted under the SIL Open Font License, in `fonts/`.

Built by Andrei Sava. [thaeta.us](https://thaeta.us)
