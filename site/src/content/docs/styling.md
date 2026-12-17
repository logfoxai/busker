# Styling

`busker.css` is optional. It styles the cursor, the ripple, the pointer affordance, the miss hint, and the explore hint &mdash; about 80 lines, all scoped to `.busker`. It does **not** style your mock.

```typescript
import '@logfox/busker/busker.css';
```

Or copy it into your own stylesheet and edit it. There is nothing clever in there.

## Customizing the pointer

You do not add pointer markup to your mock. When `busk()` starts, busker creates a `[data-cursor]` element on the root unless you already put one there. The default is a soft dot (not an arrow) so it reads as part of the demo, not the visitor's OS cursor.

**Tune the default** with CSS variables on the mock root (or any ancestor):

| Property | Default | What it is |
|---|---|---|
| `--busker-accent` | `#7c3aed` | Press colour and click ripple. Match your brand. |
| `--busker-cursor-size` | `0.95rem` | Dot diameter. |
| `--busker-cursor-fill` | `rgb(0 0 0 / 0.42)` | Dot fill at rest. |
| `--busker-cursor-edge` | `#fff` | Ring so the dot stays visible on dark UI. |
| `--busker-cursor-shadow` | `rgb(0 0 0 / 0.3)` | Dot drop shadow. |
| `--busker-cursor-z-index` | `999` | Above in-mock UI; below typical site chrome (nav, modals). Override on `.busker` if you need a different stack. |

```css
.my-mock {
    --busker-accent: #e5484d;
    --busker-cursor-size: 1.1rem;
}
```

**Use your own shape** (arrow, branded SVG, etc.): add one element with `data-cursor` inside the mock root before you call `busk()`. Busker moves that element instead of creating a dot. `destroy()` removes a busker-created cursor only; it leaves yours in the DOM.

```html
<span data-cursor aria-hidden="true">
    <svg viewBox="0 0 11 18" width="16" aria-hidden="true">
        <path d="M0 0 L0 16 L4 12.5 L6.5 18 L9 17 L6.5 11.5 L11 11 Z"/>
    </svg>
</span>
```

Turn off the default dot styling so your art shows through:

```css
.busker [data-cursor] {
    background: none;
    border: 0;
    box-shadow: none;
    height: auto;
    width: auto;
}
```

Busker only sets `translate` (position) and the `is-*` press/ripple classes on `[data-cursor]`, and keeps it `pointer-events: none` so hit tests see the mock underneath. Size, colour, and artwork are yours.

## Demo hover and press

Write plain `:hover` and `:active`. Busker makes them match the demo cursor too.

```css
.my-button:hover {
    background: var(--accent-muted);
}

.my-button:active {
    transform: scale(0.96);
}
```

### How the demo cursor hovers

The drawn cursor acts like a mouse inside the root. Each frame, busker finds the element under it (`document.elementFromPoint`) and, as that element changes, sends it `pointerover` / `pointerout`, `pointerenter` / `pointerleave` on each ancestor up to the root, and `pointermove` while the cursor moves. Every event has `pointerType: 'busker'` and real `clientX` / `clientY`. Busker stops them at the root, so page-level listeners never see them. Elements with `pointer-events: none` are not hit, same as with a real mouse.

The element under the cursor and each of its ancestors up to the root get `is-hover`, the same set `:hover` would match. Things the cursor passes over light up while it is over them. Pointer-driven code in your mock (tooltips on `pointerenter`, a chart that follows `pointermove`) reacts to the demo cursor without any busker-specific wiring.

`is-hover` always follows the drawn cursor, so a visitor's mouse in the mock shows both its own `:hover` and the demo's. Only the hover events go quiet: while a visitor's real pointer moves inside the root, busker sends `pointerout` / `pointerleave` and holds back further hover events, so your handlers see one pointer at a time. Once the real pointer rests for 1.5s, or leaves the root, busker sends `pointerover` / `pointerenter` for whatever is under the drawn cursor and carries on. It also lets go of its hover when the show pauses, steps aside, or is destroyed.

### How `:hover` and `:active` match it

