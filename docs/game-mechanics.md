# Game mechanics

This document explains how _Solar Punk City_ works, step by step. The game runs in weeks: one
week passes every second. Everything below happens once per week unless stated otherwise.

## 1. The board and the starting situation

- The board is a field of hexagonal tiles: a centre tile and 30 rings around it, 2,791 tiles in
  total.
- The board is bounded by four values: a tile is on it iff `-30 <= r <= 30`,
  `qMin <= q <= qMax` and `sMin <= s <= sMax` with `s = -q - r`. The start bounds are ±30, which
  gives exactly the hexagon above. The mountain edge (r = -30) and the sea edge (r = 30) never
  move.
- **Growth:** at the end of every week, if at least 25 % of the tiles of the board are neither
  forest nor river (buildings, construction sites, cleared land, the camp), the board grows by
  one step: the four slanted edges move outward by 5 tiles, so every row becomes 10 tiles longer
  (610 new forest tiles with three mature stands; the river does not change). At most one step
  per week and at most `MAX_EXPANSIONS = 40` steps in total (at most 461 tiles wide, 27,191
  tiles, about 23 km²). The camera, the mountains and the sea follow the growing board. A light
  haze (linear fog from 150 to 450 units from the camera) hides the far distance; nothing
  farther than 450 units is drawn. Ecology is the average
  over all tiles of the current board.
- At the start every tile is covered by forest, except the centre tile, which holds the
  **settlers' camp**, and the **river**.
- The river flows across the whole board from the mountain edge (top) to the sea edge (bottom)
  in a gentle S-curve. It is one tile wide, always the same in every game, and passes the camp a
  few tiles to the east. River tiles cannot be built on or over, so you have to plan around the
  river. Like forest it has an ecology value of +1, so it does not change the ecology at the
  start. It produces and needs nothing.
- The settlement starts with **2 residents**, **0 wood** and **0 food**. It has no wood storage
  yet, so the wood capacity is 0 (see section 2).
- The camp houses the 2 first settlers and feeds them on its own: it produces 2 food per week
  (reduced by the harvest factor, section 5) and needs no labor, so both settlers are free to
  build from the first week on. New residents only move in where there is more housing (see
  section 5), so for growth you need real housing and food buildings.
- The camp can be built over like a forest tile; it gives no wood back. Afterwards its housing
  and food production are gone (no resident moves out).

### Sea and mountain areas

The hex grid continues beyond the sea edge and the mountain edge. Every position belongs to one
area: `land` (the board), `sea`, `mountain` or none.

- A **sea tile** lies completely in the water of the sea for the current board size (about 1,350
  tiles on the start board, about 13,000 on the full one). Beach and river mouth are not sea tiles.
