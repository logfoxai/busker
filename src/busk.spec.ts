import {test} from 'kizu';
import {GlobalRegistrator} from '@happy-dom/global-registrator';
import {busk} from './busk.ts';
import {glideDurationMs, PRESS_MS} from './timeline.ts';
import type {Busker, Point, Routine} from './types.ts';

GlobalRegistrator.register({url: 'https://busker.test', width: 1024, height: 768});

const MOCK = `
    <nav>
        <button data-nav-item="home">Home</button>
        <button data-nav-item="alerts">Alerts</button>
    </nav>
    <section data-panel="home" data-nav="home"><p>home</p></section>
    <section data-panel="list" data-nav="alerts"><button data-row="p0">row</button></section>
    <span data-cursor></span>
`;

interface Stage {
    root: HTMLElement;
    show: Busker;
    /** Let the show know it is on screen. */
    startShow(): void;
    /** Run the loop forward, a frame at a time. */
    tick(ms: number): void;
    /** Deliver one frame `ms` after the last, as a throttled page would. */
    stall(ms: number): void;
    /** A visitor click, as opposed to one the show made. */
    clickAsVisitor(selector: string): void;
}

const FRAME_MS = 16;

const observers: FakeObserver[] = [];

class FakeObserver implements IntersectionObserver {

    readonly root = null;
    readonly rootMargin = '';
    readonly thresholds: readonly number[] = [];

    private readonly callback: IntersectionObserverCallback;

    constructor(callback: IntersectionObserverCallback) {

        this.callback = callback;
        observers.push(this);

    }

    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {

        return [];

    }

    fire(): void {

        this.callback([], this);

    }

}

/**
 * happy-dom does no layout, so every rect is zero and the show would think it
 * is off screen. Give the root a size, and give everything inside it a box
 * that goes away when its panel is hidden, the way a real mock would.
 */
function wireTestMock(root: HTMLElement): {showPanel: (panel: string) => void} {

    const showPanel = (panel: string): void => {

        root.querySelectorAll<HTMLElement>('[data-panel]').forEach((el) => {

            el.classList.toggle('is-active', el.dataset.panel === panel);

        });

        const navKey = root.querySelector<HTMLElement>(`[data-panel="${panel}"]`)?.dataset.nav;

        root.querySelectorAll<HTMLElement>('[data-nav-item]').forEach((el) => {

            el.classList.toggle('is-active', el.dataset.navItem === navKey);

        });

    };

    root.querySelector('[data-nav-item="home"]')?.addEventListener('click', () => showPanel('home'));
    root.querySelector('[data-nav-item="alerts"]')?.addEventListener('click', () => showPanel('list'));
    root.querySelector('[data-row="p0"]')?.addEventListener('click', () => showPanel('home'));

    const initial = root.querySelector<HTMLElement>('[data-panel].is-active')?.dataset.panel ?? 'home';

    showPanel(initial);

    return {showPanel};

}

function stage(
    buildRoutine: (showPanel: (panel: string) => void) => Routine = defaultRoutine,
): Stage & {showPanel: (panel: string) => void} {

    document.body.innerHTML = `<div id="root">${MOCK}</div>`;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 800, 600);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => {

            const panel = el.closest('[data-panel]');

            return panel && !panel.classList.contains('is-active')
                ? new DOMRect(0, 0, 0, 0)
                : new DOMRect(100, 50, 80, 20);

        };

    });

    observers.length = 0;

    let now = 0;
    let queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    const {showPanel} = wireTestMock(root);
    const routine = buildRoutine(showPanel);
    const show = busk(root, routine);

    return {
        root,
        show,
        showPanel,
        startShow: () => observers[0].fire(),
        tick: (ms): void => {

            let left = ms;

            do {

                const step = Math.min(left, FRAME_MS);

                now += step;
                left -= step;

                const due = queued;

                queued = [];
                for (const cb of due) cb(now);

            } while (left > 0);

        },
        stall: (ms): void => {

            now += ms;

            const due = queued;

            queued = [];
            for (const cb of due) cb(now);

        },
        clickAsVisitor: (selector) => root.querySelector<HTMLElement>(selector)?.click(),
    };

}

/** Every glide takes 100ms whatever the distance, so step timings are round numbers. */
const TEST_MOTION = {
    glide: {base: 100, perDoubling: 0},
    dwellMs: 0,
};

const ROUTINE_CLICK_TARGETS = ['[data-nav-item="home"]', '[data-nav-item="alerts"]'];

const ROUTINE_STEPS: Routine['steps'] = [
    {click: '[data-nav-item="alerts"]'},
    {wait: 100},
    {click: '[data-row="p0"]'},
];

function defaultRoutine(showPanel: (panel: string) => void): Routine {

    return {
        motion: TEST_MOTION,
        steps: [...ROUTINE_STEPS, {run: (): void => showPanel('home')}],
        clickTargets: ROUTINE_CLICK_TARGETS,
    };

}

function cursorPx(translate: string): Point | null {

    const nums = [...translate.matchAll(/calc\(([-\d.]+)px/g)].map((match) => Number(match[1]));

    if (nums.length !== 2 || nums.some((n) => Number.isNaN(n))) return null;

    const [x, y] = nums;

    if (x === undefined || y === undefined) return null;

    return [x, y];

}

test('the cursor glides back to start at the end of a loop', (assert) => {

    document.body.innerHTML = `<div id="root">${MOCK}</div>`;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    Object.defineProperty(root, 'clientWidth', {configurable: true, value: 800});
    Object.defineProperty(root, 'clientHeight', {configurable: true, value: 600});
    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 800, 600);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(100, 50, 80, 20);

    });

    observers.length = 0;

    let now = 0;
    let queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    const show = busk(root, {
        motion: TEST_MOTION,
        start: [0.5, 0.5],
        steps: [{click: '[data-nav-item="alerts"]'}],
        clickTargets: ['[data-nav-item="alerts"]'],
    });

    const tick = (ms: number): void => {

        let left = ms;

        do {

            const step = Math.min(left, FRAME_MS);

            now += step;
            left -= step;

            const due = queued;

            queued = [];
            for (const cb of due) cb(now);

        } while (left > 0);

    };

    observers[0].fire();
    tick(0);

    const cursor = root.querySelector<HTMLElement>('[data-cursor]');
    const at = (): Point | null => cursorPx(cursor?.style.translate ?? '');
    const home = at();

    assert.equal(home, [400, 300]);

    const button: Point = [140, 60];
    const full = Math.hypot(button[0] - 400, button[1] - 300);
    let sawButton = false;
    let leftButton = false;
    let backHome = false;
    let maxStep = 0;
    let previous = home ?? button;

    for (let i = 0; i < 80; i += 1) {

        tick(25);

        const point = at();

        if (!point) continue;

        maxStep = Math.max(maxStep, Math.hypot(point[0] - previous[0], point[1] - previous[1]));
        previous = point;

        if (Math.hypot(point[0] - button[0], point[1] - button[1]) < 2) sawButton = true;
        if (sawButton && Math.hypot(point[0] - button[0], point[1] - button[1]) > 40) leftButton = true;
        if (leftButton && Math.hypot(point[0] - 400, point[1] - 300) < 2) {

            backHome = true;
            break;

        }

    }

    assert.equal(sawButton, true);
    assert.equal(leftButton, true);
    assert.equal(backHome, true);
    assert.equal(maxStep < full / 2, true);
    show.destroy();

});

