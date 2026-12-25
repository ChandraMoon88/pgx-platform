import React, { useRef } from "react";
import { motion } from "motion/react";

const APPLE_EASE = [0.22, 1, 0.36, 1];

/**
 * Signature Bento card with subtle desktop cursor-following radial spotlight
 * driven strictly via CSS custom properties (--mouse-x / --mouse-y) — zero React re-renders on mousemove.
 */
export default function BentoCard({
  children,
  className = "",
  onClick,
  style,
  padding = "1.25rem",
  ...rest
}) {
  const ref = useRef(null);
  const interactive = typeof onClick === "function";

  const handleMouseMove = (e) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mouse-x", `${e.clientX - rect.left}px`);
    el.style.setProperty("--mouse-y", `${e.clientY - rect.top}px`);
  };

  return (
    <motion.div
      ref={ref}
      className={`bento-card${className ? ` ${className}` : ""}`}
      onMouseMove={handleMouseMove}
      whileHover={interactive ? { y: -2 } : undefined}
      whileTap={interactive ? { scale: 0.985 } : undefined}
      transition={{ duration: 0.2, ease: APPLE_EASE }}
      onClick={onClick}
      style={{ padding, cursor: interactive ? "pointer" : undefined, ...style }}
      {...rest}
    >
      <div className="bento-card-inner">{children}</div>
    </motion.div>
  );
}
