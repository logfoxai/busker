# API reference

```typescript
import {busk} from '@logfox/busker';

const show = busk(root, routine);
```

## `busk(root, routine)`

Puts on a show inside `root`, an `HTMLElement`. Returns a [`Busker`](#busker). Starts by itself once the root is on screen.

## `Routine`

Every routine has a non-empty **`steps`** array. In development, `busk()` validates the routine up front ([runtyp](https://github.com/logfoxai/runtyp)) and throws before touching the DOM if the shape is wrong or includes unknown fields. Production builds (`NODE_ENV=production`) skip the check, so runtyp stays out of your bundle; call `assertRoutine` yourself if you build routines from untrusted input.

| Field | Type | Default | What it does |
|---|---|---|---|
| `steps` | [`Step[]`](#step) | &mdash; | **Required.** The only timeline. |

| Field | Type | Default | What it does |
|---|---|---|---|
| `start` | [`Point`](#point) | `[0.5, 0.5]` | Where the cursor rests before the first step, as a fraction of the root's size. |
| `delay` | `number` | `0` | Ms to wait after the show becomes eligible (`visibility` + `canPlay`) before the loop starts. While waiting, the show is not playing — `play()` / `pause()` are no-ops and the cursor stays hidden. Restarts if eligibility is lost mid-wait. |
| `loopPauseMs` | `number` | `1000` | Ms the cursor rests at `start` after the return glide, before the next loop. |
| `motion` | [`MotionConfig`](#motionconfig) | see below | Glide timing for all `{ click }` and `{ move }` steps. |
| `clickTargets` | `string[]` | none | More selectors that look clickable and count for the miss hint. Every `click` step's selector is included already. |
| `visibility` | `number` | `1` | How much of the root must be on screen to run, as a fraction. |
| `canPlay` | `() => boolean` | always `true` | Extra condition to run, checked with `visibility`. See [Stopping and starting](./taking-over.md#stopping-and-starting). |
| `freezeAt` | `number` | `0` | Index of the step whose target is hovered under `prefers-reduced-motion`. See [Reduced motion](./taking-over.md#reduced-motion). |
| `onStep` | `(event: StepEvent) => void` | none | Called when a step starts, is skipped, or fires its click. Errors it throws are caught. See [`StepEvent`](#stepevent). |
| `exploreHint` | `boolean \| string \| ExploreHintConfig` | `true` | A "Click to explore" pill that tails the visitor's pointer. On by default; pass `false` to disable, a string for your own label, or a config object. |

## `Step`

One line in a click-driven script, exactly one of:

| Shape | What it does |
|---|---|
| `{ click: string, wait?: number, optional?: boolean }` | Glide, dwell, press, real click, then pause `wait` ms. |
| `{ move: string \| [number, number], wait?: number, optional?: boolean }` | Glide without pressing, then pause `wait` ms. |
| `{ wait: number }` | Pause (ms). Always plays. |
| `{ run: () => void }` | Run code once; cursor unchanged. Always plays. |

A `click` or `move` step whose target is not shown when its turn comes is skipped whole, `wait` included. `optional: true` marks a step whose target is expected to be missing sometimes, so its skip does not warn. See [Skipped steps](./routines.md#skipped-steps).

## `Point`

`[number, number]`: a spot as a fraction of the mock root (`[0.5, 0.5]` is center). Used for routine [`start`](#routine) and `{ move: [x, y] }` steps. Point targets are always shown.

## `MotionConfig`

| Field | Default | What it does |
|---|---|---|
| `glide` | `{base: 200, perDoubling: 120}` | Glide ms = `base + perDoubling * log2(1 + distance / 40)`. Either field can be set alone. |
| `dwellMs` | `300` | Hover on target before a `{ click }` presses. |
| `easing` | `[0.36, 0.03, 0.22, 1]` | CSS cubic-bezier control points for glide progress. |

Exports: `cubicBezierEasing`, `DEFAULT_EASING`, `DEFAULT_MOTION`, and `glideDurationMs(distancePx, motion?)`, which returns the glide time busker uses for a distance.

## `StepEvent`

| Field | Type | What it does |
|---|---|---|
| `type` | `'start' \| 'skip' \| 'click'` | The step started, was skipped, or fired its click. A click step whose target vanishes before the click lands sends `start`, then `skip`. |
| `step` | [`Step`](#step) | The step itself. |
| `index` | `number` | Its position in `steps`. |
| `element` | `HTMLElement \| null` | The step's target. `null` when skipped, and for `wait`, `run`, and point moves. |

## `ExploreHintConfig`

| Field | Default | What it does |
|---|---|---|
| `text` | `"Click to explore"` | Pill label. |
| `dismissAfterMs` | `1800` | Ms after pop-in before auto pop-out (fixed for the visit; pointer motion does not extend it). |
| `durationMs` | &mdash; | Alias for `dismissAfterMs`. |
| `offsetX` | `1.75rem` | Gap to the right of the pointer (any CSS length). |

Exports: `EXPLORE_HINT_TEXT`, `EXPLORE_HINT_DISMISS_MS`, `EXPLORE_HINT_OFFSET_X`.

## `Busker`

| Member | What it does |
|---|---|
| `play()` | Start or resume. A no-op once a visitor has taken over. |
| `pause()` | Hold where it is. |
| `retractExploreHint()` | Hide the explore hint without ending the show. |
| `stepAside()` | Hand the mock to the visitor: stop for good, hide the cursor. |
| `destroy()` | Stop everything and remove every class, listener, and observer busker added. |

## `DEMO_POINTER_TYPE`

`'busker'`, the `pointerType` on every pointer event the demo cursor sends. Check it in mock handlers that should treat the demo cursor differently from a visitor's mouse. See [How the demo cursor hovers](./styling.md#how-the-demo-cursor-hovers).

← [When a visitor takes over](./taking-over.md) &middot; [Styling](./styling.md)