test('the show clicks for real, so the mock changes through its own handlers', (assert) => {

    const {root, startShow, tick} = stage();

    assert.equal(root.querySelector('[data-panel="home"]')?.classList.contains('is-active'), true);

    startShow();
    tick(350);

    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);
    assert.equal(root.querySelector('[data-nav-item="alerts"]')?.classList.contains('is-active'), true);

});

test('a target an earlier click reveals is measured when its step starts', (assert) => {

    document.body.innerHTML = `<div id="root">${MOCK}</div>`;
    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 800, 600);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => {

            if (el.matches('[data-nav-item="alerts"]')) return new DOMRect(0, 0, 80, 20);
            if (el.matches('[data-row="p0"]')) {

                const scene = el.closest('[data-panel]');

                return scene?.classList.contains('is-active')
                    ? new DOMRect(400, 0, 80, 20)
                    : new DOMRect(0, 0, 0, 0);

            }

            const scene = el.closest('[data-panel]');

            return scene && !scene.classList.contains('is-active')
                ? new DOMRect(0, 0, 0, 0)
                : new DOMRect(100, 50, 80, 20);

        };

    });

    observers.length = 0;

    let now = 0;
    let queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    wireTestMock(root);

    const motion = {glide: {base: 100, perDoubling: 100}, dwellMs: 0};
    let rowClickedAt = -1;

    root.querySelector('[data-row="p0"]')?.addEventListener('click', () => {

        rowClickedAt = now;

    });

    busk(root, {
        motion,
        steps: [{click: '[data-nav-item="alerts"]'}, {click: '[data-row="p0"]'}],
        clickTargets: ['[data-nav-item="alerts"]', '[data-row="p0"]'],
    });

    const tick = (ms: number): void => {

        let left = ms;

        do {

            const step = Math.min(left, FRAME_MS);

            now += step;
            left -= step;

            const due = queued;

            queued = [];
            for (const cb of due) cb(now);

        } while (left > 0);

    };

    // Start is the root's top-left (happy-dom reports no client size). The row
    // sits 400px right of the nav item and is hidden until the nav click.
    const toNav = glideDurationMs(Math.hypot(40, 10), motion);
    const toRow = glideDurationMs(400, motion);
    const rowClick = toNav + PRESS_MS + toRow + PRESS_MS;

    observers[0].fire();
    tick(rowClick - 1);
    assert.equal(rowClickedAt, -1);

    tick(1);
    assert.equal(rowClickedAt, rowClick);

});

test('a click whose target is not shown is skipped whole: no glide, no click, no wait', (assert) => {

    let rowClicks = 0;
    const {root, startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [{click: '[data-row="p0"]', wait: 5000}, {click: '[data-nav-item="alerts"]'}],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));

    root.querySelector('[data-row="p0"]')?.addEventListener('click', () => {

        rowClicks += 1;

    });

    const warn = console.warn;

    console.warn = (): void => {};

    try {

        startShow();
        tick(299);
        assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), false);

        tick(1);
        assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);
        assert.equal(rowClicks, 0);

    } finally {

        console.warn = warn;

    }

});

test('the cursor stays put while a skipped step goes by', (assert) => {

    const {root, startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        start: [0, 0],
        steps: [{move: '[data-row="p0"]', optional: true}, {wait: 1000}],
    }));

    const cursor = root.querySelector<HTMLElement>('[data-cursor]');

    startShow();
    tick(0);
    tick(50);

    assert.equal(cursorPx(cursor?.style.translate ?? ''), [0, 0]);

});

test('a step whose target is hidden by press time does not click', (assert) => {

    let clicks = 0;
    const events: string[] = [];
    const {root, startShow, tick, showPanel} = stage(() => ({
        motion: {...TEST_MOTION, dwellMs: 200},
        steps: [{click: '[data-row="p0"]', optional: true}, {wait: 1000}],
        onStep: (event): void => {

            events.push(`${event.type} ${event.index}`);

        },
    }));

    showPanel('list');
    root.querySelector('[data-row="p0"]')?.addEventListener('click', () => {

        clicks += 1;

    });

    startShow();
    tick(150);
    showPanel('home');
    tick(500);

    assert.equal(clicks, 0);
    assert.equal(events, ['start 0', 'skip 0', 'start 1']);

});

test('a press whose target goes away before the click is cancelled', (assert) => {

    const events: string[] = [];
    const {root, startShow, tick, showPanel} = stage(() => ({
        motion: TEST_MOTION,
        steps: [{click: '[data-row="p0"]', optional: true}, {wait: 1000}],
    }));

    showPanel('list');
    const row = root.querySelector('[data-row="p0"]');

    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) {

        row?.addEventListener(type, () => {

            events.push(type);

        });

    }

    startShow();
    tick(150);
    showPanel('home');
    tick(200);

    assert.equal(events, ['pointerdown', 'pointercancel']);

});

test('a step wait pauses after the click before the next step starts', (assert) => {

    const {root, startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [{click: '[data-nav-item="alerts"]', wait: 400}, {click: '[data-row="p0"]'}],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));

    startShow();
    tick(300);
    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);

    // Row click: 300 for the alerts step, 400 of wait, then 300 for the row.
    tick(699);
    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);

    tick(1);
    assert.equal(root.querySelector('[data-panel="home"]')?.classList.contains('is-active'), true);

});

