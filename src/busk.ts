import {cubicBezierEasingCached} from './easing.ts';
import {
    PRESS_MS,
    RING_MS,
    DEFAULT_MOTION,
    distancePx,
    glideDurationMs,
    positionAt,
} from './timeline.ts';
import {assertRoutine} from './assert-routine.ts';
import {exploreHint} from './explore-hint.ts';
import {pressableElement} from './pressable.ts';
import type {Busker, Point, Routine, Step, StepEvent} from './types.ts';
import {meetsViewportVisibility} from './viewport.ts';

const DEFAULT_START: Point = [0.5, 0.5];
/** How long a missed click keeps the clickable things lit up. */
const HINT_MS = 1500;
/** Already home. A return glide this short would only add a pause. */
const LOOP_RETURN_MIN_PX = 1;
/** A loop that skipped every timed step waits this long, so `run` steps don't fire every frame. */
const EMPTY_LOOP_HOLD_MS = 1000;
/** A frame that comes late (throttled tab, long task) plays at most this much, so the show resumes instead of skipping ahead. */
const MAX_FRAME_MS = 100;

/** Steps that have already warned about being skipped, per root, for the life of the page. */
const warnedSkips = new WeakMap<HTMLElement, Set<number>>();

/**
 * One step in progress, on its own clock `t`. A beat runs hold → glide →
 * dwell → press → wait, and any phase can be zero. The loop's closing beat
 * (let the ring finish, then glide home) has no step.
 */
interface Beat {
    index: number;
    kind: 'click' | 'move' | 'wait' | 'close';
    el: HTMLElement | null;
    point: Point | null;
    from: Point;
    /** Where the target sits, root-relative px. Tracked until it freezes. */
    aim: Point;
    holdMs: number;
    glideMs: number;
    dwellMs: number;
    pressMs: number;
    waitMs: number;
    t: number;
    frozen: boolean;
    pressed: boolean;
    clicked: boolean;
    /** Set when the target went missing before its click; the beat ends there. */
    cutAt: number | null;
}

function glideEnd(beat: Beat): number {
    return beat.holdMs + beat.glideMs;
}

function pressStart(beat: Beat): number {
    return glideEnd(beat) + beat.dwellMs;
}

function pressEnd(beat: Beat): number {
    return pressStart(beat) + beat.pressMs;
}

function beatEnd(beat: Beat): number {
    return beat.cutAt ?? pressEnd(beat) + beat.waitMs;
}

/** The next moment in the beat where something happens, so a long frame does not jump over it. */
function nextStop(beat: Beat): number {
    const end = beatEnd(beat);
    const stops = [glideEnd(beat), pressStart(beat), pressEnd(beat)].filter((at) => at > beat.t && at < end);

    return stops.length ? Math.min(...stops) : end;
}

function stepTarget(step: Step | undefined): string | Point | null {
    if (!step) return null;
    if ('click' in step) return step.click;
    if ('move' in step) return step.move;

    return null;
}

function mountDemoCursor(root: HTMLElement): {el: HTMLElement; owned: boolean} {
    const existing = root.querySelector<HTMLElement>('[data-cursor]');

    if (existing) return {el: existing, owned: false};

    const el = document.createElement('span');

    el.setAttribute('data-cursor', '');
    el.setAttribute('aria-hidden', 'true');
    root.appendChild(el);

    return {el, owned: true};
}

/**
 * Put on a show inside `root`.
 *
 * UI state (scenes, modals, etc.) is yours — use real click handlers and `{ run }`
 * steps. Busker creates `[data-cursor]` when your markup omits it.
 */
