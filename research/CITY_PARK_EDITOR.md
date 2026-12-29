# The Park Editor outside the parks (driifty, 2026-12-28)

Order: "make it so da park edita is the objekt droppa now in out of parks". LB + B opens the skate.Park editor (TU3 FE state 53) on every map,
not the retail open-world spawner (FE state 55: props only, fixed camera, 9 m leash). driifty's order goes over retail here; everything
inside the editor stays as recovered (`PARK_EDITOR.md`, `park_editor/*.md`). Tag in the code: `==== city layer ====`. All of it is HOST: TU3 has
no editor, no pieces and no saved props outside a skate.Park.

## Words
- **park world**: a world with IsSkatePark. Unchanged: template, My Parks, Save Park, volumes, ceiling, start marker.
- **city**: every other map (Skate 3 districts, Skate 1 / 2 / It maps, DLC maps, custom maps). `park_session::in_city()`.
- **layer**: what the player built on one city map: pieces, props, and which street objects he moved or deleted.

## How it works
| Part | Where |
|---|---|
| The layer is the live park (`park_session::live` + `park_session::city`), so the editor, the collision bake, the grinds and the props' physics are the park's own | `viewer/examples/park_session.hpp`, `park_editor_host.hpp` |
| The skate.Park he left (unsaved edits, undo history) waits in `park_editor::aside` and is there again when he goes back | `enter_city` / `leave_city` |
| One file per map: `<profile>/CITY_PARKS/<map>.city` (a park data block as Save Park writes it, then the street objects). Written with every change, never SPARK_SKATER, never the map. Unreadable files are kept as `.bad`; nothing built = no file | `tools/deck_viewer/city_layer.hpp`, test `city_layer` |
| Props: `dropper_live::drops` while skating (grabs, session marker, missions, census, demos work on them), park objects while the editor is open. `city_out` hands them over, `city_in` takes them back in their old order | `tools/deck_viewer/main.cpp` |
| Street objects: all of the map's go into the editor (its camera flies anywhere), not only the spawned ones near the skater; they are no part of the budget | `city_out`, `park_editor::street_object` |
| A built prop has its own locator id (`city_layer::built`): the session marker can take it, a reset puts it back where it was placed (TU3's spawned DMOs have the null id: a reset culls them) | `Drop::placed` |
| Reset All Props: the LB menu's Y row, shown once something was built, with the retail spawner's question (`ID_DMO_RESET_CONFIRMATION`) | `city_clear` |
| Online games and Party Play: the layer is off the map and not saved meanwhile | `city_hide` |
| No start marker, park volumes, camera ceiling, achievement. Leaving: as in a park (skater and session marker at the spot under the view); no water, not inside a wall; else where he stood | main.cpp's editor enter / leave block, `leave_editor` |
| Limits: the retail budget (748 pieces, 200 000 collision triangles, 47 / 48 props, the world's memory limits) with the retail popup | `park_editor::park_budget_of` |
| Drawing while skating: the pieces have a vertex buffer of their own, sent only when they change (the census, fades and pushed props upload the others' often). Culled per piece (view, curtains, shadow tiles). While the editor is open they are in the props' buffer with their item states, as in a park | `park_session::send_city_pieces` -> `VulkanRenderer::upload_static_pieces` (`static_props[1]`; [0] = the Christmas decorations). `SKATE3_DECOR_TRACE=1` prints what is drawn |
| Light: TU3 lights pieces by the park's projected lightmap, which a city has none of. Each pixel gets 0.12 (shade) + 0.33 N.L in the sun, shadowed by the static world-shadow map (28.8 m round the camera) and the cascades; Dynamic Lighting's live light when that is on; x 1 / 0.33 in Skate 2's and x 1 / 0.7 in Skate 1's and Skate It's maps, whose lightmaps are brighter. Levels are calibration, not retail data | `retail_world.cpp` `city_piece` (bank word 26 = 3, word 20), `map.frag` `city_piece` |
| Shadows: pieces cast into the near cascades. The cascades reach 6 m over and under the skater (TU3), so the top of a taller ramp casts none | `rebuild` (`casters`), `static_props` |
| Models: every recipe's is registered when a city loads (about 54 MB of card memory and 90 MB of memory more, estimated) | main.cpp `DROPPER palette` |
