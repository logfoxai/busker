import {test} from 'kizu';
import {GlobalRegistrator} from '@happy-dom/global-registrator';
import {VISITOR_IDLE_MS, demoPointer} from './demo-pointer.ts';

GlobalRegistrator.register({url: 'https://busker.test', width: 1024, height: 768});

/** Each `[data-at]` button owns the 100px-wide column its value names; x ≥ 300 is outside the root. */
function hitTestByColumn(root: HTMLElement): void {

    document.elementFromPoint = (x: number, y: number): Element | null => {

        if (y < 0 || y > 100) return document.body;
        if (x >= 300) return document.getElementById('outside');

        const buttons = [...root.querySelectorAll<HTMLElement>('button[data-at]')];

        return buttons.find((el) => Number(el.dataset.at) === Math.floor(x / 100)) ?? root;

    };

}

/** Every pointer event that targets an element inside the root, as `type id pointerType x,y`. */
function logPointerEvents(root: HTMLElement): string[] {

    const log: string[] = [];
    const types = [
        'pointerover', 'pointerout', 'pointerenter', 'pointerleave',
        'pointermove', 'pointerdown', 'pointerup', 'pointercancel',
    ];

    for (const type of types) {

        root.querySelectorAll('*').forEach((el) => {

            el.addEventListener(type, (event) => {

                if (event.target !== el) return;

                const e = event as PointerEvent;

                log.push(`${type} ${el.id || el.tagName.toLowerCase()} ${e.pointerType} ${e.clientX},${e.clientY}`);

            });

        });

    }

    return log;

}

/**
 * happy-dom has no hit testing. Lay the mock out on a grid instead: each
 * `[data-at]` element owns the 100px-wide column its value names.
 */
function stage(): {root: HTMLElement; get(selector: string): HTMLElement; log: string[]} {

    document.body.innerHTML = `
        <div id="root">
            <nav data-at="0">
                <button data-at="0" id="a">A</button>
                <button data-at="1" id="b">B</button>
            </nav>
            <section data-at="2"><button data-at="2" id="c">C</button></section>
        </div>
        <button id="outside">outside</button>
    `;

    const root = document.getElementById('root');

    if (!root) throw new Error('no root');

    hitTestByColumn(root);

    const log = logPointerEvents(root);
    const get = (selector: string): HTMLElement => {

        const el = document.querySelector<HTMLElement>(selector);

        if (!el) throw new Error(`no ${selector}`);

        return el;

    };

    return {root, get, log};

}

function visitorPointer(root: HTMLElement, type: 'pointermove' | 'pointerleave'): void {

    const event = new PointerEvent(type, {pointerType: 'mouse', bubbles: type === 'pointermove'});

    Object.defineProperty(event, 'isTrusted', {value: true});
    root.dispatchEvent(event);

}

/** Hand-driven `performance.now()` and timers; call `restore()` when done. */
function fakeClock(): {advance(ms: number): void; restore(): void} {

    const real = {now: performance.now, setTimeout: window.setTimeout, clearTimeout: window.clearTimeout};
    const timers = new Map<number, {at: number; run: TimerHandler}>();
    const clock = {now: 0, nextId: 1};

    performance.now = (): number => clock.now;
    window.setTimeout = (run: TimerHandler, ms = 0): number => {

        const id = clock.nextId;

        clock.nextId += 1;
        timers.set(id, {at: clock.now + ms, run});

        return id;

    };
    window.clearTimeout = (id?: number): void => {

        if (id !== undefined) timers.delete(id);

    };

    return {
        advance(ms): void {

            clock.now += ms;
            for (const [id, timer] of [...timers]) {

                if (timer.at > clock.now) continue;
                timers.delete(id);
                if (typeof timer.run === 'function') timer.run();

            }

        },
        restore(): void {

            performance.now = real.now;
            window.setTimeout = real.setTimeout;
            window.clearTimeout = real.clearTimeout;

        },
    };

}

function hovered(root: HTMLElement): string[] {

    return [...root.querySelectorAll('.is-hover')].map((el) => el.id || el.tagName.toLowerCase());

}