test('a skipped step warns once with its index and selector unless it is optional', (assert) => {

    const warnings: string[] = [];
    const warn = console.warn;

    console.warn = (message: string): void => {

        warnings.push(message);

    };

    try {

        const {startShow, tick} = stage(() => ({
            motion: TEST_MOTION,
            steps: [
                {click: '[data-row="p0"]'},
                {move: '[data-row="p0"]', optional: true},
                {wait: 100},
            ],
        }));

        startShow();
        for (let i = 0; i < 10; i += 1) tick(100);

    } finally {

        console.warn = warn;

    }

    assert.equal(warnings.length, 1);
    assert.equal(warnings[0]?.includes('step 0'), true);
    assert.equal(warnings[0]?.includes('[data-row="p0"]'), true);

});

test('a loop where every timed step is skipped holds a second before the next loop', (assert) => {

    let runs = 0;
    const {startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [
            {run: (): void => {

                runs += 1;

            }},
            {click: '[data-row="p0"]', optional: true},
        ],
    }));

    startShow();
    tick(0);
    assert.equal(runs, 1);

    tick(999);
    assert.equal(runs, 1);

    tick(1);
    assert.equal(runs, 2);

});

test('a long stall between frames resumes the loop instead of jumping ahead', (assert) => {

    let runs = 0;
    const {root, startShow, tick, stall} = stage(() => ({
        motion: TEST_MOTION,
        steps: [
            {run: (): void => {

                runs += 1;

            }},
            {wait: 500},
            {click: '[data-nav-item="alerts"]'},
        ],
    }));

    startShow();
    tick(0);
    stall(30_000);

    assert.equal(runs, 1);
    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), false);

});

test('onStep traces starts, skips, and clicks with the element involved', (assert) => {

    const events: string[] = [];
    const {root, startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [
            {click: '[data-nav-item="alerts"]'},
            {move: '[data-panel="home"] p', optional: true},
            {wait: 50},
        ],
        onStep: (event): void => {

            const el = event.element;

            events.push(`${event.type} ${event.index} ${el ? el.tagName.toLowerCase() : 'null'}`);
            throw new Error('a broken trace must not stop the show');

        },
    }));

    startShow();
    tick(300);
    tick(50);

    assert.equal(events, ['start 0 button', 'click 0 button', 'skip 1 null', 'start 2 null']);
    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);

});

test('the page holds still until the press lifts, so the click reads first', (assert) => {

    const {root, startShow, tick} = stage();

    startShow();

    // The cursor has arrived and gone down on the nav item. Changing the panel
    // now would take the button away mid-press, before the click could read.
    tick(150);
    assert.equal(root.querySelector('[data-panel="home"]')?.classList.contains('is-active'), true);

    tick(200);
    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);

});

test('a routine that ends on a click still lands it', (assert) => {

    const {root, startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [{click: '[data-nav-item="alerts"]'}],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));

    startShow();
    tick(350);

    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);

});

test('the cursor holds its place when its own click takes the target away', (assert) => {

    const {root, startShow, tick, showPanel} = stage(() => ({
        motion: TEST_MOTION,
        steps: [{click: '[data-row="p0"]'}],
        clickTargets: ['[data-row="p0"]'],
    }));

    showPanel('list');

    const cursor = root.querySelector<HTMLElement>('[data-cursor]');

    // Arrived on the row and pressing it (compile used a hidden target; stretch shortens on first frame).
    startShow();
    tick(100);

    const onTheRow = cursor?.style.translate;

    assert.equal(cursor?.classList.contains('is-pressing'), true);

    const rowBtn = root.querySelector<HTMLElement>('[data-row="p0"]');

    assert.equal(rowBtn?.classList.contains('is-pressed'), true);

    // The click has landed and taken the row out of layout with it. The ring
    // outlives the press on purpose, so on every frame that is left it has to
    // keep running where the row was — not wherever an unresolvable target
    // works out to.
    tick(210);
    tick(16);

    assert.equal(root.querySelector('[data-panel="home"]')?.classList.contains('is-active'), true);
    assert.equal(cursor?.classList.contains('is-ringing'), true);
    assert.equal(cursor?.style.translate, onTheRow);
    assert.equal(rowBtn?.classList.contains('is-pressed'), false);

});

test('the cursor follows a target until the press starts, then holds still', (assert) => {

    document.body.innerHTML = `<div id="root">${MOCK}</div>`;
    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    let rowTop = 50;

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 800, 600);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => {

            if (el.matches('[data-row="p0"]')) {

                return new DOMRect(100, rowTop, 80, 20);

            }

            const scene = el.closest('[data-panel]');

            return scene && !scene.classList.contains('is-active')
                ? new DOMRect(0, 0, 0, 0)
                : new DOMRect(100, 50, 80, 20);

        };

    });

    observers.length = 0;

    let now = 0;
    let queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    const {showPanel} = wireTestMock(root);

    busk(root, {
        motion: {...TEST_MOTION, dwellMs: 200},
        steps: [{click: '[data-row="p0"]'}, {run: (): void => showPanel('home')}],
        clickTargets: ['[data-row="p0"]'],
    });

    showPanel('list');

    const cursor = root.querySelector<HTMLElement>('[data-cursor]');
    const at = (): Point | null => cursorPx(cursor?.style.translate ?? '');
    const tick = (ms: number): void => {

        let left = ms;

        do {

            const step = Math.min(left, FRAME_MS);

            now += step;
            left -= step;

            const due = queued;

            queued = [];
            for (const cb of due) cb(now);

        } while (left > 0);

    };

    observers[0].fire();
    tick(150);
    assert.equal(at(), [140, 60]);

    // Still dwelling: the row reflows and the cursor goes with it.
    rowTop = 200;
    tick(50);
    assert.equal(at(), [140, 210]);

    // Pressing: a reflow now would ride the layout, so the cursor stays where it pressed.
    tick(150);
    rowTop = 400;
    tick(100);
    assert.equal(at(), [140, 210]);

});

test('the show does not mistake its own click for a visitor taking over', (assert) => {

    const {root, startShow, tick} = stage();

    startShow();
    tick(350);

    assert.equal(root.classList.contains('is-aside'), false);

});

test('a visitor click stops the show for good', (assert) => {

    const {root, startShow, tick, clickAsVisitor} = stage();

    startShow();
    clickAsVisitor('[data-nav-item="alerts"]');

    assert.equal(root.classList.contains('is-aside'), true);
    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);

    // The loop is over: the second step never presses.
    tick(1000);
    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);

});

