---
name: busker
description: Rules for building or changing a busker demo — scripted cursor animations over a fake product UI. Use when editing a routine, a mock's markup, or busker itself.
disable-model-invocation: true
---

# busker

The [README](https://raw.githubusercontent.com/logfoxai/busker/main/README.md) indexes the guides (§ Contents). Read the ones you need before changing a routine.

1. **Do not time page changes.** If a click causes it, use `{ click }` steps and let the real click do it. UI that changes on a timer will drift the first time a pause changes.
2. **`clickTargets` is the only list of visitor-clickable things.** Each selector gets `is-interactive` and counts for the miss hint. Never hand-maintain a parallel CSS list of `cursor: pointer` selectors.
3. **Scenes, modals, and filters are yours.** Busker does not switch views. Wire `click` handlers (or rely on scripted clicks). Use `{ run }` when you need timed code without moving the cursor.
4. **One step, one job.** `{ click }`, `{ move }`, `{ wait: ms }`, or `{ run }`. A click or move may carry the `wait` that follows it, so the pause is skipped along with the step. Never put glide times on a step.
5. **Glide timing lives in `motion` on the routine**, not in steps. `motion.glide` (`base`, `perDoubling`) sets time per doubling of distance, with one shared `easing` cubic-bezier.
6. **`{ move }` never clicks.** It only glides. A real `.click()` and press animation need a `{ click }` step.
7. **Never use `event.isTrusted` to tell busker's clicks from a visitor's.** Scripted clicks from any source are untrusted. Busker already tracks its own.
8. **Set `freezeAt`** to the index of the step whose target shows the point of the demo. Under `prefers-reduced-motion` busker only hovers that target.
9. **Targets are selectors, looked up when their step starts.** Do not pass coordinates for things that exist in the DOM — the cursor should follow the button when the layout changes.
10. **One step list for every layout.** A step whose target is not shown is skipped whole. Mark layout-specific steps (a phone-only menu toggle) `optional: true`; any other skip warns in the console. Never keep separate phone and desktop routines or rebuild the show on a media query.
11. **Call `destroy()` on unmount.** It removes every listener, observer, and class.
12. **No tests for CSS.** Cursor look, ripple, and hint styling are judged in a browser, not asserted as strings.
13. **Demo hover is not CSS `:hover`.** The fake cursor does not move the OS pointer (`[data-cursor]` is `pointer-events: none`), so `:hover` will not fire on controls the demo cursor passes over. Busker toggles `is-hover` on the **current step target** only. In mock CSS, extend each real `:hover` rule once: `:is(:hover, .is-hover)` on the same selector — including children and `::after`. **Never** add a parallel `.busker:not(.is-aside) … .is-hover` block with different colors; that footgun makes demo hover look wrong after takeover. If the step selector hits a **child** (row inside a button), style via `:has(.is-hover)` on the parent or put `:is(:hover, .is-hover)` on the node that gets the class. Full write-up: [styling.md § Demo hover](https://github.com/logfoxai/busker/blob/main/src/content/docs/styling.md#demo-hover) (repo: `src/content/docs/styling.md`).
14. **Demo press:** pair `:is(:active, .is-pressed)` on buttons and anything with `data-busker-press`. Busker sets `is-pressed` for 200ms — not on `data-busker-no-press` inline chrome. See [styling.md § Demo press](https://github.com/logfoxai/busker/blob/main/src/content/docs/styling.md#demo-press).
15. **The loop glides back to `start`.** If the cursor finishes somewhere else, Busker appends that glide (after the click ring). Do not add a `{ move }` at the end to park, return home, or sit out a reset. Every `{ move }` should be on the way to something the demo does.

## Changing busker itself

Pure timing, easing, and interpolation belong in `src/timeline.ts` and get exhaustive unit tests. `src/busk.ts` is the DOM adapter and is tested through happy-dom with a hand-driven clock. Keep new logic on the pure side of that line where you can.

When editing guides in `src/content/docs/`, match existing prose: em dashes as `&mdash;` in body text (not Unicode `—`); leave dashes inside code fences and string literals alone.