export function busk(root: HTMLElement, routine: Routine): Busker {
    // Bundlers replace NODE_ENV at build time, so production bundles drop the validator and runtyp.
    if (process.env.NODE_ENV !== 'production') assertRoutine(routine);

    const {el: cursor, owned: cursorOwned} = mountDemoCursor(root);

    const motion = {...DEFAULT_MOTION, ...routine.motion};
    const glideEase = cubicBezierEasingCached(motion.easing);
    const start = routine.start ?? DEFAULT_START;
    const clickTargets = routine.clickTargets ?? [];
    const visibility = routine.visibility ?? 1;
    const canPlay = routine.canPlay ?? ((): boolean => true);
    const delayMs = routine.delay ?? 0;
    const steps = routine.steps;

    /** Skip stacked duplicates (e.g. two view layers) that are hidden but still in layout. */
    function isShown(el: Element): boolean {
        if (!root.contains(el)) return false;

        for (let node: Element | null = el; node && node !== root; node = node.parentElement) {
            const style = getComputedStyle(node);

            if (style.display === 'none' || style.visibility === 'hidden') return false;
        }

        const rect = el.getBoundingClientRect();

        return rect.width > 0 && rect.height > 0;
    }

    function queryShown(selector: string): HTMLElement | null {
        for (const el of root.querySelectorAll<HTMLElement>(selector)) {
            if (isShown(el)) return el;
        }

        return null;
    }

    function pointPx(point: Point): Point {
        return [point[0] * root.clientWidth, point[1] * root.clientHeight];
    }

    /** Centre of `el` in px from the root's top-left, or null while it has no box. */
    function centerOf(el: HTMLElement): Point | null {
        const rect = el.getBoundingClientRect();

        if (rect.width === 0 && rect.height === 0) return null;

        const rootRect = root.getBoundingClientRect();

        return [rect.left - rootRect.left + rect.width / 2, rect.top - rootRect.top + rect.height / 2];
    }

    let beat: Beat | null = null;
    /** Index of the next step to start. Past the end, the closing beat is next. */
    let nextIndex = 0;
    let closed = false;
    /** Ms of playback spent in this loop so far. */
    let loopMs = 0;
    /** Ms of playback since mount. The ring outlives its step, so it runs on this clock. */
    let clock = 0;
    let beatStartedAt = 0;
    let ringUntil = 0;
    let cursorAt: Point = pointPx(start);

    let last = 0;
    let rafId = 0;
    let viewportSyncRafId = 0;
    let viewportSyncQueued = false;
    let resizeQuietRafOuter = 0;
    let resizeQuietRafInner = 0;
    let resizeGeneration = 0;
    let resizing = false;
    let playing = false;
    let aside = false;
    let destroyed = false;
    let delayElapsed = delayMs <= 0;
    let delayTimerId = 0;
    let stillHovered = false;
    /** Set while the show clicks for itself, so it does not mistake that for a visitor. */
    let clickingItself = false;
    /** After a scripted press, ignore spurious pointerleave from scene/modal layout churn. */
    let hintScriptedLeaveGraceUntil = 0;
    const HINT_SCRIPTED_LEAVE_GRACE_MS = 320;

    let shownHover: Element | null = null;
    /** A move's target stays hovered through the standalone waits that follow it. */
    let lingeringHover: HTMLElement | null = null;
    let shownPressed: Element | null = null;
    let shownPressing = false;
    let shownRinging = false;
    let shownCursorX = Number.NaN;
    let shownCursorY = Number.NaN;

    function emit(type: StepEvent['type'], index: number, element: HTMLElement | null): void {
        const step = steps[index];

        if (!routine.onStep || !step) return;
        try {
            routine.onStep({type, step, index, element});
        } catch {
            // A broken trace must not take down the show mid-loop.
        }
    }

    function skip(index: number): void {
        const step = steps[index];
        const target = stepTarget(step);

        emit('skip', index, null);
        if (target === null || (step && 'optional' in step && step.optional)) return;

        const warned = warnedSkips.get(root) ?? new Set<number>();

        warnedSkips.set(root, warned);
        if (warned.has(index)) return;
        warned.add(index);
        console.warn(`busker: skipped step ${index} (${String(target)}): its target is not shown`);
    }

    function blankBeat(index: number, kind: Beat['kind']): Beat {
        return {
            index,
            kind,
            el: null,
            point: null,
            from: cursorAt,
            aim: cursorAt,
            holdMs: 0,
            glideMs: 0,
            dwellMs: 0,
            pressMs: 0,
            waitMs: 0,
            t: 0,
            frozen: false,
            pressed: false,
            clicked: false,
            cutAt: null,
        };
    }

    /** A beat that glides from wherever the cursor is now, timed by the distance right now. */
    function glideBeat(index: number, kind: Beat['kind'], el: HTMLElement | null, point: Point | null): Beat {
        const next = blankBeat(index, kind);
        const aim = (el ? centerOf(el) : null) ?? (point ? pointPx(point) : cursorAt);
        const distance = distancePx(cursorAt, aim);

        next.el = el;
        next.point = point;
        next.aim = aim;
        next.glideMs = kind === 'close' && distance <= LOOP_RETURN_MIN_PX ? 0 : glideDurationMs(distance, motion);

        return next;
    }

    /** The loop's last beat: let the last click's ring finish, then glide back to `start`. */
    function closingBeat(): Beat {
        const close = glideBeat(-1, 'close', null, start);

        close.holdMs = Math.max(0, ringUntil - clock);
        if (loopMs === 0 && close.holdMs + close.glideMs === 0) close.waitMs = EMPTY_LOOP_HOLD_MS;

        return close;
    }

    /**
     * Start whatever comes next: run steps fire, steps whose target is not shown
     * are skipped, and the first step that takes time becomes the beat. Returns
     * null once the loop has finished.
     */
    function startNextBeat(): Beat | null {
        while (nextIndex < steps.length) {
            const index = nextIndex;
            const step = steps[index];

            nextIndex += 1;
            if (!step) continue;

            if ('run' in step) {
                emit('start', index, null);
                try {
                    step.run();
                } catch {
                    // Routine `run` steps must not take down the show mid-loop.
                }
                continue;
            }

            if ('click' in step) {
                const el = queryShown(step.click);

                if (!el) {
                    skip(index);
                    continue;
                }
                emit('start', index, el);

                const next = glideBeat(index, 'click', el, null);

                next.dwellMs = motion.dwellMs;
                next.pressMs = PRESS_MS;
                next.waitMs = step.wait ?? 0;

                return next;
            }

            if ('move' in step) {
                const el = typeof step.move === 'string' ? queryShown(step.move) : null;

                if (typeof step.move === 'string' && !el) {
                    skip(index);
                    continue;
                }
                emit('start', index, el);

                const next = glideBeat(index, 'move', el, typeof step.move === 'string' ? null : step.move);

                next.waitMs = step.wait ?? 0;

                return next;
            }

            emit('start', index, null);

            const pause = blankBeat(index, 'wait');

            pause.waitMs = step.wait;

            return pause;
        }

        if (closed) return null;
        closed = true;

        return closingBeat();
    }

    /** Follow the target until it freezes: at the press for clicks, on arrival for moves. */
    function track(current: Beat): void {
        if (current.frozen) return;

        const at = current.el ? centerOf(current.el) : current.point ? pointPx(current.point) : null;

        if (at) current.aim = at;
    }

    /** End a click step early because its target went away before the click could land. */
    function cut(current: Beat): void {
        current.cutAt = current.t;
        skip(current.index);
    }

    function clickAsShow(el: HTMLElement): void {
        clickingItself = true;
        try {
            el.click();
        } catch {
            // Mock handlers must not take down the show mid-loop.
        } finally {
            clickingItself = false;
            hintScriptedLeaveGraceUntil = performance.now() + HINT_SCRIPTED_LEAVE_GRACE_MS;
        }
    }

    /** Act on whatever the beat has reached at its current `t`. */
    function reach(current: Beat): void {
        track(current);

        const el = current.el;

        if (current.kind !== 'click' || !el) {
            if (current.t >= glideEnd(current)) current.frozen = true;
            return;
        }

        if (!current.pressed && current.t >= pressStart(current)) {
            if (!isShown(el)) {
                cut(current);
                return;
            }
            current.pressed = true;
            current.frozen = true;
            ringUntil = beatStartedAt + pressStart(current) + RING_MS;
        }

        if (current.pressed && !current.clicked && current.t >= pressEnd(current)) {
            current.clicked = true;
            if (!isShown(el)) {
                cut(current);
                return;
            }
            clickAsShow(el);
            emit('click', current.index, el);
        }
    }

    function cursorPosition(current: Beat | null): Point {
        if (!current) return cursorAt;
        if (current.t <= current.holdMs) return current.from;
        if (current.glideMs <= 0) return current.aim;

        return positionAt(current.from, current.aim, (current.t - current.holdMs) / current.glideMs, glideEase);
    }

    function finishLoop(): void {
        nextIndex = 0;
        closed = false;
        loopMs = 0;
        cursorAt = pointPx(start);
        lingeringHover = null;
        setShownHover(null);
        setShownPressed(null);
    }

    /**
     * Play `dt` ms of the routine. A beat that ends mid-frame hands its leftover
     * time to the next, so each step starts in the frame its turn comes. At most
     * one loop boundary per frame: a long stall restarts the loop instead of
     * replaying every lap it missed.
     */
    function advance(dt: number): void {
        let budget = dt;
        let wrapped = false;

        for (;;) {
            if (!beat) {
                beat = startNextBeat();
                beatStartedAt = clock;

                if (!beat) {
                    if (wrapped) return;
                    wrapped = true;
                    finishLoop();
                    continue;
                }
            }

            const used = Math.min(budget, nextStop(beat) - beat.t);

            beat.t += used;
            clock += used;
            loopMs += used;
            budget -= used;
            reach(beat);

            if (beat.t < beatEnd(beat)) {
                if (budget <= 0) return;
                continue;
            }

            cursorAt = cursorPosition(beat);
            lingeringHover = beat.kind === 'move' && beat.cutAt === null ? beat.el : beat.kind === 'wait' ? lingeringHover : null;
            beat = null;
        }
    }

    function setShownHover(hover: Element | null): void {
        if (hover === shownHover) return;
        shownHover?.classList.remove('is-hover');
        shownHover = hover;
        hover?.classList.add('is-hover');
    }

    function setShownPressed(pressedEl: Element | null): void {
        if (pressedEl === shownPressed) return;
        shownPressed?.classList.remove('is-pressed');
        shownPressed = pressedEl;
        pressedEl?.classList.add('is-pressed');
    }

    /** Whether the demo cursor (root-relative px) is over `el`'s box. */
    function demoCursorOverElement(el: HTMLElement, rootX: number, rootY: number): boolean {
        const rootRect = root.getBoundingClientRect();
        const clientX = rootRect.left + rootX;
        const clientY = rootRect.top + rootY;
        const rect = el.getBoundingClientRect();

        return (
            clientX >= rect.left &&
            clientX <= rect.right &&
            clientY >= rect.top &&
            clientY <= rect.bottom
        );
    }

    /**
     * Demo hover on the current step target only — not other clickTargets along the path.
     * Lights up when the cursor reaches that element, then holds through dwell and press.
     */
    function scriptedHoverTarget(current: Beat | null): Element | null {
        if (aside || !current) return null;
        if (current.kind === 'wait') return lingeringHover;

        const el = current.el;

        if (!el || current.cutAt !== null) return null;
        if (current.kind === 'click' && current.t >= pressEnd(current)) return null;

        const parked = current.t >= glideEnd(current);

        return parked || demoCursorOverElement(el, shownCursorX, shownCursorY) ? el : null;
    }

    function draw(): void {
        const [x, y] = cursorPosition(beat);
        const rx = Math.round(x * 10) / 10;
        const ry = Math.round(y * 10) / 10;

        if (rx !== shownCursorX || ry !== shownCursorY) {
            shownCursorX = rx;
            shownCursorY = ry;
            cursor.style.translate = `calc(${rx}px - 50%) calc(${ry}px - 50%)`;
        }

        const pressing = !aside && Boolean(beat?.pressed && !beat.clicked);

        setShownHover(scriptedHoverTarget(beat));
        setShownPressed(pressing && beat?.el ? pressableElement(beat.el) : null);

        if (pressing !== shownPressing) {
            shownPressing = pressing;
            cursor.classList.toggle('is-pressing', pressing);
        }

        const ringing = clock < ringUntil;

        if (ringing !== shownRinging) {
            shownRinging = ringing;
            cursor.classList.toggle('is-ringing', ringing);
        }
    }

    function frame(now: number): void {
        if (!playing) return;

        try {
            advance(Math.min(now - last, MAX_FRAME_MS));
            last = now;
            draw();
        } catch {
            pause();
            return;
        }

        rafId = requestAnimationFrame(frame);
    }

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /** Under reduced motion, light up the `freezeAt` step's target once it is on the page. */
    function holdStill(): void {
        if (stillHovered || aside || destroyed) return;

        const target = stepTarget(steps[routine.freezeAt ?? 0]);
        const el = typeof target === 'string' ? queryShown(target) : null;

        if (!el) return;
        stillHovered = true;
        setShownHover(el);
    }

    const exploreHintOption = routine.exploreHint;
    const hint =
        exploreHintOption === false
            ? null
            : exploreHint(
                  root,
                  exploreHintOption === undefined ? true : exploreHintOption,
                  reducedMotion,
                  {
                      click: () => clickingItself,
                      leave: () =>
                          clickingItself || performance.now() < hintScriptedLeaveGraceUntil,
                  },
              );

    function cancelDelay(): void {
        if (!delayTimerId) return;
        clearTimeout(delayTimerId);
        delayTimerId = 0;
    }

    function scheduleDelay(): void {
        if (delayElapsed || delayMs <= 0 || delayTimerId || aside || destroyed || reducedMotion) return;

        delayTimerId = window.setTimeout(() => {
            delayTimerId = 0;
            delayElapsed = true;
            syncViewportPlayback();
        }, delayMs);
    }

    function play(): void {
        if (!delayElapsed && delayMs > 0) return;
        if (playing || aside || destroyed || reducedMotion) return;

        // The root may have had no size at mount; a loop that has not begun starts from `start` as laid out now.
        if (!beat && nextIndex === 0) cursorAt = pointPx(start);

        playing = true;
        cursor.classList.add('is-visible');
        last = performance.now();
        rafId = requestAnimationFrame(frame);
    }

    function pause(): void {
        if (!delayElapsed && delayMs > 0 && !aside && !destroyed) return;
        playing = false;
        cursor.classList.remove('is-visible');
        cancelAnimationFrame(rafId);
    }

    function stepAside(): void {
        if (aside) return;
        aside = true;
        cancelDelay();
        pause();
        hint?.dismiss();
        root.classList.add('is-aside');
        setShownHover(null);
        setShownPressed(null);
        shownPressing = false;
        shownRinging = false;
    }

    /** Keep scripted `.click()` inside the mock from reaching window listeners (e.g. docs search). */
    const stopScriptedClickBubble = (e: Event): void => {
        if (clickingItself) e.stopPropagation();
    };

    const onClick = (e: Event): void => {
        if (destroyed) return;
        if (clickingItself) return;

        const target = e.target instanceof Element ? e.target : null;
        const hit =
            target !== null &&
            clickTargets.some((selector) => {
                try {
                    const el = target.closest(selector);

                    return el !== null && root.contains(el);
                } catch {
                    return false;
                }
            });

        stepAside();

        if (hit) return;

        const targets = new Set<Element>();

        for (const selector of clickTargets) {
            root.querySelectorAll(selector).forEach((el) => targets.add(el));
        }
        targets.forEach((el) => el.classList.add('is-hint'));
        setTimeout(() => targets.forEach((el) => el.classList.remove('is-hint')), HINT_MS);
    };

    const syncViewportPlayback = (): void => {
        if (reducedMotion) {
            holdStill();
            return;
        }

        if (document.hidden || resizing) {
            cancelDelay();
            pause();
            hint?.retract();
            return;
        }

        const eligible = meetsViewportVisibility(root, visibility) && canPlay();

        if (!eligible) {
            cancelDelay();
            pause();
            hint?.retract();
            return;
        }

        if (!delayElapsed && delayMs > 0) {
            playing = false;
            cursor.classList.remove('is-visible');
            cancelAnimationFrame(rafId);
            scheduleDelay();
            return;
        }

        play();
    };

    const scheduleSyncViewportPlayback = (): void => {
        if (viewportSyncQueued) return;
        viewportSyncQueued = true;
        viewportSyncRafId = requestAnimationFrame(() => {
            viewportSyncQueued = false;
            viewportSyncRafId = 0;
            syncViewportPlayback();
        });
    };

    const onResize = (): void => {
        resizing = true;
        pause();
        resizeGeneration += 1;
        const generation = resizeGeneration;
        cancelAnimationFrame(resizeQuietRafOuter);
        cancelAnimationFrame(resizeQuietRafInner);
        resizeQuietRafOuter = requestAnimationFrame(() => {
            resizeQuietRafOuter = 0;
            resizeQuietRafInner = requestAnimationFrame(() => {
                resizeQuietRafInner = 0;
                if (generation !== resizeGeneration) return;
                resizing = false;
                scheduleSyncViewportPlayback();
            });
        });
    };

    const onVisibilityChange = (): void => {
        if (document.hidden) pause();
        else syncViewportPlayback();
    };

    function destroy(): void {
        if (destroyed) return;
        destroyed = true;
        cancelDelay();
        pause();
        cancelAnimationFrame(viewportSyncRafId);
        viewportSyncRafId = 0;
        viewportSyncQueued = false;
        cancelAnimationFrame(resizeQuietRafOuter);
        cancelAnimationFrame(resizeQuietRafInner);
        resizeQuietRafOuter = 0;
        resizeQuietRafInner = 0;
        resizeGeneration += 1;
        resizing = false;
        observer.disconnect();
        hint?.destroy();
        root.removeEventListener('click', stopScriptedClickBubble);
        root.removeEventListener('click', onClick);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('scroll', scheduleSyncViewportPlayback);
        window.removeEventListener('resize', onResize);
        setShownHover(null);
        setShownPressed(null);
        root.querySelectorAll('.is-hint').forEach((el) => el.classList.remove('is-hint'));
        root.querySelectorAll('.is-pressed').forEach((el) => el.classList.remove('is-pressed'));
        root.querySelectorAll('.is-interactive').forEach((el) => el.classList.remove('is-interactive'));
        root.classList.remove('busker', 'is-aside');
        cursor.classList.remove('is-visible', 'is-pressing', 'is-ringing');
        if (cursorOwned) cursor.remove();
    }

    root.addEventListener('click', stopScriptedClickBubble);

    if (clickTargets.length) {
        for (const selector of clickTargets) {
            root.querySelectorAll(selector).forEach((el) => el.classList.add('is-interactive'));
        }
        root.addEventListener('click', onClick);
    }

    draw();
    root.classList.add('busker');

    const observer = new IntersectionObserver(
        () => {
            syncViewportPlayback();
        },
        {threshold: [...new Set([0, visibility, 1])]},
    );

    observer.observe(root);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('scroll', scheduleSyncViewportPlayback, {passive: true});
    window.addEventListener('resize', onResize, {passive: true});
    syncViewportPlayback();

    return {
        play,
        pause,
        retractExploreHint(): void {
            hint?.retract();
        },
        stepAside,
        destroy,
    };
}
