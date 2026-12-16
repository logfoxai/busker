---
name: busker
description: Rules for building or changing a busker demo — scripted cursor animations over a fake product UI. Use when editing a routine, a mock's markup, or busker itself.
disable-model-invocation: true
---

# busker

The [README](https://raw.githubusercontent.com/logfoxai/busker/main/README.md) indexes the guides (§ Contents). Read the ones you need before changing a routine.

1. **Never time page changes.** If a click causes it, script a `{ click }` and let the real click handler change the UI. Use `{ run }` for anything that is not a click. UI on its own timer drifts the first time a pause changes.
2. **Busker does not switch scenes, open modals, or filter lists.** Your click handlers do.
3. **`{ move }` never clicks.** Only a `{ click }` step fires a real `.click()` and the press.
4. **Targets are selectors, looked up when the step starts.** Never pass coordinates for something in the DOM.
5. **Glide timing lives only in the routine's `motion`.** Steps carry no durations except `wait`.
6. **One step list for every layout.** A step whose target is not shown is skipped, `wait` included. Mark layout-specific steps `optional: true`. Never keep separate phone and desktop routines or rebuild on a media query.
7. **Do not end with a `{ move }` back home.** The loop already glides back to `start`. For a between-loop rest at `start`, use `loopPauseMs`, not a trailing `{ wait }` on the last step.
8. **`click` steps plus `clickTargets` are the full list of clickable things.** List in `clickTargets` only what the show never clicks. Never keep a parallel CSS list of `cursor: pointer` selectors.
9. **Write plain `:hover` and `:active`.** Busker rewrites page stylesheets at mount to match its cursor. Do not add `.is-hover` / `.is-pressed` rules, except for styles busker cannot see: cross-origin sheets, sheets added after mount, and shadow DOM.
10. **Pointer handlers already see the demo cursor.** It sends real pointer events with `pointerType: 'busker'`. Never mirror `is-hover` into state with a MutationObserver, and never use `event.isTrusted` to tell the demo from a visitor (every scripted click is untrusted).
11. **Set `freezeAt`** to the step whose target shows the point of the demo. Under reduced motion busker only hovers that target.
12. **Call `destroy()` on unmount.**

## Timing

1. **After a click, wait for the change to finish animating, then long enough to read it.** About 500ms for a control that changes state, about 2s for a new page or panel.
2. **Before heading for something that animates in, wait until it lands.** Put the `{ wait }` after the `{ run }` that shows it.
3. **Rest between loops with `loopPauseMs`.** Demos on the same page share one value so they loop on one rhythm.
4. **Never glide twice in a row.** Every glide ends in a click or a pause. A `{ move }` straight into the next glide looks like the cursor changing its mind.

## Changing busker itself

Keep timing, easing, and interpolation pure (`src/timeline.ts`, `src/easing.ts`) with exhaustive unit tests. `src/busk.ts` is the DOM adapter, tested in happy-dom with a hand-driven clock; happy-dom does no layout, so every rect is zero.
