import type {CubicBezier} from './easing.ts';

/** A spot in the root element, as a fraction of its size: `[0.5, 0.5]` is the middle. */
export type Point = [number, number];

/**
 * One line in a click-driven script. Steps run one at a time, in order. A
 * `click` or `move` whose target is not shown when its turn comes is skipped.
 */
export type Step =
    | {
        click: string;
        /** Ms to pause after the click before the next step. Skipped with the step. */
        wait?: number;
        /** The target is expected to be missing sometimes (e.g. a phone-only control). */
        optional?: boolean;
    }
    | {
        move: string | Point;
        /** Ms to pause after the glide before the next step. Skipped with the step. */
        wait?: number;
        /** The target is expected to be missing sometimes (e.g. a phone-only control). */
        optional?: boolean;
    }
    | {wait: number}
    | {run: () => void};

/** Glide time = `base + perDoubling * log2(1 + distance / 40)`. */
export interface GlideTiming {
    /** Ms for a glide of zero distance. Default 200. */
    base?: number;
    /** Ms added each time the distance doubles. Default 120. */
    perDoubling?: number;
}

/** Global cursor motion — not per step. Every glide uses the same timing and easing curve. */
export interface MotionConfig {
    /** How long a glide takes for its distance. */
    glide?: GlideTiming;
    /** Hover on target before a click step presses. Default 300. */
    dwellMs?: number;
    /** CSS cubic-bezier control points for glide easing. Default `[0.36, 0.03, 0.22, 1]`. */
    easing?: CubicBezier;
}

/** What {@link Routine.onStep} hears about: a step starting, being skipped, or firing its click. */
export interface StepEvent {
    type: 'start' | 'skip' | 'click';
    step: Step;
    /** Position of the step in `steps`. */
    index: number;
    /** The step's target. Null when skipped, and for `wait`, `run`, and point moves. */
    element: HTMLElement | null;
}

/** The "click to explore" pill that tails the visitor's pointer. */
export interface ExploreHintConfig {
    /** Pill label. Default "Click to explore". */
    text?: string;
    /** Ms the hint stays up while the pointer is over the mock. Default 1800. */
    dismissAfterMs?: number;
    /** Alias for {@link dismissAfterMs}. */
    durationMs?: number;
    /** Gap to the right of the pointer (CSS length). Default `1.75rem`. */
    offsetX?: string;
}

/**
 * A click-driven show. One clock: `steps` run in order and loop; `{ run }`
 * handles everything else (mock UI updates in `{ run }` or click handlers).
 */
export interface Routine {
    /** Script the cursor follows — required. */
    steps: Step[];
    /** Where the cursor rests before the first step. Default `[0.5, 0.5]`. */
    start?: Point;
    /** Cursor glide timing. Same for every click and move step. */
    motion?: MotionConfig;
    /**
     * More selectors that look clickable and count as hits for the miss hint.
     * Every `click` step's selector is included already.
     * Scene changes and other UI state are your handlers' job.
     */
    clickTargets?: string[];
    /**
     * Ms to wait after the show becomes eligible (`visibility` + `canPlay`) before
     * the loop starts. While waiting, the show is not playing — `play()` / `pause()`
     * are no-ops and the cursor stays hidden. Restarts if eligibility is lost mid-wait.
     */
    delay?: number;
    /**
     * Ms to hold at the last step's cursor position after the loop finishes, before gliding
     * back to `start`. Use this for a reset pause — not a trailing `{ wait }`, which still
     * runs before the return glide.
     */
    loopPauseMs?: number;
    /**
     * How much of the root must be on screen for the show to run, as a fraction
     * of its size. Default 1 — the whole thing.
     */
    visibility?: number;
    /**
     * Extra condition for the show to run, checked alongside `visibility` on every
     * viewport sync. Return false to hold the show (e.g. until a scroll animation
     * settles). When the condition flips without a scroll, call `play()` / `pause()`.
     */
    canPlay?: () => boolean;
    /** Index of the step whose target is hovered under `prefers-reduced-motion`. Default 0. */
    freezeAt?: number;
    /** Called when a step starts, is skipped, or fires its click. Errors are caught. */
    onStep?: (event: StepEvent) => void;
    /**
     * A pill that follows the visitor's pointer whenever they hover, inviting
     * them to click. On by default (`true` / default label). Pass `false` to
     * disable, a string for your own label, or `ExploreHintConfig` for full
     * control. Pops out a few seconds into each visit and pops back in on the
     * next one; once they click, it is gone for good.
     */
    exploreHint?: boolean | string | ExploreHintConfig;
}

export interface Busker {
    /** Start (or resume) the show. */
    play(): void;
    /** Hold the show where it is. */
    pause(): void;
    /** Hide the explore hint without ending the show (e.g. mock scrolled off-screen). */
    retractExploreHint(): void;
    /**
     * Hand the mock over: stop the show for good and hide the cursor so the
     * visitor can click around. Happens by itself when they click.
     */
    stepAside(): void;
    /** Stop everything and put the DOM back the way it was found. */
    destroy(): void;
}
