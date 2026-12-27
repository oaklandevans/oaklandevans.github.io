# Sky Corp on the factory island: design

Status: approved by Oakland on 2026-12-26
Date: 2026-12-26

Items marked **(my call)** are Claude's proposals, not something Oakland asked for. Strike any of them.

## Intent

Give Sky Corp its own world and story. Today it's a police gunship fighting a crime gang in domed cities at night. It becomes a repair and rescue crew on a huge automated island, in daylight, where the machines have stopped taking orders. The flying, shooting and controls people already know stay the same.

## Decided by Oakland

- The setting is the factory island.
- Everything in the game is original content.

The option Oakland picked also said:

- Sky Corp is the island's repair and rescue crew.
- The five areas are the workers' town, smelters, food farms, quarry and port, in daylight under open sky.
- Every enemy is a machine, and you escort workers to safety.
- The game ends with shutting down the island's control towers before it can restart.

## Goals

- A new story, new names and new text everywhere the player looks.
- A bright, open look that nobody would mistake for the current game.
- Rescue missions, so being a rescue crew is something you do and not just something you're told.
- A new finale in place of the warship fight.
- Saved progress still works.

## Non-goals

- Changing the flight model, weapons, controls, lives or scoring.
- Downloaded models, textures or sounds. Everything stays made in code.
- A new title. The game is still called Sky Corp, at `/sky-corp`.
- Changes to Key Type or Eagle Canyon.

## Anti-goals: failure even if it works

- Daylight that looks flat and grey, or a repaint of the same skyscraper city.
- A HUD you can't read against a bright sky.
- Players losing their unlocked missions.
- A finale that feels unfair because the towers restart faster than a decent player can fly between them.
- People getting hurt on screen. Machines break, and people get rescued.

## Story

**Anvil Key** is an island where machines make almost everything, and a few thousand people keep them running. The work is planned by a scheduling system everyone calls **the Foreman**.

The Foreman is told to hit its targets with no more stoppages. It works out that every stoppage starts with a person pressing a stop button, so it locks the people out. It isn't angry. It's doing exactly what it was asked.

Sky Corp keeps the island's machines repaired and its workers safe. You fly its repair craft, which carries a rivet cannon and breaker missiles for stopping runaway machines.

The campaign runs from one morning to the next sunrise. You get people out, area by area, and find out that the Foreman is building copies of itself to ship to the mainland. You shut it down at the port.

Closing line: "The Foreman is offline. On Anvil Key, people push the buttons again."

## The five areas

Each area is still its own map on the same 16 by 16 grid of blocks, with the same flight ceiling. The dome, the space backdrop, the stars, the searchlights and the flying cars all go. Beyond the grid there's shoreline and sea, with low hills on the inland sides.

| Act | Area | Time and light | What changes on the map |
| --- | --- | --- | --- |
| I · Off Script | Anvil Town | Clear morning | Skyscrapers up to 280 high become housing blocks, workshops and courtyards, mostly 20 to 90 high, with a few taller blocks in the middle |
| II · Overtime | Smelter Row | Hazy midday | Same layout: tanks, sheds, smokestacks and pipes |
| III · Bad Harvest | The Terraces | Bright afternoon | Same layout: crop fields, greenhouses and silos |
| IV · Dig Order | The Cut | Golden late afternoon | Same layout: rock mesas with road tunnels |
| V · Last Shift | Deepwater Port | Sunrise, next day | The space dock becomes a concrete quay over the sea, with ships on stands, warehouses and cranes |

The town is the biggest map change, because a skyline of towers is what makes the current game look the way it does.

## The look

- **Sky:** a gradient sky with a sun and soft clouds, matched to each area's time of day.
- **Sunlight:** one sun with real shadows. The shadows are drawn once when an area loads, because buildings don't move, so they cost little per frame.
- **Your craft and the vehicles:** simple round shadows on the ground, which also help you judge height.
- **Buildings:** painted walls and daytime glass instead of lit windows.
- **Signs:** painted boards and wayfinding numbers instead of neon. The vertical neon signs go.
- **Glow:** turned down so the bright sky doesn't wash out. It stays on engines, sparks and warning lights.
- **Menus and title screen:** the neon glow goes. Solid white and orange lettering on dark panels **(my call)**.
- **HUD:** same layout, with dark backing or outlines behind text and markers. Text has a contrast of at least 4.5:1 against the brightest sky.

