import React, { useState, useEffect } from "react";
import { Terminal, Check, Loader2 } from "lucide-react";

export default function RunLogProgress({ steps = [], isRunning = false }) {
  const [elapsed, setElapsed] = useState(0);
  const [activeStepIdx, setActiveStepIdx] = useState(0);

  useEffect(() => {
    if (!isRunning) {
      return undefined;
    }

    const resetTimer = setTimeout(() => {
      setElapsed(0);
      setActiveStepIdx(0);
    }, 0);

    const t0 = performance.now();
    const interval = setInterval(() => {
      setElapsed(((performance.now() - t0) / 1000).toFixed(1));
    }, 100);

    const stepInterval = setInterval(() => {
      setActiveStepIdx((prev) => (prev < steps.length - 1 ? prev + 1 : prev));
    }, 240);

    return () => {
      clearTimeout(resetTimer);
      clearInterval(interval);
      clearInterval(stepInterval);
    };
  }, [isRunning, steps]);

  if (!isRunning) return null;

  return (
    <div className="tr-runlog-box" aria-live="polite">
      <div className="tr-runlog-header">
        <div className="tr-runlog-header-left">
          <Terminal size={14} color="#34d399" />
          <span>TECTUM INTELLIGENCE TERMINAL</span>
        </div>
        <div className="tr-runlog-header-right">
          <span className="tr-runlog-badge">{elapsed}s elapsed</span>
        </div>
      </div>
      <div className="tr-runlog-body">
        <div className="tr-runlog-line tr-cmd">
          <span className="tr-runlog-prompt">$</span> tectum clinical analysis pipeline active
        </div>
        {steps.map((st, i) => {
          if (i < activeStepIdx) {
            return (
              <div key={i} className="tr-runlog-line tr-ok">
                <Check size={13} className="tr-runlog-icon-check" />
                <span>{st}</span>
              </div>
            );
          }
          if (i === activeStepIdx) {
            return (
              <div key={i} className="tr-runlog-line tr-active">
                <Loader2 size={13} className="tr-runlog-spinner" />
                <span>{st}</span>
                <span className="tr-runlog-step-sec">[{elapsed}s]</span>
                <span className="tr-runlog-cursor"></span>
              </div>
            );
          }
          return (
            <div key={i} className="tr-runlog-line tr-dim">
              <span className="tr-runlog-dot">·</span>
              <span>{st}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