test('the element under the cursor and its ancestors look hovered, up to the root', (assert) => {

    const {root, log} = stage();
    const pointer = demoPointer(root);

    pointer.moveTo(50, 10);

    assert.equal(hovered(root), ['nav', 'a']);
    assert.equal(root.classList.contains('is-hover'), false);
    assert.equal(log, [
        'pointerover a busker 50,10',
        'pointerenter nav busker 50,10',
        'pointerenter a busker 50,10',
        'pointermove a busker 50,10',
    ]);
    pointer.destroy();

});

test('moving to a sibling leaves and enters only what changed', (assert) => {

    const {root, log} = stage();
    const pointer = demoPointer(root);

    pointer.moveTo(50, 10);
    log.length = 0;
    pointer.moveTo(150, 10);

    assert.equal(hovered(root), ['nav', 'b']);
    assert.equal(log, [
        'pointerout a busker 150,10',
        'pointerleave a busker 150,10',
        'pointerover b busker 150,10',
        'pointerenter b busker 150,10',
        'pointermove b busker 150,10',
    ]);

    log.length = 0;
    pointer.moveTo(250, 10);

    assert.equal(hovered(root), ['section', 'c']);
    assert.equal(log.slice(0, 3), [
        'pointerout b busker 250,10',
        'pointerleave b busker 250,10',
        'pointerleave nav busker 250,10',
    ]);
    pointer.destroy();

});

test('moving within one element only sends pointermove', (assert) => {

    const {root, log} = stage();
    const pointer = demoPointer(root);

    pointer.moveTo(50, 10);
    log.length = 0;
    pointer.moveTo(60, 12);
    pointer.moveTo(60, 12);

    assert.equal(log, ['pointermove a busker 60,12']);
    pointer.destroy();

});

test('a hit outside the root, or on the root itself, hovers nothing', (assert) => {

    const {root} = stage();
    const pointer = demoPointer(root);

    pointer.moveTo(50, 10);
    pointer.moveTo(350, 10);
    assert.equal(hovered(root), []);
    assert.equal(document.getElementById('outside')?.classList.contains('is-hover'), false);

    pointer.moveTo(50, 10);
    document.elementFromPoint = (): Element | null => root;
    pointer.moveTo(55, 10);
    assert.equal(hovered(root), []);
    pointer.destroy();

});

test('page-level listeners never see the demo pointer', (assert) => {

    const {root, get} = stage();
    const pointer = demoPointer(root);
    const seen: string[] = [];
    const onPage = (event: Event): void => {

        seen.push(event.type);

    };

    for (const type of ['pointerover', 'pointerout', 'pointermove', 'pointerdown', 'pointerup']) {

        document.addEventListener(type, onPage);

    }

    try {

        pointer.moveTo(50, 10);
        pointer.down(get('#a'), 50, 10);
        pointer.up(get('#a'), 50, 10);
        pointer.moveTo(150, 10);

    } finally {

        for (const type of ['pointerover', 'pointerout', 'pointermove', 'pointerdown', 'pointerup']) {

            document.removeEventListener(type, onPage);

        }
        pointer.destroy();

    }

    assert.equal(seen, []);

});

test('a press sends pointerdown and pointerup to the target', (assert) => {

    const {root, get, log} = stage();
    const pointer = demoPointer(root);

    pointer.moveTo(50, 10);
    log.length = 0;
    pointer.down(get('#a'), 50, 10);
    pointer.up(get('#a'), 50, 10);

    assert.equal(log, ['pointerdown a busker 50,10', 'pointerup a busker 50,10']);
    pointer.destroy();

});

test('a real pointer moving in the mock silences demo hover events but keeps is-hover', (assert) => {

    const {root, log} = stage();
    const clock = fakeClock();
    const pointer = demoPointer(root);

    try {

        pointer.moveTo(50, 10);
        log.length = 0;

        visitorPointer(root, 'pointermove');

        assert.equal(hovered(root), ['nav', 'a']);
        assert.equal(log, ['pointerout a busker 50,10', 'pointerleave a busker 50,10', 'pointerleave nav busker 50,10']);

        log.length = 0;
        clock.advance(VISITOR_IDLE_MS - 1);
        pointer.moveTo(150, 10);
        assert.equal(log, []);
        assert.equal(hovered(root), ['nav', 'b']);

    } finally {

        pointer.destroy();
        clock.restore();

    }

});

