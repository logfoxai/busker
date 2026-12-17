import {cubicBezierEasing, type CubicBezier} from './easing.ts';
import type {MotionConfig, Point} from './types.ts';

/** How long the cursor stays squashed after a press. */
export const PRESS_MS = 200;
/** How long the ripple ring lingers. Outlives the press so the click reads. */
export const RING_MS = 500;

/** Smooth ease-in-out for pointer demos (default glide curve). */
export const DEFAULT_EASING: CubicBezier = [0.36, 0.03, 0.22, 1];

/** Distance (px) at which a glide has taken one `perDoubling` beyond its base. */
const GLIDE_DOUBLING_PX = 40;

/** Defaults tuned for human-like pointer demos: short hops still read, long glides stay brisk. */
export const DEFAULT_MOTION = {
    glide: {base: 200, perDoubling: 120},
    dwellMs: 300,
    easing: DEFAULT_EASING,
} satisfies Required<MotionConfig>;

export function easeInOutCubic(t: number): number {

    return t < 0.5 ? 4 * t * t * t : 1 - ((((-2 * t) + 2) ** 3) / 2);

}

export function distancePx(from: Point, to: Point): number {

    return Math.hypot(to[0] - from[0], to[1] - from[1]);

}

/** Glide ms for a distance: `base + perDoubling * log2(1 + distance / 40)`. */
export function glideDurationMs(distancePx: number, motion: MotionConfig = {}): number {

    const {base, perDoubling} = {...DEFAULT_MOTION.glide, ...motion.glide};

    return Math.round(base + (perDoubling * Math.log2(1 + (Math.max(0, distancePx) / GLIDE_DOUBLING_PX))));

}

/** Where the cursor sits `progress` (0–1, linear time) of the way from `from` to `to`. */
export function positionAt(
    from: Point,
    to: Point,
    progress: number,
    ease: (u: number) => number = cubicBezierEasing(DEFAULT_EASING),
): Point {

    if (progress >= 1) return to;
    if (progress <= 0) return from;

    const p = ease(progress);

    return [from[0] + ((to[0] - from[0]) * p), from[1] + ((to[1] - from[1]) * p)];

}