When `busk()` mounts, busker walks `document.styleSheets` and edits each rule's selector in place: `:hover` becomes `:is(:hover, .is-hover)` and `:active` becomes `:is(:active, .is-pressed)`. Editing in place keeps cascade order and specificity. It looks inside `@media`, `@layer`, `@supports`, `@container`, and nested rules, rewrites each sheet once per page however many shows mount, and leaves selectors that already mention `.is-hover` or `.is-pressed` alone.

Not covered: cross-origin sheets (their rules cannot be read), sheets added after `busk()` mounts, and styles inside shadow roots. For those, pair the classes yourself: `.my-button:is(:hover, .is-hover)`. `destroy()` leaves rewritten selectors in place; they only match while busker sets the classes.

### Press

While the cursor is down on a click step, busker sends `pointerdown` to the target, adds `is-pressing` to `[data-cursor]` and `is-pressed` to **`button`**, **`[data-busker-press]`**, or **`[role="button"].is-interactive`** for 200ms, then sends `pointerup` and clicks. If the target goes away first, or the show pauses mid-press, it sends `pointercancel` instead. Mark chip-style controls with `data-busker-press`. Use `data-busker-no-press` on inline back lines and text links. If the step selector hits a child inside a `<button>`, busker walks up to the pressable wrapper for `is-pressed`.

```css
.mock-btn {
    transition: background 0.16s ease, box-shadow 0.16s ease; /* not transform — snap press */
}

.mock-btn:active {
    transform: scale(0.96);
}
```

Omit `transform` from the base transition so press and release stay sharp.

Dropdown fields: put `data-busker-press` on the chip trigger and `data-busker-menu` on the panel. Menu row clicks do not press the trigger behind them.

## Explore hint

When the routine sets [`exploreHint`](./taking-over.md#the-explore-hint), busker appends the pill to `document.body` — `position: fixed`, viewport coordinates — so mock `overflow: hidden` never clips it:

```html
<span data-explore-hint><span data-explore-hint-pop><span data-explore-hint-face>Click to explore</span></span></span>
```

The outer span follows the pointer with `left` / `top` only (no transforms on that node). `[data-explore-hint-pop]` scales in and out; `[data-explore-hint-face]` is a painted frosted pill (gradient, border, shadow — no `backdrop-filter`, so follow + pop stay smooth).

Because the pill is appended to `document.body`, **`busker.css` defines explore-hint colours on `:root`**, not on `.busker`. They track **`prefers-color-scheme`** and **`html[data-theme='light'|'dark']`** (Starlight and similar doc themes) automatically. Override on **`.busker`** only when a mock needs its own pill (for example a always-light product frame on a dark landing page). Restyle the pill through `[data-explore-hint-face]`:

```css
[data-explore-hint-face] {
    background: var(--accent);
    color: #fff;
}
```

`--busker-hint-bg` and `--busker-hint-ink` cover the common case. Horizontal gap from the pointer defaults to `1.75rem` — override with `offsetX` on `ExploreHintConfig` or `--busker-hint-offset-x` on the root for CSS-only tweaks (the JS default matches the variable). Per-visit duration defaults to 1800ms via `dismissAfterMs` or `durationMs` (starts when the hint pops in; moving the mouse does not extend it). The pill sits one step below the cursor (`calc(var(--busker-cursor-z-index) - 1)`) and never intercepts clicks; any click on the mock hides it until the next hover (takeover calls `dismiss()` for good). Under `prefers-reduced-motion` the pop and fade are off and the follow snaps instead of gliding.

## Your mock

Product layout, nav, modals, and transitions live in **your** stylesheets. Busker never reads your nav or page markup and never hides siblings for you. When a step or a visitor clicks, your handlers update the DOM; busker only moves the cursor and toggles the affordance classes in [Markup](./markup.md#what-busker-writes).

## Two lengths are in both places

`is-ringing` lasts 500ms and `is-hint` lasts 1.5s. Those numbers are in `busker.css` as animation durations and in the JavaScript as the moment it takes the class off again. Change one, change the other.

## Reduced motion

`busker.css` turns off the cursor transition and the hint animation under `prefers-reduced-motion: reduce`. The loop itself is already off &mdash; that is handled in JavaScript, not CSS, so a frozen mock costs nothing.

← [When a visitor takes over](./taking-over.md) &middot; Next: [API reference](./api-reference.md)
