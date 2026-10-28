import React, { useMemo, useState } from "react";
import "./Prescription.css";
import BASE_URL from "../api";

function Prescription() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const previewUrl = useMemo(() => {
    if (!file) return "";
    return URL.createObjectURL(file);
  }, [file]);

  const handleFile = (event) => {
    const nextFile = event.target.files?.[0];
    setFile(nextFile || null);
    setResult(null);
    setPreview(nextFile ? nextFile.name : "");
  };

  const analyze = async () => {
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);

    setLoading(true);
    try {
      const response = await fetch(`${BASE_URL}/api/prescription/analyze`, {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      setResult(data);
    } catch (error) {
      console.error("Prescription analysis failed:", error);
      setResult({ error: "Unable to analyze prescription." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="prescription-page">
      <h2>Upload Prescription</h2>

      <label className="upload-btn">
        Choose image
        <input type="file" accept="image/*" onChange={handleFile} hidden />
      </label>

      {preview && <p>{preview}</p>}

      {previewUrl && (
        <div className="preview">
          <img src={previewUrl} alt="Prescription preview" />
        </div>
      )}

      <button className="scan-btn" onClick={analyze} disabled={!file || loading}>
        {loading ? "Analyzing..." : "Analyze Prescription"}
      </button>

      {result && !result.error && (
        <div className="extracted-text">
          <h3>Patient</h3>
          <pre>{JSON.stringify(result.Patient, null, 2)}</pre>
          <h3>Prescription</h3>
          <pre>{JSON.stringify(result.Prescription, null, 2)}</pre>
          <h3>Doctor</h3>
          <pre>{JSON.stringify(result.Doctor, null, 2)}</pre>
          <h3>Diagnosis</h3>
          <pre>{result.Diagnosis || ""}</pre>
        </div>
      )}

      {result?.error && <p>{result.error}</p>}
    </div>
  );
}

export default Prescription;
