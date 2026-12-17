# Click-driven routines

A routine is a **script**: a list of steps that run top to bottom, one at a time, loop after loop. Each step does one thing: click, move the cursor, wait, or run your code. **One clock.** Anything that changes your mock uses **`{ click }`** (your handlers) or **`{ run }`**, not a second schedule on the routine.

```typescript
// Your click handlers and resetApp() — busker does not wire these.

busk(root, {
    start: [0.55, 0.25],
    steps: [
        {wait: 900},
        {click: '[data-nav-item="alerts"]', wait: 1500},
        {click: '[data-row="p0"]', wait: 2600},
        {click: '[data-close]', wait: 900},
        {run: () => resetApp(root)},
    ],
    clickTargets: ['[data-nav-item="home"]'],
});
```

## Steps

| Step | What it does |
|---|---|
| `{ click: 'selector', wait?, optional? }` | Glide to the element, hover for `dwellMs`, press, and **really** `.click()` it at the end of the press. Then pause for `wait` ms. |
| `{ move: selector \| [x, y], wait?, optional? }` | Glide somewhere **without** pressing, then pause for `wait` ms. |
| `{ wait: ms }` | Pause: reading time after whatever just opened or happened. |
| `{ run: () => void }` | Your code once at this point (toggle a class, append a row, update copy, whatever your mock needs). |

A `wait` on a click or move step belongs to that step: when the step is skipped, so is its pause. A standalone `{ wait }` or `{ run }` always plays.

## Skipped steps

Busker looks up each step's target when the step's turn comes, not ahead of time. A target counts as shown when it and its ancestors are not `display: none` or `visibility: hidden` and it has a box. Opacity does not count, so a target that is fading in is shown.

When a `click` or `move` target is not shown, the whole step is skipped: no glide, no click, no `wait`. The cursor stays where it is and the next step starts in the same frame. A click whose target disappears before the press lands is skipped too.

That is how one script covers every layout. A phone-only control gets `optional: true` and carries the pause that only makes sense when it was clicked:

```typescript
steps: [
    {click: '[data-nav-toggle]', wait: 280, optional: true},
    {click: '[data-nav-item="alerts"]', wait: 1500},
    // …
],
```

On desktop, where the toggle is hidden, the show goes straight to the nav item.

A skipped step without `optional: true` logs a `console.warn` with its index and selector, once per step per page load, so a typo in a selector does not fail silently. If every step that takes time is skipped, the loop holds for a second before it starts again.

Busker also measures the page when each step starts, so a resize or breakpoint change applies from the next step.

## Cursor motion (`motion`)

Glide timing is **not** on each step. Pass `motion` once on the routine (defaults are tuned for product mocks):

```typescript
busk(root, {
    motion: {
        glide: {base: 200, perDoubling: 120},
        dwellMs: 300,
        easing: [0.36, 0.03, 0.22, 1],
    },
    steps: [/* … */],
});
```

Each glide starts from wherever the cursor is and takes:

```
glide ms = base + perDoubling * log2(1 + distance / 40)
```

So a short hop still reads, and a glide across the screen does not drag:

| Distance | 0 px | 10 px | 100 px | 300 px | 1000 px | 1400 px |
|---|---|---|---|---|---|---|
| Time | 200 ms | 239 ms | 417 ms | 570 ms | 764 ms | 820 ms |

Progress along the line uses **`easing`**, a CSS-style cubic-bezier. The cursor follows its target while it glides and dwells, then holds still from the press on, so a click that reshapes the layout does not drag the cursor with it.

## Click targets

Every `click` step's selector looks clickable and counts as a hit when a visitor clicks it (dead clicks get the miss hint). Add **`clickTargets`** for anything else a visitor can click that the show does not:

```typescript
clickTargets: ['[data-nav-item]', '[data-filter]'],
```

Busker does **not** change your UI. Wire `click` handlers (or rely on scripted `{ click }` steps) for navigation, filters, and modals. To reset the mock before the next lap, add a final `{ run: () => … }` step.

## Where the cursor starts

`start` is where the cursor rests before the first step, as a fraction of the root: `[0.55, 0.25]` is a bit right of centre, a quarter of the way down. It defaults to the middle.

When a loop ends somewhere else, Busker glides back to `start` on its own &mdash; same timing and easing as every other glide, after the last click's ring has finished. Do not add a `{ move }` at the end to park the cursor. Use `{ move }` when the cursor is on its way to something the demo does.

After the return glide, the cursor rests at `start` for 1 second before the next lap. Change that with `loopPauseMs`. A trailing `{ wait }` on the last step does not do that &mdash; the wait runs on the last pose, then Busker glides home.

```typescript
busk(root, {
    loopPauseMs: 2_000,
    steps: [
        // …
        {run: reset},
    ],
});
```

## Delay before the loop

`delay` waits after the mock is eligible to play (`visibility` + `canPlay`) before the first step. During that wait the cursor stays hidden and `play()` / `pause()` do nothing, unlike a leading `{ wait }`, which keeps the cursor visible at `start`. If the mock scrolls off screen or `canPlay()` goes false mid-wait, the timer resets and starts again when eligibility returns.

```typescript
busk(root, {
    delay: 900,
    steps: [
        {click: '[data-nav-item="alerts"]'},
        // …
    ],
});
```

## Tracing a routine

`onStep` hears about every step as it starts, is skipped, or fires its click. Use it to debug a script in the browser:

```typescript
busk(root, {
    onStep: ({type, index, element}) => console.debug(type, index, element),
    steps: [/* … */],
});
```

## Migrating from v3

Docs for older releases live in the README at each tag, e.g. [v3.4.1](https://github.com/logfoxai/busker/tree/v3.4.1#readme).

| v3 | v4 |
|---|---|
| `motion: {pxPerSecond, minMoveMs}` | `motion: {glide: {base, perDoubling}}` |
| `{ click: '…' }, { wait: 900 }` | Still works. `{ click: '…', wait: 900 }` skips the pause with the click. |
| Separate step lists per breakpoint | One list; mark layout-specific steps `optional: true`. |
| `freezeAt: 9400` (ms) | `freezeAt: 3` (step index) |
| `show.duration` | **Removed.** Loop length depends on which steps play. |
| `compile()`, `compileStepStarts()`, `compileScriptTimeline()`, `stretchGlide()`, `glideIndexAt()` | **Removed.** Use `onStep` to follow a routine. |
| `positionAt(from, to, glide, t, ease)` | `positionAt(from, to, progress, ease)` |

← [Markup](./markup.md) &middot; Next: [When a visitor takes over](./taking-over.md)