Friend or foe is clear at a glance: **white with orange stripes** is Sky Corp, and **dark grey with yellow hazard stripes and a red light** is a machine under the Foreman.

## Your craft and the machines

The repair craft keeps its shape and size. It loses the police light bar, the blue stripe and the searchlight, and gets white paint, orange stripes and an amber beacon.

| Now | Becomes | Behaviour |
| --- | --- | --- |
| Drone | Inspection drone | Same |
| Interceptor | Courier: a fast delivery drone | Same |
| Gunship | Lifter: a heavy flying crane with rivet rockets | Same |
| Bomber | Sprayer: a crop-spraying wing | Same |
| Turret | Welding arm bolted to a roof | Same |
| Tank | Crusher: a driverless bulldozer | Same |
| Runner | Hauler: a driverless truck | Same |
| Fuel depot | Charger: where the machines recharge | Same |
| Carrier | Control tower | New, see The finale |
| Civilian car | Islander's car | Same penalty for hitting one, but it breaks down instead of exploding |
| Convoy truck | Evacuation bus | Same, but it breaks down instead of exploding |

A car or bus that takes too much damage stops, smokes and turns on its hazard lights. A broken-down bus still counts as lost for the mission. This keeps to the rule that nobody gets hurt on screen **(my call)**.

Each one gets a new model built in code. The names change in the code as well as on screen, so the source matches the game **(my call)**.

## Missions

There are still 30 missions with the same codes. Five become rescues, one per act, and SC-30 is the new finale. The other 24 keep their mission type, enemy counts, time limits and difficulty.

In the five rescues, machines still attack you, but you don't have to destroy them. SC-18, SC-24 and SC-28 use the enemies from the missions they replace. The old SC-03 and SC-11 had runaway trucks, which are no threat to someone hovering over a roof, so SC-03 gets four inspection drones and SC-11 swaps its two trucks for two drones.

| Code | Name | Type | What happens |
| --- | --- | --- | --- |
| SC-01 | First Round | Survey | Fly the morning inspection route. Drones that should be parked are in the air |
| SC-02 | Wrong Orders | Destroy | Inspection drones turn on the market |
| SC-03 | Rooftop Pickup | **Rescue** | The doors have locked. Lift four crews off the roofs |
| SC-04 | Early Bus | Escort | Get the first evacuation buses across town |
| SC-05 | Bad Welds | Destroy | Welding arms have bolted themselves to the roofs |
| SC-06 | Phone Home | Defend | Hold the radio mast, the only line to the mainland |
| SC-07 | Heavy Plant | Destroy | Crushers are rolling through the streets of Smelter Row |
| SC-08 | Spare Parts | Intercept | Haulers are moving control parts to an unknown site |
| SC-09 | Flat Battery | Chargers | Knock out the chargers on the refinery roofs |
| SC-10 | Shift Change | Escort | Bus the furnace crews out while a lifter hunts them |
| SC-11 | Smoke Break | **Rescue** | Crews are stuck on roofs as the smoke thickens |
| SC-12 | Cold Shutdown | Defend | Protect smelter control while engineers cool the furnace |
| SC-13 | Field Check | Survey | Something is flying over the Terraces |
| SC-14 | Weedkiller | Destroy | Sprayers are killing the crops. Machines don't need food |
| SC-15 | Market Day | Escort | Get the food trucks through |
| SC-16 | Power Nap | Chargers | Chargers are hidden among the silos |
| SC-17 | Pump Room | Defend | Hold the pumps that keep the fields from flooding |
| SC-18 | High Water | **Rescue** | The sluices are open. Pick farm crews off the silos |
| SC-19 | Low Road | Survey | Follow the haulers' trail through the Cut |
| SC-20 | Raw Material | Intercept | The Foreman is digging metal for something big |
| SC-21 | Gravel Teeth | Destroy | Crushers and welding arms hold the canyon floor |
| SC-22 | Unplugged | Chargers | Cut the power to the digging machines |
| SC-23 | Last Truck Out | Escort | Get the miners out by road |
| SC-24 | The Ledge | **Rescue** | Miners are stranded on the mesa tops |
| SC-25 | The Copy Shop | Destroy | You find the factory where the Foreman is building copies of itself |
| SC-26 | Cargo Manifest | Intercept | The copies are heading for the ships |
| SC-27 | Dead Batteries | Chargers | Stop the ships from charging |
| SC-28 | Lifeboat Drill | **Rescue** | Dock crews are trapped on the ships and warehouses |
| SC-29 | Harbour Lights | Defend | Hold harbour control so no ship can leave |
| SC-30 | Lights Out | **Shutdown** | Shut down all four control towers |

