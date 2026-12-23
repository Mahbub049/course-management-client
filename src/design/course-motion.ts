import type { Transition } from "motion/react";

/** Shared motion tokens for course workflows. Avoid animating individual grid cells. */
export const spring: Transition = { type: "spring", stiffness: 420, damping: 36, mass: 0.8 };
export const gentleSpring: Transition = { type: "spring", stiffness: 250, damping: 30, mass: 0.9 };
export const fade: Transition = { duration: 0.18, ease: "easeOut" };