test('a visitor click on nothing lights up what is clickable', (assert) => {

    const {root, startShow, clickAsVisitor} = stage();

    startShow();
    clickAsVisitor('[data-panel="home"] p');

    assert.equal(root.querySelector('[data-nav-item="alerts"]')?.classList.contains('is-hint'), true);

});

test('every clickable thing looks clickable', (assert) => {

    const {root} = stage();

    assert.equal(root.querySelector('[data-nav-item="home"]')?.classList.contains('is-interactive'), true);
    assert.equal(root.querySelector('[data-panel="home"] p')?.classList.contains('is-interactive'), false);

});

test('click step targets are clickable without listing them in clickTargets', (assert) => {

    const {root, startShow, clickAsVisitor} = stage(() => ({
        motion: TEST_MOTION,
        steps: [{click: '[data-row="p0"]'}, {wait: 100}],
        clickTargets: ['[data-nav-item="alerts"]'],
    }));

    assert.equal(root.querySelector('[data-row="p0"]')?.classList.contains('is-interactive'), true);
    assert.equal(root.querySelector('[data-nav-item="alerts"]')?.classList.contains('is-interactive'), true);

    startShow();
    clickAsVisitor('[data-panel="home"] p');

    assert.equal(root.querySelector('[data-row="p0"]')?.classList.contains('is-hint'), true);

});

test('scripted clicks do not bubble to window listeners that close overlays', (assert) => {

    const dialogFrame = document.createElement('div');

    dialogFrame.className = 'dialog-frame';
    document.body.appendChild(dialogFrame);

    let searchOpen = true;
    const onWindowClick = (event: MouseEvent): void => {

        if (event.target instanceof Node && !dialogFrame.contains(event.target)) {

            searchOpen = false;

        }

    };

    window.addEventListener('click', onWindowClick);

    const {startShow, tick, clickAsVisitor} = stage();

    startShow();
    tick(350);
    assert.equal(searchOpen, true, 'show click stays inside the mock');

    clickAsVisitor('[data-nav-item="alerts"]');
    assert.equal(searchOpen, false, 'visitor click still closes search');

    window.removeEventListener('click', onWindowClick);

});

test('each beat presses once, and the loop starts over from the top', (assert) => {

    let clicks = 0;
    const {root, startShow, tick} = stage();

    root.querySelector('[data-nav-item="alerts"]')?.addEventListener('click', () => {

        clicks += 1;

    });

    startShow();
    tick(350);
    assert.equal(clicks, 1);

    // Still in the same pass — the beat must not fire again on every frame.
    tick(50);
    tick(50);
    assert.equal(clicks, 1);

    // The glide home ends at 1100 (row click at 700, its ring until 1000), the default
    // loop pause rests until 2100, so the next lap presses alerts at 2400.
    tick(1900);
    assert.equal(root.querySelector('[data-panel="home"]')?.classList.contains('is-active'), true);
    assert.equal(clicks, 1);
    tick(50);
    assert.equal(clicks, 2);

});

test('loopPauseMs rests at start after the return glide before the next lap', (assert) => {

    let clicks = 0;
    const {root, startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        loopPauseMs: 500,
        steps: [{click: '[data-nav-item="alerts"]'}],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));

    root.querySelector('[data-nav-item="alerts"]')?.addEventListener('click', () => {

        clicks += 1;

    });

    const cursor = root.querySelector<HTMLElement>('[data-cursor]');

    startShow();
    tick(350);
    assert.equal(clicks, 1);

    // The glide home ends at 700. The cursor rests at start until 1200, then the next lap presses at 1500.
    tick(650);
    assert.equal(cursorPx(cursor?.style.translate ?? ''), [0, 0]);
    tick(450);
    assert.equal(clicks, 1);
    tick(100);
    assert.equal(clicks, 2);

});

test('loops rest 1s at start by default before the next lap', (assert) => {

    let clicks = 0;
    const {root, startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [{click: '[data-nav-item="alerts"]'}],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));

    root.querySelector('[data-nav-item="alerts"]')?.addEventListener('click', () => {
        clicks += 1;
    });

    startShow();
    tick(350);
    assert.equal(clicks, 1);

    // The glide home ends at 700. The cursor rests at start until 1700, then the next lap presses at 2000.
    tick(1550);
    assert.equal(clicks, 1);
    tick(100);
    assert.equal(clicks, 2);

});

test('a frame jump past loop end keeps leftover time in the next loop', (assert) => {

    let clicks = 0;
    const {root, startShow, tick} = stage();

    root.querySelector('[data-nav-item="alerts"]')?.addEventListener('click', () => {

        clicks += 1;

    });

    startShow();
    tick(350);
    assert.equal(clicks, 1);

    // One big delta past duration — second loop should still reach the alerts press.
    tick(3000);
    assert.equal(clicks, 2);

});

test('busk does not change which panel is active on init', (assert) => {

    document.body.innerHTML = `<div id="root">${MOCK.replace(
        'data-panel="list"',
        'data-panel="list" class="is-active"',
    ).replace('data-panel="home"', 'data-panel="home"')}</div>`;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 800, 600);
    wireTestMock(root);

    const show = busk(root, {clickTargets: ROUTINE_CLICK_TARGETS, steps: ROUTINE_STEPS});

    assert.equal(root.querySelector('[data-panel="list"]')?.classList.contains('is-active'), true);
    assert.equal(root.querySelector('[data-panel="home"]')?.classList.contains('is-active'), false);
    show.destroy();

});

test('a final { run } step runs again when the playhead wraps', (assert) => {

    let loops = 0;
    const {startShow, tick, showPanel} = stage((showPanel) => ({
        motion: TEST_MOTION,
        steps: [
            ...ROUTINE_STEPS,
            {
                run: (): void => {

                    loops += 1;
                    showPanel('home');

                },
            },
        ],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));

    showPanel('list');
    startShow();
    tick(60_000);

    assert.equal(loops >= 2, true);

});

test('a run step at t=0 waits until playback starts', (assert) => {

    let runs = 0;

    const {startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [
            {run: (): void => {

                runs += 1;

            }},
            {click: '[data-nav-item="alerts"]'},
        ],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));

    assert.equal(runs, 0);
    startShow();
    tick(1);
    assert.equal(runs, 1);

});

