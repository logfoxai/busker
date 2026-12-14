/** `pointerType` on every event the demo cursor sends. */
export const DEMO_POINTER_TYPE = 'busker';

/** A visitor's pointer that has sat still in the root this long hands hover back to the demo cursor. */
export const VISITOR_IDLE_MS = 1500;

const DEMO_EVENTS = ['pointerover', 'pointerout', 'pointermove', 'pointerdown', 'pointerup', 'pointercancel'] as const;

export interface DemoPointer {
    /** Put the drawn cursor at viewport coords and hover whatever is under it. */
    moveTo(clientX: number, clientY: number): void;
    /** Hover `el` as if the cursor sat on it, without hit testing. */
    hover(el: Element | null, clientX: number, clientY: number): void;
    down(el: Element, clientX: number, clientY: number): void;
    up(el: Element, clientX: number, clientY: number): void;
    /** Send `pointercancel` for a press that will not lift. */
    cancel(): void;
    /** Let go of the hover and any press. The pointer stays out until it moves again. */
    leave(): void;
    destroy(): void;
}

/**
 * Make the drawn cursor act like a mouse inside `root`: pointer events as the
 * element under it changes, and `is-hover` on that element and its ancestors
 * (the way `:hover` applies). Whoever moved last drives: a visitor's real
 * pointer moving in the root takes hover, and hands it back once it rests for
 * `VISITOR_IDLE_MS` or leaves.
 */
export function demoPointer(root: HTMLElement): DemoPointer {
    /** What is hovered, innermost first, stopping short of the root. */
    let chain: Element[] = [];
    let at: [number, number] | null = null;
    /** Set by `hover()`, which names its element instead of hit testing. */
    let pinned: Element | null = null;
    let pressed: Element | null = null;
    let visitorDriving = false;
    let visitorIdleTimer = 0;

    function chainOf(el: Element | null): Element[] {
        const out: Element[] = [];

        if (!el || el === root || !root.contains(el)) return out;
        for (let node: Element | null = el; node && node !== root; node = node.parentElement) out.push(node);

        return out;
    }

    function send(type: string, target: Element, x: number, y: number, related: Element | null = null): void {
        const bubbles = type !== 'pointerenter' && type !== 'pointerleave';

        target.dispatchEvent(
            new PointerEvent(type, {
                bubbles,
                cancelable: bubbles,
                composed: false,
                pointerType: DEMO_POINTER_TYPE,
                isPrimary: true,
                clientX: x,
                clientY: y,
                relatedTarget: related,
            }),
        );
    }

    function setHover(el: Element | null, x: number, y: number): void {
        const next = chainOf(el);
        const prev = chain;
        const prevTarget = prev[0] ?? null;
        const nextTarget = next[0] ?? null;
        const moved = !at || at[0] !== x || at[1] !== y;

        at = [x, y];

        if (prevTarget === nextTarget) {
            if (nextTarget && moved) send('pointermove', nextTarget, x, y);
            return;
        }

        chain = next;

        if (prevTarget) {
            send('pointerout', prevTarget, x, y, nextTarget);
            for (const node of prev) {
                if (next.includes(node)) continue;
                node.classList.remove('is-hover');
                send('pointerleave', node, x, y, nextTarget);
            }
        }

        if (nextTarget) {
            send('pointerover', nextTarget, x, y, prevTarget);
            for (const node of [...next].reverse()) {
                if (prev.includes(node)) continue;
                node.classList.add('is-hover');
                send('pointerenter', node, x, y, prevTarget);
            }
            send('pointermove', nextTarget, x, y);
        }
    }

    function hitTest(x: number, y: number): Element | null {
        return document.elementFromPoint(x, y);
    }

    function letGo(): void {
        if (!at) return;

        const [x, y] = at;

        setHover(null, x, y);
    }

    function stopAtRoot(event: Event): void {
        if (event instanceof PointerEvent && event.pointerType === DEMO_POINTER_TYPE) event.stopPropagation();
    }

    function handBack(): void {
        clearTimeout(visitorIdleTimer);
        visitorIdleTimer = 0;
        visitorDriving = false;
        if (at) setHover(pinned ?? hitTest(at[0], at[1]), at[0], at[1]);
    }

    const onVisitorMove = (event: PointerEvent): void => {
        if (!event.isTrusted || event.pointerType === DEMO_POINTER_TYPE) return;
        visitorDriving = true;
        letGo();
        clearTimeout(visitorIdleTimer);
        visitorIdleTimer = window.setTimeout(handBack, VISITOR_IDLE_MS);
    };

    const onVisitorLeave = (event: PointerEvent): void => {
        if (!event.isTrusted || event.pointerType === DEMO_POINTER_TYPE) return;
        handBack();
    };

    function cancel(): void {
        if (!pressed) return;

        const el = pressed;
        const [x, y] = at ?? [0, 0];

        pressed = null;
        send('pointercancel', el, x, y);
    }

    function forget(): void {
        cancel();
        letGo();
        at = null;
        pinned = null;
    }

    for (const type of DEMO_EVENTS) root.addEventListener(type, stopAtRoot);
    root.addEventListener('pointermove', onVisitorMove);
    root.addEventListener('pointerleave', onVisitorLeave);

    return {
        moveTo(clientX, clientY): void {
            pinned = null;
            if (visitorDriving) {
                at = [clientX, clientY];
                return;
            }
            setHover(hitTest(clientX, clientY), clientX, clientY);
        },
        hover(el, clientX, clientY): void {
            pinned = el;
            if (visitorDriving) {
                at = [clientX, clientY];
                return;
            }
            setHover(el, clientX, clientY);
        },
        down(el, clientX, clientY): void {
            pressed = el;
            send('pointerdown', el, clientX, clientY);
        },
        up(el, clientX, clientY): void {
            pressed = null;
            send('pointerup', el, clientX, clientY);
        },
        cancel,
        leave: forget,
        destroy(): void {
            clearTimeout(visitorIdleTimer);
            forget();
            for (const type of DEMO_EVENTS) root.removeEventListener(type, stopAtRoot);
            root.removeEventListener('pointermove', onVisitorMove);
            root.removeEventListener('pointerleave', onVisitorLeave);
        },
    };
}
