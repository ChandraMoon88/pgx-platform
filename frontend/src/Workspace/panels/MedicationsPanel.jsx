import React, { useRef, useState } from "react";
import { apiFetch } from "../../api";
import { useAuth } from "../../context/AuthContext";
import { useMedications } from "../../context/MedicationContext";
import { useToast } from "../../context/ToastContext";
import SemanticMedicationResolver from "../../components/SemanticMedicationResolver";
import { Button, Card, ErrorNote, Spinner } from "../../components/ui/Primitives";
import "./MedicationsPanel.css";

const MAX_FILE_MB = 10;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic"];

export default function MedicationsPanel({ goToTab }) {
  const { token } = useAuth();
  const { current, currentStatus, setCurrentMedicationStatus, bulkAddCurrent, add, maxItems } = useMedications();
  const [unscreenedSemantic, setUnscreenedSemantic] = useState([]);
  const toast = useToast();

  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState("");
  const [extracted, setExtracted] = useState(null); 
  const inputRef = useRef(null);

  const extractedNames = extracted?.medicine_names || [];

  const handleFile = (selected) => {
    setScanError("");
    setExtracted(null);
    if (!selected) {
      setFile(null);
      setPreviewUrl("");
      return;
    }
    if (!ACCEPTED_TYPES.includes(selected.type)) {
      setScanError("Use a JPEG, PNG, WEBP, or HEIC image of the prescription.");
      return;
    }
    if (selected.size > MAX_FILE_MB * 1024 * 1024) {
      setScanError(`That image is over ${MAX_FILE_MB}MB. Use a smaller photo or a tighter crop.`);
      return;
    }
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
  };

  const runScan = async () => {
    if (!file) return;
    setScanning(true);
    setScanError("");

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await apiFetch("/api/prescription/analyze", { method: "POST", body: formData }, token);
      const data = await res.json();

      if (!res.ok) {
        const message = Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg).join(" ")
          : data?.detail || "Couldn't read that prescription. Try a clearer, well-lit photo.";
        setScanError(message);
        return;
      }
      if (data?.error) {
        setScanError(data.error);
        return;
      }

      setExtracted(data);
      const names = (data.Prescription || []).map((item) => item.MedicineName).filter(Boolean);
      if (names.length === 0) {
        setScanError("No medicines were recognized on that image. You can still add them manually below.");
      }
    } catch (err) {
      console.error(err);
      setScanError("Unable to reach the server. Check your connection and try again.");
    } finally {
      setScanning(false);
    }
  };

  const [confirmedExtracted, setConfirmedExtracted] = useState([]);

  const confirmExtractedMedicine = (name) => {
    const result = add("current", name);
    if (!result.ok) {
      const messages = {
        duplicate: `"${name}" is already on this list.`,
        duplicate_other_list: `"${name}" is already on your other list.`,
        limit: `You've reached the ${maxItems}-item limit for this list.`,
        too_long: "That name is too long.",
      };
      toast.error(messages[result.reason] || "Couldn't add that medicine.");
      return;
    }
    setConfirmedExtracted((currentItems) => [...currentItems, name]);
    toast.success(`Confirmed "${name}" and added it to your chart.`);
  };

  return (
    <div className="meds-panel">
      <Card className="medication-status-card">
        <h3>Current medication status</h3>
        <p className="muted">
          Record whether the medication history was reviewed. An empty list does not mean the patient takes no medicines.
        </p>
        <div role="group" aria-label="Current medication status">
          <label>
            <input
              type="radio"
              name="current-medication-status"
              checked={currentStatus === "no_current"}
              onChange={() => setCurrentMedicationStatus("no_current")}
            />
            No current medications
          </label>
          <label>
            <input
              type="radio"
              name="current-medication-status"
              checked={currentStatus === "not_recorded"}
              onChange={() => setCurrentMedicationStatus("not_recorded")}
            />
            Not recorded / needs review
          </label>
          {currentStatus === "recorded" && (
            <p className="muted" role="status">{current.length} current medication{current.length === 1 ? "" : "s"} recorded.</p>
          )}
        </div>
      </Card>
      <Card className="scan-card">
        <div className="scan-card-head">
          <div>
            <h3>Scan a prescription</h3>
            <p className="muted">
              Photograph a prescription and we'll read the medicine names straight onto your chart —
              faster than typing each one in.
            </p>
          </div>
        </div>

        <div
          className="scan-dropzone"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFile(e.dataTransfer.files?.[0]);
          }}
        >
          {previewUrl ? (
            <img src={previewUrl} alt="Prescription preview" className="scan-preview" />
          ) : (
            <div className="scan-placeholder">
              <span className="scan-placeholder-icon" aria-hidden="true">⎙</span>
              <p>Drop a photo here, or click to choose one</p>
              <p className="muted">JPEG, PNG, WEBP, or HEIC · up to {MAX_FILE_MB}MB</p>
            </div>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_TYPES.join(",")}
            hidden
            onChange={(e) => handleFile(e.target.files?.[0])}
          />
        </div>

        <div className="scan-actions">
          <Button variant="primary" onClick={runScan} disabled={!file} loading={scanning}>
            {scanning ? "Reading prescription…" : "Scan & extract medicines"}
          </Button>
          {file && (
            <Button variant="ghost" onClick={() => handleFile(null)} disabled={scanning}>
              Clear photo
            </Button>
          )}
        </div>

        <ErrorNote>{scanError}</ErrorNote>

        {extracted && extractedNames.length > 0 && (
          <div className="scan-results">
            <div className="scan-results-head">
              <p className="scan-results-title">
                Found {extractedNames.length} medicine{extractedNames.length === 1 ? "" : "s"}
              </p>
            </div>
            <ul className="scan-med-list">
              {extracted.Prescription.map((item, i) => (
                <li key={`${item.MedicineName}-${i}`}>
                  <div>
                    <span className="mono">{item.MedicineName}</span>
                    {(item.Dosage || item.Frequency) && (
                      <span className="muted"> — {[item.Dosage, item.Frequency].filter(Boolean).join(", ")}</span>
                    )}
                  </div>
                  <Button
                    variant={confirmedExtracted.includes(item.MedicineName) ? "ghost" : "signal"}
                    size="sm"
                    onClick={() => confirmExtractedMedicine(item.MedicineName)}
                    disabled={confirmedExtracted.includes(item.MedicineName)}
                  >
                    {confirmedExtracted.includes(item.MedicineName) ? "Confirmed" : "Confirm & add"}
                  </Button>
                </li>
              ))}
            </ul>
            {(extracted.Doctor?.Name || extracted.Patient?.Name) && (
              <p className="scan-meta muted">
                {extracted.Patient?.Name && <>Patient: {extracted.Patient.Name} </>}
                {extracted.Doctor?.Name && <>· Prescribed by: {extracted.Doctor.Name}</>}
              </p>
            )}
          </div>
        )}
      </Card>

      <SemanticMedicationResolver
        token={token}
        kind="medication_list"
        source="typed"
        actionLabel="Run analysis"
        onConfirmed={({ confirmedItems, unscreenedItems }) => {
          const namesToAdd = [];
          for (const item of confirmedItems) {
            if (item.is_combination && Array.isArray(item.components) && item.components.length > 0) {
              for (const comp of item.components) {
                namesToAdd.push(comp.name);
              }
            } else {
              namesToAdd.push(item.name);
            }
          }
          if (namesToAdd.length > 0) {
            bulkAddCurrent(namesToAdd, "semantic");
            toast.success(`Added ${namesToAdd.length} confirmed canonical medication(s) to chart.`);
          }
          setUnscreenedSemantic(unscreenedItems || []);
          if (typeof goToTab === "function") {
            goToTab("interactions");
          }
        }}
      />

      {unscreenedSemantic.length > 0 && (
        <div
          data-testid="unscreened-not-screened-banner"
          role="note"
          style={{
            padding: "10px 14px",
            borderRadius: "8px",
            border: "1px solid #f59e0b",
            backgroundColor: "#fffbeb",
            color: "#92400e",
            fontSize: "0.85rem",
            fontWeight: 600,
          }}
        >
          Unresolved items (not screened): {unscreenedSemantic.map((u) => u.raw_text).join(", ")}
        </div>
      )}
    </div>
  );
}
