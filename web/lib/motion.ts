// Motion presets, so every animation in the app moves the same way: Apple's springs (WWDC "Designing Fluid
// Interfaces") and Emil Kowalski's curves. The curves match the --ease-* tokens in app/globals.css.

/** Strong ease-out: anything entering, leaving, or answering a press. */
export const EASE_OUT = [0.23, 1, 0.32, 1] as const;
/** Strong ease-in-out: something already on screen moving somewhere new. */
export const EASE_IN_OUT = [0.77, 0, 0.175, 1] as const;
/** The default spring: critically damped (no overshoot), settles in about 0.4 s. */
export const SPRING = { type: "spring", duration: 0.4, bounce: 0 } as const;
/** A little overshoot, only after a gesture that carried momentum (a flick, a swipe, a drag release). */
export const SPRING_BOUNCY = { type: "spring", duration: 0.4, bounce: 0.2 } as const;

/** Delay for the i-th item of a group entering together: 40 ms apart, capped so a long list never waits. */
export const stagger = (i: number) => Math.min(i, 8) * 0.04;
