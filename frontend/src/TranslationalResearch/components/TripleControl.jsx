import React from "react";
import { DATA_SOURCE_TAGS, CONFIDENCE_LEVELS } from "../data/constants";

export default function TripleControl({
  source = "Measured in-house",
  confidence = "High",
  reference = "",
  onChangeSource,
  onChangeConfidence,
  onChangeReference,
  compact = false
}) {
  return (
    <div className={`tr-triple-ctrl ${compact ? "compact" : ""}`}>
      <div className="tr-triple-field">
        <label className="tr-triple-lbl">Source</label>
        <select
          className="tr-triple-select"
          value={source || "Measured in-house"}
          onChange={(e) => onChangeSource && onChangeSource(e.target.value)}
        >
          {DATA_SOURCE_TAGS.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className="tr-triple-field">
        <label className="tr-triple-lbl">Confidence</label>
        <select
          className={`tr-triple-select conf-${(confidence || "High").toLowerCase()}`}
          value={confidence || "High"}
          onChange={(e) => onChangeConfidence && onChangeConfidence(e.target.value)}
        >
          {CONFIDENCE_LEVELS.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </div>

      <div className="tr-triple-field flex-grow">
        <label className="tr-triple-lbl">Reference / PMID / DOI / NCT</label>
        <input
          type="text"
          className="tr-triple-input"
          placeholder="e.g. PMID:34218902 or NCT0482937"
          value={reference || ""}
          onChange={(e) => onChangeReference && onChangeReference(e.target.value)}
        />
      </div>
    </div>
  );
}

