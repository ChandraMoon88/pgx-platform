import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { X } from "lucide-react";
import { t } from "../../i18n";

const APPLE_EASE = [0.22, 1, 0.36, 1];
const SPRING_CONFIG = { type: "spring", stiffness: 380, damping: 30 };

export function AnimatedCounter({ value = 0, duration = 650, className = "" }) {
  const numeric = Number(value) || 0;
  const [display, setDisplay] = useState(numeric);

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
      setDisplay(numeric);
      return undefined;
    }
    let rafId = 0;
    const start = performance.now();
    const from = 0;
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(from + (numeric - from) * eased));
      if (p < 1) rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [numeric, duration]);

  return (
    <span className={`tabular-nums${className ? ` ${className}` : ""}`}>
      {new Intl.NumberFormat().format(display)}
    </span>
  );
}

export function RevealGroup({ children, className = "" }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: 0.15 }}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: 0.055 } },
      }}
    >
      {children}
    </motion.div>
  );
}

export function RevealItem({ children, className = "" }) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 18 },
        visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: APPLE_EASE } },
      }}
    >
      {children}
    </motion.div>
  );
}

export function RevealSection({ children, className = "", delay = 0 }) {
  return (
    <motion.section
      className={className}
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={{ duration: 0.4, delay, ease: APPLE_EASE }}
    >
      {children}
    </motion.section>
  );
}

export function StaggerGrid({ children, className = "", staggerMs = 50 }) {
  const items = React.Children.toArray(children);
  return (
    <div className={className}>
      {items.map((child, idx) => (
        <motion.div
          key={child?.key ?? idx}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: (idx * staggerMs) / 1000, ease: APPLE_EASE }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  );
}

export function InteractiveCard({ children, className = "", onClick, ...rest }) {
  const interactive = typeof onClick === "function";
  return (
    <motion.div
      className={`bento-card${className ? ` ${className}` : ""}`}
      whileHover={interactive ? { y: -2 } : undefined}
      whileTap={interactive ? { scale: 0.985 } : undefined}
      transition={{ duration: 0.18, ease: APPLE_EASE }}
      onClick={onClick}
      {...rest}
    >
      <div className="bento-card-inner">{children}</div>
    </motion.div>
  );
}

export function SegmentedPillNav({ tabs = [], activeKey, onChange, layoutId = "activePill", ariaLabel }) {
  return (
    <div className="pgx-segmented-tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => {
        const isActive = tab.key === activeKey;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            className="pgx-segmented-tab touch-target"
            onClick={() => onChange(tab.key)}
          >
            {isActive && (
              <motion.div
                layoutId={layoutId}
                className="pgx-segmented-pill"
                transition={SPRING_CONFIG}
              />
            )}
            <span style={{ position: "relative", zIndex: 1 }}>
              {tab.label}
              {typeof tab.count === "number" ? (
                <span className="tabular-nums" style={{ marginLeft: "0.35rem", opacity: 0.7 }}>
                  {tab.count}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export const SegmentedTabs = SegmentedPillNav;

export function ExpandableDetail({ isOpen, children, className = "" }) {
  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          className={className}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={SPRING_CONFIG}
          style={{ overflow: "hidden" }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SlideOverDrawer({ isOpen, onClose, title, children, side = "right" }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  const xOffset = side === "left" ? "-100%" : "100%";

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1250,
            background: "rgba(15, 23, 42, 0.36)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            display: "flex",
            justifyContent: side === "left" ? "flex-start" : "flex-end",
          }}
        >
          <motion.div
            initial={{ x: xOffset }}
            animate={{ x: 0 }}
            exit={{ x: xOffset }}
            transition={SPRING_CONFIG}
            onClick={(e) => e.stopPropagation()}
            className="safe-area-bottom"
            style={{
              width: "min(420px, 92vw)",
              height: "100%",
              background: "var(--apple-surface)",
              boxShadow: "var(--apple-shadow-lg)",
              padding: "1.25rem",
              overflowY: "auto",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", marginBottom: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, fontFamily: "var(--font-display)" }}>{title}</h2>
              <button
                type="button"
                className="touch-target"
                onClick={onClose}
                aria-label={t("common.close")}
                style={{ border: "1px solid var(--apple-hairline)", background: "var(--apple-surface-subtle)", borderRadius: "var(--radius-pill)", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}
              >
                <X size={18} strokeWidth={1.6} />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SlideModal({ isOpen, onClose, title, children, maxWidth = "640px" }) {
  useEffect(() => {
    if (!isOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1200,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
            background: "rgba(15, 23, 42, 0.36)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
          }}
        >
          <motion.div
            className="bento-card safe-area-bottom"
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={SPRING_CONFIG}
            onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth, maxHeight: "90vh", overflowY: "auto", padding: "1.25rem", boxShadow: "var(--apple-shadow-lg)" }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.75rem", marginBottom: "1rem" }}>
              <h2 style={{ margin: 0, fontSize: "1.125rem", fontWeight: 700, fontFamily: "var(--font-display)", letterSpacing: "-0.02em" }}>{title}</h2>
              <button
                type="button"
                className="touch-target"
                onClick={onClose}
                aria-label={t("common.close")}
                style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid var(--apple-hairline)", background: "var(--apple-surface-subtle)", borderRadius: "var(--radius-pill)", cursor: "pointer" }}
              >
                <X size={18} strokeWidth={1.6} aria-hidden="true" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ShimmerSkeleton({ height = "48px", count = 3, className = "" }) {
  return (
    <div className={className} style={{ display: "grid", gap: "0.75rem" }}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="pgx-skeleton" style={{ height }} />
      ))}
    </div>
  );
}

export function LiveGenerationStepper({ activeStep = 0 }) {
  const steps = [t("report.stepCatalog"), t("report.stepGenotypes"), t("report.stepFormatting")];
  const progress = Math.min(100, Math.max(12, Math.round(((activeStep + 1) / steps.length) * 100)));

  return (
    <div className="bento-card" role="status" aria-live="polite" style={{ padding: "1.5rem", display: "grid", gap: "1rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.75rem" }}>
        <span style={{ fontWeight: 700, fontSize: "0.95rem", fontFamily: "var(--font-display)" }}>{t("report.generatingTitle")}</span>
        <span className="tabular-nums" style={{ fontSize: "0.8rem", color: "var(--text-tertiary)" }}>{progress}%</span>
      </div>
      <div style={{ height: "6px", background: "rgba(148,163,184,0.22)", borderRadius: "var(--radius-pill)", overflow: "hidden" }}>
        <motion.div
          style={{
            height: "100%",
            width: "100%",
            transformOrigin: "left center",
            background: "linear-gradient(90deg, #0EA5E9, #059669)",
            borderRadius: "var(--radius-pill)",
          }}
          initial={{ scaleX: 0.1 }}
          animate={{ scaleX: progress / 100 }}
          transition={{ duration: 0.35, ease: APPLE_EASE }}
        />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem 1rem", fontSize: "0.8rem", color: "var(--text-secondary)" }}>
        {steps.map((label, idx) => (
          <span key={label} style={{ opacity: idx <= activeStep ? 1 : 0.45, fontWeight: idx === activeStep ? 600 : 400 }}>
            {idx + 1}. {label}
          </span>
        ))}
      </div>
      <ShimmerSkeleton height="44px" count={3} />
    </div>
  );
}

export const ReportGenerationLoader = LiveGenerationStepper;
