# Xen'drik Hexcrawl & Journeys — v0.1.7

## Scene-linked journey navigation (new)

Journey movement is now driven **only** by the six arrows in the Journey Manager, rather than token-movement hooks. Each press moves one adjacent hex using Foundry v14's native hex grid APIs and advances one hex of travel, including the existing travel-condition and encounter rolls.

- A journey links to a specific **Scene** and creates its own **locked, actorless Token** on that scene. Existing party tokens aren't modified.
- New journeys automatically bind to the currently viewed hex scene and create their marker if possible.
- Existing journeys can use **Bind Current Scene / Create Marker** (or open their linked scene to create a missing marker).
- The marker cannot be dragged in normal Foundry movement; document coordinate changes are blocked unless originated by the navigation controls.
- An image preview, image-path field, **Browse**, and **Apply** controls update the journey marker's token art.
- The six arrow buttons follow the supplied northwest, northeast, east, southeast, southwest and west arrangement. Foundry's six hex neighbors are mapped uniquely, including on differently oriented grids.
- Movement while the journey is **inactive** repositions the marker without advancing time or encounters. While the journey is **paused**, arrows are disabled.
- **Traveler's Curse:** Forced movement is performed using the arrow interface, without retriggering travel checks. In single-direction mode the first step sets the direction for all remaining curse moves; each-step-random mode rolls a visible d6 for each forced move.
- Old journeys are retained and can acquire their own new marker without adopting or moving the old tracked party token.
- The journey sidebar displays the linked scene for each journey.

**Important:** Hexagonal-grid scenes are required. A scene-linked journey must be viewed on its assigned scene before the controls can move its marker. The marker's position on creation defaults to the middle of the scene; arrows can reposition it before starting the journey.

## Existing mechanics retained

- D&D 5e native skill-roll capture for active tracking prompts, with journey restrictions on each participating character and skill.
- Animated travel-condition d10 and encounter dice via Foundry's roll pipeline / Dice So Nice.
- The DM-configurable encounter die, Tracking DC modifiers, rotation rules, success/failure tally, and exhaustion timing.
- Optional world-wide 10-level alternative exhaustion in Game Settings (no separate actor-sheet widget).

## Installation / release

GitHub source changes are on `main`. For a tagged release, push a tag like `v0.1.7`; the `.github/workflows/release.yml` workflow is configured to generate a ZIP and attach it together with `module.json` to the Release. Verify that both assets appear in GitHub Releases before attempting to install from The Forge.

## Testing checklist

1. On a **backup world**, open a hexagonal scene, create a journey, and confirm a new locked Journey token appears.
2. Use arrows before starting: one neighboring hex per press, **no travel log increment**.
3. Start the journey and press one arrow: **exactly one** new traveled hex and the configured travel rolls.
4. Attempt to drag the journey token: its position should not change.
5. Select artwork via Browse, apply, confirm the image changes in the manager and on the scene.
6. Trigger a tracking encounter: navigation pauses until the encounter is resolved.
7. Trigger Traveler's Curse and apply forced steps: confirm no nested conditions/encounters.
8. Reload the world and reopen the linked journey: confirm its scene, token, and artwork persist.
9. Switch to another scene: movement controls should be disabled until the linked scene is opened.

This build was syntax-checked against the source but was **not run in Foundry v14**. Keep the previous working release available for rollback until tested.
