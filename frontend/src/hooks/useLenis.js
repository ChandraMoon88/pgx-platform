import { useEffect } from "react";
import Lenis from "lenis";

/**
 * Silky inertial smooth scrolling for desktop pointer devices ONLY.
 * Automatically disabled on touch/mobile screens and prefers-reduced-motion.
 */
export function useLenis() {
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const finePointer = window.matchMedia?.("(pointer: fine)")?.matches;
    if (prefersReduced || !finePointer || window.innerWidth < 1024) {
      return undefined;
    }
    const lenis = new Lenis({
      duration: 0.9,
      smoothWheel: true,
      wheelMultiplier: 0.95,
    });
    let rafId = 0;
    const raf = (time) => {
      lenis.raf(time);
      rafId = window.requestAnimationFrame(raf);
    };
    rafId = window.requestAnimationFrame(raf);
    return () => {
      window.cancelAnimationFrame(rafId);
      lenis.destroy();
    };
  }, []);
}
