/** `pointerType` on every event the demo cursor sends. */
export const DEMO_POINTER_TYPE = 'busker';

const DEMO_EVENTS = ['pointerover', 'pointerout', 'pointermove', 'pointerdown', 'pointerup'] as const;

export interface DemoPointer {
    /** Put the drawn cursor at viewport coords and hover whatever is under it. */
    moveTo(clientX: number, clientY: number): void;
    /** Hover `el` as if the cursor sat on it, without hit testing. */
    hover(el: Element | null, clientX: number, clientY: number): void;
    down(el: Element, clientX: number, clientY: number): void;
    up(el: Element, clientX: number, clientY: number): void;
    /** Let go of the hover. The pointer stays out until it moves again. */
    leave(): void;
    destroy(): void;
}

/**
 * Make the drawn cursor act like a mouse inside `root`: pointer events as the
 * element under it changes, and `is-hover` on that element and its ancestors
 * (the way `:hover` applies). A visitor's real pointer in the root wins.
 */
export function demoPointer(root: HTMLElement): DemoPointer {
    /** What is hovered, innermost first, stopping short of the root. */
    let chain: Element[] = [];
    let at: [number, number] | null = null;
    let visitorInside = false;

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

    const onVisitorEnter = (event: PointerEvent): void => {
        if (!event.isTrusted || event.pointerType === DEMO_POINTER_TYPE) return;
        letGo();
        visitorInside = true;
    };

    const onVisitorLeave = (event: PointerEvent): void => {
        if (!event.isTrusted || event.pointerType === DEMO_POINTER_TYPE) return;
        visitorInside = false;
        if (at) setHover(hitTest(at[0], at[1]), at[0], at[1]);
    };

    for (const type of DEMO_EVENTS) root.addEventListener(type, stopAtRoot);
    root.addEventListener('pointerenter', onVisitorEnter);
    root.addEventListener('pointerleave', onVisitorLeave);

    return {
        moveTo(clientX, clientY): void {
            if (visitorInside) {
                at = [clientX, clientY];
                return;
            }
            setHover(hitTest(clientX, clientY), clientX, clientY);
        },
        hover(el, clientX, clientY): void {
            if (visitorInside) return;
            setHover(el, clientX, clientY);
        },
        down(el, clientX, clientY): void {
            send('pointerdown', el, clientX, clientY);
        },
        up(el, clientX, clientY): void {
            send('pointerup', el, clientX, clientY);
        },
        leave(): void {
            letGo();
            at = null;
        },
        destroy(): void {
            letGo();
            at = null;
            for (const type of DEMO_EVENTS) root.removeEventListener(type, stopAtRoot);
            root.removeEventListener('pointerenter', onVisitorEnter);
            root.removeEventListener('pointerleave', onVisitorLeave);
        },
    };
}