test('run steps fire once per loop', (assert) => {

    let runs = 0;

    const {startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [
            {wait: 50},
            {run: (): void => {

                runs += 1;

            }},
            {wait: 150},
            {run: (): void => {

                runs += 10;

            }},
            {click: '[data-nav-item="alerts"]'},
        ],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));

    startShow();
    tick(80);
    assert.equal(runs, 1);
    tick(150);
    assert.equal(runs, 11);
    // Alerts clicks at 500; its ring runs to 800, the glide home ends at 900, and the default loop pause ends the loop at 1900.
    tick(1670);
    assert.equal(runs, 11);
    tick(80);
    assert.equal(runs, 12);

});

test('scroll re-checks visibility when the mock leaves the viewport', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button class="marker">x</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    let top = 0;

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, top, 400, 400);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(0, top, 400, 400);

    });

    observers.length = 0;

    let now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    const show = busk(root, {
        steps: [{wait: 10_000}],
        visibility: 0.5,
    });

    observers[0].fire();
    now += 500;

    for (const cb of queued.splice(0)) cb(now);

    const cursor = root.querySelector('[data-cursor]');

    assert.equal(cursor?.classList.contains('is-visible'), true);

    top = 600;
    window.dispatchEvent(new Event('scroll'));

    for (const cb of queued.splice(0)) cb(now);

    now += 2000;

    for (const cb of queued.splice(0)) cb(now);

    assert.equal(cursor?.classList.contains('is-visible'), false);
    show.destroy();

});

test('scroll coalesces viewport sync to one animation frame', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button class="marker">x</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    let rectReads = 0;

    root.getBoundingClientRect = (): DOMRect => {

        rectReads += 1;

        return new DOMRect(0, 0, 400, 400);

    };
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);

    });

    observers.length = 0;

    const now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    // Held, so only the viewport checks read the root's box (a playing show reads it every frame).
    const show = busk(root, {
        steps: [{wait: 1}],
        visibility: 0.5,
        canPlay: () => false,
    });

    for (const cb of queued.splice(0)) cb(now);

    rectReads = 0;

    for (let i = 0; i < 8; i += 1) window.dispatchEvent(new Event('scroll'));

    assert.equal(rectReads, 0);

    for (const cb of queued.splice(0)) cb(now);

    assert.equal(rectReads, 1);
    show.destroy();

});

test('scroll does not measure step targets', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button class="marker">x</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');
    const marker = document.querySelector('.marker');

    if (!root || !marker) throw new Error('fixture missing');

    let width = 400;
    const height = 300;

    Object.defineProperty(root, 'clientWidth', {configurable: true, get: () => width});
    Object.defineProperty(root, 'clientHeight', {configurable: true, get: () => height});
    // Off-screen so the playback loop is not running; scroll should only sync visibility.
    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 4000, width, height);

    let markerReads = 0;

    marker.getBoundingClientRect = (): DOMRect => {

        markerReads += 1;

        return new DOMRect(10, 10, 40, 20);

    };

    observers.length = 0;

    const now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    const show = busk(root, {
        steps: [{click: '.marker'}],
        visibility: 0.5,
    });

    for (const cb of queued.splice(0)) cb(now);

    window.dispatchEvent(new Event('scroll'));

    for (const cb of queued.splice(0)) cb(now);

    markerReads = 0;

    for (let i = 0; i < 8; i += 1) window.dispatchEvent(new Event('scroll'));

    for (const cb of queued.splice(0)) cb(now);

    assert.equal(markerReads, 0, 'scrolling the page does not lay out the mock');

    width = 520;
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));

    for (let i = 0; i < 4; i += 1) {

        for (const cb of queued.splice(0)) cb(now);

    }

    assert.equal(markerReads, 0, 'a resize waits for the next step to measure');
    show.destroy();

});

test('canPlay holds a visible show until the host allows it', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button class="marker">x</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);

    });

    observers.length = 0;

    let now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    let allowed = false;
    let loops = 0;

    const show = busk(root, {
        steps: [
            {wait: 50},
            {run: (): void => {

                loops += 1;

            }},
        ],
        visibility: 0.5,
        canPlay: () => allowed,
    });

    observers[0].fire();
    window.dispatchEvent(new Event('scroll'));

    for (let i = 0; i < 4; i += 1) {

        now += 100;
        for (const cb of queued.splice(0)) cb(now);

    }

    assert.equal(loops, 0);

    allowed = true;
    window.dispatchEvent(new Event('scroll'));

    for (let i = 0; i < 4; i += 1) {

        now += 100;
        for (const cb of queued.splice(0)) cb(now);

    }

    assert.equal(loops >= 1, true);

    allowed = false;
    window.dispatchEvent(new Event('scroll'));
    for (const cb of queued.splice(0)) cb(now);
    const loopsWhenHeld = loops;

    for (let i = 0; i < 4; i += 1) {

        now += 100;
        for (const cb of queued.splice(0)) cb(now);

    }

    assert.equal(loops, loopsWhenHeld);
    show.destroy();

});

test('the cursor only shows while the show is playing', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button class="marker">x</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');
    const cursor = root?.querySelector('[data-cursor]');

    if (!root || !cursor) throw new Error('no root');

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);

    });

    observers.length = 0;

    const now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    let allowed = false;

    const show = busk(root, {
        steps: [{wait: 50}],
        visibility: 0.5,
        canPlay: () => allowed,
    });

    observers[0].fire();
    for (const cb of queued.splice(0)) cb(now);

    assert.equal(cursor.classList.contains('is-visible'), false);

    allowed = true;
    observers[0].fire();

    assert.equal(cursor.classList.contains('is-visible'), true);

    show.pause();

    assert.equal(cursor.classList.contains('is-visible'), false);
    show.destroy();

});

test('delay keeps the show idle until it elapses', (assert) => {

    const timers = new Map<number, {at: number; fn:() => void}>();
    let timeoutNow = 0;
    let nextTimerId = 1;
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;

    globalThis.setTimeout = ((fn: () => void, ms?: number) => {

        const id = nextTimerId;

        nextTimerId += 1;
        timers.set(id, {at: timeoutNow + (ms ?? 0), fn});

        return id as unknown as ReturnType<typeof setTimeout>;

    }) as typeof setTimeout;

    globalThis.clearTimeout = ((id: unknown) => {

        timers.delete(Number(id));

    }) as typeof clearTimeout;

    const flushTimeouts = (advanceMs: number): void => {

        timeoutNow += advanceMs;

        for (const [id, entry] of [...timers]) {

            if (entry.at <= timeoutNow) {

                timers.delete(id);
                entry.fn();

            }

        }

    };

    try {

        const {root, show, startShow, tick} = stage(() => ({
            motion: TEST_MOTION,
            delay: 400,
            steps: [{wait: 50}],
        }));

        const cursor = root.querySelector('[data-cursor]');

        if (!cursor) throw new Error('no cursor');

        startShow();
        tick(0);

        assert.equal(cursor.classList.contains('is-visible'), false);

        show.play();
        assert.equal(cursor.classList.contains('is-visible'), false);

        show.pause();
        assert.equal(cursor.classList.contains('is-visible'), false);

        flushTimeouts(399);
        tick(0);
        assert.equal(cursor.classList.contains('is-visible'), false);

        flushTimeouts(1);
        tick(0);
        assert.equal(cursor.classList.contains('is-visible'), true);

        show.destroy();

    } finally {

        globalThis.setTimeout = origSetTimeout;
        globalThis.clearTimeout = origClearTimeout;

    }

});

