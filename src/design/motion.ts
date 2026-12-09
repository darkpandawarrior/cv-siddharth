/**
 * Motion tokens for code that cannot read CSS var() directly: R3F scenes,
 * canvas 2D, JS timers. The CSS `--dur-*` custom properties in src/index.css
 * are the single source; this reads them at call time (same reason as
 * readToken: a cached value would freeze the boot theme).
 *
 * No `three` import, so SSR-reachable modules can use it.
 */
import { readToken } from "../themeColor.ts";

export type MotionStep = "fast" | "base" | "slow";

/** Fallbacks equal the CSS values; they only apply on the server and in tests. */
const FALLBACK_MS: Record<MotionStep, number> = { fast: 120, base: 220, slow: 420 };

/** Parse a CSS time ("0.22s" or "220ms") to milliseconds. NaN input gives the fallback. */
export function parseCssTimeMs(raw: string, fallbackMs: number): number {
  const m = /^(-?\d*\.?\d+)\s*(ms|s)$/.exec(raw.trim());
  if (!m) return fallbackMs;
  const n = Number(m[1]);
  return m[2] === "s" ? Math.round(n * 1000) : n;
}

/** Duration of a motion step in ms, read from the live `--dur-*` token. */
export function readDurationMs(step: MotionStep): number {
  const raw = readToken(`--dur-${step}`, "");
  return parseCssTimeMs(raw, FALLBACK_MS[step]);
}

/** True when the OS asks for less motion. False on the server. */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Duration to use in JS-driven animation: zero under reduced motion. */
export function motionMs(step: MotionStep): number {
  return prefersReducedMotion() ? 0 : readDurationMs(step);
}