- **Mountain tiles** are the three rows directly behind the mountain edge (r = -31 to -33), as
  far as the edge row reaches. The valley of the river (the tiles within one tile width of the
  river's first tile) is left out.
- Mountain tiles are rocky ground: every free one carries 3 to 6 grey boulders (always the same
  for a tile). They give way to a construction site or a building and return when the tile is
  emptied; finished buildings there stand on grey rock, construction sites on bare soil. Boulders
  are scenery only; they cannot be tapped.
- When the board grows both areas grow with it; a tile never leaves its area.
- A building definition can name the area it needs (`area`; without one it is `land`). Its whole
  footprint must lie in that area and be free. The pumped storage plant uses it: its seven tiles
  fill the three mountain rows (center on r = -32), so two plants fit side by side. The ground of
  the three mountain rows is flat at tile height; the slopes begin behind them. It is in the power
  network when it touches a building on the edge row or is linked by pylons.
- Sea and mountain tiles hold no forest and exist in the state only while something stands on
  them. Demolishing or cancelling leaves an empty tile, no cleared land. They count neither for
  the growth of the board nor for the ecology, and nobody walks on them. A building there touches
  land buildings across the edge like any neighbor (power networks connect).
- For all ways (workers, deliveries, walking figures) a building there counts as standing on the
  nearest tile of the edge row.

## 2. Resources

| Resource | What it is                                                                                                     | What it is used for                                                                                        |
| -------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Wood     | Comes from woodcutters (which harvest the forest around them) and from clearing forest. It is kept in a stock. | Used up week by week while a building is under construction (section 4), and sawn into planks by sawmills. |
| Planks   | Come from sawmills (2 planks per sawmill per week). They are kept in a stock.                                  | Used up week by week while an apartment building or an agro-industrial farm is under construction.         |
| Food     | Comes from farms. It is kept in the stores of the food producers and of the supermarkets.                      | Every resident eats 1 food per week.                                                                       |
| Labor    | Equals the number of residents. Every resident is one worker per week. It is **not** stored.                   | Staffing farms, constructing buildings, sawing planks and working in forests (for wood).                   |

**Storage.** Wood, planks and food need a place to be stored. The capacity for wood is the sum of
the storage of all finished buildings: every wood storage adds 100 wood, without any wood storage
the capacity is 0. The capacity for planks works the same way: every finished sawmill adds 20
planks, without a sawmill it is 0. The capacity for food too: every finished supermarket adds 100
food, and every finished building that produces food has a **store of its own** for two weeks of
its full harvest (twice its weekly food maximum in perfect condition, without weather, work
efficiency and ecology): settlers' camp 4, organic homestead 6, farm 40, agro-industrial farm 120,
vertical farm 600 (1,200 with extra floors). A farm without a supermarket therefore keeps its
surplus food for the next week. The food in the game state is the sum of the stocks in the
buildings plus a remainder that belongs to no building (granted food); the capacity is the sum of
the capacities of all finished buildings. New food goes to the stock of its producer first, then
to the other stores in placement order; what fits nowhere is lost. The residents eat from the
remainder first, then from the stores in placement order. Demolishing a building, building over it
or removing a ground-floor supermarket **loses the food that lies in it** (the demolition preview
shows that loss); unlike wood it does not move into other stores. The wood, plank and food stocks
never exceed their capacity. Other resources are not capped yet. The top bar always shows wood as `stock / capacity` (for example `3 / 100`); with a
capacity of 0 the entry is shown in the error style. Planks are shown right after the wood in the
same way (for example `12 / 20`), but only while the plank capacity is above 0. Food is shown as
the stock, the capacity and the weekly balance (for example `40 / 100 (+2/wk)`); it is in the
error style while the balance is negative.

**Rubble and scrap.** Concrete and steel are not lost when a building is demolished. A finished
building gives back 70 % of its concrete as **rubble** (2.3 t of rubble per concrete, 1 rubble =
1 t) and 90 % of its steel as **scrap** (1 scrap = 1 t); a high-rise (600 concrete, 120 steel)
gives 966 rubble and 108 scrap. The same applies to the steel of its finished extensions, both
when an extension is removed and when the building is demolished. Only **recycling yards** have
room for them (2,500 rubble, 300 scrap and 100 stone each): what does not fit into the finished
yards of the city is lost, so without a yard everything. The demolition preview names what is
saved and what is lost. Wood and planks come back as before, a cancelled construction site gives
its delivered material back unchanged (not as rubble) and building over a finished building
gives no rubble. When a yard is demolished, the rubble, scrap and stone above the remaining
capacity are lost, with the same warning as for other storages.

**Energy.** Energy is a weekly flow like labor: it is **not** stored, what is not used in a week
is lost. Hydro power plants produce it, sawmills and agro-industrial farms use it. The top bar
shows it as `used / produced` (for example `6 / 10`) as soon as energy is produced or needed; the
entry is shown in the error style while a building gets no energy. See section 6 for the rules.

Unused labor is lost at the end of the week. The labor shown in the status bar is the labor that
was left over after all work of the last week.

## 3. Placing a building

1. Choose a building in the menu. The details panel shows what it costs and what it does.
2. Hover over the map: a ring shows the tiles the building will cover (1, 7 or 19 tiles). The
   ring is red where the building cannot be placed.
3. Click (or tap twice on a touch screen) to place it.

A click on a place with a red ring (on a touch screen the second tap on the same place; the first
only moves the ring there) builds nothing
and opens a dialog "{building} cannot be built here" with one reason and an OK button; OK and
Escape close it, the building stays selected and the game keeps running. If several reasons apply
only the first is shown, in this order: 1. the footprint is not completely in the area of the
building (land, sea or mountains), 2. the special site rule (hydro power plant on the river,
bridge site, first row or finished mine for the iron mine and finished quarry for the quarry, waterworks next to the river), 3.
buildings or construction sites in the way (named, a hydro power plant or bridge on another one
counts here) or the river, 4. too little distance to the next large or offshore wind turbine.
The ring is red exactly when there is a reason (`getPlacementObstacle` in `game.ts`). No dialog
opens without a selected building, where the ring is hidden, for the tap that only closes the
phone menu, after a pan, rotation or zoom, and for the second tap of a double click that has
just placed the building (a blocked tap within 1 second on its footprint).

The footprint of a building is its tiles: 1, 7 (a tile and its six neighbors) or 19, or 3. The
three tiles of a building of size 3 touch each other around one hex corner; the triangle points
up or down, so every corner has exactly one triangle of each kind. A placed triangle is
identified by its westernmost tile and its orientation. All tiles of the footprint must be on
the board and free; if one is blocked, the whole placement is. Clearing, recycling, construction,
demolition, ecology, reach, routes, work places and visits treat the three tiles like any other
footprint, and any of the tiles leads to the building. No building has this size yet.

What happens when you place a building:

- No wood or planks are paid when placing, and the stock is not checked. The wood or planks of a
  building under construction are delivered week by week (see section 4).
- Every forest tile under the building is cleared and gives you **3 wood**. For a building that
  is built from wood, this wood goes into the wood supply of the new construction site first, up
  to the wood cost of the building. Only the rest goes into the wood stock and has to fit into
  the storages (see below). A building that is built from planks cannot use wood, so all the
  cleared wood goes into the wood stock: an agro-industrial farm on 19 forest tiles needs room
  for 57 wood.
- A sawmill that is built over gives back **7 wood** per tile like cleared forest. Its plank
  storage is gone at once, and planks above the new capacity are lost.
- The building is not finished yet. It becomes a construction site (see section 4).
- A building that has a wood cost but needs no construction work is paid in full when it is
  placed and is finished at once. A building with neither wood cost nor work (the wood storage)
  is finished at once and costs nothing.

Building is **not possible** if

- the building type is still locked (see "Achievements and locked buildings" below),
- part of the building would lie outside the board,
- part of the building would lie on a tile that already holds a building, or a construction site
  (only forest can be cleared; the river cannot be built over), or
- it is an iron mine or a quarry that is not in the mountains (area `mountain`: land tiles never
  accept it) or in neither the first mountain row directly behind the edge nor next to a finished
  building of its own kind (one under construction does not count, and a finished mine does not
  count for a quarry or the other way round; in the first row both can stand side by side). The
  rule is checked only when placing: if a mine or quarry is demolished later, the others keep
  working, and a finished one still allows new ones next to it. Mines, quarries and pumped storage
  plants share the three mountain rows; a tile holds only one of them, or
- other resources than wood and work that the building costs are missing, or
- the wood in your stock plus the cleared wood that the site does not take (the cleared wood
  minus the wood cost, never less than 0) would be more than the wood capacity (including the
  storage of the building that is placed). The ring is red in this case. A wood storage can
  therefore always be placed on forest as long as its own 100 capacity makes room for the cleared
  wood.

The work and the wood needed for the construction are **not** checked when placing and nothing is
taken from any stock: the residents do the work over the following weeks and the wood arrives
week by week.

### Achievements and locked buildings

Building types become available step by step. A resource is **achieved** once the settlement has
had a finished building that produces it: **planks** by the first finished sawmill, **energy**
by the first finished energy producer (solar field, wind turbine, hydro power plant). Wood, food
and labor are achieved from the start. A construction site achieves nothing, and an achievement
is **permanent**: demolishing or replacing the last sawmill or power plant locks nothing again.

A building type is **unlocked** when every resource in its cost (planks) and in its consumption
(energy, planks) is achieved. The rule is derived from the building definitions. At the start
this locks the apartment building (needs a sawmill), the sawmill (needs a power plant), the
agro-industrial farm (needs both) and the hydro power plant (needs planks and concrete, i.e. a
sawmill and a concrete plant). Locked types stay visible in the build menu, disabled and with
a lock instead of the cost; hovering or focusing the entry shows what is needed. Existing
buildings and sites are never affected.

The pylon (see section 6) is the one type with an extra condition: it needs the achievement
**energy** although it neither costs nor consumes energy. It is locked until the first power plant
is finished; the lock reason names energy like for any other type.

### City size

The city has a size by its number of residents: **Camp** (from 0), **Settlement** (100),
**Village** (1,000), **Town** (10,000), **City** (100,000) and **Metropolis** (1,000,000). The
size rises when the population is at least the number of a size after a weekly tick and never
falls back, also when the population shrinks. The game starts as a camp. Each size from a
settlement on is announced once in the achievement dialog (smallest first, after energy and
planks); a size unlocks no buildings. The size is shown in the date button on desktop, in the
population dropdown and in the population tile of the statistics.

## 4. Construction

- A newly placed building is a **construction site**. It needs a certain amount of work, counted
  in worker-weeks: one resident working for one week does one worker-week of work.
- Every building has a **maximum number of builders per week**. More residents than that cannot
  work on the same site at the same time.
- Most buildings are built from wood, the apartment building and the agro-industrial farm are
  built from **planks** (no building needs both). Everything said here about wood holds for the
  planks of these buildings, too; the wood stock is replaced by the plank stock.
- Each construction site has its own **material supply**. It holds at most the wood (or planks)
  the site still needs (the cost minus what has already been used up). The supply of a wood site
  starts with the wood from the cleared forest (section 3); the supply of a plank site starts
  empty.
- Every worker-week needs material: the cost divided by the work of the building. This is the
  **wood per builder-week** (a farm: 25 wood for 24 worker-weeks, about 1.04 wood per
  builder-week) or the **planks per builder-week** (an apartment building: 6 planks for 20
  worker-weeks, 0.3 planks per builder-week). The details panel shows it.
- Each week the available residents are assigned to the construction sites, **oldest site
  first**. A site gets as many builders as the maximum allows, but never more than the work it
  still needs, never more than the residents that are still free, and never more than its
  material allows: the material in its own supply, divided by the material per builder-week and
  rounded down. Free residents move on to the next site.
- Builders use only the material that is **on the site**. The site orders what its supply still
  lacks (see "Yards and orders" below); the stock is never used directly. In the last week of
  work the site uses exactly the material it still needs, so in total it uses exactly its cost
  (an apartment building: exactly 6 planks).
- A site that gets no builder only because of missing wood or planks is **waiting for
  material** that week. Sites keep their supply and their progress, also during hunger.
- Wood comes to a site from the cleared forest (when placing) and by orders from the yards of
  woodcutters and camps and from the wood storages; planks come by orders from the plank stock of
  the sawmills (section 5). The material in site supplies does not count to the stocks or to
  the capacities.

### Yards and orders

- Woodcutters and settlers' camps have a **yard** for 10 wood. Their wood goes there first. The
  yard counts neither for the wood stock nor for the capacity. A woodcutter or camp whose yard
  is full **pauses** (its workers stay free) until the wood is ordered. Sawmills put their planks
  into their own plank stock (20) and pause when the plank storage is full.
- Material is **ordered** by the places that need it, in this order: construction sites and
  extensions (oldest first) for the material they still need, then the sawmills (enough wood for
  one week, 4 wood), then the steelworks (ore), then the concrete plants (stone), then the wood
  storages (for wood from the yards, up to their free space).
- Industrial goods are delivered like wood and planks, on foot, by cargo bike and by freight train (see "Freight trains").
  A construction site orders its wood or planks and also the **steel** and **concrete** of its
  cost; they come from the steel and concrete stocks of the steelworks and concrete plants, are
  kept in the own supply of the site and are used up with the work like the planks. A site works
  only with material that has arrived, and the site report names what is missing (for example
  "planks and steel": the site waits until both are there). Demolishing or cancelling a site gives
  back the steel and concrete in its supply. A **steelworks** orders its **ore** from the ore
  stocks of the mines and a **concrete plant** its **stone** from the stone stocks of the
  quarries and recycling yards. Each keeps a supply for the delivery time plus one week of its
  consumption (a steelworks 30 ore per week, a concrete plant 46 stone); a plant whose supply does
  not cover a week does not work in that week, as without material. A steelworks within 4 steps of
  a mine gets its ore at once without carriers; 40 steps away the ore comes on foot (2 per
  carrier) or by bike (10 per bike). The hydrogen for steel is not transported. Granted material
  that lies in no stock goes into these supplies like granted wood.
- Producers put their output into their **own stock** only (mine: ore 100, quarry: stone 100,
  steelworks: steel 100, concrete plant: concrete 100, recycling yard: stone 100) and **pause**
  when it is full (status "not needed", their workers stay free); the other producers go on. This
  holds for the stone of the recycling yard and the steel made from scrap, too.
- The source of an order is the best one by the rules of transport (fewest worker-weeks per
  unit, then shortest time, then the older building) among the yards, the sawmill plank stocks
  and the wood storages that hold the material. A destination without a route gets nothing.
  Wood that belongs to no building (granted wood) can be used by every site and sawmill.
- The **delivery time** depends on the distance in steps (edge lengths over the paths between the buildings): up to 4 steps a
  delivery is free and arrives at once, in the same week. Farther it is a **trip on foot**: one
  carrier takes up to 2 units, the goods arrive after `ceil(steps / 8)` weeks and the carrier is
  bound for `ceil(2 * steps / 8)` weeks (there and back). Several trips can run side by side, one
  carrier each. A 16 steps trip arrives after 2 weeks and its carrier is free again after 4.
- The **cargo bike depot** (Mobility; while placing it, the yards and storages within 16 steps are marked, and its panel shows
  the bikes on the way and the goods delivered last week; 1 tile, 10 wood, 24 labor,
  at most 2 builders, ecology 0.2, 5 wood back on demolition) has 4 cargo bikes and no staff of
  its own. A delivery goes by bike if its source is within 16 steps of a finished depot with a
  free bike (the destination can be farther). A bike covers 16 steps per week and takes 10 units
  per trip; the trip binds one rider, and the bike is away as long as its rider (`ceil(2 * steps /
16)` weeks, so a 40 steps trip arrives after 3 weeks and binds rider and bike for 5). A bike
  needs fewer worker-weeks per unit than a walk, so it is used whenever one is free; with several
  depots in reach the nearest one with a free bike lends it, ties go to the older one. Without a
  free bike the delivery goes on foot. Deliveries to construction sites and sawmills leave at
  once, also with a small load. Deliveries to wood storages from a source near a depot wait until
  10 wood are in the yard; if no bike is free then, they go on foot. When a depot is demolished,
  the trips under way are finished as planned.
- Goods on their way count as **ordered**: a destination never orders what is already on its
  way, so it never gets more than it needs. A sawmill orders enough for the delivery time plus
  one week, at 4 wood per week (a sawmill 16 steps from its yard orders 12 wood).
- A trip starts only with goods that are in stock, and only if a carrier is free. Goods without a
  free carrier stay where they are and are tried again next week (a woodcutter with a full yard
  pauses meanwhile). A wood storage sends no carrier for wood of a yard while another wood
  storage with room is within 4 steps of that yard.
- If the destination is gone or full when the goods arrive, the carrier takes them back to the
  source (the way back is part of the trip). What does not fit there, or if the source is gone,
  is lost. If there are fewer free workers than trips under way, the trips still arrive on time.
- The carriers appear in the workforce of the week as **transport** and count as working for the
  labor factor (they are not free). Wood from clearing forest is distributed at once when you
  build.
- Work that has been done is never lost. If the population shrinks, the sites simply get fewer
  builders.
- In the week the last work is done, the site becomes the finished building. It starts to
  produce, consume and house residents **from the following week on**.
- While it is a construction site, a building
  - produces nothing and consumes nothing,
  - provides no housing,
  - counts as a tile with ecology 0 (neither good nor bad), and
  - cannot be built over, whatever building it is (only finished buildings that give back wood
    can be built over), but it can be demolished from its info panel after a confirmation: all
    material delivered so far (used up or still in the supply of the site, including the wood from
    clearing the footprint) goes back to the storage, what does not fit is lost (steel is always
    recovered), the work done is lost and the footprint becomes cleared land (a hydro power plant
    leaves the river).
- On the map the tiles of a construction site show **bare brown soil**: no trees, no forest
  floor and no building. When the building is finished, it appears on the map.
- The **More** menu shows how many construction sites there currently are. If sites are waiting
  for wood or planks, their number is shown as well (for example `3 (1 waiting for material)`)
  and the entry and the **More** button are shown in the error style.

Example: an organic homestead needs 4 worker-weeks and takes at most 2 builders. With 2
residents and enough wood it is finished after 2 weeks. A farm needs 24 worker-weeks and takes
at most 6 builders: a single resident would need 24 weeks, 6 residents only 4 weeks.

A farm on 7 forest tiles starts with 21 wood in its supply and needs 4 more. Without any wood
storage it is still built: the site orders the missing wood from the yards, it just takes longer.

### Tracks and stations

The **track** (Mobility, hidden in the build menu for now; 1 tile, 2 steel, 1 plank, 8 labor, at
most 2 builders, ecology 0.5, 1 steel back on demolition) takes the whole tile, but settlers
can still walk along the edges of the tile: walking routes are the same as on cleared land.

On a straight river tile with land on both banks (the tiles where a bridge may stand) a track is
a **rail bridge**: 6 steel, 8 planks, 24 labor, 3 steel and 4 planks back. It carries no
pedestrians and adds no walking route. A tile holds either a bridge or a rail bridge;
demolishing a rail bridge restores the river.

Finished tracks on neighboring tiles are connected, all connected tracks form one **network**.
**Stations** are platforms on track tiles, at no extra cost. The distance along the track is
counted from the oldest tile of the network. Every 6th tile and every end of a track is a
station; on a branched network this applies to every branch. A single track tile has none.

- A straight track of 13 tiles has stations on tiles 1, 7 and 13, one of 10 tiles on 1, 7 and
  10; extended to 11 tiles on 1, 7 and 11.
- When two networks are joined, the count of the older one applies to all tiles.
- When a tile is demolished, each part counts from its own oldest tile.
- A ring has no ends: only every 6th tile counts.

### Freight trains

Large amounts travel far with few workers (rules in `src/engine/trains.ts`). **The orders use the
trains**: the orders of wood, planks, stone, ore, steel and concrete choose the freight train like
the other means of transport. A train trip binds one driver for the whole trip (the legs to and
from the stations are part of it) and takes 1 energy from the shared energy when it starts. A
building at sea or in the mountains starts or receives goods at the nearest tile of the edge
row; delivery distances are measured from that tile.

- A network with at least two stations has one **train** per 12 finished track tiles, at least
  one. Each trip needs 1 energy when the train starts, from the power network of its tracks if
  that rule exists, otherwise from the shared energy. A train without energy does not start; one
  under way arrives.
- A train covers 20 track tiles per week and takes 100 units of goods per trip with 1 driver.
  Driver and train are away for the way there and back (`ceil(2 * tiles / 20)` weeks). The train
  has a separate capacity for goods (100) and for passengers (0 for now), so that a later ticket
  can let it carry people, goods or both.
- A delivery by train has three parts: to the start station, by train and from the target
  station. The first and last part go on foot or by cargo bike under their own rules and are
  free up to 4 steps. The times of the parts are added first and then rounded up to weeks.
  Example: 100 units over 20 track tiles with both ends next to a station arrive after 1 week
  and bind one driver for 2 weeks.
- Deliveries of one week between the same two stations share a train until it is full: 100
  units need one trip, 120 units two.
- The stations are chosen so that the whole delivery binds the fewest worker-weeks per unit. The
  train is only used if it beats walking and cycling the whole way, so a small delivery over a
  short distance goes on foot. Without energy the goods go on foot or by bike.
- Trains do not block each other. When a track under way is demolished, the train still
  finishes its trip.

### Rail reach

A district at a station can do without its own school, cinema or shop (rules in
`src/population/railReach.ts` and `src/population/railAccess.ts`).

- A school, a leisure site or a food source is in **rail reach** of a home if the way is at most
  40 steps: on foot to a station (at most 8 steps), by train over two different stations of one
  network (2 steps per track tile) and on foot from the station to the place (at most 8 steps).
  Separate networks never connect. Only residents aged from school age (`SCHOOL_MIN_AGE`) ride.
- A resident counts a place in rail reach only with a **seat**. A train has 100 places and needs
  a driver and 1 energy per week; without a driver, energy or track there are none. A network
  that connects homes and places needs 1 driver, and 1 more per 100 residents who ask for a seat,
  at most one per train. The drivers come from the free labor right after the supermarkets and
  before the goods transport (the places depend on them, so they cannot come after the teachers),
  and they appear as transport in the workforce.
- Seats go in the order school, work, leisure, shops; within a group the shorter way first, then
  the older resident. A resident has one seat for all of it. A worker asks for a seat for the
  workplace of the week. Residents who have a place in walking or bike reach ask after all
  others. The seats of the week are saved.
- The panel of a finished track shows the passengers of the last week ("84 / 100 places", by
  school, work, leisure and shops), the residents without a seat and a missing driver or energy.
  The panel of a home shows what its residents reach by train and the longest way to work, the
  settler profile names the workplace with the steps and the means ("Mine, 34 steps by train").
  While laying tracks the buildings within 8 steps of the future stations are marked.
- Places within walking or bike reach always come first: a place in rail reach is listed after
  all of them, so the train is only used if nothing there is free. A child at a school that is
  only in rail reach has the same school score as one at a bike school (0.7).
- Nature watching stays on foot and by bike.

### Extensions

A finished building can get an **extension**, which is built like a construction site while the
building keeps working. The first extension is `FieldSolar` (solar panels over the fields of the
two larger farms); nothing offers it to players yet.

`FieldSolar` belongs to **one field** of a `Farm` (its 6 outer tiles) or of an `AgroIndustrial` (the
12 tiles of its outer ring); the center and the inner ring take none. Fields are numbered by their
place in the ring (`0` to `5`, or `0` to `11`), sorted by the angle of the tile center. Cost per
field, the same on both farms:

| Building         | Planks | Steel | Worker-weeks | Max builders |
| ---------------- | ------ | ----- | ------------ | ------------ |
| `Farm`           | 2      | 0     | 32           | 1            |
| `AgroIndustrial` | 2      | 0     | 32           | 1            |

- An extension can be started on a finished building that it fits and that does not have it yet,
  neither finished nor under construction (a building holds each extension type at most once,
  except `FieldSolar`, which it holds once per field). It can be started without material in
  stock, and it is unlocked by the same rule as buildings: the resources of its cost must be
  achieved (for `FieldSolar` the planks).
- `FieldSolar` is ordered for a field. A field holds at most one, finished or under construction.
  Each field is its own site in the common queue and is finished on its own. Without a field, an
  order covers all free fields: one site per field, in field order. The "Extend" button of the
  panel orders all free fields. A farm under construction or an `OrganicHomestead` takes none.
- **From the build menu**: with the solar field selected, a free outer field of a finished `Farm`
  or `AgroIndustrial` has a normal ring and shows the panels of one field as the blueprint; a click
  (on touch the second tap) orders `FieldSolar` for exactly this field (`buildExtension` in
  `game.ts`, never `build()` clearing the tile: `build` hands over to it). The farm stays, the solar
  field stays selected, so further fields can follow. Everywhere else the solar field is built as
  before. The lookup of the target is `getExtensionTarget(type, tile)` (building type and tile to
  host, extension and field; the table is `EXTENSION_OF_BUILDING`, which also holds the
  ground-floor facilities, see below). The ring is red and the dialog names the reason: the farm is still under
  construction, the tile is not a field (the center), the field already has panels or has them
  under construction, or planks are not produced yet. The details panel of the solar field has the
  line "On a farm field: 2 planks, 32 labor, 1 energy; the farm harvests a little less." The
  extension entry of the farm panel shows "x of y fields" with the finished fields (and the number
  under construction); "Extend" is offered while fields are free and names the cost of all free
  fields; "Cancel" and "Remove" are both offered when fields are in both states.
- The panel treats the fields under construction as one entry: progress over all their labor,
  builders added up, the longest estimate and the missing material added up. **Cancel** cancels
  all of them (delivered material comes back as below), **Remove** removes all finished fields.
  Maintenance (5 % of the labor per year) and the material of a demolition count per finished
  field.
- The save keeps the field of every site and the fields of every finished farm
  (`PlacedBuilding.fields`). `SAVE_VERSION` stays as it is (it rises only for breaking changes). A
  save from before this rule can still be opened: finished solar without fields counts as finished
  on all fields of the farm; an order without a field becomes one site per field, and its remaining
  labor and its supply and missing planks are shared out over the fields (the sums stay the same;
  the steel of an agro-industrial order is dropped, as fields need none).
- **Percentage labels on the map**: while a building with extensions under construction is
  selected, the map shows one label per extension site with the progress of that site (the panel
  keeps the joint progress of all fields). The label of solar panels stands above their field, that
  of the large basin, of the extra floors and of a ground-floor facility in the apartment building
  above the center of the building, and that of a ground-floor facility of a high-rise, skyscraper
  or residential tower in front of its wing, outside the tower so that it is not covered
  (`getExtensionLabels` in `progressLabels.ts`). A construction site of a building keeps its one
  label above its center. The labels follow the weekly tick; the label of a finished or cancelled
  extension disappears, and all disappear when the selection ends. Labels have no effect on the
  rules.
- While the extension is under construction, the building keeps its residents, workers, output,
  energy use and ecology; it is still a finished building for every rule.
- The extension site follows the rules of a construction site: there is one queue with all sites
  of buildings and extensions by the time they were ordered, the work rate is fixed at the start,
  the material is used week by week, planks are delivered to the supply of the site, and the
  same waiting reasons apply (no builders, missing material).
- **Cancel** (under construction): all material delivered so far, used or not, comes back as for a
  demolished construction site; what does not fit into the storage is lost, and so is the work.
  The preview has the form of the demolition preview (`getCancelExtensionPreview`, for all fields
  of a farm `getCancelExtensionsPreview`). Afterwards the extension gets no builders or deliveries
  and can be started again.
- **Remove** (finished): the extension is gone at once, without labor. Its material is lost and no
  stock changes; the building keeps its residents.
- Demolishing the building also removes its extensions. One under construction gives back its
  delivered material (in the same preview and result as the building's recycling); a finished one
  gives back nothing.
- **Effect of `FieldSolar`** (from the week after a field is finished until it is removed; a field
  under construction has none): each finished field delivers 1 energy per week times the sun
  factor of the week, counted as solar in the energy report; all 6 fields of a `Farm` give 6, all
  12 of an `AgroIndustrial` 12. They need no workers and also produce while the farm has no workers
  or no power. The harvest changes with the season, by the shade factor of all fields together:
  spring (March to May) 0.85, summer (June to August) 1.10, autumn (September to November) 0.85,
  winter (December to February) 0.80, without a transition at the month border. With only some
  fields the effect is proportional: `1 + (factor − 1) × finished fields / all fields`. A `Farm`
  (20 food) gives 17, 22, 17 and 16, an `AgroIndustrial` (60 food) 51, 66, 51 and 48 (half of the
  fields of a `Farm`: 18.5, 21, 18.5 and 18), before weather, ecology and satisfaction. The mean
  over a year is about 0.90. Background: in the strong summer sun the shade helps the crops, in
  the darker months they lack light; a trial at Heggelbach (Fraunhofer ISE and University of
  Hohenheim) found 12 % more celery and 3 % more winter wheat but 8 % less clover under panels in
  the hot year 2018, and a meta-analysis finds that berries and fruits gain from light shade while
  maize and grain legumes lose a lot. Neither compares seasons: the values are a game assumption,
  chosen so that the yearly mean stays at 0.90. Players shift food into the summer and need stock
  for the winter. Workers and energy use stay the same, and the order in which farms get workers,
  the plan for the vertical farms and the maximum shown use the factor of the week (in summer
  farms with panels get workers first, in the other seasons after the others). In a drought the
  finished fields also soften the loss (see "Drought and late frost"): the drought factor of the
  farm is 0.7 + 0.15 × finished fields / all fields, and the seasonal factor multiplies with it.
  Until the model shows single fields, the map shows the panels over all fields
  once all of them are finished. Background: raised
  panels stand less densely than in a solar field (1 instead of 2 energy per tile) and shade the
  crops a little.
- **Ground-floor extensions of the `AppartmentBuilding`**: a finished apartment building can turn its
  ground floor into a facility that otherwise needs a tile of its own. Five extension types
  (`Supermarket`, `RetroArcade`, `MusicSchool`, `Club`, `BikeWorkshop`) cost 1.5 times the
  standalone building (wood, planks and labor rounded up; builders as the standalone building):

  | Facility       | Wood | Planks | Worker-weeks | Max builders |
  | -------------- | ---- | ------ | ------------ | ------------ |
  | `Supermarket`  | 15   | 0      | 59           | 3            |
  | `RetroArcade`  | 0    | 12     | 12           | 2            |
  | `MusicSchool`  | 0    | 18     | 36           | 2            |
  | `Club`         | 0    | 18     | 36           | 2            |
  | `BikeWorkshop` | 9    | 0      | 18           | 2            |
  - They share one ground floor: a building has at most one of them, finished or under
    construction. To change it, the old one is removed or cancelled first.
  - A ground-floor extension is unlocked when the standalone building is unlocked (the `Club`
    needs energy to have been produced).
  - **From the build menu**: with a supermarket, retro arcade, music school, club, bike workshop
    or cinema selected, a tile of a finished `AppartmentBuilding` (not the cinema), `HighRise`,
    `Skyscraper` or `ResidentialTower` has a normal ring and shows the normal model of the building
    as the blueprint; a click (on touch the second tap) orders the facility as an extension
    (`buildExtension`, the house stays and the type stays selected). The wing is that of the tapped
    tile (`getWingIndex` in `engine/wings.ts`: the outer tile of a high-rise or skyscraper, the tile
    of a residential tower for both orientations); on the center tile of a high-rise or skyscraper
    and in the panel (`startExtension` without a field) the first free wing is taken
    (`placeExtension` takes an optional tile). The ring is red and the dialog names the reason: the
    house is still under construction, this wing is taken, the ground floor is full, the house
    already has this facility, the cinema does not fit into the apartment building, or the
    material is not produced yet. The details panel of these types has the line "In the ground
    floor of a house: ..." with the extension cost.
  - Cancel, remove and demolish follow the rules above.
  - While it is under construction the building keeps its 15 places. A finished one leaves 12;
    residents above that move into free homes or become unhoused, by the usual housing rules.
    Housing and growth count 12 places. After removal the building has 15 places again at once
    and unhoused residents move in.
  - **Effect** (from the week after it is finished until it is removed or the building is
    demolished; one under construction has none and needs no workers beyond its builders): a
    finished facility works like the standalone building at the place of the house. It is listed as
    an entry of its own with the standalone definition, the center of the house and the sequence of
    its site, so capacity, staffing, energy, leisure and catchments apply unchanged:
    - `Supermarket`: adds 100 food capacity and supplies the residents within reach with local food.
    - `RetroArcade`, `MusicSchool`, `Club`: the same hobby, places (10, 20 and 40 residents per
      week) and reach as the standalone building.
    - `BikeWorkshop`: bike reach in the same catchment.
    - Workers and energy are those of the standalone building (music school 2 workers, club 1 worker
      and 2 energy, bike workshop 1 worker, arcade none, supermarket 1 worker per 100 customers). Without them the facility
      stays closed for the week; the homes above keep their residents and electricity. The
      electricity of the homes and that of the facility are separate consumers, served in the
      existing order (food, homes, the rest by sequence). Facilities and standalone buildings are
      served in one order, by the time they were ordered.
    - Removing a ground-floor `Supermarket` takes its 100 food capacity away: food above the
      remaining capacity is lost. The confirmation dialog names it (`getRemoveExtensionPreview`,
      in the form of the demolition preview); demolishing the house loses it the same way.
    - The ecology of the apartment building does not change.
  - The building panel does not offer them yet.

- **Ground-floor facilities of the `HighRise`**: a finished high-rise accepts the same five
  facilities with the same cost, labor, builders and unlock, and a sixth, the `Cinema`: 18 planks,
  36 labor, 2 builders (1.5 times the standalone cinema), with the effect of the standalone one
  (50 residents per week, 1 worker, 1 energy). The apartment building does not accept the `Cinema`.
  - It holds all six, one per outer tile, each type at most once, finished or under construction;
    several can be under construction at the same time.
  - It keeps its 300 places, because there are no homes on the ground floor.
  - Each facility works like the one in the apartment building (own workers, energy and status,
    reported per facility) and can be cancelled or removed on its own; a closed one does not
    affect the others. Demolishing the high-rise ends all of them by the rules above (the material
    of unfinished ones comes back).
  - The apartment building still accepts only one and then has 12 places. The building panel does
    not offer them on the high-rise yet.

- **Ground-floor facilities of the `ResidentialTower`**: a finished residential tower accepts the
  same six facilities as the high-rise, including the `Cinema`, with the same cost, labor, builders,
  unlock and effect.
  - It holds at most three, one per tile, each type at most once, finished or under construction;
    several can be under construction at the same time.
  - A facility gets the first free tile of the tower when its construction starts and keeps it
    until it is cancelled or removed; a freed tile goes to the next facility that is started.
  - It keeps its 90 places. Each facility works like the one in the high-rise.
  - The limits of the apartment building (one) and the high-rise (six) are unchanged. The building
    panel does not offer the facilities on the tower yet.

- **Ground-floor facilities of the `Skyscraper`**: a finished skyscraper accepts the same six
  facilities as the high-rise, including the `Cinema`, with the same cost, labor, builders, unlock
  and effect, each type at most once, finished or under construction (at most six).
  - It keeps its 1,000 places. Each facility works like the one in the high-rise.
  - The building panel offers and lists them as on the high-rise ("2 / 6"). The model shows no
    fronts for them yet.

- **Barrier boards on the map** (a picture only, no rule changes): while a ground-floor facility is
  under construction, two red-and-white striped barrier boards stand in front of the wing it is
  built in, on the side where its front will appear (in the apartment building in front of the
  ground floor). This holds for the apartment building, high-rise, skyscraper and residential
  tower; several facilities under construction each have their own boards. The boards look the
  same for every facility and do not change with the progress. They appear as soon as the facility
  is ordered and disappear when the finished front appears, and at once when the order is cancelled
  or the house is demolished; a loaded city shows them again. They are one shared model (at most
  100 triangles) drawn as instances and hidden while the house is shown with its far model.

- **`LargeBasin` of the `PumpedStorage`**: 2,000 concrete, 200 steel, 10,000 worker-weeks, at most
  200 builders. An extension can cost concrete: it is taken from the stock week by week like
  steel, missing concrete stops the work, cancelling gives back the concrete delivered so far, and
  removing or demolishing gives rubble for it (161 per 100 concrete) like for a building.
  - While it is under construction the plant keeps its values (capacity 500, 150 charged and 150
    discharged per week) and its stored energy.
  - Once finished: capacity 8,500, at most 10,900 charged and 8,500 discharged per week, so an
    empty plant is full after one week with a surplus of 10,900 (10,900 × 0.78 = 8,500) and covers
    a deficit of 8,500 the week after. Efficiency 78 % and 2 workers stay. Background: the plant
    in Goldisthal stores 8,500 MWh.
  - After a removal the plant has capacity 500 again: stored energy above it is lost at the next
    weekly tick. A storage that takes in all it can hold is exactly full (no rounding loss).
  - The building panel (section "Extensions") offers it with cost, labor and the storage before and
    after (500 → 8,500); removing it warns that stored energy above 500 is lost.
  - On the map the finished extension changes the model: a larger lower basin, a longer powerhouse,
    three penstocks and a dam with an upper basin on the slope behind it. While the extension is
    under construction the plant keeps its present model and the parts that the extension adds or
    enlarges (not the parts that stay) show as a blue blueprint that fills in from the ground up
    with the progress of the site, like a new building; the blueprint appears when the extension
    is ordered, moves on after every weekly tick, is replaced by the finished model on completion,
    goes at once when the extension is cancelled or the plant demolished, and is hidden while the
    plant is shown with its far model. After a removal the plant looks as before again.

- **`FieldSolar` of the `Farm` and the `AgroIndustrial` farm**: while the panels of a field are
  under construction, the panels of that field show as a blue blueprint on the tile of the field
  (the farm keeps its model). Every field has its own fill level, equal to the progress of its
  site; the blueprint follows the rules of the large basin above (appears on order, moves on after
  every weekly tick, replaced on completion, gone on cancel or demolition, hidden on the far
  level, shown again at its saved progress in a loaded city).

- **`ExtraFloors` of the `VerticalFarm`**: 500 concrete, 300 steel, 4,000 worker-weeks, at most
  100 builders (concrete and steel are taken from the stock like for the large basin).
  - While it is under construction the farm keeps its old values.
  - Once finished all weekly maximums double: 600 food, 40 workers, 600 energy, 40 water. The
    ratios stay: 15 food per worker, 1 energy per food, 1 water per 15 food. Order, partial
    supply, priority and reports follow the rules of the vertical farm with the doubled maximums
    (a gap of 450 food takes 30 workers, 450 energy and 30 water; with 300 energy it grows 300
    food with 20 workers).
  - Cancelling and removing follow the rules of the other extensions; after a removal the farm
    has its old values again. `getFarmMaximums` in `productionTick.ts` returns the maximums of a
    placed farm.
  - The building panel offers it under "Extensions" of a finished vertical farm as "10 more floors"
    with cost, labor and the weekly maximums before and after (food, workers, electricity, water).
    Progress, cancelling and removing work as for the other extensions; once finished the panel
    shows the doubled maximums (600 food).

- **`ExtraFloors` of the `LargeSchool`**: 60 planks, 120 concrete, 30 steel, 360 worker-weeks, at
  most 12 builders; unlocked when planks, concrete and steel are achieved. It does not fit the
  small `School`. The capacity factor is one value per building type (vertical farm 2, school
  campus 3).
  - While it is under construction the campus keeps teaching with its old maximums.
  - Once finished the campus employs at most 60 teachers instead of 20: 30 classes instead of 10,
    ideally 600 children instead of 200, at most 1,050 instead of 350. Teachers are still hired
    only for the children who need them, in pairs; class size, school score, catchment and school
    ages stay the same. The maximum teachers of the school report are 60.
  - Cancelling and removing follow the rules of the other extensions; after a removal the campus
    has at most 20 teachers again from the next weekly tick, and the children enrolled last who no
    longer fit go back to the waitlist (`updateEnrollments`). Maintenance counts the 360 labor.
  - The building panel offers it under "Extensions" of a finished campus as "2 more floors" with
    cost, labor and the maximums before and after ("Classes 10 → 30, teachers up to 20 → 60,
    children up to 350 → 1,050", computed from the definitions and the school rules). While planks,
    concrete or steel are not achieved the entry names what is missing ("Needs a sawmill, ...") and
    the button is disabled. Progress, cancelling and removing work as for the other extensions; the
    dialog for removing adds that the campus then has room for at most 350 children and the others
    go back to the waitlist. Once finished the panel shows 60 as the maximum of teachers.
  - **On the map.** While the extension is under construction timber scaffolding stands in front of
    the main building and the wings (the entrance stays free). Once it is finished the main
    building and both wings have three floors instead of one with the same outline, each floor with
    a row of windows; the green roofs, solar panels and the bell turret sit on top, the main
    building stays higher than the wings, and path, sports field and schoolyard stay as they are.
    After a removal or a cancellation the old model is shown again.

- New extensions only add a definition (`src/engine/extensions.ts`).

## 5. What happens each week, in order

1. **Food production and staffing.**
   - Farms need workers. Farms that produce more food per worker are staffed first.
   - Only as many workers are assigned as are needed to produce the food that this week's
     residents will eat, plus the larger of the food for the possible growth (see step 5) and
     the food capacity, minus the food that the stock already holds. The capacity includes
     the stores of the food producers, so the farms are also staffed to fill the free space of
     the stores (and of the supermarkets). Farms that need no workers
     always produce at full capacity.
   - A farm with only part of its staff produces the same part of its food.
   - The **harvest factor** reduces all harvests when the ecology is low (section 7): at 90 %
     ecology or more the harvest is 100 %, at 50 % or less it is 50 %, in between it falls in a
     straight line.
2. **Eating and hunger.**
   - The food stock plus the food produced this week is available. Every resident eats 1 food.
   - If there is enough food, the rest stays in the stock, but only up to the food capacity (see
     step 5). The rest is lost.
   - If there is not enough food, the whole stock is eaten up and the population shrinks to the
     number of whole portions of food that were available (but never below 1 resident).
     Workers beyond the new population are no longer available this week.
3. **Transport, sawmills and woodcutters** (section 4, "Yards and orders"), in this order, after
   food and the teachers got their workers:
   1. Trips that are due arrive; trips under way keep their carriers.
   2. New trips start with the goods in stock, one free worker each: sites first, then
      sawmills, then wood storages.
   3. Sawmills and woodcutters work (details in step 4).
   4. Free deliveries (up to 4 steps) arrive at once, in the same order.

   **Maintenance.** After the supermarkets, sawmills and woodcutters and directly before
   construction, the workers that are still free maintain the finished buildings
   (`src/engine/maintenance.ts`; shown as "Maintenance" in the workforce report and overview).
   - **Need:** a finished building needs 5 % of its construction labor per year, spread evenly
     over 52 weeks. A finished extension adds 5 % of its own labor (a ground-floor facility
     counts as an extension of its house). Forest, river, cleared land, the settlers' camp, the
     wood storage and construction sites need nothing.
   - **Arrears:** each building keeps the maintenance it has not received yet in worker-weeks.
     They rise every week by the need and fall by the work done, never exceed five yearly needs,
     and start at 0 for a new building. A demolished building takes its arrears with it.
   - **Condition:** 100 % up to one yearly need of arrears, then a straight line down to 50 % at
     five yearly needs. A neglected building performs worse, nothing breaks down for good:
     - **Production and energy:** the output (harvests, planks, wood, materials, hydrogen,
       energy of power plants, wind turbines and solar fields) is multiplied by the condition.
       The inputs (materials, energy, water) fall in the same proportion, the workers do not.
     - **Places:** schools, daycares, care centers, supermarkets and leisure sites have their
       places multiplied by the condition, rounded down, but at least 1 (a school without
       teachers keeps 0).
     - **Homes:** the residents lose satisfaction points like with wind turbine noise: none at
       100 %, 20 points at 50 %, in a straight line in between (10 at 75 %). The places of the
       home do not change. The satisfaction page shows the row "Condition of the home" with the
       number of residents affected once a home is worn down.
     - Storages, bike workshops, pylons and bridges keep working fully.
     - Maintenance restores everything: with enough workers the condition returns to 100 %, no
       building is lost and nobody has to move out. The building panel names the condition as
       the reason for the lower output, places or satisfaction.
   - **Work:** one worker does 1 worker-week per week (the work efficiency does not matter).
     Workers are only used for whole worker-weeks of the arrears of the city, so a small
     settlement sends one worker every few weeks. A worker can share its worker-week between
     several buildings with small arrears.
   - **Who first:** the buildings with the highest arrears relative to their yearly need, ties to
     the older building.
   - **Limit:** at most twice the weekly need of the city, rounded up, so that catching up does
     not stop construction completely.

   **Construction.** The workers that are still free work on the construction sites as described
   in section 4, oldest site first, only with the material that is on the site. Sites that are
   completed this week are finished at the end of the week.

4. **Other production.** The workers that are still free do the remaining work, in this order:
   1. **Sawmills** (finished ones only, in the order they were placed). A sawmill works only if
      its own wood supply holds at least 4 wood (it orders enough for one week), at least 2
      workers are still free, and the plank storage has room. It then uses 4 wood of its supply
      and 2 workers and makes 2 planks. The planks go into the plank stock of the sawmill,
      capped so that the stock never exceeds the capacity, and planks beyond that are lost.
      The construction sites order them from there. A sawmill never works partly.
   2. **Woodcutters** (finished ones only, in the order they were placed; built from the
      Materials category of the build menu). A woodcutter harvests the forest tiles within 3 hexes of its center, not its
      own tile and no tile that holds anything but forest. A tile in reach of several woodcutters
      belongs to the nearest one, the older one on a tie, so no tile counts twice. The weekly
      output is the smallest of 4 wood, 2 wood per free worker (at most 2 workers), 0.5 wood per
      tile it harvests and the free space in its yard. Only `ceil(output / 2)` workers are
      staffed; with a full yard no worker is. The wood goes into the yard of the woodcutter and
      is delivered by the orders of the same week. The report of the woodcutter shows its
      workers (n / 2) and the wood it harvested. The settlers' camp gathers 1 wood per week
      with a spare worker into its yard, after all other productions (its wood is delivered by
      the orders of the next week), as long as the yard has room.
   3. **Recycling yards** (finished ones only, in the order they were placed, before the
      concrete plant and all other productions that need stone). A yard crushes up to 50 rubble
      to the same amount of stone with 4 workers and 2 energy. With less rubble or less room for
      stone it crushes less, with the same workers; without rubble or without room for stone it
      is not needed and needs nobody (`not-needed`). It works for the whole city, like the other
      stocks, and is unlocked as soon as concrete or steel has been produced once. It costs 20
      planks and 200 work (at most 4 builders), has an ecology value of −1 and is hidden in the
      build menu for now.
   4. **Steelworks.** A full week makes 20 steel with 8 workers by one of two routes. The **ore
      route** needs 30 ore, 11 hydrogen and 14 energy. The **scrap route** (electric arc
      furnace) needs neither ore nor hydrogen: 1 steel takes 1.1 scrap and 0.6 energy, so 20
      steel take 22 scrap and 12 energy. **Scrap first:** a steelworks melts scrap as long as
      the city has any; the rest of its week runs by the ore route in proportion (with 11 scrap
      it makes 10 steel from scrap and 10 steel from 15 ore, 5.5 hydrogen and 7 energy). If ore
      or hydrogen for that part is missing it makes only the scrap part; ore and hydrogen it
      does not need stay in stock. Without scrap nothing changes. Several steelworks share the
      scrap in placement order (the oldest first: with 30 scrap the first melts 22, the second
      8). A steelworks with a full steel storage or without its workers uses no scrap. Its
      report knows how much steel came from scrap (`scrapSteel`).
   5. **Everything else.** Forest does not produce wood and employs nobody: wood comes from
      woodcutters and from clearing. A building that cannot be staffed fully or lacks other
      inputs does not produce anything.

   **Order of the workers** (`src/engine/staffingOrder.ts`). When workers are short, they go to
   one building type after the other. Strictly: a place gets all the workers it can use before
   the next place gets any; how many it can use stays as described above. Within a place the
   older building or site comes first.
   - **Always first, not adjustable:** energy storages and the hydrogen power plant, food
     producers, supermarkets, transport.
   - **Then the adjustable order**, which starts as: 1. schools (`School` and `LargeSchool` share
     one place), 2. daycare, 3. care center, 4. sawmill, 5. woodcutter, 6. construction sites
     (all sites share one place; maintenance runs directly before them and moves with them), 7. mine, 8. quarry, 9. recycling yard, 10. concrete plant, 11. steelworks, 12. bike
     workshop, 13. cinema, 14. electrolyzer, 15. open-air stage, 16. concert hall, 17. club, 18. stadium, 19. theater, 20. music school. Facilities on a ground floor count as their own
     building type.
   - **Always last, not adjustable:** the settlers' camp, with the workers that are left.
   - **Wells and waterworks** have no place. Those that were not staffed for a vertical farm are
     staffed directly before the first place with a finished building that consumes water, or
     after the last place if there is none. A consumer therefore never lacks water only because
     of the order; who gets the water stays as described. The electrolyzers still only use the
     energy and the water that are left. The energy is shared out independently of the order.
   - **Changing the order:** a place moves one step up, one step down or to the top. Only places
     in use count: a type with at least one finished building, and the construction sites
     always. A step moves a place directly before or after the next place in use and jumps over
     unused ones; at the end of the list it does nothing. An unused type keeps its place. The
     whole order can be reset to the start order. A change takes effect in the next weekly
     tick. The order is part of the game state in memory; a new game starts with the order
     above.

   Because the sawmills come first in the start order, they get the free workers before the
   woodcutters do.

5. **Population growth.** If everyone could eat, the population grows. The growth is the smallest
   of
   - 10 % of the population, multiplied by the satisfaction (a satisfaction of 50 % halves it)
     and rounded up,
   - the free housing (housing minus population), and
   - the whole portions of food left after eating (the stock plus this week's production minus
     what the residents ate), so a small surplus is enough for the city to grow. This is counted
     before the food is capped to the capacity: without a supermarket it is only this week's
     surplus, with one it includes the reserve.

   After the growth the food stock is capped to the food capacity, and the rest is lost.

   New residents start to work in the following week.

   **Parents.** Each place becomes a child with a probability of 30 %, in the oldest home with a
   free place and at least two adults (18 to 64); otherwise an adult moves in. At most one child
   is born per home and week. The parents are chosen among the adults of that home only:
   1. the two adults without children with the lowest IDs who are not related (neither parent
      and child nor siblings);
   2. if there is no such pair, the couple of the home with the fewest children in the
      settlement, ties to the lowest IDs (a couple are two adults who already have a child
      together);
   3. if there is neither, the home has no birth and the next home is tried.

   So the children of a home with many adults get different parents in turn.

   **"Workers first" in the building panel.** The panel of a finished building whose type has a
   place in the adjustable order of the workers (`src/engine/staffingOrder.ts`) shows the section
   "Workers first": the place among the types in use ("Place 4 of 12"), the neighbors ("after
   sawmill, before construction sites"; at the top and at the end only the existing one), three
   buttons (to the top, up, down; at the top the first two are disabled, at the end the last one)
   and the note that the place applies to all buildings of this type. `School` and `LargeSchool`
   share the place "Schools". The panel of a construction site, also of an extension, shows the
   place of the construction sites ("Applies to all construction sites"). "Reset the whole order"
   appears only while the order differs from the start order; it resets all building types and
   asks first. Energy storages with workers, the hydrogen power plant, food producers with
   workers and supermarkets show "Always gets workers first"; wells and waterworks show "Gets
   workers before the first building that needs water"; buildings without workers show nothing.
   A tap changes the text at once, the workers follow in the next week.

## 6. Energy

- **Producing.** A finished hydro power plant produces 10 energy per week. It needs no workers.
  It can only be built on a river tile (the details panel says "Can only be built on the river"),
  costs 20 planks and 60 concrete (and 15 worker-weeks of work, no wood), and has an ecology value
  of −10: the weir blocks the whole river. The river stays visible below it, and the plant cannot
  be built over. It is **locked at the start**: it needs a sawmill (planks) and a concrete plant
  (concrete) to have produced once. After that it can be placed without stock; the site waits for
  the missing planks or concrete, which are used up week by week during construction. The wind
  turbine (10 wood) and the solar field (4 wood) stay available from the start.
- **Large wind turbine.** A finished large wind turbine (about 1 MW, as much as about 12 small
  ones) produces 50 energy per week × the `wind` factor of the week (nothing in fog and storm)
  without workers. It costs 40 steel, 100 concrete and 500 labor (at most 10 builders; no wood or
  planks), has an ecology value of −3, has no recycling (it can be demolished but not built over)
  and is locked until steel and concrete have been produced once. It is not offered in the build
  menu yet. Large wind turbines take the wind from each other: one can only be placed if the hex
  distance to every other large wind turbine, finished or under construction, is at least 6 (about
  190 m, three rotor diameters; 5 is rejected). The rule applies only among large wind turbines,
  other buildings (also small wind turbines and homes) may stand in between. Turbines that already
  stand closer together stay and keep producing; after a demolition the place is free again.
- **Offshore wind turbine.** A finished offshore wind turbine (12.6 MW, the average offshore
  turbine installed in Germany in 2025; at a load of 45 % that is 950 MWh per week, as much as 19
  large wind turbines) produces 950 energy per week × the `wind` factor of the week (nothing in
  fog and storm; it counts as wind in the energy report) without workers. It costs 400 concrete,
  400 steel and 4,000 labor (at most 100 builders), has an ecology value of 0, uses no land and
  makes no noise for residents. It stands on one sea tile only, is locked until steel and concrete
  have been produced once and is offered in the build menu under Energy after the large wind
  turbine. Its panel shows the output of the week, the wind and whether a pylon at the coast
  connects it to land (a hint says that a pylon is missing otherwise). Two offshore wind turbines,
  finished or under construction, need a hex distance of at least 4 (3 is rejected).
- **Geothermal power plant.** A finished geothermal power plant (about 1 MW at 90 % availability)
  produces 150 energy per week, independent of weather and season, without workers (the output is
  net of its own pumps). It covers 7 tiles, costs 100 steel, 200 concrete and 2,000 labor (at most
  20 builders; no wood or planks), has an ecology value of −1 per tile, has no recycling (it can be
  demolished but not built over) and is locked until steel and concrete have been produced once.
  It needs a free footprint of 7 ordinary tiles. It is not offered in the build menu yet.
- **Solar meadow.** A finished solar meadow produces 2 energy per week without workers. It costs
  4 wood and 8 worker-weeks, has an ecology value of +0.5 (a flower meadow grows below the
  panels), gives back 2 wood when built over and cannot be placed on the river. Its output
  depends on the weather (see below). It is not offered in the build menu yet.
- **Consuming.** A finished sawmill needs 2 energy per week, a finished agro-industrial farm 4.
  All other buildings are energy neutral and do not appear in the energy balance.
- **Homes.** Finished apartment buildings and wooden houses have an electricity demand and
  rooftop systems; the occupants are the residents assigned to them at the start of the weekly
  tick.
  - Demand: apartment building `0.040 + occupants × 0.023` (common areas plus about 1,200 kWh per
    person and year), wooden house `0.020 + occupants × 0.023` (a full house of 5 needs 0.135).
  - Rooftop supply per week, with the `sun` and `wind` factors of the week: wooden house
    `0.150 × sun + 0.020 × wind` (about 8 kWp of panels and a small turbine), apartment building
    `0.050 × wind` (rooftop turbines), high-rise `1.5 × sun` (rooftop solar).
  - High-rise (not in the build menu yet): demand `4 + occupants × 0.023` (common areas, lifts and
    ventilation), so 10.9 when full. It is served with the other homes, by occupancy, and gets its
    full demand or nothing; without electricity the apartment building rule applies.
    Values and background: 300 residents at 35 m² are 10,500 m² of floor area, 15 floors of
    700 m² on seven tiles. A real building of this size needs about 5,000 m³ of concrete and
    600 t of steel; the game costs (600 concrete, 120 steel, 3000 labor, at most 40 builders per
    week) are scaled down. It is unlocked once concrete and steel have been produced.
  - Skyscraper (in the build menu after the high-rise): follows the high-rise (demand `4 + occupants × 0.023`,
    rooftop solar `1.5 × sun`, so 27 when full). Values and background: 1,000 residents at 35 m²
    are 35,000 m² of floor area, 50 floors of 700 m² on seven tiles. The game costs (2,500 concrete,
    800 steel, 12,000 labor, at most 200 builders per week) are scaled down; it is unlocked once
    concrete and steel have been produced.
  - Residential tower (not in the build menu yet): demand `1.2 + occupants × 0.023`, so 3.27 when
    full; rooftop solar supplies `0.6 × sun`. Everything else follows the high-rise.
    Values and background: 90 residents at 35 m² are about 3,150 m² of floor area, 9 floors of
    350 m² on three tiles. It needs concrete but no steel (240 concrete, 1200 labor, at most 20
    builders per week) and is unlocked once concrete has been produced.
  - Self-consumption first: a home covers its own demand from its rooftop supply, only the rest is
    requested from the grid (full request or nothing).
  - Export: rooftop supply above the home's own demand is fed into the grid and counts as produced
    energy of that week, available to all consumers in the same tick.
  - Example: an empty apartment building exports `0.050 × wind − 0.040` in a windy week and
    requests 0.040 in a storm week; a full wooden house requests `0.135 − 0.150 × sun` in a
    stormy December week.

  The settlers' camp, unfinished sites and unhoused residents add no demand. All values are
  computed in thousandths, so sums are exact. The weekly tick stores per home the demand, the
  rooftop supply used, the exported power, the grid supply received and the unmet demand.

- **Distribution.** At the start of every week the energy is distributed separately within each
  power network (see "Power networks and pylons"): the energy of the finished plants of a network
  goes to the finished consumers of the same network, and energy never crosses to another
  network. The rules below apply to each network on its own; the top bar shows the sums of all
  networks. With a single network the result is that of one common grid. Food producers (the agro-industrial farm) come first, then apartment
  buildings, then all other consumers; within each group the building that was placed first comes
  first. A consumer gets its full demand or nothing. A consumer whose demand no longer fits is
  without energy this week. An apartment building without energy counts as without energy in the
  top bar, but its residents, assignments and the population are not affected.
  The full order is: food producers, apartment buildings, producers of water, vertical farms, all
  others.
- **Vertical farm** (not in the build menu yet, seven tiles, no ecology effect, no residents,
  400 concrete, 200 steel, 3000 labor, at most 40 builders per week, unlocked once concrete,
  steel, energy and water have been produced). At full staff it produces 300 food and consumes
  20 workers, 300 energy and 20 water. The rules differ from the other farms:
  - **Order.** All other food producers are staffed first, by the usual rule. The vertical farms
    only cover the part of the food target that is still missing, oldest first. The food target
    itself is unchanged. Because the energy is distributed before the food is produced, the
    weekly tick first works out the output of the other producers and asks the energy for the
    missing part only.
  - **Harvest.** 15 food per worker times the work efficiency. Workers are whole numbers, as
    many as the missing food needs, at most 20. Drought, frost and the ecology of the city do
    not change the harvest.
  - **Electricity.** Exactly 1 energy per food produced. A vertical farm that is not needed uses
    none. It is the one consumer that can be supplied in part: it takes whatever is left of the
    power network, up to its need, and its harvest shrinks in the same proportion (workers are
    only assigned for the food that this energy can grow). What it is missing counts as a
    deficit, so energy storages and hydrogen power plants help before the harvest shrinks.
  - **Water.** 1 water per 15 food: a full harvest of 300 food uses 20 water, only for the food
    it really grows (its closed water cycle keeps the demand small). With less water the harvest
    shrinks in the same proportion, as with electricity; the scarcer of the two decides, and
    without any water it produces nothing and reports `missing-resources`. The energy it does
    not use for lack of water stays in the surplus. The water goes to the vertical farms first,
    oldest first, then to the other consumers by the usual rule (oldest first, all or nothing),
    and the rest to the electrolyzers.
  - **Order of the wells.** In a week in which a vertical farm is needed, the finished wells and
    waterworks get their workers after the other food producers and before the vertical farms,
    so that the farm has its water. In all other weeks they keep their place in the week (after
    construction). A well or waterworks works at most once per week and its water is counted
    once.
  - **Several farms.** If one vertical farm cannot cover its share (no energy in its network, or
    no workers), the next one takes over the rest. Farms in one network share the missing food;
    a farm in another network asks for all of it at first, but in the end only for what the older
    farms did not get, so a farm that is not needed reserves no energy.
  - **Reserved energy.** Energy that was reserved for a vertical farm but not used (for example
    because workers are missing) stays in the surplus of its network for the electrolyzers; it
    never counts as used.
  - **Report.** `not-needed` when the food target is covered, `no-workers` without workers,
    `missing-resources` when it gets no energy at all; with partial energy it reports its real
    workers, food and energy.
  - It is not a food source of the neighborhood (like the industrial farm, its food goes into the
    common stock).
- **Without energy** a building does not work: it needs no workers, produces nothing, consumes
  nothing and has the status "missing resources". Energy that is left over is lost.
- **Example.** One plant (10) powers one agro-industrial farm and three sawmills (4 + 3 × 2 = 10).
  A fourth sawmill would stand still; the top bar then shows `10 / 10` in the error style.

### Power networks and pylons

The rules know which buildings share a power network; the distribution of energy runs once per
network.

- **Per network.** Energy storages charge from the surplus of their own network and discharge
  only into its deficit. Hydrogen power plants deliver only into their own network, and
  electrolyzers use only the surplus of their own network. A building that is not connected to
  a plant gets no energy: a sawmill two tiles from the only wind turbine stands still until
  pylons connect both. The surplus of one network does not help another; produced, used and
  missing energy of the networks add up.
- **Shared by the whole city.** Hydrogen, water and labor. Storages and hydrogen power plants
  get their labor oldest first across all networks, and the hydrogen goes to the hydrogen power
  plants of the networks that need it, oldest plant first. If the hydrogen does not cover every
  network with a deficit, the network of the oldest hydrogen power plant is served first and
  the others get what is left.
- **HUD.** The energy entry shows the sums of all networks and takes the error style as soon as
  one building has no energy, even if another network has energy left.

- **Conducting.** Every finished building conducts on all tiles of its footprint, including
  bridges, the settlers' camp and pylons. Forest, cleared land, river and construction sites do
  not conduct.
- **Neighbors.** Two buildings are in the same network if tiles of their footprints are neighbors.
  This holds for every tile of the edge of a building with 7 or 19 tiles. A bridge between two
  buildings connects them; one tile of forest, cleared land or river separates them.
- **Pylons.** Two finished pylons with a hex distance of at most 5 are connected, whatever lies
  between them. A chain of pylons therefore connects two distant areas, and demolishing a pylon
  in the middle splits them again.
- **Sea cables.** They connect by themselves: two finished offshore wind turbines with a hex
  distance of at most 5 are connected, and a finished offshore wind turbine and a finished pylon
  with a hex distance of at most 10 (the longer reach crosses the beach, which is 5 to 8 tiles
  wide). Turbines without a connection to land form a network of their own and help nobody.
- **Network.** A network is the set of buildings connected this way; a building without neighbors
  is a network of its own.
- **The pylon** is an Energy building on one land tile (not on the river): 4 wood, 4 worker-weeks,
  at most 1 builder, no workers, ecology +0.3. Demolishing it or building over it gives back
  2 wood. It is locked until energy is achieved (see "Achievements and locked buildings") and is
  not listed in the build menu yet.

### Weather

Every week has a weather type that changes the output of solar fields (× `sun`) and wind turbines
(× `wind`), computed in thousandths. Hydro power and all other buildings are unchanged; the
rooftop systems of homes follow the weather as well (see Homes). The weather of week n is a pure function of the game seed
(drawn once at game start) and n, so the same week always has the same weather.

| Type   | Sun | Wind                   |
| ------ | --- | ---------------------- |
| Sunny  | 1.3 | 0.7                    |
| Cloudy | 0.7 | 1.0                    |
| Rainy  | 0.4 | 1.1                    |
| Windy  | 0.9 | 1.6                    |
| Storm  | 0.3 | 0 (turbines shut down) |

Probabilities by season (month of the in-game calendar):

| Season           | Sunny | Cloudy | Rainy | Windy | Storm |
| ---------------- | ----- | ------ | ----- | ----- | ----- |
| Winter (Dec–Feb) | 0.15  | 0.35   | 0.20  | 0.20  | 0.10  |
| Spring (Mar–May) | 0.30  | 0.30   | 0.20  | 0.15  | 0.05  |
| Summer (Jun–Aug) | 0.50  | 0.20   | 0.15  | 0.10  | 0.05  |
| Autumn (Sep–Nov) | 0.20  | 0.30   | 0.25  | 0.17  | 0.08  |

Seasonal curves by month (January first), before scaling:

- sun: 0.35, 0.6, 0.95, 1.35, 1.55, 1.6, 1.6, 1.4, 1.05, 0.7, 0.4, 0.35
- wind: 1.35, 1.3, 1.2, 1.0, 0.85, 0.75, 0.7, 0.7, 0.85, 1.05, 1.2, 1.35

Each curve is divided by its mean over the twelve months, so that the mean is exactly 1. The
effective factor of a week is `seasonal(month) × typeFactor / expectedTypeFactor(month)`, where
`expectedTypeFactor` is the probability-weighted mean of the type factors in that month's season.
The expected output over a year therefore equals the constant output without weather. The game
state exposes the type and the effective sun and wind factors of the current week.

#### Drought and late frost

The weather also changes the harvest of the farms. The factor multiplies the ecology harvest
factor, so the farm inspector's field efficiency shows the combined value. It is derived from the
weather of the current and earlier weeks, so no extra state is stored. The game state exposes the
active effects as `drought` and `frost`.

- **Drought** (`DROUGHT_FACTOR` = 0.7): in a week of June, July or August without Rainy weather
  in this week and the 3 weeks before (4 weeks in a row). The next Rainy week ends it and yields
  normally. In other months there is no drought.
- **Protection by `FieldSolar`:** in a drought week the drought factor of a farm is
  `0.7 + 0.15 × finished fields with solar / all fields` (`getExtensionDroughtFactor`; the value
  0.85 for all fields is `droughtFactor` in the definition): 0.7 without panels, 0.775 with half
  of the fields, 0.85 with all. Only finished panels count. The summer shade factor 1.10 stays on
  top, so a staffed `Farm` (20 food) harvests 14, 16.275 or 18.7 in a drought at ecology factor
  1, an `AgroIndustrial` (60 food) 42, 48.825 or 56.1. Frost is not softened; both effects multiply. The
  factor is per farm and used by the plan for the vertical farms, the workers a farm needs and the
  order in which farms get workers; the field efficiency of the farm inspector shows the value of
  the selected farm (without the seasonal shade factor). Background: shade lowers evaporation and keeps the
  soil moist, so panels cost a little harvest in normal weeks and pay off in dry summers.
- **Late frost** (`FROST_FACTOR` = 0.8): a Storm week in April or May causes frost in that week
  and the following week. A Storm in other months does not.
- **Combination:** both effects together give 0.7 × 0.8 = 0.56.

### Background of the numbers

- **Unit.** 1 energy = 1 MWh per week, which is about 6 kW of continuous power.
- **Hydro power plant, 10.** A micro run-of-river plant of 30–100 kW fits on one tile and runs
  almost continuously, i.e. 5–17 MWh per week.
- **Solar meadow, 2.** A tile has about 840 m² (hex side ≈ 18 m), which holds about 85–125 kWp of
  ground-mounted panels; at about 1,000 kWh per kWp and year that is about 2 MWh per week. The
  wood is the timber mounting; the panels count as bought in. Per 10 energy, hydro needs 1 river
  tile and changes the ecology by −11, wind 2.5 tiles and about −5, solar 5 tiles and about −2.5
  (compared to forest); hydro costs 20 planks and 60 concrete.
- **Sawmill, 2.** About 20 m³ of sawn timber per week at 30–50 kWh per m³ for sawing, planing and
  conveying is about 1 MWh. Electric (heat pump) kiln drying brings it to 2–3 MWh.
- **Industrial farm, 4.** On-farm energy for machines, irrigation, drying and cooling is
  roughly 1–2 MWh per person and year, i.e. 1–2.5 MWh per week for 60 people, a bit more with
  on-site processing.
- **Vertical farm, 300 food for 300 energy.** Plants under LEDs turn 1 to 2 % of the electricity
  into calories (food energy), about 1 to 1.5 MWh of electricity per person and week. At about
  1 MWh per week and person the rule is 1 energy per food, and one farm on seven tiles feeds
  about 300 residents, about 14 times as much per tile as an industrial farm (60 food on 19
  tiles). Growing is independent of the weather and the soil, so neither drought, frost nor the
  ecology change the harvest.
- **Ecology −10.** The weir spans the whole river and blocks fish migration and sediment
  transport. Ecology is the average over about 2,800 tiles, so a small value would be invisible:
  −10 equals losing about 11 forest tiles, clearly less than an agro-industrial farm (about 114).
- **Other buildings** are energy neutral: in the solarpunk setting they cover their own demand
  with solar and wind on their roofs, so they do not appear in the energy grid.

## 7. Ecology and satisfaction

- Every tile has an **ecology value**. Forest has the reference value +1. Other buildings have
  their own value per tile they cover (see the table in section 8); a construction site counts as 0.
- The **ecology** of the whole city is the average ecology value of all tiles compared to a board
  that is completely forest. 100 % means every tile is forest; it cannot go below 0 % or above
  100 %.
- The **free labor share** of a week is the labor that is left after all work of that week,
  divided by the population at the start of that week (between 0 % and 100 %). The status bar
  shows it next to the free labor, for example `3 (15 %)`; the entry is shown in the error
  style while the labor factor is below 100 %. Before the first week it is shown as 0 %.
- The **labor factor** (0–100 %) tells how well the labor is used:

  | Free labor share | Labor factor                               |
  | ---------------- | ------------------------------------------ |
  | 0 %              | 50 % (overloaded)                          |
  | 0 % – 10 %       | rises in a straight line to 100 %          |
  | 10 % – 25 %      | 100 % (ideal)                              |
  | 25 % – 75 %      | falls in a straight line from 100 % to 0 % |
  | 75 % and more    | 0 % (mass unemployment)                    |

  Examples: 5 % free labor gives 75 %, 50 % gives 50 %, 75 % gives 0 %.

- **Satisfaction** is the average of the ecology and the labor factor. The residents judge the
  **previous week**: the labor factor is calculated at the end of each week and used for the
  population growth of the next week. At the start of the game there is no previous week, so the
  labor factor is 100 %. The status bar tooltip of the satisfaction shows the breakdown (ecology
  and work).
- **Local food** (`groceries`) is one more factor with the same weight, for residents of all ages:
  100 when the center of a finished supermarket, organic homestead or farm is at most 4 tiles
  (`NEIGHBORHOOD_RADIUS`) from the center of the resident's home, otherwise 0 (also without a home).
  The agro-industrial farm, the settlers' camp and construction sites do not count; whether a farm
  is staffed or produces does not matter. There is no capacity per source and no cap. It is
  evaluated once per week, after the productions.
- **Daycare and parents at home:** a **daycare** (`Daycare`, in the build menu under "Education &
  social"; 1 tile, 12
  wood, 48 labor, at most 2 builders like the school, ecology 0, gives back 6 wood, no residents, no
  energy) looks after children aged 1 to 5. It has at most 10 workers who look after 8 children
  each, so at most 80 children. It needs **1 worker per 8 assigned children, rounded up**, and
  reports `not-needed` without any. The reach from the home is 8 steps, 16 if a parent of the
  child has bike reach (from the home of the family). Once per week a child keeps its place as long
  as the daycare is within reach and has room (the longest-held places are kept first); open places
  go to the children without one, oldest first, to the nearest daycare with room (ties to the older
  building). The daycares are staffed after the schools and before the care centers, the older
  first, with the workers that are left (also fewer than needed); with fewer workers only 8
  children per worker are looked after, those with the longest-held place first. Their workers
  count as `education` in the workforce report. A family needs **one parent at home** if it has a
  child under 1, or a child aged 1 to 5 that was not looked after in the previous week. Several
  children count once; the ID of the youngest such child decides which of the two parents (even:
  the one with the lower ID, odd: the other one). A single parent stays at home too. Nobody stays
  at home if one parent is retired, and neither for children without parents in the settlement.
  The rule applies from the week after the city first had 100 residents (size `Settlement`) and
  then for good, even if the population falls again. The parents at home are decided at the start
  of the weekly tick (`ageResidents`), from the children looked after in the previous week, so a
  staffed daycare gives the parents their work back a week later. **Parents at home are no
  workers:** the labor of the week is the adults minus the parents at home, the share of free
  workers is measured against that number, and the workforce overview has the row "At home with
  children" (`Workforce.atHome`), so its rows add up to all adults. They do care work: the
  satisfaction judges them like working adults (the same work share, no extra factor). The
  milestone dialog of the settlement (100 residents) says that parents now stay at home and names
  the daycare. The panel of a daycare shows its children of at most 80 and its workers of the
  needed ones (and how many children have no care when workers are missing), the panel of a home
  how many of its children aged 1 to 5 have a place (`getDaycareStatus`, `getDaycareReport`), and
  the settler profile shows "Daycare" or "At home" for a small child and "At home with the child"
  for the parent.
  Simulation of 500 weeks (seed 20260101, six farms, eleven homes, school, from 20 residents),
  without and with three daycares: without daycares the city grows to 134 residents, never falls
  below its start, has 20-26 parents at home and 21-65 free workers (21 at the end, 123
  residents); with daycares it reaches 134 too, the parents at home fall from 10 to 0 and the free
  workers are 23-65 (125 residents at the end).
- **Care center and the need for care:** a share of the retirees that grows with age needs care:
  5 % at 65, 10 % at 70, 18 % at 75, 33 % at 80, 55 % at 85 and 87 % from 90, in straight lines in
  between (the values at 70 to 74 and from 90 follow Destatis for 2023, the rest is estimated);
  nobody under 65 needs care. Every resident has one fixed draw from the roster seed and their ID,
  and needs care once the share of their age exceeds it, so whoever needs care keeps needing it
  and nothing is stored. A **care center** (`CareCenter`; 1 tile, 12 wood,
  48 labor, at most 2 builders, ecology 0, gives back 6 wood, no residents, no energy) has at most
  10 workers who look after 5 residents each, so at most 50 residents. It needs **1 worker per 5
  assigned residents, rounded up** (the work efficiency does not matter) and reports `not-needed`
  without any. Once per week the residents with a home who need care are assigned, oldest first,
  to the nearest care center within reach that has room (ties go to the older building); residents
  without a home get no care. The reach from the care center to the home is 8 steps, 16 with a bike
  workshop within 8 steps of the care center that was staffed in the previous week. The care
  centers are staffed after the schools and before the supermarkets, the older first, with the
  workers that are left (also fewer than needed); their workers count as `production` in the
  workforce report. With fewer workers only 5 residents per worker are looked after, the oldest
  first. The rules know for every resident whether they need care and get it
  (`getCareStatus`).
- **Care factor and its reasons:** `care` is one more satisfaction factor with the same weight as
  the others, only for residents who need care: 100 with care, 0 without; it does not apply to
  anybody else. Adult children feel it through the factor for retired parents (the base score of
  the parent contains it). The satisfaction page shows the factor, the number of residents without
  care and the most frequent reason (ties: no center, full, no workers): no care center within
  reach, all places taken, or not enough workers; the advice "Build a care center near the homes"
  appears for the first two. The care center is offered in the build menu category "Education &
  social" (`EDUCATION`, German "Bildung & Soziales"), next to the schools. Its panel shows the
  residents it looks after of at most 50 and its workers of the needed ones, and how many residents
  go without care if workers are missing. The panel of a home shows how many of its residents need
  care and how many get it, the settler profile "Needs care" with "looked after" or "without care".
- **Supermarket customers and staff:** every resident with a home that has no finished organic
  homestead or farm within reach (8 steps, 16 with bike reach) is a **customer** of the nearest
  finished supermarket within reach that has room (ties go to the older supermarket). Customers are
  assigned oldest resident first, once per week when the supermarkets are staffed, with the bike
  workshops that were staffed in the previous week. A supermarket has at most 1,500 customers;
  whoever finds no room tries the next nearest one within reach. Organic homestead and farm supply
  everybody within reach without staff and without a limit. A supermarket needs **1 worker per 100
  customers, rounded up** (at most 15; the work efficiency does not matter) and reports
  `not-needed` without customers. A supermarket on the ground floor of a house follows the same
  rules. The supermarkets are staffed after the schools and before sawmills, woodcutters and
  construction, the older first, with the workers that are left (also fewer than needed); their
  workers count as `production` in the workforce report. With fewer workers a supermarket serves 100
  customers per worker, the first assigned ones; the other customers have no local food this week
  (`groceries` 0, like residents without a food source nearby). Nobody goes hungry because of it,
  and the food capacity of 100 does not depend on the staff.
- **Bike reach:** a **bike workshop** (category Mobility, not yet in the build menu) extends how far
  residents reach local food and leisure. A resident aged 10 to 74 (`BIKE_MIN_AGE`, `BIKE_MAX_AGE`)
  whose home center is at most 4 tiles from the center of a workshop that is staffed this week
  has a reach of 8 tiles (`BIKE_RADIUS`); everyone else keeps 4. The workshop takes 1 worker
  (the work efficiency does not matter) when labor is left after food, schools and construction,
  in placement order; it is `not-needed` and takes nobody when no resident aged 10 to 74 lives
  within 4 tiles of it. Construction sites and unstaffed workshops give no reach, and a workshop
  has no capacity. The reach is evaluated once per week after the productions, so the staffing of
  the week counts in the same week. It applies to the local food factor and to every leisure
  offer at a site (community garden, playground, arcade, cinema, sports field, open-air stage,
  concert hall, theater, club, stadium; capacities are allocated as before), including the checks
  whether a venue or theater has an audience (these use the workshops staffed in the last
  weekly tick). It does not apply to nature watching (forest tiles within 4 tiles of the home)
  or to the school catchment.
- **Wind turbine noise** (`windNoise`): the hex distance between a home and the nearest finished
  large wind turbine sets a penalty for each resident of the home: 20 points at distance 1 or 2,
  10 points at distance 3 or 4, none from 5 (`src/population/noise.ts`). Only the nearest turbine
  counts (turbines do not add up); for a building with several tiles the tile closest to the
  turbine counts. It applies to residents of every age and to every building with residents,
  also homesteads and farms; residents without a home have no penalty. Only finished large wind
  turbines disturb, in every week and also without wind; construction sites, small wind turbines
  and rooftop turbines do not, and a demolished turbine stops disturbing. The points are
  subtracted from the resident's satisfaction (0 to 100) together with the family penalties; they
  are not part of the average of the factors and do not lower the satisfaction of relatives. The
  satisfaction page lists "Wind turbine noise at home" with the number of affected residents and
  the points it costs the city; the building info of an affected home names the penalty.
- **Wind turbine noise at work** (`workNoise`): every workplace staffed in the last week (all
  buildings and construction sites with workers, also farms, schools and leisure buildings) gets
  a penalty per worker by the hex distance to the nearest finished large wind turbine: 10 points
  at distance 1 or 2, 5 points at distance 3 or 4, none from 5 (`src/population/noise.ts`); for
  a building with several tiles the tile closest to the turbine counts. The rules do not know who
  works where, so the burden is shared: every adult (18 to 64) loses the sum of (workers ×
  penalty) divided by the number of adults (10 of 40 adults working at distance 1 cost every
  adult 2.5 points). Children and retirees have no penalty, and without adults or workers there
  is none. It adds to the noise at home and follows its other rules: only the nearest finished
  turbine counts, also without wind, and it does not lower the satisfaction of relatives. The
  satisfaction page lists "Wind turbine noise at work" with the number of workers near a turbine
  and the points it costs the city; the building info of an affected workplace says that a wind
  turbine disturbs the workers.
- **Way to work**: every worker with a home and a workplace staffed in the last week (buildings
  and construction sites) loses points for the way from the home to the workplace, measured in
  steps over the edge network like the reach (section 4, "Rail reach"): none up to the reach of
  the worker (8 steps on foot, 16 with bike reach) or if the workplace is in rail reach and the
  worker has a seat; 10 points up to twice the reach (16 steps on foot, 32 with a bike); 20
  points beyond that or without any way (`src/population/commute.ts`). The penalty belongs to the
  worker it applies to, like the noise at home, and follows its other rules (it does not lower the
  satisfaction of relatives). It only lowers the satisfaction: the output of a workplace does not
  depend on the way, and everybody works at full output. Carriers and drivers have no penalty
  for their trips, nor do residents without a home (they are judged by other rules). The state
  offers the points lost and the number of workers affected (`getCommuteLoss`); the satisfaction
  page shows them in a later ticket. Seats for the rail reach are also assigned for the way to
  work (section 4, "Rail reach").
- Ecology reduces the harvest (section 5, step 1). Satisfaction, and with it ecology and work,
  slows down population growth (section 5, step 5).
- Clearing forest therefore always lowers the ecology, and the more tiles a building covers the
  more it matters. The agro-industrial farm has a strongly negative value on each of its 19
  tiles.

## 8. All buildings

| Building           | Tiles | Material                 | Work (worker-weeks)  | Material per builder-week | Builders per week | Produces per week | Consumes per week           | Residents | Ecology per tile |
| ------------------ | ----- | ------------------------ | -------------------- | ------------------------- | ----------------- | ----------------- | --------------------------- | --------- | ---------------- |
| Organic homestead  | 1     | 4 wood                   | 4                    | 1.0                       | 2                 | 3 food            | 2 workers                   | 3         | +0.5             |
| Apartment building | 1     | 6 planks                 | 20                   | 0.3                       | 4                 | –                 | –                           | 15        | 0                |
| Wooden house       | 1     | 10 wood                  | 100                  | 0.1                       | 4                 | –                 | –                           | 5         | +0.3             |
| High-rise          | 7     | 600 concrete, 120 steel  | 3000                 | 0.2 concrete, 0.04 steel  | 40                | –                 | –                           | 300       | 0                |
| Skyscraper         | 7     | 2500 concrete, 800 steel | 12000                | 0.21 concrete, 0.07 steel | 200               | –                 | –                           | 1000      | 0                |
| Residential tower  | 3     | 240 concrete             | 1200                 | 0.2 concrete              | 20                | –                 | –                           | 90        | 0                |
| Farm               | 7     | 25 wood                  | 24                   | 1.0                       | 6                 | 20 food           | 4 workers                   | 2         | +0.2             |
| Industrial farm    | 19    | 40 planks                | 80                   | 0.5                       | 10                | 60 food           | 8 workers, 4 energy         | 0         | −5               |
| Vertical farm      | 7     | 400 concrete, 200 steel  | 3000                 | 0.13 concrete, 0.07 steel | 40                | 300 food          | 20 workers, 300 energy      | 0         | 0                |
| Log yard           | 1     | –                        | – (finished at once) | –                         | –                 | –                 | –                           | 0         | 0                |
| Supermarket        | 1     | 10 wood                  | 6                    | 1.7                       | 3                 | –                 | –                           | 0         | 0                |
| Sawmill            | 1     | 15 wood                  | 10                   | 1.5                       | 3                 | 2 planks          | 4 wood, 2 workers, 2 energy | 0         | 0                |
| Woodcutter's hut   | 1     | 3 wood                   | 8                    | 0.4                       | 1                 | up to 4 wood      | up to 2 workers             | 0         | +0.3             |
| Recycling yard     | 1     | 20 planks                | 200                  | 0.1                       | 4                 | –                 | 4 workers, 2 energy         | 0         | −1               |
| Bike workshop      | 1     | 6 wood                   | 12                   | 0.5                       | 2                 | –                 | 1 worker                    | 0         | +0.2             |
| Hydro power plant  | 1     | 20 planks, 60 concrete   | 15                   | 1.3                       | 3                 | 10 energy         | –                           | 0         | −10              |
| Solar meadow       | 1     | 4 wood                   | 8                    | 0.5                       | 2                 | 2 energy          | –                           | 0         | +0.5             |
| Pylon              | 1     | 4 wood                   | 4                    | 1.0                       | 1                 | –                 | –                           | 0         | +0.3             |
| Forest             | 1     | –                        | –                    | –                         | –                 | –                 | –                           | 0         | +1               |
| Settlers' camp     | 1     | –                        | –                    | –                         | –                 | 2 food            | –                           | 2         | 0                |
| River              | 1     | –                        | –                    | –                         | –                 | –                 | –                           | 0         | +1               |

The wood or planks of a building are not paid when placing, but used up during construction.
The early game (settlers' camp, homestead, farm) needs wood only; a growing town needs the first
production chain: forest, wood, sawmill, planks, construction site.

The log yard is free, is finished immediately when placed (no construction site, gravel
ground and a log yard on the map), stores 100 wood and cannot be built over. The sawmill is an
open saw shed with a saw bench, a plank stack and a log pile on bare earth; it stores 20 planks
and gives back 7 wood when it is built over. The supermarket is a small timber market hall with
a green roof, a striped awning and produce crates on a gravel forecourt in the meadow; it stores
100 food and gives back 5 wood when it is built over. The food above the new capacity is lost
at once, without a warning. The forest and the settlers' camp cannot be built. A
cleared forest tile gives 3 wood, the camp gives nothing. The river cannot be built and cannot be
built over.

## 9. Example: the first weeks

- **Start (week 0):** 2 residents in the settlers' camp, 0 wood, 0 food, no wood storage. A
  woodcutter costs 3 wood and 8 worker-weeks. You place it on a forest tile next to the camp.
  Nothing is paid; the 3 wood of the cleared forest go into the supply of the construction
  site, the wood stock stays at 0. The tile shows bare soil.
- **Weeks 1 to 7:** The camp produces the food of the 2 residents. The woodcutter site is built
  with 1 worker-week per week and uses its own supply. The camp gathers 1 wood per week with
  spare labor, but into its **yard**: after week 7 the yard holds 7 wood, the wood stock is
  still 0.
- **Week 8:** The woodcutter is finished (it takes part from the next week on). The camp yard
  holds 8 wood. Now you place an organic homestead (4 wood, 32 worker-weeks). The cleared forest
  tile gives 3 wood into its supply.
- **Week 9:** The woodcutter harvests 4 wood into its own yard. The homestead orders the 1 wood
  that its supply still lacks; the best source is the camp yard (8 to 7). The homestead is
  within 4 steps of the camp, so the wood arrives in the same week without a carrier and the
  supply holds 4 wood. A site farther away would get its wood on foot: 16 steps mean 2 weeks
  and a carrier bound for 4 weeks.
- **From week 11:** The homestead is built with about 2 worker-weeks per week and uses its
  supply (about 4 wood in total). The woodcutter's yard fills up to 10 wood and the woodcutter
  pauses, because nobody orders its wood. It only works again when a site, a sawmill or a wood
  storage orders wood.
- **Week 28:** The homestead is finished. The soil is replaced by the homestead, but it does not
  take part yet.
- **Weeks 29 to 37:** The homestead houses residents and the population grows from 2 to 3 (week 30) and later to 5 (week 37). Its food and the growth follow section 5 (steps 1, 2 and 5).
  For further buildings, a wood storage keeps the wood from the yards that no construction site
  orders.
- **Later:** An apartment building needs 6 planks, which only a sawmill makes. With a wood
  storage in place, the sawmill is built from 15 wood and 10 worker-weeks. Once it is finished
  it orders 4 wood a week and turns them with 2 workers into 2 planks per week in its own plank
  stock (20 planks). The apartment site orders its planks from there. It builds with at most
  floor(planks on the site / 0.3) workers and waits for material when the planks run out.
- **With a supermarket:** Once a supermarket is finished (10 wood, 6 worker-weeks), the food
  stock can hold up to 100 food. The farms are now staffed beyond the demand until the stock
  is full, as far as the workers allow, before construction sites and forests get any workers.
  The reserve also feeds the population in a bad harvest. If the stock is full, the farms only
  cover what the residents eat.