test('delay restarts when canPlay goes false mid-wait', (assert) => {

    const timers = new Map<number, {at: number; fn:() => void}>();
    let timeoutNow = 0;
    let nextTimerId = 1;
    const origSetTimeout = globalThis.setTimeout;
    const origClearTimeout = globalThis.clearTimeout;

    globalThis.setTimeout = ((fn: () => void, ms?: number) => {

        const id = nextTimerId;

        nextTimerId += 1;
        timers.set(id, {at: timeoutNow + (ms ?? 0), fn});

        return id as unknown as ReturnType<typeof setTimeout>;

    }) as typeof setTimeout;

    globalThis.clearTimeout = ((id: unknown) => {

        timers.delete(Number(id));

    }) as typeof clearTimeout;

    const flushTimeouts = (advanceMs: number): void => {

        timeoutNow += advanceMs;

        for (const [id, entry] of [...timers]) {

            if (entry.at <= timeoutNow) {

                timers.delete(id);
                entry.fn();

            }

        }

    };

    try {

        document.body.innerHTML = `<div id="root">${MOCK}</div>`;

        const root = document.getElementById('root');

        if (!root) throw new Error('no root');

        root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 800, 600);
        root.querySelectorAll('*').forEach((el) => {

            el.getBoundingClientRect = (): DOMRect => new DOMRect(100, 50, 80, 20);

        });

        observers.length = 0;

        let allowed = true;
        const show = busk(root, {
            motion: TEST_MOTION,
            delay: 300,
            steps: [{wait: 50}],
            canPlay: () => allowed,
        });

        const cursor = root.querySelector('[data-cursor]');

        if (!cursor) throw new Error('no cursor');

        observers[0].fire();
        flushTimeouts(200);
        assert.equal(cursor.classList.contains('is-visible'), false);

        allowed = false;
        observers[0].fire();
        flushTimeouts(500);
        assert.equal(cursor.classList.contains('is-visible'), false);

        allowed = true;
        observers[0].fire();
        flushTimeouts(299);
        assert.equal(cursor.classList.contains('is-visible'), false);

        flushTimeouts(1);
        assert.equal(cursor.classList.contains('is-visible'), true);

        show.destroy();

    } finally {

        globalThis.setTimeout = origSetTimeout;
        globalThis.clearTimeout = origClearTimeout;

    }

});

test('resize pauses playback until the viewport settles', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button class="marker">x</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);

    });

    observers.length = 0;

    let now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    let loops = 0;

    const show = busk(root, {
        steps: [
            {wait: 50},
            {run: (): void => {

                loops += 1;

            }},
        ],
        visibility: 0.5,
    });

    observers[0].fire();

    for (const cb of queued.splice(0)) cb(now);

    now += 10;

    for (const cb of queued.splice(0)) cb(now);

    window.dispatchEvent(new Event('resize'));

    now += 5000;

    for (const cb of queued.splice(0)) cb(now);

    assert.equal(loops, 0);

    for (let i = 0; i < 4; i += 1) {

        for (const cb of queued.splice(0)) cb(now);

    }

    now += 100;

    for (const cb of queued.splice(0)) cb(now);

    assert.equal(loops >= 1, true);
    show.destroy();

});