test('a real pointer resting in the mock hands hover events back to the demo cursor', (assert) => {

    const {root, log} = stage();
    const clock = fakeClock();
    const pointer = demoPointer(root);

    try {

        pointer.moveTo(50, 10);
        visitorPointer(root, 'pointermove');
        pointer.moveTo(150, 10);
        log.length = 0;
        clock.advance(VISITOR_IDLE_MS);

        assert.equal(hovered(root), ['nav', 'b']);
        assert.equal(log, [
            'pointerover b busker 150,10',
            'pointerenter nav busker 150,10',
            'pointerenter b busker 150,10',
            'pointermove b busker 150,10',
        ]);

        log.length = 0;
        visitorPointer(root, 'pointermove');
        assert.equal(hovered(root), ['nav', 'b']);
        assert.equal(log, ['pointerout b busker 150,10', 'pointerleave b busker 150,10', 'pointerleave nav busker 150,10'], 'moving again silences it');

    } finally {

        pointer.destroy();
        clock.restore();

    }

});

test('a real pointer leaving the mock hands hover events back right away', (assert) => {

    const {root, log} = stage();
    const clock = fakeClock();
    const pointer = demoPointer(root);

    try {

        pointer.moveTo(50, 10);
        visitorPointer(root, 'pointermove');
        pointer.moveTo(150, 10);
        log.length = 0;
        visitorPointer(root, 'pointerleave');

        assert.equal(hovered(root), ['nav', 'b']);
        assert.equal(log[0], 'pointerover b busker 150,10');

    } finally {

        pointer.destroy();
        clock.restore();

    }

});

test('a hover() held still sends its events once a real pointer rests, without another call', (assert) => {

    const {root, get, log} = stage();
    const clock = fakeClock();
    const pointer = demoPointer(root);

    try {

        pointer.hover(get('#c'), 250, 10);
        visitorPointer(root, 'pointermove');
        assert.equal(hovered(root), ['section', 'c']);

        log.length = 0;
        clock.advance(VISITOR_IDLE_MS);
        assert.equal(hovered(root), ['section', 'c']);
        assert.equal(log[0], 'pointerover c busker 250,10');

    } finally {

        pointer.destroy();
        clock.restore();

    }

});

test('leave() lets go of the hover and the pointer stays out until it moves again', (assert) => {

    const {root} = stage();
    const pointer = demoPointer(root);

    pointer.moveTo(50, 10);
    pointer.leave();
    assert.equal(hovered(root), []);

    visitorPointer(root, 'pointermove');
    visitorPointer(root, 'pointerleave');
    assert.equal(hovered(root), []);

    pointer.moveTo(50, 10);
    assert.equal(hovered(root), ['nav', 'a']);
    pointer.destroy();

    assert.equal(hovered(root), []);

});

test('hover() while a real pointer is moving in the mock shows at once and sends events once it leaves', (assert) => {

    const {root, get, log} = stage();
    const clock = fakeClock();
    const pointer = demoPointer(root);

    try {

        visitorPointer(root, 'pointermove');
        pointer.hover(get('#c'), 250, 10);
        assert.equal(hovered(root), ['section', 'c']);
        assert.equal(log, []);

        visitorPointer(root, 'pointerleave');
        assert.equal(hovered(root), ['section', 'c']);
        assert.equal(log[0], 'pointerover c busker 250,10');

    } finally {

        pointer.destroy();
        clock.restore();

    }

});

test('a press that never lifts is cancelled when the pointer lets go', (assert) => {

    const {root, get, log} = stage();
    const pointer = demoPointer(root);

    pointer.moveTo(50, 10);
    pointer.down(get('#a'), 50, 10);
    log.length = 0;
    pointer.cancel();
    pointer.cancel();
    assert.equal(log, ['pointercancel a busker 50,10']);

    pointer.down(get('#a'), 50, 10);
    log.length = 0;
    pointer.leave();
    assert.equal(log[0], 'pointercancel a busker 50,10');

    pointer.moveTo(50, 10);
    pointer.down(get('#a'), 50, 10);
    pointer.up(get('#a'), 50, 10);
    log.length = 0;
    pointer.destroy();
    assert.equal(log.includes('pointercancel a busker 50,10'), false);

});

test('hover() lights up a given element without hit testing', (assert) => {

    const {root, get} = stage();
    const pointer = demoPointer(root);

    document.elementFromPoint = (): Element | null => null;
    pointer.hover(get('#c'), 250, 10);

    assert.equal(hovered(root), ['section', 'c']);
    pointer.destroy();

});
