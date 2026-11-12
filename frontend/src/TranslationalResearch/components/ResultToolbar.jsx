import React from "react";
import { Download, Trash2, Cpu, Clock, CheckCircle } from "lucide-react";

export default function ResultToolbar({
  result,
  onExportJson,
  onDiscard,
  title = "Analysis Result"
}) {
  if (!result || !result.data) return null;

  return (
    <div className="tr-result-toolbar">
      <div className="tr-result-meta-group">
        <span className="tr-result-meta-badge">
          <CheckCircle size={13} color="#059669" />
          <strong>{title}</strong>
        </span>
        <span className="tr-result-meta-item">
          <Cpu size={13} color="#64748b" />
          <span>{result.model || "gemini-1.5-pro"}</span>
        </span>
        <span className="tr-result-meta-item">
          <Clock size={13} color="#64748b" />
          <span>{result.ms || 1840} ms</span>
        </span>
      </div>
      <div className="tr-result-actions">
        {onExportJson && (
          <button
            type="button"
            className="tr-toolbar-btn"
            onClick={onExportJson}
            title="Export raw JSON"
          >
            <Download size={13} />
            <span>Export JSON</span>
          </button>
        )}
        {onDiscard && (
          <button
            type="button"
            className="tr-toolbar-btn danger"
            onClick={onDiscard}
            title="Discard analysis result"
          >
            <Trash2 size={13} />
            <span>Discard</span>
          </button>
        )}
      </div>
    </div>
  );
}
