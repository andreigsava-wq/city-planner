# Urban development toolkit: shared file formats

Three browser apps hand data to each other as small JSON files that you download and then load. Nothing is uploaded and nothing goes over the network.

```
Home Design Planner ──building-type.json──▶ City Planner ──site-summary.json──▶ Infrastructure Estimator
   one building type                          zones, streets, units, jobs         streets and utilities, cost per DU and per acre
```

| App | Writes | Reads |
| --- | --- | --- |
| [Home Design Planner](https://andreigsava-wq.github.io/home-design-planner/) | `urban-dev/building-type` ("Export for City Planner") | — |
| [City Planner](https://andreigsava-wq.github.io/city-planner/) | `urban-dev/site-summary` ("Export for Infrastructure Estimator") | `urban-dev/building-type` ("Import from Home Design Planner") |
| [Infrastructure Estimator](https://andreigsava-wq.github.io/infrastructure-estimator/) | — | `urban-dev/site-summary` ("Import from City Planner") |

Every number in these files comes from **EXAMPLE assumptions** you can edit in the app that wrote it. None of it is real data, a forecast or a quote.

## Rules that apply to both formats

- `schema` (string, required) names the format. A file with another `schema` is refused with a message.
- `version` (integer, required) is the format version. The building type, the site summary and the scenario comparison are version **1**. A reader accepts every version from 1 up to the newest one it knows. A newer file is refused with "update the app" instead of being half-read. A missing or non-integer version is refused.
- Lengths are in feet, areas in square feet unless the name says acres, and money in US dollars with no currency symbol.
- Readers clean every number: a negative, blank, `null`, `true`/`false` or non-numeric value becomes 0 (or the field's default), and values are clamped to sane limits.
- Unknown extra fields are ignored, so a writer can add fields without breaking older readers. Removing or changing the meaning of a field needs a new version.

## `urban-dev/building-type`, version 1

Written by the Home Design Planner from the current plan. Read by the City Planner, which turns it into the "Building" land use.

| Field | Type | Meaning |
| --- | --- | --- |
| `schema` | string | `"urban-dev/building-type"` |
| `version` | integer | `1` |
| `source` | string | `"home-design-planner"` |
| `name` | string | Building type name, up to 60 characters |
| `footprintSqFt` | number | Ground-floor footprint: the union of all rooms, overlaps counted once. Must be above 0 |
| `floors` | integer | Floors that repeat the same plan, 1 to 200 |
| `grossFloorAreaSqFt` | number | `footprintSqFt × floors` |
| `units` | integer | Dwelling units in one building, 0 to 5,000 |
| `estimatedCost` | number | Rough cost of one building: GFA × base $/SF × finish multiplier, plus contingency |
| `costBasis` | object | The EXAMPLE rate, finish level, multiplier and contingency % used, for reference |

Example:

```json
{
  "schema": "urban-dev/building-type",
  "version": 1,
  "source": "home-design-planner",
  "name": "Townhouse row",
  "footprintSqFt": 780,
  "floors": 3,
  "grossFloorAreaSqFt": 2340,
  "units": 4,
  "estimatedCost": 386100,
  "costBasis": { "note": "EXAMPLE assumptions, not market data", "baseRatePerSqFt": 150, "finish": "standard", "finishMultiplier": 1, "contingencyPercent": 10 }
}
```

How the City Planner uses it: buildings per acre = 43,560 × lot coverage ÷ `footprintSqFt` (lot coverage is set in the City Planner, EXAMPLE 35%). Then units = buildings × `units`, floor area = buildings × `grossFloorAreaSqFt`, cost = buildings × `estimatedCost`. Building counts can be fractional because this is a density estimate, not a lot layout.

## `urban-dev/site-summary`, version 1

Written by the City Planner from the whole map. Read by the Infrastructure Estimator.

| Field | Type | Meaning |
| --- | --- | --- |
| `schema` | string | `"urban-dev/site-summary"` |
| `version` | integer | `1` |
| `source` | string | `"city-planner"` |
| `note` | string | Reminder that the numbers come from EXAMPLE assumptions |
| `grossAcres` | number | All land on the map, streets included |
| `netDevelopedAcres` | number | Land that is not street right-of-way, park or left empty |
| `parkAcres` | number | Park land |
| `streetLengthFt` | number | Approximate centreline length of streets |
| `streetRowWidthFt` | number | Street right-of-way width used |
| `intersections` | integer | Street squares where three or four streets meet |
| `dwellingUnits` | integer | Estimated homes |
| `population` | integer | Estimated residents |
| `jobs` | integer | Estimated jobs |
| `buildingFloorAreaSqFt` | number | Estimated floor area of all buildings |
| `landUse` | array | Land-use mix. One entry per use that has area: `id`, `label`, `acres`, `percent` (share of gross acres, to 0.1, adjusted so the list adds to 100), `cells` (parcel squares). Street acres are the right-of-way, not the whole street square. Added without a version bump: older readers ignore it |
| `buildingTypes` | array | One entry per building type placed on the map (empty if none), see below |

Each `buildingTypes` entry: `name`, `source`, `count` (buildings, can be fractional), `units` (dwelling units of that type), `footprintSqFt`, `floors`, `unitsPerBuilding`, `estimatedCost` (all buildings of that type).

How the Infrastructure Estimator uses it: street length becomes the street length and the water, sanitary sewer and storm drain lengths; `intersections`, `dwellingUnits` and `grossAcres` fill in their fields; line items are generated from the example unit costs. Cost per dwelling unit = total ÷ `dwellingUnits`, per acre = total ÷ `grossAcres`. Building types are listed with their building cost per DU next to the infrastructure cost per DU (infrastructure per DU ÷ (infrastructure per DU + building cost per DU)). The estimator does not read `landUse`; that list is there for people comparing plans.

## `urban-dev/scenario-comparison`, version 1

Written by the City Planner when you export a comparison of two saved plans. The Infrastructure Estimator does not read this file whole. Each of `baseline.siteSummary` and `alternative.siteSummary` is a complete `urban-dev/site-summary` (version 1), so either one can be saved on its own and imported there.

Change is **alternative minus baseline**. A `null` change means one side has no ratio to subtract (no homes, so no jobs per home, park acres per 1,000 residents, or walk score).

| Field | Type | Meaning |
| --- | --- | --- |
| `schema` | string | `"urban-dev/scenario-comparison"` |
| `version` | integer | `1` |
| `source` | string | `"city-planner"` |
| `note` | string | Reminder that the numbers come from EXAMPLE assumptions, and that `streetLengthFt` is the road, water, sewer and storm length |
| `baseline`, `alternative` | object | One saved plan: `name`, the same counts as a site summary (`population`, `jobs`, `dwellingUnits`, `grossAcres`, `streetLengthFt`, `intersections`, …), `landUse`, `walkScore`, and `siteSummary` |
| `delta` | object | Alternative minus baseline for those counts. `jobsPerDwellingUnit`, `grossDensityDUA`, `parkAcresPer1000` and `walkScore` are included |
| `landUse` | array | One row per use present on either plan: `id`, `label`, `baselineAcres`, `alternativeAcres`, `deltaAcres`, `baselinePercent`, `alternativePercent` |
| `infrastructure` | object | `streetLengthFt`, `intersections`, `dwellingUnits` and `grossAcres`, each as `{ baseline, alternative, delta }`. These are the quantities that change a road, water and sewer estimate |

Example shape, with numbers omitted:

```json
{
  "schema": "urban-dev/scenario-comparison",
  "version": 1,
  "source": "city-planner",
  "baseline": { "name": "Baseline", "population": 0, "jobs": 0, "streetLengthFt": 0, "landUse": [], "siteSummary": { "schema": "urban-dev/site-summary", "version": 1 } },
  "alternative": { "name": "Alternative", "siteSummary": { "schema": "urban-dev/site-summary", "version": 1 } },
  "delta": { "population": 0, "jobs": 0, "streetLengthFt": 0 },
  "landUse": [],
  "infrastructure": { "streetLengthFt": { "baseline": 0, "alternative": 0, "delta": 0 } }
}
```

## Where the code is

- Writer, building type: `buildingType()` in `home-design-planner/plan.js`
- Reader, building type: `parseBuildingType()` and `applyBuildingType()` in `city-planner/city.js`
- Writer, site summary: `citySummary()` in `city-planner/city.js`
- Writer, scenario comparison: `captureScenario()`, `scenarioReport()` and `compareScenarios()` in `city-planner/city.js`
- Reader, site summary: `parseSiteSummary()` and `applySiteSummary()` in `infrastructure-estimator/cost.js`

Each repository has a copy of this file. Keep them the same. This copy is the one that adds `landUse` and `urban-dev/scenario-comparison`. The copies in the Home Design Planner and the Infrastructure Estimator should be updated to match the next time those repos are edited. A site summary that includes `landUse` still imports in the estimator, which only reads the fields it knows.
