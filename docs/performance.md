# Performance of the weekly tick

How the weekly tick scales with the population (background: #451). The benchmark is
`test/stats/populationBenchmark.test.ts`; it changes no game code.

## Running it

The benchmark is not part of `npm test`; it has its own config and needs no environment
variable:

```sh
npx vitest run --config vitest.benchmark.config.ts
```

It runs the sizes 10,000, 100,000, 300,000 and 1,000,000 residents and the strict test (the
median tick of 100,000 residents must be at most 50 ms; it fails while the tick is slower).
Each size prints its per-week lines, the time of the setup and a table. A size stops after 90
seconds (checked between two weeks, so one tick can run over), reports the weeks measured so
far and does not fail.

Useful variants:

- One size only: `-t "100,000 residents"` (10,000, 100,000, 300,000 or 1,000,000); the strict
  test: `-t "strict budget"`.
- More heap and an exact heap figure (the benchmark calls `gc()` before it reads the heap if
  it exists): `NODE_OPTIONS="--expose-gc --max-old-space-size=8192"`.
- Run it on a quiet machine, the numbers are wall-clock times.

## What is measured

Per size the benchmark builds a synthetic city in fresh module state (`vi.resetModules()`):

- Residents through the roster API (`game.setPopulation` creates them in the roster of
  `populationTick.ts`; then ages and `parentIds` are set on the roster): 45 % of the units are
  families (two adults aged 25-55 and one to three children aged 0-17 with `parentIds`), 20 %
  are retiree couples (65-95), the rest are single adults (18-64). The seed is fixed.
- A board that `expandBoard()` has widened until it has room for all buildings; the buildings
  are spread evenly over the tiles around the camp, so every neighborhood has all kinds.
- Homes: test-only buildings of type `AppartmentBuilding` with 300 places each (like the high-rise), enough for
  105 % of the residents (so the growth phase has room to add residents).
- One school (20 places, two teachers) per 500 residents, one community garden per 1,000, one
  playground per 2,000 and one supermarket per 5,000 residents. The supermarkets also carry a
  test-only food storage of 10^12 and the stock is granted, so nobody ever goes hungry.
- 1 warm-up week, then 5 measured weeks; `calculateWeek()` followed by `recordStatistics()`, as
  `App.tsx` runs them. Math.random is seeded.

The phases are timed from outside, without touching `src/`: `vi.mock` wraps the phase functions
that `game.ts` imports and adds up their run time per tick.

| Phase        | What is timed                                                                                                                   |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| aging        | `ageResidents` (deaths, graduation, homes)                                                                                      |
| feeding      | `feedResidents` (hunger or growth, births, homes)                                                                               |
| schools      | `staffSchools` (teachers, enrollments, reports)                                                                                 |
| leisure      | `updateLeisureAccess` (food access and leisure assignments)                                                                     |
| satisfaction | `getSatisfactionResidents` and `calculateSatisfaction`; the tick asks for the satisfaction several times, the figure is the sum |
| statistics   | `recordStatistics` (age bands, life stages, history)                                                                            |
| production   | energy, food, construction and other productions, theaters (`productionTick.ts`)                                                |
| tick         | `calculateWeek()` plus `recordStatistics()`; not the sum of the rows, the rest is untimed glue (e.g. `getState`, ecology)       |

Not timed separately: the `updateHomes` calls inside aging and feeding (they are part of those
rows) and the regrowth of cleared land.

Caveat: with 5 % free places the growth of the city is used up in the first one or two weeks, so
the later measured weeks do little work in `feeding`. The maximum of `feeding` and the city size
after the run show the growth. All other phases work on the full population in every week.

## Results with 300-place homes (#792)

Measured on 2026-12-28 in the agent environment (Node, Linux, `npx vitest run --config
vitest.benchmark.config.ts`), after `hasFinishedBuilding` in `game.ts` became a set computed
once per board version. Median of the 5 measured weeks, in milliseconds:

| Phase        | 10,000 | 100,000 |
| ------------ | -----: | ------: |
| tick         |  418.5 | 15221.6 |
| aging        |   41.9 |   380.1 |
| feeding      |   10.4 |    99.4 |
| schools      |   52.2 |  2728.9 |
| leisure      |  126.3 |  6571.9 |
| satisfaction |  134.0 |  1313.8 |
| statistics   |   11.8 |    94.7 |
| production   |   27.5 |  3852.8 |

Setup of the city: 0.4 s (10,000) and 0.8 s (100,000), heap after setup 13 MB and 32 MB. The
300,000 and 1,000,000 sizes were not run for this table. The older table below used homes of
2,500 places and is not comparable.

## Results after the lookup once per home (#793)

`getReachDistance` in `population/reach.ts` keeps the distance from a home to a site (by site
and shape) from week to week and drops the lists when the network version changes; a site
farther than `BIKE_REACH` plus the footprint margin in hexes is not looked at, and
`getForestDistance` is kept per home as well. All residents of a home share the list. Same
environment and command as above, median of the 5 measured weeks, in milliseconds:

| Phase        | 10,000 | 100,000 |
| ------------ | -----: | ------: |
| tick         |  362.1 | 11226.9 |
| aging        |   38.0 |   380.5 |
| feeding      |    8.9 |   102.1 |
| schools      |   43.4 |  2013.7 |
| leisure      |   85.4 |  3297.3 |
| satisfaction |  118.7 |  1318.3 |
| statistics   |    9.6 |    94.0 |
| production   |   27.6 |  3827.2 |

Setup: 0.2 s (10,000) and 1.1 s (100,000), heap 13 MB and 48 MB. Schools and leisure got
faster (2.7 s to 2.0 s and 6.6 s to 3.3 s at 100,000); the remaining cost there is the loop over
all sites per resident, the lookup by tile is the next step.

## Results after the satisfaction and ecology are kept (#794)

`getSatisfactionReport` and `getEcology` in `game.ts` keep their result until an input changes:
the week, the board version, a cut of a stand (`getStandsVersion` in `forestStands.ts`), the
population version (`getPopulationVersion` in `populationTick.ts`, raised by every function that
changes the roster, the homes, the school places or the leisure access), the work share, the food
factor and the work noise. A week now computes the satisfaction twice (at the start for the growth,
at the end for the work efficiency); `getState()` and the other calls in between use the stored
report. The age of every resident is computed once per week (`src/population/ages.ts`, a table per
week keyed by resident ID and valid for the birth date it was computed from) and used by all
phases; deaths, graduation and new hobbies only look at the residents who have a birthday with the
week (`getBirthdays`). Same command as above (environment of the CI runner, not the Apple M5 Pro
of the tables above), median of the 5 measured weeks, in milliseconds, both sizes in one run:

| Phase        | 10,000 | 100,000 |
| ------------ | -----: | ------: |
| tick         |  174.8 | 10146.9 |
| aging        |   10.6 |   152.1 |
| feeding      |    3.7 |    65.1 |
| schools      |   28.2 |  1403.9 |
| leisure      |   45.8 |  2289.1 |
| satisfaction |   35.1 |   423.6 |
| statistics   |    6.7 |    61.1 |
| production   |   28.9 |  5639.4 |

The earlier #794 numbers (satisfaction 61.7 / 809.7 ms) came from a different machine, so only the
ratios between the phases compare. Running two sizes in one process failed the second size in
`getFoodProduction` (a building without a report): the benchmark registered its phase mocks with
a hoisted `vi.mock`, whose module survives `vi.resetModules`, so the second size ran on the state
of the first. The mocks are now registered for every size with `vi.doMock`.

## Results after the list of residents per home (#795)

`Assignments` in `src/engine/housing.ts` keeps, besides the home of each resident, the IDs of the
residents of every home in arrival order, updated by every `set`, `delete` and `clear`.
`countOccupants` (energy of the homes in `productionTick.ts`), `getOccupants` (panel) and `addGrowth`
(births) read the list instead of going through all assignments. `assignHomes` checks the lists of
the homes (departed residents, lost places), goes only through the residents without a home and
looks for a free home in the list of homes with a free place. Who lives where is unchanged
(`weekCharacterization` untouched). Same command and environment as above, median of the 5
measured weeks, in milliseconds, one size per run:

| Phase        | 10,000 | 100,000 |
| ------------ | -----: | ------: |
| tick         |  155.1 |  4401.5 |
| aging        |   10.9 |   135.0 |
| feeding      |    2.8 |    41.9 |
| schools      |   32.9 |  1438.1 |
| leisure      |   46.5 |  2233.8 |
| satisfaction |   34.5 |   402.2 |
| statistics   |    7.7 |    57.5 |
| production   |    7.2 |    14.4 |

Production fell from 28.9 / 5639.4 ms (#794): the energy of the homes counted the residents of
every home by going through all assignments (homes x residents).

## Results after the compact columns (#797)

`Roster` in `src/population/residents.ts` stores birth date, arrival age, hobby, parents, school
weeks and qualification in typed columns, one slot per resident; the slots of residents who
left are filled again (a test lets 100,000 residents come and go with a constant capacity).
Name, clothing and skin are derived from the ID and the seed of the game (`getLook`) and are not
stored. `Resident` objects are created on demand and kept per slot until the slot changes (the
leisure cache compares them by identity); `roster.residents` is the same list until something
changes. The home stays in `Assignments` (`housing.ts`). One run of the 100,000 size (the agent
environment, one size per run, without `--expose-gc`, so the heap figure still holds garbage
and is not comparable to the older heap numbers), median of the 5 measured weeks, in
milliseconds:

| Phase        | 100,000 |
| ------------ | ------: |
| tick         |  4689.8 |
| aging        |   154.3 |
| feeding      |    59.5 |
| schools      |  1528.5 |
| leisure      |  2339.1 |
| satisfaction |   473.2 |
| production   |    16.5 |

Setup 0.9 s, heap after setup 148 MB (not collected). The benchmark city keeps its shape: the
ages and parents of the synthetic residents are set through the roster API
(`setResidentBirthDate`, `setResidentParents`), so the children stay children and stay enrolled
(an earlier run of this section wrote to the `Resident` objects, which are only views of the
columns; the children turned back into adults and the schools phase looked cheap). With the
real shape the tick is 4689.8 ms against 4401.5 ms in #795 (+6 %); the two runs come from
different machines, so this is not a clean comparison, and the difference is within what the
machines differ by. The objects kept per slot are the part of the memory that is not compact
yet; #798 and #799 let the phases work on the columns.

## Results after age, food and satisfaction from the columns (#798)

Age and life stage (`getAges` in `ages.ts`: one `Uint16Array` per week, valid until a birth date
or a slot changes), birthdays (`getBirthdaySlots`), deaths, graduation, hobby redraw, food demand,
leavers (`getLeavers`), the age profile of the statistics, the workers and the residents handed to
the satisfaction (`getSatisfactionResidents`) read the columns of the roster and create no
`Resident` object; only residents with an event (a birth or a newcomer) get one. `addGrowth` looks
only at homes with a free place. The results are the same (`weekCharacterization` untouched; a test
compares them with a plain calculation with objects for 2,000 residents). The satisfaction still
builds one plain record per resident (not a `Resident`). Same command and environment as above,
one size per run, without `--expose-gc` (the 300,000 run stopped after 4 of 5 weeks), median of the
measured weeks, in milliseconds:

| Phase        | 100,000 | 300,000 |
| ------------ | ------: | ------: |
| tick         |  4003.2 | 20526.7 |
| aging        |    68.2 |   238.6 |
| feeding      |    53.8 |   221.3 |
| schools      |  1249.8 |  6616.6 |
| leisure      |  1936.3 | 10987.3 |
| satisfaction |   534.5 |  2130.5 |
| statistics   |     0.1 |     0.1 |
| production   |    15.3 |    42.5 |

Setup 0.8 s and 1.9 s, heap after setup 103 MB and 347 MB. Aging fell from 154.3 ms (#797) to 68.2
ms at 100,000 residents; statistics shows 0.1 ms because the age profile is already cached when
`recordStatistics` asks for it. Schools and leisure still go through `roster.residents` and
dominate the tick; they are the next step.

## Results after schools and leisure from the columns (#799)

`staffSchools`, the care centers and the leisure residents (`getLeisureResidents`) read the
columns of the roster (ages from `getAges`, hobby, birth date) and create no `Resident` object:
the weeks at school are added in the column (`addSchoolWeeks`), the students of a school are
collected as ID and school weeks, and `SchoolReport.students` makes the `Resident` objects only
when the panel of one school asks. The leisure data of the residents is kept per roster version
instead of per object identity. The sites a home reaches are decided once per home and reach, not
per child or resident (`getReachableByChild` in `schools.ts`, `allocate` in `leisure.ts`). Who
gets which place, the order and all reports are unchanged (`weekCharacterization` untouched; a
test compares 20 weeks for 2,000 residents with a plain calculation).

What is **not** done: the places themselves (`enrolled`, `waiting`, the kept site per hobby and
the leisure time) are still maps keyed by resident ID, filled only for residents who have a
place, and the leisure phase still builds one plain record per resident
(`LeisureResident`). Moving them into typed columns (school place, waitlist week, enrollment
order, kept site per leisure offer, leisure time; cleared when a slot is freed) is left to a
follow-up ticket; this change is only part of #799, which stays open for that work. Same command and
environment as above, one size per run, without `--expose-gc`, median of the measured weeks, in
milliseconds:

| Phase        | 100,000 | 300,000 | 1,000,000 |
| ------------ | ------: | ------: | --------: |
| tick         |  2132.4 |  7790.3 |   36095.7 |
| aging        |    95.6 |   283.6 |    1068.3 |
| feeding      |    79.4 |   244.0 |    1083.6 |
| schools      |   242.1 |   962.6 |    4670.9 |
| leisure      |   812.9 |  3611.6 |   19094.7 |
| satisfaction |   621.3 |  2163.2 |    8928.2 |
| statistics   |     0.1 |     0.1 |       0.1 |
| production   |    26.2 |    47.2 |     155.2 |

Setup 0.9 s, 2.6 s and 16.4 s, heap after setup 103 MB, 347 MB and 971 MB. The 1,000,000 size
now finishes a week (36 s; the 90 s limit allowed 2 of 5 weeks, so these are the medians of
those 2). The target of at most 1 s per week is **missed**: leisure (19 s) and satisfaction (9 s)
dominate and still work per resident. The 100,000 tick fell from 4003.2 ms (#798) to 2132.4 ms
(the machine of this run was about 15 % slower than the one of the #798 table).

## Results after the places in the columns (#952)

The kept school place, the week on the waitlist, the enrollment order, the kept site per kind of
leisure (twelve kinds) and the leisure time received are typed columns of the roster
(`Roster.places`, cleared when a slot is freed or filled again). `SlotMap` (`slotMap.ts`) is a `Map`
over those columns, so `schools.ts` and `leisure.ts` keep their rules; the kept sites carry a stamp
column, so they are still listed in the order in which they were taken (which `allocate` depends on).
The leisure phase works on columns (`LeisureColumns`: ID, hobby, age, home, reach, demand) and the
lists of sites per home; no `LeisureResident` object is built per resident (not by
`getLeisureResidents`, not by `updateLeisureAccess`, not by the idle checks of the venues and the
supermarket staffing). The satisfaction reads the school status and the leisure time from the
columns by slot. Who gets which place, the order and all reports are unchanged
(`weekCharacterization` and the 20-week comparison of `columnSchools.test.ts` untouched; the format
of the save is the same, only the order of the entries of the school places is by resident ID).
Same command and environment as above, one size per run, without `--expose-gc`, median of the
measured weeks, in milliseconds:

| Phase        | 100,000 | 300,000 | 1,000,000 |
| ------------ | ------: | ------: | --------: |
| tick         |  1979.5 |  7373.7 |   32928.6 |
| aging        |   164.8 |   542.5 |    2494.0 |
| feeding      |    59.5 |   198.8 |    1595.9 |
| schools      |   284.8 |  1050.0 |    4828.9 |
| leisure      |   682.5 |  2846.2 |   13391.8 |
| satisfaction |   533.7 |  1906.4 |    8320.2 |
| statistics   |     0.0 |     0.0 |       0.1 |
| production   |     7.8 |    20.8 |     124.7 |

Setup 1.0 s, 2.2 s and 11.6 s, heap after setup 124 MB, 223 MB and 972 MB. The 1,000,000 size
stopped after 90 s with 2 of 5 weeks measured. Against #799 the tick fell from 2132.4 to 1979.5 ms
(100,000), from 7790.3 to 7373.7 ms (300,000) and from 36095.7 to 32928.6 ms (1,000,000); leisure
fell from 812.9 to 682.5 ms, 3611.6 to 2846.2 ms and 19094.7 to 13391.8 ms. Schools did not get
faster (242.1 to 284.8 ms at 100,000): the map over the columns looks up the slot of an ID by binary
search, which costs about as much as the hash lookups it replaces. The runs come from different
machines, so the comparison is only rough. The target of at most 1 s per week is **missed**: leisure
(13 s) and satisfaction (8 s) still work per resident, and the aging (2.5 s) got slower at the
largest size.

## Results after only the changed tiles are computed (#800)

`board.ts` keeps the sum of the ecology (as tiles per ecology value), the number of tiles per
building type, the number of built tiles and the number of land tiles, and updates them when a
tile changes (placing, finishing, demolishing, clearing, regrowth, cut stands, stands that grow
up with the week). The ecology report compares only the tiles that changed since the last weekly
tick (`takeEcologyChanges`), the check whether the map grows reads the kept number of built tiles,
and the regrowth of cleared land and the stands that grow up look only at the tiles that need it.
A week without changes looks at no tile (`getTilesLooked`, tested in `test/engine/keptTiles.test.ts`,
which also compares the kept values with the full calculation `getTileEcologies` over 100 weeks).
The save format is unchanged (the baseline of the report is exported from the kept values).

The benchmark has a new test "empty map with N tiles" (forest only, no residents, the board
widened by `expandBoard()` to 2,791, 27,191 and 82,091 tiles). Median of 5 measured weeks of
`calculateWeek()` after 1 warm-up week, agent environment, command as above with
`-t "empty map"`:

| Tiles  | Tick (ms) |
| ------ | --------: |
| 2,791  |      37.1 |
| 27,191 |     295.1 |
| 82,091 |     924.2 |

The ecology no longer costs anything per tile (the full calculation `getTileEcologies` takes
about 32 ms at 27,191 tiles and was needed twice per week). The week still grows with the map: the
rest of the time is other scans of the whole board (for example `getState`, about 28 ms at 27,191
tiles, and the lists of the placed buildings, which are rebuilt when the board version changes);
they are not part of this change. The numbers before the change were not measured again here.

## Results (before #792)

Measured on 2026-12-06 with Node v24.10.0 on an Apple M5 Pro (`arm64`, 24 GB), otherwise idle
machine, `NODE_OPTIONS="--expose-gc --max-old-space-size=8192"`. Times in milliseconds, median
and maximum of the 5 measured weeks.

| Residents | Heap after setup |               tick median | tick max |
| --------- | ---------------: | ------------------------: | -------: |
| 10,000    |            12 MB |                     1,125 |    1,506 |
| 100,000   |            31 MB |                    88,600 |   89,906 |
| 1,000,000 |           216 MB | not finished after 16 min |        - |

Per phase (median / max, ms):

| Phase        |            10,000 |         100,000 | Factor of the median |
| ------------ | ----------------: | --------------: | -------------------: |
| aging        |       13.9 / 14.5 |   121.5 / 126.6 |                  8.7 |
| feeding      |     190.5 / 507.1 |   196.5 / 213.1 |                  1.0 |
| schools      |       38.2 / 42.1 | 15,104 / 15,466 |                  395 |
| leisure      |       18.9 / 21.5 |   231.0 / 234.4 |                 12.2 |
| satisfaction |     795.6 / 913.5 | 72,864 / 73,927 |                 91.6 |
| statistics   |         3.9 / 4.2 |     34.9 / 35.3 |                  8.9 |
| production   |         4.0 / 4.9 |     83.7 / 90.1 |                 20.9 |
| tick         | 1,124.6 / 1,505.5 | 88,600 / 89,906 |                 78.8 |

Strict mode: the median tick of 100,000 residents is 88.6 s against a budget of 50 ms, so the
strict run fails (about 1,800 times over budget).

### 1,000,000 residents

The 1,000,000 city could not be measured; it was run once and stopped by hand:

- Setting up the city took about 9.5 minutes (not profiled; probably `game.setPopulation`, which
  asks `hasFinishedBuilding` for every new resident, a scan of all buildings each time). Heap
  after setup: 216 MB, so the default heap is enough and `--max-old-space-size` was not needed.
- The first (warm-up) weekly tick had not finished after 16 minutes and was killed. The tick
  is one synchronous call, so no phase times exist.
- Extrapolation from the two smaller sizes, not a measurement: the quadratic satisfaction phase
  would take about 100 times the 73 s of 100,000 residents (about 2 hours), the schools phase
  at least as long, so one tick would take in the order of hours.

## Optimization (#497)

Indexes built once per tick replace searches over all residents inside loops:

- `satisfaction.ts`: `buildFamilyIndex` (minor children per parent, retirees) instead of a filter
  over all residents per adult.
- `populationTick.ts` (`staffSchools`): students and waiting children per school and the
  residents by ID are built once instead of per school.
- `schools.ts` (`updateEnrollments`): the enrolled children are grouped per school once.
- `populationTick.ts` (`addGrowth`): the residents are grouped per home once (instead of
  `getOccupants` per home), the households are sorted once (`findBirthHome` expects them sorted
  by placement) and a birth finds its household in a map instead of `find`.
- `schools.ts` (`getReachableByChild`): the reachable schools are computed once per child in
  `staffSchools` and passed to `countNearestChildren`, `updateEnrollments` and the waiting count.
- The students per school are collected with `push` instead of copying the list per student.

The agent environment does not allow running the benchmark: the command
`POPULATION_BENCHMARK=1 npx vitest run test/populationBenchmark.test.ts` (with the environment
variable as a prefix, also with `-t "10,000 residents"` and a pipe) was denied. So the
before/after table of the agent environment is **missing** and the table above (Apple M5 Pro,
before the optimization) is the only measurement.

Not yet optimized (reported, not measured): `getReachableSchools` still goes over all schools
for every child (children x schools, once per tick; a spatial lookup of schools by tile would
remove it). `getFamily` in `families.ts` is only used by the UI (`App.tsx`), not by the tick.

## Where it grows faster than linearly

Factor of the median from 10,000 to 100,000 residents (10x the residents and about 10x the
buildings; linear would be 10):

- **satisfaction (92x, about quadratic)**: 82 % of the tick at 100,000 residents. The known
  spots are `satisfaction.ts` (the parents and the retirees are searched per resident) and
  `families.ts`, which it uses (`filter`/`includes` over the residents).
- **schools (395x, worse than quadratic)**: 17 % of the tick. Children times schools in
  `getReachableSchools` per child, the `waiting` count per school over all children (each
  recomputing the reachable schools), and `find` in a loop over the roster for the students
  of every school in `populationTick.ts`. The number of schools grows with the population in
  this city, which makes it worse than quadratic.
- **production (21x)** and **leisure (12x)**: slightly superlinear, because the buildings grow
  with the residents (`some` over the leisure residents in `populationTick.ts`, rosters built
  per building) but both stay below 0.3 s at 100,000 residents.
- **aging (8.7x), statistics (8.9x)**: linear.
- **feeding**: see the caveat above; its quadratic part (`getOccupants` per home filters the
  roster, `households.find` per birth) only showed in the weeks with growth (fixed in #497).

The tick is dominated by the first two rows: removing the quadratic spots in satisfaction and
schools is the precondition for any larger city, cohorts or not.