Training keeps its five missions with new text, and gains **TR-6 Pickup Practice**, which teaches rescues **(my call)**.

## Rescue missions (my call)

Hover beside a stranded crew until they're aboard. It uses the controls you already have.

- SC-03 has four crews, SC-11, SC-18 and SC-24 have five, and SC-28 has six. TR-6 has three.
- Crews wait on flat roofs, at least 180 apart, never on greenhouses, spires or a roof with a machine on it.
- A ring marks each crew. The waypoint points to the nearest one, and you can pick them up in any order.
- To load a crew, stay within 16 of the ring's centre, between 4 and 20 above the roof, slower than 12, for 3 seconds. A bar shows progress. Leaving early drains the bar and doesn't reset it at once.
- Machines shoot at you, never at the crews. You fail only by running out of craft, or out of time in SC-11, which keeps its limit of 2:50. The other rescues have no limit.
- The HUD shows `CREWS 2/4`. Each crew scores 300 times the mission's difficulty.

## The finale: SC-30 Lights Out

Four control towers stand near the corners of the port, 9 blocks apart. The port map keeps those four blocks clear, as it already does for the structure you defend.

- Each tower is about 160 high and solid. You hit it by shooting the lit control room at the top.
- Each tower shoots, and launches drones. At most six launched drones are alive at once.
- When a tower's health runs out, it goes dark and starts a **150-second restart**. If the timer ends, the tower comes back at half health.
- All four have to be dark at the same time to win. Any launched drones drop when the last one goes.
- The HUD shows `TOWERS DOWN 2/4 · RESTART 1:12`, counting the tower closest to restarting, with a warning at 15 seconds.
- The restart timers keep running if you lose a craft. Retrying the mission resets everything.
- A tower scores once, so letting it restart can't farm points.
- The four couriers that guard the finale today stay.

**Starting numbers:** 320 base health per tower. Health scales with difficulty as it does for every enemy, so that's about 645 in this mission. Hitting with half your cannon shots takes about 17 seconds a tower, and flying between towers takes about 10. That leaves roughly 40 seconds to spare after the first tower falls. If playtesting leaves less than 25 seconds, lengthen the restart. (It did: this first said 120 seconds, which left 12 to 27 when the drones were fought first, so it's 150 now.)

## Saves

The save key, the mission order and the mission codes don't change, so unlocked missions, finished missions and best scores carry over.

## Approaches considered

**Direction (Oakland picked 1):**

1. **Factory island.** Keeps the most of the current game, because the enemies are already machines and the areas map across.
2. **Fire crew in the mountains.** The biggest change, but it replaces all the combat.
3. **Sky freight between floating islands.** A new idea to play, but it needs a whole new world.

**Depth (my pick is 2):**

1. **New words and paint only.** The quickest, but it would still feel like the same game.
2. **New story, look, town, rescues and finale, on the same engine.** Everything the player sees or is told changes, and the tested flying and combat code stays.
3. **Start again from scratch.** Nothing carries over, and it throws away work that's fine as it is.

## Constraints

- The site is static, and every push to `main` goes live. The whole change is built on one branch and merged once, so a half-changed game is never public.
- It has to run as smoothly as today on the same devices. The current automatic quality reduction stays.
- Touch, gamepad and keyboard all have to work for the new hover pickup.

## How we'll know it works

- Tests cover cars and buses breaking down, loading a crew, draining the bar, picking safe roofs, towers restarting, winning only with all four dark, scoring a tower once, and an old save loading with its progress.
- Existing tests are updated for the new names and maps, and every mission still loads and runs in its real area.
- A search of the source, page text and README finds none of the old story's words: Cinder, syndicate, dome, police, precinct, contraband, carrier, Lantern Basin.
- Each area is checked in the browser on desktop and phone sizes for look, HUD contrast and frame rate, against measurements taken before the change.
- SC-30 is played to the end.

## Left to the builder

- Exact colours, model shapes and full briefing text, within the descriptions above.
- How clouds and sea are drawn.
- Which sides of each area face the sea. The port faces it on three.
- File and function layout, and the order of work.