/** Mount a two-button mock under `prefers-reduced-motion`, laid out only once `layOut()` runs. */
function reducedMotionStage(routine: Routine): {
    root: HTMLElement;
    first: HTMLElement;
    second: HTMLElement;
    show: Busker;
    layOut(): void;
    flush(): void;
    restore(): void;
} {

    document.body.innerHTML = `
        <div id="root">
            <button class="first">a</button>
            <button class="second">b</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');
    const first = root?.querySelector<HTMLElement>('.first');
    const second = root?.querySelector<HTMLElement>('.second');

    if (!root || !first || !second) throw new Error('no root');

    let laidOut = false;
    const box = (rect: DOMRect): DOMRect => (laidOut ? rect : new DOMRect(0, 0, 0, 0));

    root.getBoundingClientRect = (): DOMRect => box(new DOMRect(0, 0, 400, 400));
    first.getBoundingClientRect = (): DOMRect => box(new DOMRect(100, 50, 80, 20));
    second.getBoundingClientRect = (): DOMRect => box(new DOMRect(200, 50, 80, 20));
    Object.defineProperty(root, 'clientWidth', {get: () => (laidOut ? 400 : 0), configurable: true});
    Object.defineProperty(root, 'clientHeight', {get: () => (laidOut ? 400 : 0), configurable: true});

    const queued: FrameRequestCallback[] = [];
    const realMatchMedia = window.matchMedia;

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    window.matchMedia = (query: string): MediaQueryList => {

        const list = realMatchMedia.call(window, query);

        Object.defineProperty(list, 'matches', {value: query.includes('reduce')});

        return list;

    };

    const show = busk(root, routine);

    return {
        root,
        first,
        second,
        show,
        layOut: (): void => {

            laidOut = true;
            window.dispatchEvent(new Event('scroll'));
            for (const cb of queued.splice(0)) cb(0);

        },
        flush: (): void => {

            for (let round = 0; round < 10 && queued.length > 0; round++) {

                for (const cb of queued.splice(0)) cb(0);

            }

        },
        restore: (): void => {

            show.destroy();
            window.matchMedia = realMatchMedia;

        },
    };

}

test('reduced motion hovers the freezeAt step target once the mock has a size', (assert) => {

    const {root, first, second, layOut, restore} = reducedMotionStage({
        motion: TEST_MOTION,
        steps: [{click: '.first'}, {wait: 100}, {move: '.second'}],
        freezeAt: 2,
    });

    try {

        assert.equal(second.classList.contains('is-hover'), false);

        layOut();

        assert.equal(second.classList.contains('is-hover'), true);
        assert.equal(first.classList.contains('is-hover'), false);
        assert.equal(root.querySelector('[data-cursor]')?.classList.contains('is-visible'), false);

    } finally {

        restore();

    }

});

test('reduced motion keeps the freezeAt hover through a resize and a tab switch', (assert) => {

    const {second, layOut, flush, restore} = reducedMotionStage({
        motion: TEST_MOTION,
        steps: [{click: '.first'}, {move: '.second'}],
        freezeAt: 1,
    });

    try {

        layOut();
        window.dispatchEvent(new Event('resize'));
        flush();

        assert.equal(second.classList.contains('is-hover'), true);

        Object.defineProperty(document, 'hidden', {value: true, configurable: true});
        document.dispatchEvent(new Event('visibilitychange'));
        Object.defineProperty(document, 'hidden', {value: false, configurable: true});
        document.dispatchEvent(new Event('visibilitychange'));

        assert.equal(second.classList.contains('is-hover'), true);

    } finally {

        restore();

    }

});

test('reduced motion hovers nothing when the freezeAt step has no shown target', (assert) => {

    const {first, second, layOut, restore} = reducedMotionStage({
        motion: TEST_MOTION,
        steps: [{click: '.first'}, {wait: 100}, {click: '.missing'}],
        freezeAt: 1,
    });

    try {

        layOut();

        assert.equal(first.classList.contains('is-hover'), false);
        assert.equal(second.classList.contains('is-hover'), false);

    } finally {

        restore();

    }

});

test('resize coalesces the viewport check until the quiet period', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button class="marker">x</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    let rectReads = 0;

    root.getBoundingClientRect = (): DOMRect => {

        rectReads += 1;

        return new DOMRect(0, 0, 400, 400);

    };
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);

    });

    observers.length = 0;

    const now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    // Held, so only the viewport checks read the root's box (a playing show reads it every frame).
    const show = busk(root, {
        steps: [{wait: 1}],
        visibility: 0.5,
        canPlay: () => false,
    });

    for (const cb of queued.splice(0)) cb(now);

    rectReads = 0;

    for (let i = 0; i < 8; i += 1) window.dispatchEvent(new Event('resize'));

    assert.equal(rectReads, 0);

    for (let i = 0; i < 4; i += 1) {

        for (const cb of queued.splice(0)) cb(now);

    }

    assert.equal(rectReads, 1);
    show.destroy();

});

test('resize does not resume playback while the tab is hidden', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button class="marker">x</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);
    root.querySelectorAll('*').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 400);

    });

    observers.length = 0;

    let now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    let runs = 0;
    const show = busk(root, {
        steps: [
            {wait: 1000},
            {run: (): void => {

                runs += 1;

            }},
        ],
        visibility: 0.5,
    });

    observers[0].fire();
    now += 500;

    for (const cb of queued.splice(0)) cb(now);

    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));

    window.dispatchEvent(new Event('resize'));

    for (let i = 0; i < 4; i += 1) {

        now += 1000;
        for (const cb of queued.splice(0)) cb(now);

    }

    assert.equal(runs, 0);
    Object.defineProperty(document, 'hidden', {configurable: true, value: false});
    show.destroy();

});

test('clicks the shown match when the same selector exists in a hidden stack layer', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <div data-layer="a">
                <button type="button" data-pick data-id="a">A</button>
            </div>
            <div data-layer="b">
                <button type="button" data-pick data-id="b">B</button>
            </div>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 300);
    root.querySelectorAll<HTMLElement>('[data-pick]').forEach((el) => {

        el.getBoundingClientRect = (): DOMRect => new DOMRect(120, 40, 40, 20);

    });

    let picked = '';

    root.querySelectorAll<HTMLElement>('[data-pick]').forEach((el) => {

        el.addEventListener('click', () => {

            picked = el.dataset.id ?? '';

        });

    });

    root.querySelector<HTMLElement>('[data-layer="a"]')!.style.visibility = 'hidden';

    observers.length = 0;

    let now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    const show = busk(root, {
        motion: TEST_MOTION,
        steps: [{click: '[data-pick]'}],
        clickTargets: ['[data-pick]'],
    });

    observers[0].fire();
    {

        for (let i = 0; i < 40; i += 1) {

            now += 50;
            for (const cb of queued.splice(0)) cb(now);

        }

    }

    assert.equal(picked, 'b');
    show.destroy();

});

/** Hit-test by box, deepest match first, the way a browser would for this flat mock. */
function hitTestByBox(root: HTMLElement): void {

    document.elementFromPoint = (x: number, y: number): Element | null => {

        const hits = [...root.querySelectorAll<HTMLElement>('button')].filter((el) => {

            const rect = el.getBoundingClientRect();

            return rect.width > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

        });

        return hits[0] ?? root;

    };

}

test('elements the cursor passes over light up while it is over them', (assert) => {

    document.body.innerHTML = `
        <div id="root">
            <button type="button" data-pick>A</button>
            <button type="button" data-pick-other>B</button>
            <span data-cursor></span>
        </div>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    Object.defineProperty(root, 'clientWidth', {configurable: true, value: 400});
    Object.defineProperty(root, 'clientHeight', {configurable: true, value: 100});
    root.getBoundingClientRect = (): DOMRect => new DOMRect(0, 0, 400, 100);
    root.querySelector<HTMLElement>('[data-pick]')!.getBoundingClientRect = (): DOMRect =>
        new DOMRect(120, 40, 40, 20);
    root.querySelector<HTMLElement>('[data-pick-other]')!.getBoundingClientRect = (): DOMRect =>
        new DOMRect(320, 40, 40, 20);
    hitTestByBox(root);

    const pick = root.querySelector<HTMLElement>('[data-pick]')!;
    const other = root.querySelector<HTMLElement>('[data-pick-other]')!;

    observers.length = 0;

    let now = 0;
    const queued: FrameRequestCallback[] = [];

    globalThis.IntersectionObserver = FakeObserver;
    globalThis.requestAnimationFrame = (cb: FrameRequestCallback): number => queued.push(cb);
    globalThis.cancelAnimationFrame = (): void => {};
    performance.now = (): number => now;

    const show = busk(root, {
        motion: {glide: {base: 1000, perDoubling: 0}, dwellMs: 0, easing: [0, 0, 1, 1]},
        start: [0, 0.5],
        steps: [{move: '[data-pick-other]'}, {wait: 500}],
    });

    observers[0].fire();

    const pickLit: boolean[] = [];

    for (let i = 0; i < 20; i += 1) {

        now += 50;
        for (const cb of queued.splice(0)) cb(now);
        pickLit.push(pick.classList.contains('is-hover'));

    }

    // Straight line at 340px a second: over A from about 350ms to 470ms, then on to B.
    assert.equal(pickLit.slice(0, 6).some(Boolean), false);
    assert.equal(pickLit.slice(7, 9).every(Boolean), true);
    assert.equal(pickLit.slice(10).some(Boolean), false);
    assert.equal(other.classList.contains('is-hover'), true);

    show.pause();
    assert.equal(other.classList.contains('is-hover'), false, 'a paused show lets go of the hover');
    show.destroy();

});

