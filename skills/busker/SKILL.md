---
name: busker
description: Rules for building or changing a busker demo — scripted cursor animations over a fake product UI. Use when editing a routine, a mock's markup, or busker itself.
disable-model-invocation: true
---

# busker

The [README](https://raw.githubusercontent.com/logfoxai/busker/main/README.md) indexes the guides (§ Contents). Read the ones you need before changing a routine.

1. **Do not time page changes.** If a click causes it, use `{ click }` steps and let the real click do it. UI that changes on a timer will drift the first time a pause changes.
2. **`click` steps plus `clickTargets` are the only list of visitor-clickable things.** Every `click` step's selector is clickable already; list in `clickTargets` only what the show never clicks. Each gets `is-interactive` and counts for the miss hint. Never hand-maintain a parallel CSS list of `cursor: pointer` selectors.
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
13. **Write plain `:hover` and `:active`.** Busker rewrites page stylesheets at mount so they also match its `is-hover` / `is-pressed`. Do not pair `.is-hover` or `.is-pressed` by hand, and never add a parallel `.busker:not(.is-aside) … .is-hover` block. Hand-pair only for sheets busker cannot see (cross-origin, added after mount, shadow DOM). See [styling.md § Demo hover and press](https://github.com/logfoxai/busker/blob/main/src/content/docs/styling.md#demo-hover-and-press).
14. **The demo cursor sends pointer events.** `pointerover`/`pointerout`/`pointerenter`/`pointerleave`/`pointermove` as it moves and `pointerdown`/`pointerup` around each click (`pointercancel` if the press is cut short), with `pointerType: 'busker'`, stopped at the root. Pointer-driven mock code (tooltips, hover cards) reacts to the demo on its own; never mirror `is-hover` into state with a MutationObserver.
15. **The loop glides back to `start`.** If the cursor finishes somewhere else, Busker appends that glide (after the click ring). Do not add a `{ move }` at the end to park, return home, or sit out a reset. Every `{ move }` should be on the way to something the demo does.

## Changing busker itself

Pure timing, easing, and interpolation belong in `src/timeline.ts` and get exhaustive unit tests. `src/busk.ts` is the DOM adapter and is tested through happy-dom with a hand-driven clock. Keep new logic on the pure side of that line where you can.

When editing guides in `src/content/docs/`, match existing prose: em dashes as `&mdash;` in body text (not Unicode `—`); leave dashes inside code fences and string literals alone.
