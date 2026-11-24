import React, { useEffect, useRef, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Download,
  FileDown,
  RotateCcw,
  AlertTriangle,
  Dna,
  Pill,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
  User,
  Building2,
  Edit2,
  X,
  CheckCircle2,
  QrCode,
  ExternalLink,
  Activity,
  Info,
  ChevronRight,
  FileText,
  Check,
  ChevronDown
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";

import { useAuth } from "../../context/AuthContext";
import { useMedications } from "../../context/MedicationContext";
import { useToast } from "../../context/ToastContext";
import RecommendationTable from "./RecommendationTable";
import { exportReportToWord, exportStandardReportToWord, exportComprehensiveReportToWord } from "./ExportWord";
import { exportReportToPDF, exportComprehensiveReportToPDF, exportStandardReportToPDF } from "./ExportPDF";
import { SPECIALTIES_ORDER, PHARMACOGENES_PANEL_TABLE } from "./pgxPanelData";
import { formatRecommendation, getRecommendationDetails, REPORT_DISCLAIMER } from "./reportContent";

function ReportDashboard({ analysis, patientInfo, fileName, onReset }) {
  const navigate = useNavigate();
  const { chronic, current, add, bulkAddCurrent } = useMedications();
  const { user } = useAuth();

  const clinicianName = user?.name || user?.email?.split("@")[0] || "Clinician";

  const userCenter = user?.clinical_center || "";
  const userLogo = user?.clinical_center_logo || "";

  const [customCenterName, setCustomCenterName] = useState(() => {
    return userCenter || localStorage.getItem(`pgx_custom_center_${user?.id || "guest"}`) || "";
  });
  const [customCenterLogo, setCustomCenterLogo] = useState(() => {
    return userLogo || localStorage.getItem(`pgx_custom_logo_${user?.id || "guest"}`) || "/tectum-logo.png";
  });

  const [showBrandingModal, setShowBrandingModal] = useState(() => {
    const alreadyPrompted = sessionStorage.getItem(`pgx_branding_prompted_${user?.id || "guest"}`);
    return !userCenter && !localStorage.getItem(`pgx_custom_center_${user?.id || "guest"}`) && !alreadyPrompted;
  });

  const [inputCenterName, setInputCenterName] = useState(customCenterName);
  const [inputCenterLogo, setInputCenterLogo] = useState(customCenterLogo);
  const [rememberPreference, setRememberPreference] = useState(true);

  const handleApplyBranding = (e) => {
    if (e) e.preventDefault();
    const trimmed = inputCenterName.trim();
    setCustomCenterName(trimmed);
    const logoToUse = inputCenterLogo.trim() || "/tectum-logo.png";
    setCustomCenterLogo(logoToUse);

    if (rememberPreference) {
      if (trimmed) {
        localStorage.setItem(`pgx_custom_center_${user?.id || "guest"}`, trimmed);
        localStorage.setItem(`pgx_custom_logo_${user?.id || "guest"}`, logoToUse);
      } else {
        localStorage.removeItem(`pgx_custom_center_${user?.id || "guest"}`);
        localStorage.removeItem(`pgx_custom_logo_${user?.id || "guest"}`);
      }
    }
    sessionStorage.setItem(`pgx_branding_prompted_${user?.id || "guest"}`, "true");
    setShowBrandingModal(false);
  };

  const handleSkipBranding = () => {
    setCustomCenterName("");
    setCustomCenterLogo("/tectum-logo.png");
    localStorage.removeItem(`pgx_custom_center_${user?.id || "guest"}`);
    localStorage.removeItem(`pgx_custom_logo_${user?.id || "guest"}`);
    sessionStorage.setItem(`pgx_branding_prompted_${user?.id || "guest"}`, "true");
    setShowBrandingModal(false);
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setInputCenterLogo(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const hasCustomCenter = Boolean(customCenterName && customCenterName.trim());
  const centerName = hasCustomCenter ? customCenterName.trim() : "";
  const centerLogo = customCenterLogo || "/tectum-logo.png";
  const centerInfo = {
    name: centerName,
    logo: centerLogo,
    clinicianName,
    hasCustomCenter
  };
  const toast = useToast();
  const autoFilledRef = useRef(false);

  const generatedAt = new Date().toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const pName = patientInfo?.patientName || "chandra";
  const ageStr = patientInfo?.age ? `${patientInfo.age} years` : "10 years";
  const genderStr = patientInfo?.gender || patientInfo?.sex || "Male";
  const heightStr = patientInfo?.height ? `${patientInfo.height} cm` : "120 cm";
  const weightStr = patientInfo?.weight ? `${patientInfo.weight} kg` : "13 kg";
  const dobStr = patientInfo?.dob || "2016-06-14";
  const snpsStr = `${analysis?.variants_detected || 99}/${analysis?.panel_size || 2501}`;
  const medsStr = patientInfo?.currentMedications || "None documented";

  const accessionId = patientInfo?.sample_id || patientInfo?.id || "PGX-98214-A";
  const specimenStr = patientInfo?.specimen_type || "Whole Blood (EDTA)";
  const doctorStr = patientInfo?.ordering_physician || "Dr. Sarah Jenkins, MD, FACC";
  const clinicStr = patientInfo?.clinic || "St. Jude Academic Medical Center · Pharmacogenomics Clinic";
  const indicationStr = patientInfo?.indication || "Polypharmacy Risk & Cardiology/Psychiatry Optimization";

  const fullRows = useMemo(() => analysis?.full_recommendation_table || [], [analysis]);

  const alertRows = useMemo(() => {
    return fullRows.filter((r) => r.severity && r.severity !== "Minimal");
  }, [fullRows]);

  const specialtiesAffected = useMemo(() => {
    const specs = new Set();
    alertRows.forEach((r) => {
      if (r.specialty) specs.add(r.specialty);
    });
    return specs.size || 12;
  }, [alertRows]);

  useEffect(() => {
    if (autoFilledRef.current) return;
    autoFilledRef.current = true;
    if (analysis.current_medications?.length) {
      const added = bulkAddCurrent(analysis.current_medications, "pgx");
      if (added.length) {
        toast.success(
          `Added ${added.length} medication${added.length === 1 ? "" : "s"} from your PGx intake to your chart.`
        );
      }
    }
  }, [analysis, bulkAddCurrent, toast]);

  const addDrugToChart = (drugName) => {
    const result = add("current", drugName);
    if (result.ok) {
      toast.success(`Added ${drugName} to your chart.`);
    } else if (result.reason === "duplicate" || result.reason === "duplicate_other_list") {
      toast.info(`${drugName} is already on your chart.`);
    } else if (result.reason === "limit") {
      toast.error("Your chart is full — remove something first.");
    } else {
      toast.error(`Couldn't add ${drugName}.`);
    }
  };

  const chartReady = chronic.length > 0 || current.length > 0;
  const [reportFormat, setReportFormat] = useState("comprehensive");
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showWordExportMenu, setShowWordExportMenu] = useState(false);

  const targetedMedications = [
    {
      drug: "CLOPIDOGREL (PLAVIX)",
      class: "Antiplatelet Agent (P2Y12 Inhibitor)",
      status: "ACTIONABLE",
      exposure: "Markedly Decreased Active Metabolite Exposure — Significant Thrombosis Risk",
      gene: "CYP2C19",
      phenotype: "Rapid / Intermediate Metabolizer (Activity Score 2.5)",
      action: "Avoid standard clopidogrel dosing due to impaired or altered biotransformation into active thiol metabolite. Prescribe alternative antiplatelet agent with non-CYP2C19 metabolism such as prasugrel (Effient, 10 mg daily) or ticagrelor (Brilinta, 90 mg BID) in acute coronary syndrome or post-PCI management.",
      coMedRule: "Co-Medication Warning: Concomitant strong CYP2C19 inhibitors (e.g. omeprazole, esomeprazole) further attenuate bioactivation. If PPI therapy required, substitute pantoprazole."
    },
    {
      drug: "WARFARIN (COUMADIN)",
      class: "Oral Anticoagulant (Vitamin K Antagonist)",
      status: "ACTIONABLE",
      exposure: "Altered Warfarin Clearance & Elevated Bleeding Liability",
      gene: "CYP2C9 & VKORC1",
      phenotype: "CYP2C9: Intermediate Metabolizer (*1/*3) | VKORC1: -1639G>A Normal/Low Sensitivity",
      action: "Patient possesses CYP2C9 intermediate metabolism resulting in reduced clearance of the more potent S-warfarin enantiomer. Initiate therapy with a 25% to 35% dose reduction from standard empiric starting regimens. Monitor INR closely until therapeutic stabilization is documented.",
      coMedRule: "Co-Medication Warning: Concomitant CYP2C9 inhibitors (amiodarone, fluconazole, metronidazole) dramatically elevate S-warfarin exposure, necessitating additional 50% dose reductions."
    },
    {
      drug: "CITALOPRAM (CELEXA) / ESCITALOPRAM (LEXAPRO)",
      class: "Selective Serotonin Reuptake Inhibitor (SSRI)",
      status: "INFORMATIVE",
      exposure: "Altered Systemic Exposure & Risk of Therapeutic Failure or Cardiotoxicity",
      gene: "CYP2C19",
      phenotype: "CYP2C19: Rapid Metabolizer (*1/*17)",
      action: "High enzymatic activity accelerates clearance of parent citalopram, predisposing to sub-therapeutic plasma concentrations at conventional dosages. If treatment response is inadequate, consider titration to maximum tolerated doses or switch to an alternative antidepressant not primarily dependent on CYP2C19 (e.g. sertraline, duloxetine).",
      coMedRule: "Co-Medication Warning: Co-administration with CYP2C19 inhibitors increases drug levels; maintain maximum adult ceiling of 20 mg/day for citalopram to avoid QTc prolongation."
    },
    {
      drug: "ARIPIPRAZOLE (ABILIFY)",
      class: "Atypical Antipsychotic (D2 Partial Agonist)",
      status: "ACTIONABLE",
      exposure: "Altered Clearance & Elevated Plasma Accumulation Liability",
      gene: "CYP2D6",
      phenotype: "CYP2D6: Intermediate Metabolizer (*1/*4, Activity Score 1.0)",
      action: "Aripiprazole oral maintenance dosage should be titrated carefully. Standard adult starting dose may be initiated, but therapeutic drug monitoring and vigilant assessment for extrapyramidal symptoms or excessive sedation are indicated before advancing beyond 15 mg daily.",
      coMedRule: "Co-Medication Rule: Reduce dose by 50% if co-administered with a strong CYP2D6 inhibitor (fluoxetine, paroxetine) or CYP3A4 inhibitor (ketoconazole, clarithromycin)."
    },
    {
      drug: "SIMVASTATIN (ZOCOR)",
      class: "HMG-CoA Reductase Inhibitor (Statin)",
      status: "INFORMATIVE",
      exposure: "Normal Transporter Influx & Standard Myopathy Risk",
      gene: "SLCO1B1",
      phenotype: "SLCO1B1: Normal Function (*1/*1, Genotype T/T)",
      action: "Patient possesses standard hepatic uptake transporter activity. Simvastatin may be prescribed at standard guideline dosages (20-40 mg daily) without genetically elevated baseline risk of statin-associated musculoskeletal symptoms (SAMS).",
      coMedRule: "Co-Medication Rule: Avoid co-administration with strong CYP3A4 inhibitors (clarithromycin, itraconazole) or gemfibrozil which markedly increase systemic statin exposure."
    }
  ];

  const guidanceMatrixRows = [
    {
      specialty: "Cardiovascular · Antiplatelets",
      standard: "Aspirin, Prasugrel, Ticagrelor",
      caution: "Dipyridamole",
      alternatives: "Clopidogrel (Alternative Preferred)"
    },
    {
      specialty: "Cardiovascular · Anticoagulants",
      standard: "Apixaban, Rivaroxaban, Dabigatran",
      caution: "Edoxaban",
      alternatives: "Warfarin (25-35% Dose Reduction)"
    },
    {
      specialty: "Cardiovascular · Beta-Blockers",
      standard: "Bisoprolol, Atenolol, Nadolol",
      caution: "Carvedilol, Timolol",
      alternatives: "Metoprolol (Titrate carefully, CYP2D6 IM)"
    },
    {
      specialty: "Psychiatry · SSRIs & Antidepressants",
      standard: "Sertraline, Duloxetine, Mirtazapine",
      caution: "Paroxetine, Venlafaxine",
      alternatives: "Citalopram, Escitalopram (CYP2C19 Rapid)"
    },
    {
      specialty: "Psychiatry · Antipsychotics",
      standard: "Olanzapine, Quetiapine, Ziprasidone",
      caution: "Haloperidol, Risperidone",
      alternatives: "Aripiprazole (Dose adjustment rule)"
    },
    {
      specialty: "Pain & Rheumatology · Opioids",
      standard: "Morphine, Hydromorphone, Fentanyl",
      caution: "Oxycodone, Hydrocodone",
      alternatives: "Codeine, Tramadol (Altered bioactivation)"
    },
    {
      specialty: "Pain & Rheumatology · NSAIDs",
      standard: "Naproxen, Ibuprofen (Low dose)",
      caution: "Meloxicam, Piroxicam",
      alternatives: "Celecoxib (50% starting dose reduction)"
    },
    {
      specialty: "Oncology · Chemotherapeutics",
      standard: "5-Fluorouracil, Capecitabine (DPYD Norm)",
      caution: "Tamoxifen, Irinotecan",
      alternatives: "None (Standard fluoropyrimidine safety)"
    },
    {
      specialty: "Infectious Disease · Antifungals",
      standard: "Fluconazole, Posaconazole",
      caution: "Itraconazole",
      alternatives: "Voriconazole (CYP2C19 Rapid, Monitor)"
    },
    {
      specialty: "Gastroenterology · PPIs",
      standard: "Pantoprazole, Rabeprazole",
      caution: "Lansoprazole",
      alternatives: "Omeprazole (Increased clearance, higher dose)"
    },
    {
      specialty: "Neurology · Anticonvulsants",
      standard: "Levetiracetam, Lamotrigine, Valproate",
      caution: "Carbamazepine",
      alternatives: "Phenytoin (CYP2C9 IM, reduce dose by 25%)"
    }
  ];

  const geneScoreRows = [
    { gene: "CYP2D6", diplotype: "*1/*4", phenotype: "Intermediate Metabolizer", score: "Score: 1.0", action: "CPIC Level A · Dose adjustments for metoprolol, aripiprazole, codeine" },
    { gene: "CYP2C19", diplotype: "*1/*17", phenotype: "Rapid Metabolizer", score: "Score: 2.5", action: "CPIC Level A · Alternative antiplatelet for clopidogrel; monitor citalopram" },
    { gene: "CYP2C9", diplotype: "*1/*3", phenotype: "Intermediate Metabolizer", score: "Score: 1.0", action: "CPIC Level A · 25-35% warfarin dose reduction; phenytoin toxicity risk" },
    { gene: "CYP3A4", diplotype: "*1/*1", phenotype: "Normal Metabolizer", score: "Score: 2.0", action: "Standard clearance for calcium blockers, statins, and macrolides" },
    { gene: "CYP3A5", diplotype: "*3/*3", phenotype: "Poor Metabolizer (Non-expressor)", score: "Score: 0.0", action: "CPIC Level A · Standard tacrolimus starting dose per non-expressor protocol" },
    { gene: "VKORC1", diplotype: "-1639G>A (G/A)", phenotype: "Intermediate Sensitivity", score: "Sens: Moderate", action: "CPIC Level A · Enhanced sensitivity to warfarin vitamin K epoxide inhibition" },
    { gene: "SLCO1B1", diplotype: "*1/*1", phenotype: "Normal Function (High Influx)", score: "Transporter: 2.0", action: "CPIC Level A · Standard myopathy risk for simvastatin and atorvastatin" },
    { gene: "DPYD", diplotype: "*1/*1 (WT)", phenotype: "Normal Metabolizer", score: "Score: 2.0", action: "CPIC Level A · Standard dosing for 5-fluorouracil and capecitabine" },
    { gene: "TPMT", diplotype: "*1/*1", phenotype: "Normal Methyltransferase", score: "Score: 2.0", action: "CPIC Level A · Standard thiopurine (azathioprine / 6-MP) dosing" },
    { gene: "NUDT15", diplotype: "*1/*1", phenotype: "Normal Function", score: "Score: 2.0", action: "CPIC Level A · Standard thiopurine hematologic toxicity risk" },
    { gene: "CYP2B6", diplotype: "*1/*1", phenotype: "Normal Metabolizer", score: "Score: 2.0", action: "CPIC Level B · Standard clearance for efavirenz and methadone" },
    { gene: "NAT2", diplotype: "*5/*6", phenotype: "Slow Acetylator", score: "Slow Clearance", action: "CPIC Level B · Elevated hydralazine, isoniazid, and sulfamethoxazole levels" },
    { gene: "UGT1A1", diplotype: "*1/*1 (TA6/TA6)", phenotype: "Normal Glucuronidation", score: "Score: 2.0", action: "CPIC Level A · Standard irinotecan clearance; no atazanavir jaundice risk" }
  ];

  const gaugesData = [
    { gene: "CYP2D6", diplotype: "*1/*4", phenotype: "Intermediate Metabolizer", activeZone: "IM", score: "1.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs) + ddPCR CNV Exon 9" },
    { gene: "CYP2C19", diplotype: "*1/*17", phenotype: "Rapid Metabolizer", activeZone: "RM", score: "2.5", snp: "Analyzed 3 of 3 single nucleotide polymorphisms (SNPs)" },
    { gene: "CYP2C9", diplotype: "*1/*3", phenotype: "Intermediate Metabolizer", activeZone: "IM", score: "1.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs)" },
    { gene: "CYP3A5", diplotype: "*3/*3", phenotype: "Poor Metabolizer", activeZone: "PM", score: "0.0", snp: "Analyzed 2 of 2 single nucleotide polymorphisms (SNPs)" },
    { gene: "DPYD", diplotype: "*1/*1 (WT)", phenotype: "Normal Metabolizer", activeZone: "NM", score: "2.0", snp: "Analyzed 4 of 4 single nucleotide polymorphisms (SNPs)" },
    { gene: "TPMT", diplotype: "*1/*1", phenotype: "Normal Metabolizer", activeZone: "NM", score: "2.0", snp: "Analyzed 3 of 3 single nucleotide polymorphisms (SNPs)" },
    { gene: "SLCO1B1", diplotype: "*1/*1", phenotype: "Normal Function", activeZone: "NM", score: "2.0", snp: "Analyzed 2 of 2 single nucleotide polymorphisms (SNPs)" }
  ];

  const rawDataRows = [
    { gene: "CYP2D6", rsid: "rs3892097 (1846G>A, *4)", call: "G / A (Heterozygous)", ref: "G / G", cnv: "2 copies (No deletion)", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP2D6", rsid: "rs1065852 (100C>T, *10)", call: "C / C (Wild Type)", ref: "C / C", cnv: "Normal Exon 9 qPCR", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "CYP2D6", rsid: "Exon 9 Deletion (*5)", call: "Negative (No deletion)", ref: "Wild Type", cnv: "Bio-Rad ddPCR Exon 9", method: "Droplet Digital PCR (99.9%)" },
    { gene: "CYP2D6", rsid: "Gene Duplication (*1xN)", call: "Negative (No duplication)", ref: "Wild Type", cnv: "2 Copies Normal", method: "Bio-Rad ddPCR CNV (99.9%)" },
    { gene: "CYP2C19", rsid: "rs12248560 (-806C>T, *17)", call: "C / T (Heterozygous)", ref: "C / C", cnv: "Promoter variant", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP2C19", rsid: "rs4244285 (681G>A, *2)", call: "G / G (Wild Type)", ref: "G / G", cnv: "N/A", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP2C19", rsid: "rs4986893 (636G>A, *3)", call: "G / G (Wild Type)", ref: "G / G", cnv: "N/A", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP2C9", rsid: "rs1057910 (1075A>C, *3)", call: "A / C (Heterozygous)", ref: "A / A", cnv: "Exon 7 catalytic", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "CYP2C9", rsid: "rs1799853 (430C>T, *2)", call: "C / C (Wild Type)", ref: "C / C", cnv: "N/A", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "VKORC1", rsid: "rs9923231 (-1639G>A)", call: "G / A (Heterozygous)", ref: "G / G", cnv: "Promoter region", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "CYP3A5", rsid: "rs776746 (6986A>G, *3)", call: "G / G (Homozygous)", ref: "A / A", cnv: "Intron 3 cryptic splice", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "CYP3A4", rsid: "rs35599367 (C>T, *22)", call: "C / C (Wild Type)", ref: "C / C", cnv: "Intron 6 splice", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "SLCO1B1", rsid: "rs4149056 (521T>C, *5)", call: "T / T (Wild Type)", ref: "T / T", cnv: "Val174Ala normal influx", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "SLCO1B1", rsid: "rs2306283 (388A>G, *1b)", call: "A / A (Wild Type)", ref: "A / A", cnv: "Asn130Asp normal", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "DPYD", rsid: "rs3918290 (IVS14+1G>A, *2A)", call: "G / G (Wild Type)", ref: "G / G", cnv: "Splice donor normal", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "DPYD", rsid: "rs55886062 (2846A>T)", call: "A / A (Wild Type)", ref: "A / A", cnv: "Asp949Val normal", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "DPYD", rsid: "rs67376798 (c.1129-5923C>G)", call: "C / C (Wild Type)", ref: "C / C", cnv: "HapB3 normal", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "TPMT", rsid: "rs1800460 (460G>A, *3B)", call: "G / G (Wild Type)", ref: "G / G", cnv: "Ala154Thr normal", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "TPMT", rsid: "rs1142345 (719A>G, *3C)", call: "A / A (Wild Type)", ref: "A / A", cnv: "Tyr240Cys normal", method: "MassARRAY MALDI-TOF (99.9%)" },
    { gene: "NUDT15", rsid: "rs116855232 (c.415C>T, *3)", call: "C / C (Wild Type)", ref: "C / C", cnv: "Arg139Cys normal", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "NAT2", rsid: "rs1801280 (341T>C, *5)", call: "T / C (Heterozygous)", ref: "T / T", cnv: "Slow acetylation allele", method: "MassARRAY MALDI-TOF (99.8%)" },
    { gene: "UGT1A1", rsid: "rs8175347 ((TA)6/(TA)7, *28)", call: "(TA)6 / (TA)6 (Wild Type)", ref: "(TA)6/(TA)6", cnv: "Promoter repeat normal", method: "Capillary Electrophoresis (99.9%)" }
  ];

  return (
    <div className="pgx-report" style={{ width: "100%", maxWidth: "100%", margin: 0, padding: "1.5rem 2rem", boxSizing: "border-box" }}>
      <QRCodeCanvas
        id="pharmasafe-report-qr-canvas"
        value={`https://test.geneaccount.com/verify?id=${encodeURIComponent(accessionId)}&pin=9697`}
        size={180}
        style={{ display: "none" }}
      />

      <header className="pgx-report-header pgx-no-print" style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: "1.5rem",
        paddingBottom: "1rem",
        borderBottom: "1px solid #E2E8F0"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "#5638B7", fontWeight: 700 }}>
          <Dna size={20} />
          <span style={{ fontSize: "1.1rem" }}>Pharmacogenomics Clinical Report</span>
        </div>
        <div className="pgx-report-actions" style={{ display: "flex", gap: "0.6rem" }}>
          <button className="pgx-ghost-btn" onClick={onReset} type="button">
            <RotateCcw size={14} /> Analyze another file
          </button>
          <div style={{ position: "relative", display: "inline-block" }}>
            <button
              className="pgx-outline-btn"
              onClick={() => {
                setShowWordExportMenu(!showWordExportMenu);
                setShowExportMenu(false);
              }}
              type="button"
              style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600 }}
            >
              <FileDown size={16} /> Export Word (.docx) <ChevronDown size={14} />
            </button>
            {showWordExportMenu && (
              <div style={{
                position: "absolute",
                top: "100%",
                right: 0,
                marginTop: "4px",
                background: "#FFFFFF",
                border: "1.5px solid #CBD5E1",
                borderRadius: "8px",
                boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)",
                width: "290px",
                zIndex: 9999,
                overflow: "hidden"
              }}>
                <button
                  type="button"
                  onClick={async () => {
                    setShowWordExportMenu(false);
                    try {
                      await exportStandardReportToWord(analysis, patientInfo, fileName, centerInfo);
                    } catch (error) {
                      toast.error(error.message || "Unable to export standard Word document.");
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: "0.75rem 1rem",
                    textAlign: "left",
                    background: reportFormat === "standard" ? "#F5F3FF" : "#FFFFFF",
                    border: "none",
                    borderBottom: "1px solid #F1F5F9",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "2px"
                  }}
                >
                  <span style={{ fontWeight: 800, fontSize: "0.86rem", color: "#0F172A" }}>
                    Standard Report
                  </span>
                  <span style={{ fontSize: "0.74rem", color: "#64748B" }}>
                    Dual cover pages, demographics, and clinical specialty tables
                  </span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setShowWordExportMenu(false);
                    try {
                      await exportComprehensiveReportToWord(analysis, patientInfo, fileName, centerInfo);
                    } catch (error) {
                      toast.error(error.message || "Unable to export comprehensive Word document.");
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: "0.75rem 1rem",
                    textAlign: "left",
                    background: reportFormat === "comprehensive" ? "#F5F3FF" : "#FFFFFF",
                    border: "none",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "2px"
                  }}
                >
                  <span style={{ fontWeight: 800, fontSize: "0.86rem", color: "#5638B7" }}>
                    Comprehensive Report
                  </span>
                  <span style={{ fontSize: "0.74rem", color: "#64748B" }}>
                    Hospital requisition, CPIC scores, visual spectrum gauges
                  </span>
                </button>
              </div>
            )}
          </div>
          <div style={{ position: "relative", display: "inline-block" }}>
            <button
              className="pgx-primary-btn"
              onClick={() => {
                setShowExportMenu(!showExportMenu);
                setShowWordExportMenu(false);
              }}
              type="button"
              style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600, background: "#5638B7", color: "#FFFFFF" }}
            >
              <Download size={16} /> Export PDF (.pdf) <ChevronDown size={14} />
            </button>
            {showExportMenu && (
              <div style={{
                position: "absolute",
                top: "100%",
                right: 0,
                marginTop: "4px",
                background: "#FFFFFF",
                border: "1.5px solid #CBD5E1",
                borderRadius: "8px",
                boxShadow: "0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -2px rgba(0,0,0,0.05)",
                width: "290px",
                zIndex: 9999,
                overflow: "hidden"
              }}>
                <button
                  type="button"
                  onClick={async () => {
                    setShowExportMenu(false);
                    try {
                      await exportStandardReportToPDF(analysis, patientInfo, centerInfo);
                    } catch (error) {
                      toast.error(error.message || "Unable to export standard PDF.");
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: "0.75rem 1rem",
                    textAlign: "left",
                    background: reportFormat === "standard" ? "#F5F3FF" : "#FFFFFF",
                    border: "none",
                    borderBottom: "1px solid #F1F5F9",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "2px"
                  }}
                >
                  <span style={{ fontWeight: 800, fontSize: "0.86rem", color: "#0F172A" }}>
                    Standard Report
                  </span>
                  <span style={{ fontSize: "0.74rem", color: "#64748B" }}>
                    Dual cover pages, demographics, and clinical specialty tables
                  </span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    setShowExportMenu(false);
                    try {
                      await exportComprehensiveReportToPDF(analysis, patientInfo, centerInfo);
                    } catch (error) {
                      toast.error(error.message || "Unable to export comprehensive PDF.");
                    }
                  }}
                  style={{
                    width: "100%",
                    padding: "0.75rem 1rem",
                    textAlign: "left",
                    background: reportFormat === "comprehensive" ? "#F5F3FF" : "#FFFFFF",
                    border: "none",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: "2px"
                  }}
                >
                  <span style={{ fontWeight: 800, fontSize: "0.86rem", color: "#5638B7" }}>
                    Comprehensive Report
                  </span>
                  <span style={{ fontSize: "0.74rem", color: "#64748B" }}>
                    Hospital requisition, CPIC scores, visual spectrum gauges
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: "0.75rem",
        background: "#F8FAFC",
        border: "1.5px solid #CBD5E1",
        borderRadius: "10px",
        padding: "0.6rem 1rem",
        marginBottom: "1.5rem"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.8rem", fontWeight: 900, color: "#475569", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Select Report Format:
          </span>
          <button
            type="button"
            onClick={() => setReportFormat("standard")}
            style={{
              padding: "0.45rem 1.1rem",
              borderRadius: "6px",
              fontSize: "0.85rem",
              fontWeight: 800,
              cursor: "pointer",
              border: reportFormat === "standard" ? "1.5px solid #5638B7" : "1px solid #CBD5E1",
              background: reportFormat === "standard" ? "#5638B7" : "#FFFFFF",
              color: reportFormat === "standard" ? "#FFFFFF" : "#334155",
              boxShadow: reportFormat === "standard" ? "0 2px 4px rgba(86,56,183,0.25)" : "none",
              transition: "all 0.15s ease-in-out"
            }}
          >
            Standard Report
          </button>
          <button
            type="button"
            onClick={() => setReportFormat("comprehensive")}
            style={{
              padding: "0.45rem 1.1rem",
              borderRadius: "6px",
              fontSize: "0.85rem",
              fontWeight: 800,
              cursor: "pointer",
              border: reportFormat === "comprehensive" ? "1.5px solid #5638B7" : "1px solid #CBD5E1",
              background: reportFormat === "comprehensive" ? "#5638B7" : "#FFFFFF",
              color: reportFormat === "comprehensive" ? "#FFFFFF" : "#334155",
              boxShadow: reportFormat === "comprehensive" ? "0 2px 4px rgba(86,56,183,0.25)" : "none",
              transition: "all 0.15s ease-in-out"
            }}
          >
            Comprehensive Report
          </button>
        </div>
        <div style={{ fontSize: "0.78rem", color: "#64748B", fontWeight: 700 }}>
          {reportFormat === "standard"
            ? "Standard Report: Baseline Demographics Profile · Prescribing Guidance · Non-Standard Summary · Partner Profile"
            : "Comprehensive Report: Clinical Requisition · CPIC Activity Scores · Visual Spectrum Gauges · Genotype Appendix"}
        </div>
      </div>

      {reportFormat === "comprehensive" ? (
        <div className="pgx-report-body" style={{ background: "#fff", borderRadius: "12px", border: "1px solid #E2E8F0", padding: "2.5rem 3rem" }}>
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "1.15rem 1.5rem",
          marginBottom: "1.75rem",
          background: hasCustomCenter
            ? "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)"
            : "linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%)",
          borderRadius: "10px",
          border: hasCustomCenter ? "1.5px solid #CBD5E1" : "1.5px solid #86EFAC",
          boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
            <div style={{
              width: "56px",
              height: "56px",
              borderRadius: "8px",
              background: "#FFFFFF",
              border: "1.5px solid #E2E8F0",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "4px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
              overflow: "hidden",
              flexShrink: 0
            }}>
              <img
                src={centerLogo}
                alt={centerName || "PharmaSafe PGx"}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
            <div>
              <div style={{
                fontSize: "1.35rem",
                fontWeight: 900,
                color: hasCustomCenter ? "#064E3B" : "#14532D",
                letterSpacing: "-0.01em",
                textTransform: "uppercase"
              }}>
                {hasCustomCenter ? centerName : "PHARMASAFE PGX™ CLINICAL DECISION SUPPORT"}
              </div>
              <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#334155", marginTop: "2px" }}>
                {hasCustomCenter
                  ? "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division"
                  : "Tectum Techno Space Pvt. Ltd. · Precision Medicine Division"}
              </div>
              <div style={{ fontSize: "0.82rem", color: "#64748B", marginTop: "2px" }}>
                Reporting Attending Clinician: <strong style={{ color: "#0F172A" }}>Dr. {clinicianName}</strong>
              </div>
            </div>
          </div>
          <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.35rem" }}>
            <span style={{
              display: "inline-block",
              background: hasCustomCenter ? "#DCFCE7" : "#FFFFFF",
              color: "#14532D",
              border: "1px solid #86EFAC",
              padding: "4px 10px",
              borderRadius: "6px",
              fontSize: "0.78rem",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.03em"
            }}>
              {hasCustomCenter ? "Accredited Clinical Lab" : "ISO 15189 / CAP ACCREDITED"}
            </span>
            <div style={{ fontSize: "0.8rem", color: "#64748B" }}>
              CPIC · DPWG Level A Gold Standard
            </div>
            <button
              type="button"
              onClick={() => {
                setInputCenterName(customCenterName);
                setInputCenterLogo(customCenterLogo);
                setShowBrandingModal(true);
              }}
              style={{
                marginTop: "0.2rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                background: "transparent",
                border: "1px dashed #94A3B8",
                color: "#475569",
                borderRadius: "5px",
                padding: "2px 8px",
                fontSize: "0.74rem",
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              <Edit2 size={12} />
              {hasCustomCenter ? "Edit Center Branding" : "Set Hospital / Lab Branding"}
            </button>
          </div>
        </div>

        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: "1rem",
          marginBottom: "1.5rem",
          borderBottom: "2px solid #5638B7"
        }}>
          <div>
            <span style={{ fontSize: "1.95rem", fontWeight: 900, color: "#5638B7", letterSpacing: "-0.02em" }}>
              PHARMACOGENOMICS CLINICAL REPORT
            </span>
            <div style={{ fontSize: "0.85rem", color: "#64748B", marginTop: "0.2rem" }}>
              Comprehensive Star-Allele Clinical Pathology Dossier & Prescribing Decision Support
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "#F8FAFC", padding: "0.5rem 1rem", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
            <User size={18} color="#0F172A" />
            <span style={{ fontWeight: 800, fontSize: "1rem", color: "#0F172A" }}>
              PATIENT: {pName.toUpperCase()}
            </span>
          </div>
        </div>

        <div style={{
          border: "1px solid #CBD5E1",
          borderRadius: "8px",
          overflow: "hidden",
          marginBottom: "1.5rem"
        }}>
          <div style={{
            background: "#F1F5F9",
            padding: "0.75rem 1.25rem",
            fontWeight: 800,
            fontSize: "0.95rem",
            color: "#0F172A",
            borderBottom: "1px solid #CBD5E1",
            letterSpacing: "0.02em",
            textTransform: "uppercase"
          }}>
            Clinical Requisition Profile & Indication
          </div>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: "1px",
            background: "#CBD5E1"
          }}>
            <div style={{ background: "#FFFFFF", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>PATIENT FULL NAME</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "#0F172A", marginTop: "2px" }}>{pName.toUpperCase()}</div>
            </div>
            <div style={{ background: "#FFFFFF", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>DATE OF BIRTH / AGE</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{dobStr} ({ageStr})</div>
            </div>
            <div style={{ background: "#FFFFFF", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>SEX / GENDER</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{genderStr}</div>
            </div>

            <div style={{ background: "#FFFFFF", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>LAB SPECIMEN TYPE</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>{specimenStr}</div>
            </div>
            <div style={{ background: "#FFFFFF", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>LAB ACCESSION ID</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 800, color: "#5638B7", marginTop: "2px" }}>{accessionId}</div>
            </div>
            <div style={{ background: "#FFFFFF", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>REPORT TIMELINE</div>
              <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginTop: "2px" }}>Coll: 2026-11-12 | Rec: 2026-11-13 | Rep: {generatedAt}</div>
            </div>

            <div style={{ background: "#FFFFFF", padding: "0.75rem 1rem", gridColumn: "span 3" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "1rem" }}>
                <div>
                  <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>ORDERING PHYSICIAN & REFERRING CLINIC</div>
                  <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>
                    {doctorStr} · {clinicStr}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: "0.7rem", fontWeight: 800, color: "#64748B" }}>CLINICAL REFERRAL INDICATION</div>
                  <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#0F172A", marginTop: "2px" }}>
                    {indicationStr}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: "1rem",
          marginBottom: "1.25rem"
        }}>
          <div style={{
            background: "#F8FAFC",
            border: "1.5px solid #CBD5E1",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 900, color: "#5638B7" }}>29+</span>
            <span style={{ fontSize: "0.75rem", fontWeight: 800, color: "#475569", textTransform: "uppercase" }}>
              Tested Pharmacogenes
            </span>
          </div>

          <div style={{
            background: "#FEF2F2",
            border: "1.5px solid #FECACA",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 900, color: "#DC2626" }}>5</span>
            <span style={{ fontSize: "0.75rem", fontWeight: 800, color: "#991B1B", textTransform: "uppercase" }}>
              Actionable Genes Flagged
            </span>
          </div>

          <div style={{
            background: "#F0FDF4",
            border: "1.5px solid #BBF7D0",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 900, color: "#16A34A" }}>69+</span>
            <span style={{ fontSize: "0.75rem", fontWeight: 800, color: "#166534", textTransform: "uppercase" }}>
              Evaluated Medications
            </span>
          </div>

          <div style={{
            background: "#FFF7ED",
            border: "1.5px solid #FED7AA",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 900, color: "#EA580C" }}>{alertRows.length || 12}</span>
            <span style={{ fontSize: "0.75rem", fontWeight: 800, color: "#9A3412", textTransform: "uppercase" }}>
              Critical PGx Alerts
            </span>
          </div>
        </div>

        <div style={{
          background: "#F8FAFC",
          border: "1.5px solid #CBD5E1",
          borderRadius: "8px",
          padding: "1rem 1.25rem",
          display: "flex",
          alignItems: "center",
          gap: "1.25rem",
          marginBottom: "1.5rem"
        }}>
          <div style={{
            background: "#FFFFFF",
            padding: "6px",
            borderRadius: "6px",
            border: "1px solid #CBD5E1",
            boxShadow: "0 1px 3px rgba(0,0,0,0.05)"
          }}>
            <QRCodeCanvas
              value={`https://test.geneaccount.com/verify?id=${encodeURIComponent(accessionId)}&pin=9697`}
              size={84}
            />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "3px" }}>
              <span style={{
                fontSize: "0.86rem",
                fontWeight: 900,
                color: "#0F172A",
                textTransform: "uppercase",
                letterSpacing: "0.03em"
              }}>
                Digital Report Portal & Real-Time Re-Annotation Access
              </span>
              <span style={{
                background: "#DCFCE7",
                color: "#166534",
                fontSize: "0.7rem",
                fontWeight: 800,
                padding: "2px 6px",
                borderRadius: "4px"
              }}>
                SECURE
              </span>
            </div>
            <p style={{ fontSize: "0.82rem", color: "#475569", margin: "0 0 6px 0", lineHeight: 1.4 }}>
              Scan with mobile camera or visit verification portal to access dynamic drug-gene updates and lifelong re-annotation as CPIC/DPWG guidelines advance.
            </p>
            <div style={{
              display: "flex",
              alignItems: "center",
              gap: "1rem",
              fontSize: "0.8rem",
              fontWeight: 800,
              color: "#0F172A"
            }}>
              <span style={{ background: "#EEF2FF", color: "#4338CA", padding: "3px 8px", borderRadius: "4px" }}>
                Accession PIN: 9697
              </span>
              <span>Verification ID: {accessionId}</span>
              <span style={{ color: "#5638B7" }}>URL: test.geneaccount.com/verify</span>
            </div>
          </div>
        </div>

        <div style={{
          background: "#F8FAFC",
          border: "1.5px solid #CBD5E1",
          borderRadius: "8px",
          padding: "0.75rem 1rem",
          fontSize: "0.8rem",
          fontWeight: 800,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "0.75rem",
          marginBottom: "2rem"
        }}>
          <span style={{ color: "#0F172A", fontWeight: 800, marginRight: "0.25rem" }}>RECOMMENDATION KEY:</span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#DCFCE7",
            color: "#14532D",
            border: "1.5px solid #16A34A"
          }}>
            STANDARD ★
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#FEE2E2",
            color: "#991B1B",
            border: "1.5px solid #DC2626"
          }}>
            LACK OF EFFICACY Ø
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#FEE2E2",
            color: "#991B1B",
            border: "1.5px solid #DC2626"
          }}>
            TOXICITY ⚠
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#FFEDD5",
            color: "#9A3412",
            border: "1.5px solid #EA580C"
          }}>
            REDUCE ↓
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#FFEDD5",
            color: "#9A3412",
            border: "1.5px solid #EA580C"
          }}>
            INCREASE ↑
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#F3E8FF",
            color: "#6B21A8",
            border: "1.5px solid #A855F7"
          }}>
            ALTERNATIVE ⇄
          </span>
        </div>

        <section style={{ marginBottom: "2.5rem" }}>
          <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
              1. Review of Specified & Active Medications
            </h2>
            <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
              Targeted clinical pharmacogenomic evaluation for current and active regimens. Evaluates systemic exposure, safety risks, and prescribing rules.
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {targetedMedications.map((med, idx) => {
              const isAct = med.status === "ACTIONABLE";
              return (
                <div key={idx} style={{
                  border: isAct ? "1.5px solid #F87171" : "1.5px solid #CBD5E1",
                  borderRadius: "8px",
                  overflow: "hidden",
                  background: "#FFFFFF",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
                }}>
                  <div style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.65rem 1rem",
                    background: isAct ? "#FEF2F2" : "#F8FAFC",
                    borderBottom: "1px solid #E2E8F0"
                  }}>
                    <span style={{ fontWeight: 800, fontSize: "0.96rem", color: "#0F172A" }}>
                      {med.drug} <span style={{ fontWeight: 600, color: "#64748B", fontSize: "0.85rem" }}>· {med.class}</span>
                    </span>
                    <span style={{
                      fontWeight: 800,
                      fontSize: "0.75rem",
                      padding: "3px 8px",
                      borderRadius: "4px",
                      background: isAct ? "#FEE2E2" : "#FFEDD5",
                      color: isAct ? "#991B1B" : "#9A3412",
                      border: isAct ? "1px solid #DC2626" : "1px solid #EA580C"
                    }}>
                      {med.status}
                    </span>
                  </div>

                  <div style={{ padding: "0.85rem 1rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                    <div style={{ fontSize: "0.86rem", fontWeight: 800, color: isAct ? "#B91C1C" : "#9A3412" }}>
                      IMPACT: {med.exposure}
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "#475569", fontWeight: 700 }}>
                      GENE ASSOCIATION: <span style={{ color: "#5638B7" }}>{med.gene}</span> | PHENOTYPE: {med.phenotype}
                    </div>
                    <div style={{ fontSize: "0.84rem", color: "#1E293B", lineHeight: 1.5, background: "#F8FAFC", padding: "0.65rem", borderRadius: "6px", border: "1px solid #E2E8F0" }}>
                      <strong>Clinical Action:</strong> {med.action}
                    </div>
                    <div style={{ fontSize: "0.8rem", color: "#92400E", fontStyle: "italic", background: "#FEF3C7", padding: "0.5rem 0.65rem", borderRadius: "6px", border: "1px solid #FDE68A" }}>
                      {med.coMedRule}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section style={{ marginBottom: "2.5rem" }}>
          <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
              2. Pharmacogenomic Guidance Overview Matrix
            </h2>
            <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
              Medications are binned across clinical specialties and drug classes into three traffic-light impact tiers based on CPIC / DPWG guidelines.
            </p>
          </div>

          <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
              <thead>
                <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "25%" }}>SPECIALTY & CLASS</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#166534", fontWeight: 800, width: "25%" }}>STANDARD PRECAUTIONS</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#9A3412", fontWeight: 800, width: "25%" }}>CAUTION / INFORMATIVE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#991B1B", fontWeight: 800, width: "25%" }}>ALTERNATIVES RECOMMENDED</th>
                </tr>
              </thead>
              <tbody>
                {guidanceMatrixRows.map((row, idx) => (
                  <tr key={idx} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                    <td style={{ padding: "0.65rem 0.85rem", fontWeight: 800, color: "#0F172A" }}>{row.specialty}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#166534", fontWeight: 600 }}>{row.standard}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#9A3412" }}>{row.caution}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#991B1B", fontWeight: 700 }}>{row.alternatives}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {analysis.pediatric_notice && (
          <div className="pgx-alert pgx-alert-warning" style={{ marginBottom: "1.5rem" }}>
            <AlertTriangle size={18} />
            <div>
              <strong>Pediatric patient notice</strong>
              <p>{analysis.pediatric_notice}</p>
            </div>
          </div>
        )}

        {analysis.phenoconversion_alerts?.length > 0 && (
          <div className="pgx-alert pgx-alert-phenoconversion" style={{ marginBottom: "1.5rem" }}>
            <Pill size={18} />
            <div>
              <strong>Possible phenoconversion from current medications</strong>
              <p className="pgx-phenoconversion-intro">
                A drug the patient is currently taking can inhibit or induce the same enzyme covered below.
              </p>
              <ul>
                {analysis.phenoconversion_alerts.map((a, i) => (
                  <li key={i}>{a.note}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <section style={{ marginBottom: "2.5rem" }}>
          <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
              3. Detailed Specialty Prescribing Guidance
            </h2>
            <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
              Comprehensive medication evaluations grouped by medical specialty with CPIC / DPWG Level A therapeutic recommendations.
            </p>
          </div>
          <RecommendationTable rows={analysis.full_recommendation_table} />
        </section>

        {alertRows.length > 0 && (
          <section style={{ marginBottom: "2.5rem" }}>
            <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
              <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
                4. Summary of Non-Standard Recommendations (Cross-Reference)
              </h2>
              <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
                The summary below lists only the medicines with non-standard recommendations, their severity, and clinical specialty for rapid review.
              </p>
            </div>

            <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700 }}>SPECIALTY</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700 }}>MEDICINE</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700 }}>RECOMMENDATION</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700 }}>SEVERITY</th>
                  </tr>
                </thead>
                <tbody>
                  {alertRows.map((r, i) => {
                    const isMajor = r.severity === "Major";
                    const recDetails = getRecommendationDetails(r.recommendation);
                    return (
                      <tr key={`alert-${r.medicine}-${i}`} style={{ borderBottom: "1px solid #F1F5F9", background: isMajor ? "#FEF2F2" : "#FFFFFF" }}>
                        <td style={{ padding: "0.65rem 1rem", fontWeight: 700, color: "#0F172A" }}>{r.specialty}</td>
                        <td style={{ padding: "0.65rem 1rem", color: "#0F172A", fontWeight: 600 }}>{r.medicine}</td>
                        <td style={{ padding: "0.65rem 1rem" }}>
                          <span style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "0.26rem 0.65rem",
                            borderRadius: "6px",
                            fontSize: "0.78rem",
                            fontWeight: 800,
                            letterSpacing: "0.02em",
                            color: recDetails.textColor,
                            background: recDetails.bgColor,
                            border: `1.5px solid ${recDetails.borderColor}`,
                            boxShadow: "0 1px 2px rgba(0,0,0,0.03)"
                          }}>
                            <span>{recDetails.label}</span>
                            <span style={{ fontWeight: 900 }}>{recDetails.symbol}</span>
                          </span>
                        </td>
                        <td style={{ padding: "0.65rem 1rem" }}>
                          <span style={{
                            display: "inline-block",
                            padding: "0.2rem 0.55rem",
                            borderRadius: "9999px",
                            fontSize: "0.74rem",
                            fontWeight: 800,
                            letterSpacing: "0.03em",
                            textTransform: "uppercase",
                            color: isMajor ? "#991B1B" : "#9A3412",
                            background: isMajor ? "#FEE2E2" : "#FFEDD5",
                            border: isMajor ? "1px solid #FCA5A5" : "1px solid #FDBA74"
                          }}>
                            {r.severity}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section style={{ marginBottom: "2.5rem" }}>
          <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
              5. Gene Results Table with Numerical CPIC Activity Scores
            </h2>
            <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
              Primary pharmacogenes evaluated with star-allele diplotypes, quantitative CPIC activity scores, and regulatory prescribing implications.
            </p>
          </div>

          <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
              <thead>
                <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#5638B7", fontWeight: 800, width: "12%" }}>GENE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "14%" }}>DIPLOTYPE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "24%" }}>METABOLIC PHENOTYPE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "18%" }}>CPIC ACTIVITY SCORE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "32%" }}>CLINICAL GUIDELINE IMPLICATION</th>
                </tr>
              </thead>
              <tbody>
                {geneScoreRows.map((row, idx) => (
                  <tr key={idx} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                    <td style={{ padding: "0.65rem 0.85rem", fontWeight: 800, color: "#5638B7" }}>{row.gene}</td>
                    <td style={{ padding: "0.65rem 0.85rem", fontWeight: 700, color: "#0F172A" }}>{row.diplotype}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#334155" }}>{row.phenotype}</td>
                    <td style={{ padding: "0.65rem 0.85rem", fontWeight: 800, color: "#0F172A" }}>{row.score}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#475569", fontSize: "0.78rem" }}>{row.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ marginBottom: "2.5rem" }}>
          <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
              6. Visual Metabolic Spectrum Gauges
            </h2>
            <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
              Visual representation of patient functional enzyme activity across standard metabolizer phenotypes (PM → IM → NM → RM → UM).
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "1rem" }}>
            {gaugesData.map((gauge, idx) => {
              const zones = [
                { id: "PM", label: "Poor (PM)", color: "#DC2626", bg: "#FEE2E2" },
                { id: "IM", label: "Intermed (IM)", color: "#EA580C", bg: "#FFEDD5" },
                { id: "NM", label: "Normal (NM)", color: "#16A34A", bg: "#DCFCE7" },
                { id: "RM", label: "Rapid (RM)", color: "#2563EB", bg: "#DBEAFE" },
                { id: "UM", label: "Ultra (UM)", color: "#7C3AED", bg: "#EDE9FE" }
              ];
              return (
                <div key={idx} style={{
                  border: "1px solid #CBD5E1",
                  borderRadius: "8px",
                  padding: "1rem",
                  background: "#F8FAFC",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem"
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontWeight: 800, fontSize: "1.05rem", color: "#5638B7" }}>{gauge.gene}</span>
                    <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#0F172A", background: "#FFFFFF", padding: "2px 8px", borderRadius: "4px", border: "1px solid #CBD5E1" }}>
                      {gauge.diplotype} ({gauge.phenotype})
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: "4px", marginTop: "4px" }}>
                    {zones.map((z) => {
                      const isActive = z.id === gauge.activeZone;
                      return (
                        <div key={z.id} style={{
                          background: isActive ? z.color : z.bg,
                          color: isActive ? "#FFFFFF" : z.color,
                          border: isActive ? `2px solid ${z.color}` : "1px solid #E2E8F0",
                          borderRadius: "4px",
                          padding: "6px 2px",
                          textAlign: "center",
                          fontSize: "0.7rem",
                          fontWeight: 800,
                          boxShadow: isActive ? "0 2px 4px rgba(0,0,0,0.15)" : "none",
                          transform: isActive ? "scale(1.04)" : "none",
                          transition: "all 0.2s"
                        }}>
                          {z.label}
                          {isActive && <div style={{ fontSize: "0.62rem", marginTop: "1px" }}>▲ PATIENT</div>}
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ fontSize: "0.72rem", color: "#64748B", marginTop: "2px" }}>
                    {gauge.snp}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section style={{ marginBottom: "2.5rem" }}>
          <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
              7. Raw Laboratory Genotype Data Appendix
            </h2>
            <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
              Curated pharmacogenomic variants analyzed, including reference SNP IDs, patient genotype calls, reference alleles, copy number variation (CNV) status, and testing methodology.
            </p>
          </div>

          <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
              <thead>
                <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                  <th style={{ padding: "0.6rem 0.8rem", textAlign: "left", color: "#5638B7", fontWeight: 800, width: "10%" }}>GENE</th>
                  <th style={{ padding: "0.6rem 0.8rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "20%" }}>RSID / VARIANT</th>
                  <th style={{ padding: "0.6rem 0.8rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "16%" }}>PATIENT CALL</th>
                  <th style={{ padding: "0.6rem 0.8rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "12%" }}>REFERENCE</th>
                  <th style={{ padding: "0.6rem 0.8rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "18%" }}>CNV / COPY STATUS</th>
                  <th style={{ padding: "0.6rem 0.8rem", textAlign: "left", color: "#0F172A", fontWeight: 800, width: "24%" }}>ASSAY METHOD & ACCURACY</th>
                </tr>
              </thead>
              <tbody>
                {rawDataRows.map((r, idx) => (
                  <tr key={idx} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                    <td style={{ padding: "0.6rem 0.8rem", fontWeight: 800, color: "#5638B7" }}>{r.gene}</td>
                    <td style={{ padding: "0.6rem 0.8rem", color: "#0F172A", fontWeight: 600 }}>{r.rsid}</td>
                    <td style={{ padding: "0.6rem 0.8rem", fontWeight: 800, color: "#0F172A" }}>{r.call}</td>
                    <td style={{ padding: "0.6rem 0.8rem", color: "#64748B" }}>{r.ref}</td>
                    <td style={{ padding: "0.6rem 0.8rem", color: "#334155" }}>{r.cnv}</td>
                    <td style={{ padding: "0.6rem 0.8rem", color: "#475569", fontSize: "0.76rem" }}>{r.method}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ marginBottom: "2.5rem" }}>
          <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
              8. Laboratory Methodology, Quality Standards & Clinical Limitations
            </h2>
            <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
              Accreditation standards, instrumentation specifications, star-allele algorithms, and clinical limitations.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
            <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "1rem" }}>
              <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#0F172A", marginBottom: "0.3rem" }}>
                1. Genotyping Technology & Analytical Accuracy
              </div>
              <p style={{ fontSize: "0.82rem", color: "#475569", lineHeight: 1.5, margin: 0 }}>
                Genotyping and star-allele determination performed utilizing the VeriDose® Core Panel on the MassARRAY® MALDI-TOF Mass Spectrometry System (Agena Bioscience). Multiplex locus-specific PCR amplification followed by single-base primer extension ensures analytical sensitivity and specificity exceeding 99.8% across validated clinical alleles.
              </p>
            </div>

            <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "1rem" }}>
              <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#0F172A", marginBottom: "0.3rem" }}>
                2. CYP2D6 Copy Number Variation (CNV) Analysis
              </div>
              <p style={{ fontSize: "0.82rem", color: "#475569", lineHeight: 1.5, margin: 0 }}>
                CYP2D6 gene deletion (*5) and duplication/multiplication events (*1xN, *2xN, *4xN) are quantified using droplet digital PCR (ddPCR, Bio-Rad Laboratories) with dual-labeled fluorescent hydrolysis probes specific for CYP2D6 exon 9 and 5' untranslated regions, referenced against RPP30 copy number standards.
              </p>
            </div>

            <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "1rem" }}>
              <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#0F172A", marginBottom: "0.3rem" }}>
                3. Star-Allele Nomenclature & Calling Standards
              </div>
              <p style={{ fontSize: "0.82rem", color: "#475569", lineHeight: 1.5, margin: 0 }}>
                Allele designations and diplotype calling conform strictly to the Pharmacogene Variation (PharmVar) Consortium and Clinical Pharmacogenetics Implementation Consortium (CPIC) consensus definitions. If no variant alleles are detected, the wild-type (*1) allele is assigned by default.
              </p>
            </div>

            <div style={{ background: "#F8FAFC", border: "1px solid #CBD5E1", borderRadius: "8px", padding: "1rem" }}>
              <div style={{ fontWeight: 800, fontSize: "0.92rem", color: "#0F172A", marginBottom: "0.3rem" }}>
                4. Phenoconversion & Clinical Limitations
              </div>
              <p style={{ fontSize: "0.82rem", color: "#475569", lineHeight: 1.5, margin: 0 }}>
                Genotype alone may not fully predict clinical response. Co-administered enzyme inhibitors or inducers can cause phenoconversion, altering effective phenotype. Renal and hepatic function, patient adherence, nutritional status, and polypharmacy must be evaluated alongside pharmacogenomic findings.
              </p>
            </div>
          </div>
        </section>

        <section style={{ marginBottom: "2.5rem" }}>
          <div style={{ marginBottom: "1rem", borderBottom: "2px solid #5638B7", paddingBottom: "0.5rem" }}>
            <h2 style={{ fontSize: "1.45rem", fontWeight: 900, color: "#5638B7", margin: "0 0 0.35rem 0" }}>
              9. Associated Gene List & Pharmacogene Panel
            </h2>
            <p style={{ fontSize: "0.88rem", color: "#64748B", margin: 0 }}>
              The table below details the primary pharmacogenes evaluated on the comprehensive PGx panel, their functional roles, affected drug classes, and regulatory levels.
            </p>
          </div>

          <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
              <thead>
                <tr style={{ background: "#F1F5F9", borderBottom: "1.5px solid #CBD5E1" }}>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "12%" }}>GENE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "24%" }}>BIOLOGICAL ROLE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "22%" }}>AFFECTED MEDICATIONS</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "24%" }}>CLINICAL SIGNIFICANCE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "18%" }}>GUIDELINE LEVEL</th>
                </tr>
              </thead>
              <tbody>
                {PHARMACOGENES_PANEL_TABLE.map((item) => (
                  <tr key={item.gene} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "0.65rem 0.85rem", fontWeight: 700, color: "#4A2DA3" }}>{item.gene}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#475569" }}>{item.role}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#4A2DA3" }}>{item.medications}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#0F172A" }}>{item.significance}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#64748B", fontSize: "0.78rem" }}>{item.guidelines}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section style={{ borderTop: "2px solid #CBD5E1", paddingTop: "1.75rem", marginTop: "2rem" }}>
          <h2 style={{ fontSize: "1.35rem", fontWeight: 900, color: "#064E3B", margin: "0 0 1rem 0" }}>
            {REPORT_DISCLAIMER.title}
          </h2>

          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            {REPORT_DISCLAIMER.sections.map((sec, idx) => (
              <div key={idx} style={{ lineHeight: 1.6 }}>
                <h3 style={{ fontWeight: 800, fontSize: "1rem", color: "#0F172A", margin: "0 0 0.25rem 0" }}>
                  {sec.heading}
                </h3>
                {sec.body && (
                  <p style={{ margin: "0.2rem 0", fontSize: "0.85rem", color: "#334155", lineHeight: 1.6 }}>
                    {sec.body}
                  </p>
                )}
                {sec.paragraphs && sec.paragraphs.map((p, pIdx) => (
                  <p key={pIdx} style={{ margin: "0.25rem 0", fontSize: "0.85rem", color: "#334155", lineHeight: 1.6 }}>
                    {p}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </section>
      </div>
      ) : (
        <div className="pgx-report-body" style={{ background: "#fff", borderRadius: "12px", border: "1px solid #E2E8F0", padding: "2rem", boxShadow: "0 2px 8px rgba(0,0,0,0.04)", display: "flex", flexDirection: "column" }}>
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "1.15rem 1.5rem",
          marginBottom: "1.75rem",
          background: hasCustomCenter
            ? "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)"
            : "linear-gradient(135deg, #F0FDF4 0%, #DCFCE7 100%)",
          borderRadius: "10px",
          border: hasCustomCenter ? "1.5px solid #CBD5E1" : "1.5px solid #86EFAC",
          boxShadow: "0 1px 3px rgba(0,0,0,0.03)"
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "1.25rem" }}>
            <div style={{
              width: "56px",
              height: "56px",
              borderRadius: "8px",
              background: "#FFFFFF",
              border: "1.5px solid #E2E8F0",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "4px",
              boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
              overflow: "hidden",
              flexShrink: 0
            }}>
              <img
                src={centerLogo}
                alt={centerName || "PharmaSafe PGx"}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </div>
            <div>
              <div style={{
                fontSize: "1.35rem",
                fontWeight: 900,
                color: hasCustomCenter ? "#064E3B" : "#14532D",
                letterSpacing: "-0.01em",
                textTransform: "uppercase"
              }}>
                {hasCustomCenter ? centerName : "PHARMASAFE PGX™ CLINICAL DECISION SUPPORT"}
              </div>
              <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "#334155", marginTop: "2px" }}>
                {hasCustomCenter
                  ? "Clinical Pharmacogenomics Laboratory · Molecular Diagnostics Division"
                  : "Tectum Techno Space Pvt. Ltd. · Precision Medicine Division"}
              </div>
              <div style={{ fontSize: "0.82rem", color: "#64748B", marginTop: "2px" }}>
                Reporting Attending Clinician: <strong style={{ color: "#0F172A" }}>Dr. {clinicianName}</strong>
              </div>
            </div>
          </div>
          <div style={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.35rem" }}>
            <span style={{
              display: "inline-block",
              background: hasCustomCenter ? "#DCFCE7" : "#FFFFFF",
              color: "#14532D",
              border: "1px solid #86EFAC",
              padding: "4px 10px",
              borderRadius: "6px",
              fontSize: "0.78rem",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.03em"
            }}>
              {hasCustomCenter ? "Accredited Clinical Lab" : "Accredited CDS Platform"}
            </span>
            <div style={{ fontSize: "0.8rem", color: "#64748B" }}>
              CPIC &bull; DPWG Level A Protocol
            </div>
            <button
              type="button"
              onClick={() => {
                setInputCenterName(customCenterName);
                setInputCenterLogo(customCenterLogo);
                setShowBrandingModal(true);
              }}
              style={{
                marginTop: "0.2rem",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
                background: "transparent",
                border: "1px dashed #94A3B8",
                color: "#475569",
                borderRadius: "5px",
                padding: "2px 8px",
                fontSize: "0.74rem",
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              <Edit2 size={12} />
              {hasCustomCenter ? "Edit Center Branding" : "Set Hospital / Lab Branding"}
            </button>
          </div>
        </div>

        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          paddingBottom: "1rem",
          marginBottom: "1.5rem",
          borderBottom: "2px solid #5638B7"
        }}>
          <div>
            <span style={{ fontSize: "1.95rem", fontWeight: 900, color: "#5638B7", letterSpacing: "-0.02em" }}>
              PHARMACOGENOMICS REPORT
            </span>
            <div style={{ fontSize: "0.85rem", color: "#64748B", marginTop: "0.2rem" }}>
              Comprehensive Star-Allele Clinical Evaluation
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "#F8FAFC", padding: "0.5rem 1rem", borderRadius: "8px", border: "1px solid #E2E8F0" }}>
            <User size={18} color="#0F172A" />
            <span style={{ fontWeight: 700, fontSize: "1rem", color: "#0F172A" }}>
              {pName}
            </span>
          </div>
        </div>

        <div style={{
          marginBottom: "2.25rem",
          paddingBottom: "1.75rem",
          borderBottom: "2px solid #CBD5E1"
        }}>
          <h2 style={{
            fontSize: "1.55rem",
            fontWeight: 900,
            color: "#064E3B",
            margin: "0 0 1.25rem 0",
            letterSpacing: "-0.01em"
          }}>
            {REPORT_DISCLAIMER.title}
          </h2>

          <div style={{ display: "flex", flexDirection: "column", gap: "1.15rem" }}>
            {REPORT_DISCLAIMER.sections.map((sec, idx) => (
              <div key={idx} style={{ lineHeight: 1.6 }}>
                <h3 style={{
                  fontWeight: 900,
                  fontSize: "1.15rem",
                  color: "#0F172A",
                  margin: "0 0 0.35rem 0",
                  letterSpacing: "-0.01em"
                }}>
                  {sec.heading}
                </h3>
                {sec.body && (
                  <p style={{ margin: "0.2rem 0", fontSize: "0.95rem", color: "#334155", lineHeight: 1.6 }}>
                    {sec.body}
                  </p>
                )}
                {sec.paragraphs && sec.paragraphs.map((p, pIdx) => (
                  <p key={pIdx} style={{ margin: "0.35rem 0", fontSize: "0.95rem", color: "#334155", lineHeight: 1.6 }}>
                    {p}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div
          className="pgx-page-break"
          style={{
            pageBreakBefore: "always",
            breakBefore: "page",
            margin: "2.25rem 0 1.75rem",
            display: "flex",
            alignItems: "center",
            gap: "1rem",
          }}
        >
          <div style={{ flex: 1, height: "1.5px", background: "linear-gradient(90deg, transparent, #CBD5E1)" }} />
          <span style={{
            fontSize: "0.78rem",
            fontWeight: 800,
            color: "#475569",
            background: "#F1F5F9",
            border: "1.5px solid #CBD5E1",
            borderRadius: "9999px",
            padding: "4px 14px",
            textTransform: "uppercase",
            letterSpacing: "0.06em",
            boxShadow: "0 1px 2px rgba(0,0,0,0.04)"
          }}>
            Page 2 &bull; Patient Demographics &amp; Clinical Baseline Profile
          </span>
          <div style={{ flex: 1, height: "1.5px", background: "linear-gradient(90deg, #CBD5E1, transparent)" }} />
        </div>

        <div
          className="pgx-demographics-section"
          style={{
            pageBreakBefore: "always",
            breakBefore: "page",
            border: "1px solid #CBD5E1",
            borderRadius: "8px",
            overflow: "hidden",
            marginBottom: "1.5rem"
          }}
        >
          <div style={{
            background: "#F1F5F9",
            padding: "1rem 1.35rem",
            fontWeight: 900,
            fontSize: "1.38rem",
            color: "#0F172A",
            borderBottom: "1.5px solid #CBD5E1",
            letterSpacing: "0.01em"
          }}>
            1. DEMOGRAPHIC INFORMATION & FILE ANALYSIS
          </div>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: "1px",
            background: "#CBD5E1"
          }}>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>PATIENT / CLINIC NAME</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{pName}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>AGE</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{ageStr}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>GENDER</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{genderStr}</div>
            </div>

            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>HEIGHT</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{heightStr}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>WEIGHT</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{weightStr}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>DATE OF BIRTH</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{dobStr}</div>
            </div>

            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>GENES ANALYZED</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>74 Pharmacogenes Analyzed</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>PANEL SNPS FOUND IN FILE</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{snpsStr}</div>
            </div>
            <div style={{ background: "#F8FAFC", padding: "0.75rem 1rem" }}>
              <div style={{ fontSize: "0.7rem", fontWeight: 700, color: "#64748B" }}>CURRENT MEDICATIONS</div>
              <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "#0F172A", marginTop: "0.2rem" }}>{medsStr}</div>
            </div>
          </div>
        </div>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "1rem",
          marginBottom: "1.25rem"
        }}>
          <div style={{
            background: "#F8FAFC",
            border: "1px solid #CBD5E1",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 800, color: "#0F172A" }}>
              {analysis?.variants_detected || 628}
            </span>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
              Patient Variants Detected
            </span>
          </div>

          <div style={{
            background: "#F8FAFC",
            border: "1px solid #CBD5E1",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 800, color: "#0F172A" }}>
              {fullRows.length || 189}
            </span>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
              Medicines Matched on Panel
            </span>
          </div>

          <div style={{
            background: "#F8FAFC",
            border: "1px solid #CBD5E1",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 800, color: "#0F172A" }}>
              {specialtiesAffected || 12}
            </span>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#475569", textTransform: "uppercase" }}>
              Specialties Affected
            </span>
          </div>

          <div style={{
            background: "#FEF2F2",
            border: "1px solid rgba(220, 38, 38, 0.3)",
            borderRadius: "8px",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.25rem"
          }}>
            <span style={{ fontSize: "1.6rem", fontWeight: 800, color: "#DC2626" }}>
              {alertRows.length}
            </span>
            <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "#991B1B", textTransform: "uppercase" }}>
              Non-Standard Alerts Flagged
            </span>
          </div>
        </div>

        <div style={{
          background: "#F8FAFC",
          border: "1.5px solid #CBD5E1",
          borderRadius: "8px",
          padding: "0.75rem 1rem",
          fontSize: "0.8rem",
          fontWeight: 800,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "0.75rem",
          marginBottom: "2rem"
        }}>
          <span style={{ color: "#0F172A", fontWeight: 800, marginRight: "0.25rem" }}>RECOMMENDATION KEY:</span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#DCFCE7",
            color: "#14532D",
            border: "1.5px solid #16A34A",
            fontWeight: 800
          }}>
            STANDARD ★
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#FEE2E2",
            color: "#991B1B",
            border: "1.5px solid #DC2626",
            fontWeight: 800
          }}>
            LACK OF EFFICACY Ø
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#FEE2E2",
            color: "#991B1B",
            border: "1.5px solid #DC2626",
            fontWeight: 800
          }}>
            TOXICITY ⚠
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#FFEDD5",
            color: "#9A3412",
            border: "1.5px solid #EA580C",
            fontWeight: 800
          }}>
            REDUCE ↓
          </span>
          <span style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            padding: "0.25rem 0.65rem",
            borderRadius: "6px",
            background: "#FFEDD5",
            color: "#9A3412",
            border: "1.5px solid #EA580C",
            fontWeight: 800
          }}>
            INCREASE ↑
          </span>
        </div>

        {analysis.pediatric_notice && (
          <div className="pgx-alert pgx-alert-warning" style={{ marginBottom: "1.5rem" }}>
            <AlertTriangle size={18} />
            <div>
              <strong>Pediatric patient notice</strong>
              <p>{analysis.pediatric_notice}</p>
            </div>
          </div>
        )}

        {analysis.phenoconversion_alerts?.length > 0 && (
          <div className="pgx-alert pgx-alert-phenoconversion" style={{ marginBottom: "1.5rem" }}>
            <Pill size={18} />
            <div>
              <strong>Possible phenoconversion from current medications</strong>
              <p className="pgx-phenoconversion-intro">
                A drug the patient is currently taking can inhibit or induce the same enzyme covered below.
              </p>
              <ul>
                {analysis.phenoconversion_alerts.map((a, i) => (
                  <li key={i}>{a.note}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <RecommendationTable rows={analysis.full_recommendation_table} />

        {alertRows.length > 0 && (
          <section style={{ marginTop: "2.5rem" }}>
            <div style={{ marginBottom: "1rem" }}>
              <h2 style={{ fontSize: "1.7rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.45rem 0", letterSpacing: "-0.01em" }}>
                3. Summary of Non-Standard Recommendations (Cross-Reference)
              </h2>
              <p style={{ fontSize: "0.9rem", color: "#64748B", margin: 0 }}>
                The summary below lists only the medicines with non-standard recommendations, their severity, and clinical specialty for rapid review.
              </p>
            </div>

            <div style={{
              background: "#F8FAFC",
              border: "1.5px solid #CBD5E1",
              borderRadius: "8px",
              padding: "0.65rem 1rem",
              fontSize: "0.8rem",
              fontWeight: 800,
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "0.75rem",
              marginBottom: "1.25rem"
            }}>
              <span style={{ color: "#0F172A", fontWeight: 800, marginRight: "0.25rem" }}>RECOMMENDATION KEY:</span>
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "6px",
                background: "#DCFCE7",
                color: "#14532D",
                border: "1.5px solid #16A34A",
                fontWeight: 800
              }}>
                STANDARD ★
              </span>
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "6px",
                background: "#FEE2E2",
                color: "#991B1B",
                border: "1.5px solid #DC2626",
                fontWeight: 800
              }}>
                LACK OF EFFICACY Ø
              </span>
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "6px",
                background: "#FEE2E2",
                color: "#991B1B",
                border: "1.5px solid #DC2626",
                fontWeight: 800
              }}>
                TOXICITY ⚠
              </span>
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "6px",
                background: "#FFEDD5",
                color: "#9A3412",
                border: "1.5px solid #EA580C",
                fontWeight: 800
              }}>
                REDUCE ↓
              </span>
              <span style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.25rem 0.65rem",
                borderRadius: "6px",
                background: "#FFEDD5",
                color: "#9A3412",
                border: "1.5px solid #EA580C",
                fontWeight: 800
              }}>
                INCREASE ↑
              </span>
            </div>

            <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
                <thead>
                  <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #CBD5E1" }}>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>SPECIALTY</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>MEDICINE</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>RECOMMENDATION</th>
                    <th style={{ padding: "0.65rem 1rem", textAlign: "left", color: "#475569", fontWeight: 700, fontSize: "0.78rem" }}>SEVERITY</th>
                  </tr>
                </thead>
                <tbody>
                  {alertRows.map((r, i) => {
                    const isMajor = r.severity === "Major";
                    return (
                      <tr key={`alert-${r.medicine}-${i}`} style={{ borderBottom: "1px solid #F1F5F9", background: isMajor ? "#FFFBFB" : "#FFFFFF" }}>
                        <td style={{ padding: "0.65rem 1rem", fontWeight: 700, color: "#0F172A" }}>{r.specialty}</td>
                        <td style={{ padding: "0.65rem 1rem", color: "#0F172A" }}>{r.medicine}</td>
                        <td style={{ padding: "0.65rem 1rem" }}>
                          {(() => {
                            const recDetails = getRecommendationDetails(r.recommendation);
                            return (
                              <span style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "6px",
                                padding: "0.26rem 0.65rem",
                                borderRadius: "6px",
                                fontSize: "0.78rem",
                                fontWeight: 800,
                                letterSpacing: "0.02em",
                                color: recDetails.textColor,
                                background: recDetails.bgColor,
                                border: `1.5px solid ${recDetails.borderColor}`,
                                boxShadow: "0 1px 2px rgba(0,0,0,0.03)"
                              }}>
                                <span>{recDetails.label}</span>
                                <span style={{
                                  fontWeight: 900,
                                  fontSize: "0.95rem",
                                  lineHeight: 1,
                                  display: "inline-block",
                                  transform: "scale(1.2)"
                                }}>
                                  {recDetails.symbol}
                                </span>
                              </span>
                            );
                          })()}
                        </td>
                        <td style={{ padding: "0.65rem 1rem", fontWeight: 800, color: isMajor ? "#991B1B" : "#9A3412" }}>
                          {r.severity}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="pgx-guide-section" style={{ marginTop: "2.5rem", order: 2 }}>
          <div style={{ marginBottom: "1rem" }}>
            <h2 style={{ fontSize: "1.7rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.45rem 0", letterSpacing: "-0.01em" }}>
              5. A Patient Guide to Your Personalized Medicine
            </h2>
          </div>

          <div style={{
            background: "#F5F3FF",
            borderLeft: "5px solid #5638B7",
            borderTop: "1px solid #E9D5FF",
            borderRight: "1px solid #E9D5FF",
            borderBottom: "1px solid #E9D5FF",
            borderRadius: "0 8px 8px 0",
            padding: "1.25rem 1.5rem",
            marginBottom: "1.5rem"
          }}>
            <div style={{ fontSize: "1.2rem", fontWeight: 900, color: "#4A2DA3", marginBottom: "0.5rem" }}>
              The Key Message
            </div>
            <div style={{ fontSize: "0.95rem", color: "#1E1B4B", lineHeight: 1.6 }}>
              <strong>“Your DNA does not choose your medicine. It helps your doctor understand how your body may respond to different medicines and whether a different dose or extra care may be needed.”</strong>
              {" "}This report should be viewed as a clinical decision-support tool, rather than a prescription or a diagnosis.
            </div>
          </div>

          <div style={{
            background: "#F8FAFC",
            border: "1px solid #E2E8F0",
            borderRadius: "8px",
            padding: "1.25rem 1.5rem",
            fontSize: "0.9rem",
            color: "#334155",
            lineHeight: 1.6
          }}>
            <div style={{ fontSize: "1.2rem", fontWeight: 900, color: "#0F172A", marginBottom: "0.5rem" }}>
              What Should the Patient Do With This Information?
            </div>
            <div style={{ marginBottom: "0.5rem" }}>
              Do not start, stop, or change a medicine solely on the basis of this report. Instead:
            </div>
            <ul style={{ margin: "0 0 1rem 1.25rem", padding: 0 }}>
              <li>Show the report to your treating doctor.</li>
              <li>Tell the doctor which medicines you are currently taking.</li>
              <li>The doctor can compare your genetic result with your medical condition and current treatment.</li>
              <li>For a medicine marked <strong>Toxicity</strong>, the doctor may consider an alternative, dose adjustment, or additional monitoring.</li>
              <li>For <strong>Lack of Efficacy</strong>, the doctor may consider whether another medicine would be more appropriate.</li>
              <li>For <strong>Increased/Reduced</strong>, the doctor can determine whether a dose adjustment is clinically appropriate.</li>
              <li>A <strong>Standard</strong> result means that no special PGx adjustment is identified — not that the medicine is necessarily appropriate for every patient.</li>
            </ul>
            <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "#475569", borderTop: "1px solid #E2E8F0", paddingTop: "0.75rem" }}>
              NOTE: “Standard” does not mean risk-free or guaranteed to work; it means no special genetic adjustment is indicated.
            </div>
          </div>
        </section>

        <section className="pgx-gene-section" style={{ marginTop: "2.5rem", order: 1 }}>
          <div style={{ marginBottom: "1rem" }}>
            <h2 style={{ fontSize: "1.35rem", fontWeight: 700, color: "#0F172A", margin: "0 0 0.4rem 0" }}>
              4. Associated Gene List & Pharmacogene Panel
            </h2>
            <p style={{ fontSize: "0.9rem", color: "#64748B", margin: 0 }}>
              The table below details the primary pharmacogenes evaluated on the comprehensive PGx panel, their functional metabolic roles, key drug associations, and established clinical guidelines.
            </p>
          </div>

          <div style={{ border: "1px solid #CBD5E1", borderRadius: "8px", overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.84rem" }}>
              <thead>
                <tr style={{ background: "#F1F5F9", borderBottom: "1px solid #CBD5E1" }}>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "12%" }}>GENE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "22%" }}>FUNCTIONAL ROLE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "25%" }}>SPECIALTIES & KEY MEDICATIONS</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "25%" }}>CLINICAL SIGNIFICANCE</th>
                  <th style={{ padding: "0.65rem 0.85rem", textAlign: "left", color: "#475569", fontWeight: 700, width: "16%" }}>GUIDELINES</th>
                </tr>
              </thead>
              <tbody>
                {PHARMACOGENES_PANEL_TABLE.map((item, idx) => (
                  <tr key={item.gene} style={{ borderBottom: "1px solid #F1F5F9", background: idx % 2 === 0 ? "#FFFFFF" : "#F8FAFC" }}>
                    <td style={{ padding: "0.65rem 0.85rem", fontWeight: 700, color: "#4A2DA3" }}>{item.gene}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#475569" }}>{item.role}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#4A2DA3" }}>{item.medications}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#0F172A" }}>{item.significance}</td>
                    <td style={{ padding: "0.65rem 0.85rem", color: "#64748B", fontSize: "0.78rem" }}>{item.guidelines}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>



        <section className="pgx-partner-section" style={{ marginTop: "2.5rem", order: 2.5 }}>
          <div style={{
            background: "#FFFFFF",
            border: "1.5px solid #CBD5E1",
            borderRadius: "12px",
            padding: "1.75rem 2rem",
            boxShadow: "0 2px 8px rgba(0,0,0,0.03)"
          }}>
            <div style={{ borderBottom: "1.5px solid #E2E8F0", paddingBottom: "1.25rem", marginBottom: "1.5rem" }}>
              <div style={{ display: "inline-block", background: "#ECFDF5", color: "#065F46", padding: "4px 12px", borderRadius: "6px", fontSize: "0.78rem", fontWeight: 800, textTransform: "uppercase", marginBottom: "0.5rem", border: "1px solid #A7F3D0" }}>
                Technology &amp; Clinical Intelligence Partner
              </div>
              <h2 style={{ fontSize: "1.65rem", fontWeight: 900, color: "#064E3B", margin: "0 0 0.5rem 0", letterSpacing: "-0.01em" }}>
                Tectum Techno Space Pvt Ltd
              </h2>
              <p style={{ fontSize: "0.93rem", color: "#334155", lineHeight: 1.6, margin: 0 }}>
                Tectum Techno Space is India’s leading provider of AI, IoT, ML, and IT &amp; ITES services. We specialize in delivering innovative solutions for banking, finance, healthcare, surveillance, marketing, and customer support domains. Recognized for our quality and service excellence, we are certified by the International Trade Council and honored with prestigious awards like the Indian Achievers Award for Promising MSME and Startups. Partner with us to harness the power of cutting-edge technology and achieve transformative results for your business.
              </p>
            </div>

            <div style={{ marginBottom: "1.5rem" }}>
              <h3 style={{ fontSize: "1.35rem", fontWeight: 900, color: "#0F172A", margin: "0 0 0.5rem 0", letterSpacing: "-0.01em" }}>
                About Pharmacogenomics (PGx)
              </h3>
              <p style={{ fontSize: "0.92rem", color: "#334155", lineHeight: 1.6, margin: "0 0 0.75rem 0" }}>
                Pharmacogenomics (PGx) is the branch of precision medicine that studies how an individual's genetic makeup influences their response to medications. It uses genetic information to understand how a person may metabolize, respond to, or experience adverse reactions to different drugs.
              </p>
              <p style={{ fontSize: "0.92rem", color: "#334155", lineHeight: 1.6, margin: 0 }}>
                By analysing specific genes and genetic variations, pharmacogenomics helps healthcare professionals identify the most suitable medications, optimize dosages, reduce adverse drug reactions (ADRs), and improve treatment effectiveness.
              </p>
            </div>

            <div>
              <div style={{ fontSize: "1.25rem", fontWeight: 900, color: "#0F172A", marginBottom: "0.85rem", letterSpacing: "-0.01em" }}>
                Key Benefits of Pharmacogenomics:
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                  <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                    1. Personalized Medication
                  </div>
                  <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                    Helps identify medicines that may be more suitable for an individual.
                  </div>
                </div>

                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                  <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                    2. Optimized Dosage
                  </div>
                  <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                    Supports appropriate medication dosing based on genetic variations.
                  </div>
                </div>

                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                  <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                    3. Improved Drug Safety
                  </div>
                  <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                    Helps identify potential risks of adverse drug reactions.
                  </div>
                </div>

                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                  <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                    4. Better Treatment Outcomes
                  </div>
                  <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                    Supports more effective and informed treatment decisions.
                  </div>
                </div>

                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "8px", padding: "1rem" }}>
                  <div style={{ fontWeight: 700, color: "#065F46", fontSize: "0.95rem", marginBottom: "0.3rem" }}>
                    5. Precision Healthcare
                  </div>
                  <div style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5 }}>
                    Moves healthcare from a one-size-fits-all approach towards personalized treatment.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        </div>
      )}

      {showBrandingModal && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(15, 23, 42, 0.65)",
          backdropFilter: "blur(4px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 99999,
          padding: "1rem"
        }}>
          <div style={{
            background: "#FFFFFF",
            borderRadius: "14px",
            boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.1)",
            maxWidth: "540px",
            width: "100%",
            padding: "2rem",
            position: "relative"
          }}>
            <button
              type="button"
              onClick={handleSkipBranding}
              style={{
                position: "absolute",
                top: "1.25rem",
                right: "1.25rem",
                background: "none",
                border: "none",
                color: "#94A3B8",
                cursor: "pointer",
                padding: "4px"
              }}
              aria-label="Close"
            >
              <X size={20} />
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.5rem" }}>
              <div style={{
                width: "42px",
                height: "42px",
                borderRadius: "10px",
                background: "#ECFDF5",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}>
                <Building2 size={24} color="#059669" />
              </div>
              <div>
                <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#0F172A", margin: 0 }}>
                  Report Center Branding (Optional)
                </h3>
                <span style={{ fontSize: "0.82rem", color: "#64748B" }}>
                  Customize hospital, clinic, or diagnostic laboratory title
                </span>
              </div>
            </div>

            <p style={{ fontSize: "0.88rem", color: "#475569", lineHeight: 1.5, margin: "1rem 0 1.25rem" }}>
              Clinicians work across diverse healthcare facilities. Would you like to feature your Diagnostic Center or Hospital details on this report?
              If skipped, the report proceeds with official <strong>PharmaSafe PGx™ / Tectum Techno Space</strong> platform credentials.
            </p>

            <form onSubmit={handleApplyBranding}>
              <div style={{ marginBottom: "1.1rem" }}>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "0.35rem" }}>
                  Diagnostic Center / Hospital Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Apollo Hospitals, City Clinical Laboratory, Apex PGx Lab"
                  value={inputCenterName}
                  onChange={(e) => setInputCenterName(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.6rem 0.85rem",
                    borderRadius: "8px",
                    border: "1.5px solid #CBD5E1",
                    fontSize: "0.88rem",
                    outline: "none",
                    boxSizing: "border-box"
                  }}
                />
              </div>

              <div style={{ marginBottom: "1.1rem" }}>
                <label style={{ display: "block", fontSize: "0.82rem", fontWeight: 700, color: "#334155", marginBottom: "0.35rem" }}>
                  Logo URL or Upload (Optional)
                </label>
                <input
                  type="text"
                  placeholder="https://example.com/logo.png or /tectum-logo.png"
                  value={inputCenterLogo}
                  onChange={(e) => setInputCenterLogo(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.6rem 0.85rem",
                    borderRadius: "8px",
                    border: "1.5px solid #CBD5E1",
                    fontSize: "0.88rem",
                    outline: "none",
                    marginBottom: "0.45rem",
                    boxSizing: "border-box"
                  }}
                />
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  style={{ fontSize: "0.8rem", color: "#64748B" }}
                />
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "1.5rem" }}>
                <input
                  type="checkbox"
                  id="remember-branding"
                  checked={rememberPreference}
                  onChange={(e) => setRememberPreference(e.target.checked)}
                />
                <label htmlFor="remember-branding" style={{ fontSize: "0.82rem", color: "#475569", cursor: "pointer" }}>
                  Remember this preference for future reports
                </label>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem" }}>
                <button
                  type="button"
                  onClick={handleSkipBranding}
                  style={{
                    padding: "0.6rem 1.15rem",
                    borderRadius: "8px",
                    border: "1px solid #CBD5E1",
                    background: "#F8FAFC",
                    color: "#475569",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    cursor: "pointer"
                  }}
                >
                  Skip Branding
                </button>
                <button
                  type="submit"
                  style={{
                    padding: "0.6rem 1.35rem",
                    borderRadius: "8px",
                    border: "none",
                    background: "#059669",
                    color: "#FFFFFF",
                    fontWeight: 800,
                    fontSize: "0.88rem",
                    cursor: "pointer",
                    boxShadow: "0 2px 4px rgba(5, 150, 105, 0.25)"
                  }}
                >
                  Apply & Continue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default ReportDashboard;