test('a click step sends pointerdown at the press and pointerup just before the click', (assert) => {

    const events: string[] = [];
    let now = 0;
    const {root, startShow, tick} = stage(() => ({
        motion: TEST_MOTION,
        steps: [{click: '[data-nav-item="alerts"]'}, {wait: 1000}],
        clickTargets: ROUTINE_CLICK_TARGETS,
    }));
    const alerts = root.querySelector('[data-nav-item="alerts"]');

    for (const type of ['pointerdown', 'pointerup', 'click']) {

        alerts?.addEventListener(type, (event) => {

            const e = event as PointerEvent;

            events.push(type === 'click' ? `click ${now}` : `${type} ${e.pointerType} ${now}`);

        });

    }

    startShow();
    for (let i = 0; i < 8; i += 1) {

        now += 50;
        tick(50);

    }

    assert.equal(events, ['pointerdown busker 100', 'pointerup busker 300', 'click 300']);

});

test('busk creates and removes [data-cursor] when the mock omits it', (assert) => {

    const root = document.createElement('div');

    root.innerHTML = '<button data-pick>Go</button>';
    document.body.appendChild(root);

    const show = busk(root, {
        steps: [{wait: 100}],
        clickTargets: ['[data-pick]'],
    });

    assert.equal(root.querySelector('[data-cursor]') !== null, true);

    show.destroy();

    assert.equal(root.querySelector('[data-cursor]'), null);

    root.remove();

});

test('destroy leaves a markup-provided [data-cursor] in place', (assert) => {

    const root = document.createElement('div');

    root.innerHTML = '<span data-cursor></span>';
    document.body.appendChild(root);

    busk(root, {steps: [{wait: 100}]}).destroy();

    assert.equal(root.querySelector('[data-cursor]') !== null, true);

    root.remove();

});

test('destroy puts the mock back the way it was found', (assert) => {

    const {root, show, clickAsVisitor} = stage();

    show.destroy();

    assert.equal(root.classList.contains('busker'), false);
    assert.equal(root.querySelector('[data-nav-item="home"]')?.classList.contains('is-interactive'), false);

    // The listener is gone too, so clicks fall through to the page.
    clickAsVisitor('[data-nav-item="alerts"]');
    assert.equal(root.classList.contains('is-aside'), false);

});

test('exploreHint pops in on hover and out for good when the visitor takes over', (assert) => {

    const {root, clickAsVisitor} = stage((showPanel) => ({...defaultRoutine(showPanel), exploreHint: true}));

    const hint = document.body.querySelector('[data-explore-hint]');

    assert.equal(hint?.classList.contains('is-visible'), false);

    const move = new Event('pointermove') as PointerEvent;

    Object.assign(move, {clientX: 100, clientY: 100, pointerType: 'mouse'});
    root.dispatchEvent(move);

    assert.equal(hint?.classList.contains('is-visible'), true);

    clickAsVisitor('[data-nav-item="alerts"]');

    assert.equal(hint?.classList.contains('is-visible'), false);

});

test('exploreHint stays up when the show clicks for itself', (assert) => {

    const {root, startShow, tick} = stage((showPanel) => ({...defaultRoutine(showPanel), exploreHint: true}));

    const hint = document.body.querySelector('[data-explore-hint]');

    const move = new Event('pointermove') as PointerEvent;

    Object.assign(move, {clientX: 100, clientY: 100, pointerType: 'mouse'});
    root.dispatchEvent(move);

    assert.equal(hint?.classList.contains('is-visible'), true);

    startShow();
    tick(350);

    assert.equal(root.classList.contains('is-aside'), false);
    assert.equal(hint?.classList.contains('is-visible'), true);

});

test('exploreHint stays up through multiple show navigation clicks', (assert) => {

    const {root, startShow, tick} = stage((showPanel) => ({...defaultRoutine(showPanel), exploreHint: true}));

    const hint = document.body.querySelector('[data-explore-hint]');

    const move = new Event('pointermove') as PointerEvent;

    Object.assign(move, {clientX: 100, clientY: 100, pointerType: 'mouse'});
    root.dispatchEvent(move);

    startShow();
    tick(500);

    assert.equal(root.classList.contains('is-aside'), false);
    assert.equal(hint?.classList.contains('is-visible'), true);

});

test('exploreHint ignores spurious pointerleave after a show navigation click', (assert) => {

    const {root, startShow, tick} = stage((showPanel) => ({...defaultRoutine(showPanel), exploreHint: true}));

    const hint = document.body.querySelector('[data-explore-hint]');

    const move = new Event('pointermove') as PointerEvent;

    Object.assign(move, {clientX: 100, clientY: 100, pointerType: 'mouse'});
    root.dispatchEvent(move);

    startShow();
    tick(350);

    const leave = new Event('pointerleave') as PointerEvent;

    Object.assign(leave, {clientX: 0, clientY: 0, pointerType: 'mouse'});
    root.dispatchEvent(leave);

    assert.equal(hint?.classList.contains('is-visible'), true);

});

test('destroy removes the explore hint element', (assert) => {

    const {show} = stage((showPanel) => ({...defaultRoutine(showPanel), exploreHint: true}));

    show.destroy();

    assert.equal(document.body.querySelector('[data-explore-hint]'), null);

});

test('explore hint is on by default', (assert) => {

    stage();

    assert.equal(document.body.querySelector('[data-explore-hint]') != null, true);

});

test('exploreHint false disables the pill', (assert) => {

    stage((showPanel) => ({...defaultRoutine(showPanel), exploreHint: false}));

    assert.equal(document.body.querySelector('[data-explore-hint]'), null);

});
