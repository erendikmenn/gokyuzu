# Towns of the Türkiye map

Every town outside İstanbul: buildings, city walls, stadiums, harbours, monuments, bridges and trees. İstanbul's own city (and the
Menderes coast south of İzmir) stays with the tools that made it; tiles of theirs are never overwritten.

    P=<python with numpy, shapely, pillow>
    export TR_COUNTRY=<folder with the country's height cells>     # tools/geo/tr/cells.py; without it only Ankara and İzmir have ground
    $P tools/geo/tr/towns/extract.py              # Geofabrik extract (OpenStreetMap, ODbL) -> one row file per town
    $P tools/geo/tr/towns/overture.py get && $P -I tools/geo/tr/towns/overture.py towns    # outlines that OSM lacks, 0.8 GB read
    $P tools/geo/tr/towns/build.py survey [ids]   # rows -> buildings and structures of a town        (data/tr/_cache/town_rows)
    $P tools/geo/tr/towns/build.py tiles          # all towns -> 1 km records, 4 m collision rasters      (town_tiles)
    $P tools/geo/tr/towns/build.py meshes         # only tiles whose records or tools changed         (town_stage)
    $P tools/geo/tr/towns/build.py install        # into assets/tr/city; own tiles are listed in _cache/towns.json
    $P tools/geo/tr/towns/add.py <id ...>         # or, without the towns' records: one placed structure into the installed tiles (or a new tile in open country)
    $P tools/geo/tr/towns/flags.py l0/160_52 l1/80_26 ...   # after a change of turkish() in kit.py: the flags in these tiles drawn again
    $P tools/geo/tr/towns/trees.py                # trees out of water and houses, parks and avenues planted
    node tools/assets/packs.mjs --maps tr --only treeslow
    $P tools/geo/tr/package.py                    # indexes and phone packs of the map

Bridges are landmarks of their own: `bridges.py` (axis, ends, ground) and `blender/landmarks_tr/bridges.py` (the models).

## What comes from where
| file | holds |
|---|---|
| `data/tr/towns.json` | towns: centre, radius, old quarters with their palette and storeys, dense centre (`core`, `cores`) |
| `data/tr/city-overrides.json` | single OSM objects: height, use, colours, a hand-made model on the mapped outline; each with its source |
| `data/tr/city-scenes.json` | what no tag describes: ships, container yards, masts, flags, fairy chimneys, balloons |
| `survey.py` | height, façade, roof and colour of a building from its tags, its quarter and its neighbours |
| `overture.py` | outlines that OSM lacks, from Overture Maps (Microsoft ML Buildings), in the towns with `outlines`. Place and outline are real, the height is estimated: ids start with `ov` |
| `infill.py` | houses along mapped streets where neither has any. **Estimated**: ids start with `x`, never in place of a known building |
| `storeys.py` | storeys of a home without a tag, fitted to 35 000 mapped ones of the same country. **Estimated** |
| `uses.py` | most storeys of a building without a height that is no home: café, school, museum, a house in a park or a cemetery. **Estimated** |
| `structures.py` | walls, castles (also those mapped as one plain building), low walls of excavated remains, travertine basins, stadiums, piers, tanks, chimneys, flyovers; theatres laid on the hillside |
| `kit.py`, `monuments.py` | the shapes, drawn with the façade atlas straight into the city tiles: no extra draw call |
| `figures.py`, `rock.py` | modelled shapes: the bronze figures of the statues (distance functions), the castle rock of Afyon (a height field) |
| `facades.py`, `atlas.py` | façades of this map (stone, Ottoman, tower blocks, apartments) added to the shared atlas |

Heights without a tag are estimates: homes by `storeys.py`, the usual storeys of an old quarter or a district where `towns.json` states
them, halls and public buildings by use. The ones checked by hand say so in their `source`. Towns with
`low` are excavations and memorials: what has no height there gets two storeys at most.
Conkbayırı, Kocatepe and Zafertepe came in with `add.py`: run `extract.py conkbayiri kocatepe zafertepe` before the next
`build.py survey`, or `add.py` again after `build.py install`.

## Rules that are easy to break
- A flag is matt and even: `CLOTH`, one spot of a plain cell for the whole piece, and normals bent half way up. On the `panel` layer the sun
  bleached it to cream, and with the normals of its waves the side away from the sun went black.
- A tile is one mesh and one draw. Anything new goes into `kit.py`, not into a model of its own.
- Vertices under 5 cm drop to the ground in the near level, so walls start at 0. Pieces of a wall are 14 m long at most and have
  an anchor each; that is how they climb a hill.
- Beyond the near level the runtime adds the ground under *every vertex*, not the one under the anchor. `kit.settle` takes the
  difference out of the shapes of `kit.py` and `monuments.py`; write them as if they always rode on their anchor.
- The near level drops every vertex below its anchor's ground to the ground under it: a shape that reaches further down than its anchor
  (Nemrut's mound) names another anchor down the slope, `seat`, or it comes out torn.
- Neighbouring towns share tiles: `tiles` and `trees.py` therefore always work on all of them.
- `reach` in `towns.json` must cover the whole region of a town (`also` and the way to its airport too), or its edge stays empty.
- `assets/tr/city/_cache/towns.json` (which tiles are ours) and `<cache>/town_trees` (the trees before ours) travel with the
  assets. Without them the tools stop instead of taking new tiles for old ones.
- After a change in `atlas.py` or `facades.py` run `meshes --force`: only the shapes and the records are watched.
- Levels 2 and 3 share a batch with İstanbul's tiles: the vertex format must not change.
- Near detail (façade bands, eaves, yards) only inside `core`; outside it, and for outlines and estimated houses, the near level uses the plain
  outlines and drops sheds. That is what keeps the whole country within its download budget.
- A structure belongs to the far levels when it is 24 m high or 7 m and wide (`kit.far`); otherwise it would vanish at 3.6 km.

## Pictures and frame time
The game sets a tile on the ground that is loaded at that moment, once. A camera that jumps leaves it far below; `shots.mjs`
therefore comes closer in steps. In flight at 220 m/s the near tiles stood within 1.1 m of the final ground (four sites).

`shots/shots.mjs` photographs the poses of `shots/poses.json` by day and night, `shots/ab.py` puts two folders side by side and
`shots/pace.mjs` measures an old and a new asset folder in turns on the same machine.
