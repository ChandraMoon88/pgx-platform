import {
  TRANSLATIONAL_SPECIALTIES,
  ACTION_GUIDE_ITEMS,
  UNTESTED_HIGH_IMPACT_GENES,
  METHODOLOGY_AND_SCOPE,
  PEER_REVIEWED_REFERENCES,
  TERMINOLOGY_GLOSSARY,
} from "./translationalDirectoryData.js";

export const REPORT_FORMAT_OPTIONS = [
  {
    id: "standard",
    label: "Standard Report",
    shortDesc: "Dual cover pages, demographics, and clinical specialty tables",
    summaryLine: "Standard Report: Baseline Demographics Profile · Prescribing Guidance · Non-Standard Summary · Partner Profile",
  },
  {
    id: "comprehensive",
    label: "Comprehensive Report",
    shortDesc: "Hospital requisition, CPIC scores, visual spectrum gauges",
    summaryLine: "Comprehensive Report: Clinical Requisition · CPIC Activity Scores · Visual Spectrum Gauges · Genotype Appendix",
  },
  {
    id: "translational",
    label: "Translational PGx Report",
    shortDesc: "Precision consultation, 5-tier metrics, action plan & 320+ directory",
    summaryLine: "Translational PGx Report: Executive 5-Tier Metrics · PK/PD Gene Translation · Clinical Action Plan · 320+ Medication Compendium",
  },
];

const PRIORITY_CLINICAL_GUIDANCE = {
  clopidogrel: {
    drugLabel: "Clopidogrel 75 mg daily - P2Y12 Inhibitor",
    cpicTag: "CPIC: Strong / Level A",
    action: "Discontinue clopidogrel or avoid initiation. Switch to an alternative P2Y12 inhibitor not dependent on CYP2C19 activation.",
    keyMonitoring: "Clinical surveillance for ischemic symptoms or stent thrombosis. Consider P2Y12 reaction units (PRU) if available (target <208).",
    rationale: "CPIC 2022 Guideline: Loss-of-function CYP2C19 alleles (*2/*3) impair bioactivation of clopidogrel into its active thiol metabolite, markedly increasing risk of major adverse cardiovascular events after PCI.",
    alternatives: [
      "Ticagrelor 90 mg PO BID (180 mg loading dose) - preferred in most ACS/PCI patients",
      "Prasugrel 10 mg PO daily (60 mg loading dose; use 5 mg if age >=75 yrs or weight <60 kg; avoid if prior TIA/stroke)",
    ],
    patientMessage: "\"Stop or avoid clopidogrel. Your doctor will prescribe a different antiplatelet medicine (such as ticagrelor) that works reliably with your genetics to protect your heart.\"",
    ddiNote: "Concomitant omeprazole or esomeprazole further inhibits CYP2C19 activation; concurrent anticoagulation increases bleeding risk.",
    transitionStep: "Day 1 AM: Replace clopidogrel with ticagrelor 180 mg load -> 90 mg BID (or prasugrel if eligible).",
  },
  warfarin: {
    drugLabel: "Warfarin (Vitamin K Antagonist)",
    cpicTag: "CPIC: Strong / Level A",
    action: "Initiate or recalibrate using a validated pharmacogenetic dosing algorithm integrating CYP2C9 and VKORC1 genotypes.",
    keyMonitoring: "INR target 2.0-3.0. Check INR within 24-48 hours of dose initiation or adjustment until two consecutive therapeutic values, then weekly x 4 weeks.",
    rationale: "CPIC 2017 Guideline: Reduced CYP2C9 clearance (*2/*3) and/or VKORC1 -1639G>A sensitivity variants substantially alter S-warfarin dose requirements and bleeding risk.",
    alternatives: [
      "Use IWPC or Gage algorithm (warfarindosing.org) integrating age, BSA, amiodarone, CYP2C9 & VKORC1",
      "Alternative (if clinically appropriate): Consider switching to a DOAC (e.g. apixaban 5 mg BID or rivaroxaban 20 mg daily) after cardiology review",
    ],
    patientMessage: "\"Your genetics directly affect how much warfarin your body needs. Your doctor will use a specialized dosing calculation and check your INR blood clotting tests closely.\"",
    ddiNote: "Systemic NSAIDs (celecoxib, ibuprofen) and CYP2C9 inhibitors (amiodarone, fluconazole) sharply elevate major bleeding risk.",
    transitionStep: "Days 1-3: Recalibrate warfarin dose via IWPC/Gage algorithm -> Check STAT INR at 24-48h.",
  },
  simvastatin: {
    drugLabel: "Simvastatin 40 mg daily - HMG-CoA Reductase Inhibitor",
    cpicTag: "CPIC: Strong / Level A",
    action: "Discontinue or avoid simvastatin >=20-40 mg daily. Switch to a statin with lower SLCO1B1 myopathy liability.",
    keyMonitoring: "Screen for myalgia, muscle weakness, or dark urine at 2, 4, and 12 weeks. Obtain baseline CK and ALT/AST; check urgent CK if symptoms develop.",
    rationale: "CPIC 2022 Statin Guideline: SLCO1B1 c.521T>C (*5) reduces OATP1B1 hepatic uptake transporter influx, raising plasma statin exposure and increasing risk of myopathy and rhabdomyolysis.",
    alternatives: [
      "Rosuvastatin 5-10 mg PO daily (preferred lower-risk option)",
      "Pravastatin 20-40 mg PO daily or Fluvastatin (minimal SLCO1B1 dependence)",
    ],
    patientMessage: "\"Avoid high-dose simvastatin. Your genetics increase muscle exposure to this drug; your doctor can prescribe an alternative cholesterol medicine such as rosuvastatin or pravastatin.\"",
    ddiNote: "Avoid concomitant gemfibrozil, cyclosporine, or strong CYP3A4 inhibitors (clarithromycin, itraconazole) which further increase myotoxicity.",
    transitionStep: "Day 1 PM: Switch simvastatin to rosuvastatin 5-10 mg (or pravastatin) at bedtime.",
  },
  omeprazole: {
    drugLabel: "Omeprazole / PPI - Proton Pump Inhibitor",
    cpicTag: "CPIC: Moderate / Level A",
    action: "Adjust maintenance PPI dosing according to CYP2C19 metabolizer status or transition to a minimal-CYP2C19 PPI.",
    keyMonitoring: "Reassess GERD/ulcer symptom control at 2 and 4 weeks. Check serum magnesium and vitamin B12 if chronic therapy exceeds 6 months.",
    rationale: "CPIC 2020 PPI Guideline: CYP2C19 poor metabolizers experience elevated systemic exposure (consider 50% maintenance reduction), whereas rapid/ultrarapid metabolizers face subtherapeutic acid suppression.",
    alternatives: [
      "Rabeprazole 20 mg PO daily (non-enzymatic clearance pathway preferred)",
      "Famotidine 20-40 mg PO daily (H2-receptor antagonist, avoids CYP2C19 entirely)",
    ],
    patientMessage: "\"Your body clears acid-suppressing medication at an altered rate. Your doctor may adjust your dose or switch to rabeprazole for more predictable protection.\"",
    ddiNote: "Omeprazole strongly inhibits CYP2C19 and can induce phenoconversion of concurrent clopidogrel or citalopram.",
    transitionStep: "Day 1 AM: Switch omeprazole to rabeprazole 20 mg PO daily (avoids CYP2C19 inhibition).",
  },
  codeine: {
    drugLabel: "Codeine - Opioid Prodrug Analgesic",
    cpicTag: "CPIC: Strong / Level A",
    action: "Avoid codeine. Prescribe a non-opioid analgesic or alternative opioid that does not rely on CYP2D6 bioactivation.",
    keyMonitoring: "Evaluate pain control efficacy; monitor strictly for oversedation or respiratory depression if exposed.",
    rationale: "CPIC Opioid Guideline: CYP2D6 poor metabolizers fail to convert codeine to active morphine (lack of analgesia), while ultrarapid metabolizers generate dangerously high morphine concentrations.",
    alternatives: [
      "Non-opioid analgesics (Acetaminophen / topical or non-interacting NSAID where appropriate)",
      "Morphine, Hydromorphone, or Oxycodone (minimal prodrug activation dependence) if opioid required",
    ],
    patientMessage: "\"Avoid codeine. Because of how your CYP2D6 enzyme processes this drug, it may either fail to relieve pain or cause dangerous side effects.\"",
    ddiNote: "Strong CYP2D6 inhibitors (fluoxetine, paroxetine, bupropion) further block codeine bioactivation.",
    transitionStep: "Day 1 AM: Deprescribe codeine -> Transition to acetaminophen or hydromorphone/morphine if opioid analgesia needed.",
  },
  tramadol: {
    drugLabel: "Tramadol - Dual Analgesic Prodrug",
    cpicTag: "CPIC: Strong / Level A",
    action: "Avoid tramadol in CYP2D6 poor or ultrarapid metabolizers. Transition to an analgesic unaffected by CYP2D6.",
    keyMonitoring: "Monitor pain scores, CNS sedation, respiratory rate, and serotonin syndrome signs when overlapping SSRIs.",
    rationale: "CPIC Opioid Guideline: Formation of active O-desmethyltramadol depends on CYP2D6; altered function leads to treatment failure (PM) or respiratory depression (UM).",
    alternatives: [
      "Morphine or Hydromorphone (non-CYP2D6 opioid options)",
      "Non-opioid multimodal analgesia (Acetaminophen, Gabapentinoids where neuropathic)",
    ],
    patientMessage: "\"Avoid tramadol due to your CYP2D6 metabolic profile. Safer pain control alternatives are available.\"",
    ddiNote: "Avoid concurrent SSRIs/SNRIs or CYP2D6 inhibitors that elevate seizure or serotonin toxicity risks.",
    transitionStep: "Day 1 AM: Substitute tramadol with non-CYP2D6 analgesic protocol.",
  },
  tamoxifen: {
    drugLabel: "Tamoxifen - Endocrine Antineoplastic (SERM)",
    cpicTag: "CPIC: Strong / Level A",
    action: "Avoid tamoxifen in CYP2D6 poor or intermediate metabolizers where clinically feasible; consider aromatase inhibitor.",
    keyMonitoring: "Oncology review prior to endocrine switch; monitor bone mineral density and menopause status if aromatase inhibitor chosen.",
    rationale: "CPIC 2018 Tamoxifen Guideline: Impaired CYP2D6 activity decreases conversion of tamoxifen into endoxifen, lowering therapeutic efficacy against breast cancer recurrence.",
    alternatives: [
      "Aromatase inhibitor (Letrozole 2.5 mg or Anastrozole 1 mg daily) +/- ovarian suppression",
      "Higher-dose tamoxifen (40 mg/day) only if aromatase inhibitors are contraindicated",
    ],
    patientMessage: "\"Discuss endocrine options with your oncologist. Your CYP2D6 variant may reduce activation of tamoxifen into its active form.\"",
    ddiNote: "Strictly avoid strong/moderate CYP2D6 inhibitors (paroxetine, fluoxetine, bupropion) during tamoxifen therapy.",
    transitionStep: "Oncology Review: Evaluate transition to aromatase inhibitor (Letrozole/Anastrozole).",
  },
  citalopram: {
    drugLabel: "Citalopram / Escitalopram - SSRI Antidepressant",
    cpicTag: "CPIC: Strong / Level A",
    action: "Reduce starting dose by 50% (max 20 mg/day citalopram) in CYP2C19 PMs, or select non-CYP2C19 antidepressant in UM/RM.",
    keyMonitoring: "Baseline and follow-up QTc ECG monitoring in poor metabolizers; evaluate antidepressant efficacy at 4-6 weeks.",
    rationale: "CPIC SSRI Guideline: CYP2C19 PM status elevates SSRI concentration and QTc prolongation risk, while UM/RM increases clearance and relapse risk.",
    alternatives: [
      "Sertraline or Duloxetine / Mirtazapine (less impacted by rapid CYP2C19 clearance)",
      "Maximum 50% dose ceiling with QTc monitoring if SSRI is retained in PM",
    ],
    patientMessage: "\"Your body clears this antidepressant differently than average. Your doctor may choose a different dose or medication to optimize symptom control safely.\"",
    ddiNote: "Avoid combining with QT-prolonging agents (amiodarone, ondansetron, fluoroquinolones).",
    transitionStep: "Days 1-3: Cross-taper to sertraline or duloxetine / cap citalopram at 50% maintenance dose.",
  },
  amitriptyline: {
    drugLabel: "Amitriptyline / Nortriptyline - Tricyclic Antidepressant",
    cpicTag: "CPIC: Strong / Level A",
    action: "Avoid tricyclic antidepressants in CYP2D6/2C19 PM or UM profiles, or reduce starting dose by 50% with TDM.",
    keyMonitoring: "Serum TCA plasma trough levels (therapeutic window monitoring), orthostatic blood pressure, and ECG QTc.",
    rationale: "CPIC TCA Guideline: CYP2D6 and CYP2C19 variants dramatically alter parent-to-metabolite ratios, causing anticholinergic toxicity, sedation, and cardiotoxicity.",
    alternatives: [
      "Duloxetine, Venlafaxine (if CYP2D6 functional), or Gabapentin/Pregabalin for neuropathic pain",
      "SSRI alternatives for depression/anxiety",
    ],
    patientMessage: "\"Standard doses of this nerve/mood medicine carry higher side-effect risk for your genetic type. Your doctor can choose an alternative or adjust dose safely.\"",
    ddiNote: "Concurrent CYP2D6 or CYP2C19 inhibitors multiply systemic TCA levels and arrhythmia risk.",
    transitionStep: "Day 1 PM: Taper amitriptyline -> Transition to duloxetine or pregabalin as indicated.",
  },
  fluorouracil: {
    drugLabel: "5-Fluorouracil / Capecitabine - Fluoropyrimidine",
    cpicTag: "CPIC: Strong / Level A",
    action: "Reduce initial fluoropyrimidine dose by 50% in DPYD intermediate metabolizers (AS 1.0-1.5); AVOID completely in DPYD poor metabolizers (AS 0-0.5).",
    keyMonitoring: "Daily hematologic toxicity, mucositis, palmar-plantar erythrodysesthesia, and diarrhea surveillance; uridine triacetate availability.",
    rationale: "CPIC DPYD Guideline: Dihydropyrimidine dehydrogenase catabolizes >80% of 5-FU; deficiency causes severe, potentially fatal pancytopenia and mucositis.",
    alternatives: [
      "50% reduced starting dose with slow titration guided by tolerance (if IM, AS 1.0)",
      "Non-fluoropyrimidine chemotherapy regimen (if PM, AS 0)",
    ],
    patientMessage: "\"URGENT ONCOLOGY SAFETY ALERT: Your DPYD genetics markedly increase toxicity risk with 5-FU or capecitabine. Your oncologist must adjust or select an alternative regimen before administration.\"",
    ddiNote: "Avoid concurrent brivudine, sorivudine, or phenytoin overlap without strict oncology pharmacology oversight.",
    transitionStep: "Pre-Chemo Mandatory Hold: Adjust fluoropyrimidine protocol by DPYD activity score before infusion.",
  },
  azathioprine: {
    drugLabel: "Azathioprine / Mercaptopurine - Thiopurine",
    cpicTag: "CPIC: Strong / Level A",
    action: "Reduce starting dose by 30-80% in TPMT intermediate metabolizers; reduce 10-fold (3x weekly) or switch to non-thiopurine in poor metabolizers.",
    keyMonitoring: "Weekly CBC with differential for the first 8 weeks, then monthly; liver transaminases (ALT/AST).",
    rationale: "CPIC Thiopurine Guideline: TPMT deficiency shunts mercaptopurine toward cytotoxic thioguanine nucleotides (TGN), risking severe myelosuppression.",
    alternatives: [
      "Mycophenolate mofetil or Methotrexate (non-thiopurine immunosuppressants/DMARDs)",
      "Reduced-dose thiopurine (10% standard) only with strict hematology oversight",
    ],
    patientMessage: "\"Your TPMT genetic test shows slower breakdown of thiopurine medications, requiring a substantially reduced dose or alternative drug to protect your bone marrow.\"",
    ddiNote: "Concurrent allopurinol inhibits xanthine oxidase and triggers severe thiopurine pancytopenia.",
    transitionStep: "Day 1: Lower azathioprine starting dose per TPMT tier or substitute mycophenolate -> Weekly CBC.",
  },
  tacrolimus: {
    drugLabel: "Tacrolimus - Calcineurin Immunosuppressant",
    cpicTag: "CPIC: Strong / Level A",
    action: "Increase initial tacrolimus dose by 1.5x to 2.0x in CYP3A5 *1/*1 or *1/*3 Expressers; maintain standard weight-based dosing in *3/*3 Non-Expressers.",
    keyMonitoring: "Serial whole-blood tacrolimus trough levels (target per transplant protocol) every 48-72h post-initiation plus serum creatinine/electrolytes.",
    rationale: "CPIC Tacrolimus Guideline: CYP3A5 expressers exhibit rapid hepatic/intestinal tacrolimus clearance leading to subtherapeutic troughs and increased risk of acute graft rejection.",
    alternatives: [
      "Cyclosporine (less susceptible to CYP3A5 polymorphisms)",
      "TDM-guided higher starting tacrolimus (0.15-0.25 mg/kg/day divided BID)",
    ],
    patientMessage: "\"Your CYP3A5 status changes how fast you clear tacrolimus. Your transplant team uses this finding to pick the right initial dose and monitor blood drug levels.\"",
    ddiNote: "Strong CYP3A4 inhibitors (voriconazole, posaconazole, ritonavir, diltiazem) sharply raise tacrolimus levels.",
    transitionStep: "Day 1 Transplant Protocol: Titrate initial tacrolimus dose by CYP3A5 status + 48h trough check.",
  },
};

function formatRecommendationBadge(value) {
  const s = String(value || "").trim().toUpperCase();
  if (s.includes("TOXIC") || s.includes("SAFETY")) return "TOXICITY";
  if (s.includes("LACK") || s.includes("INEFFIC") || s.includes("EFFICACY")) return "INEFFICACY";
  if (s.includes("REDUC")) return "REDUCE";
  if (s.includes("INCREAS")) return "INCREASE";
  if (s.includes("REFLEX")) return "REFLEX";
  return "STANDARD";
}

function formatActionLevel(tier) {
  if (tier === 0 || tier === 4) return { label: "High Action", tone: "high" };
  if (tier === 1 || tier === 3) return { label: "Moderate Action", tone: "moderate" };
  return { label: "Standard", tone: "standard" };
}

function getClinicalGuidanceCard(medName, row, geneResult, noteText, isActiveConflict, idx) {
  const low = medName.toLowerCase();
  const presetKey = Object.keys(PRIORITY_CLINICAL_GUIDANCE).find((k) => low.includes(k));
  const preset = presetKey ? PRIORITY_CLINICAL_GUIDANCE[presetKey] : null;
  const symbol = formatRecommendationBadge(row?.recommendation || noteText?.recommendation_type || "Standard");

  const geneCallLabel = geneResult
    ? `${geneResult.gene} ${geneResult.diplotype} (${geneResult.phenotype})`
    : noteText?.gene || (row?.drug_class ? `${row.drug_class}` : "Pharmacogenetic Target");

  if (preset) {
    return {
      priorityNumber: idx + 1,
      medicine: medName,
      drugLabel: preset.drugLabel,
      geneCallLabel: `${geneCallLabel} | ${preset.cpicTag}`,
      symbol,
      severity: row?.severity || "Major",
      isActiveConflict,
      action: preset.action,
      keyMonitoring: preset.keyMonitoring,
      rationale: noteText?.summary || preset.rationale,
      alternatives: preset.alternatives,
      patientMessage: preset.patientMessage,
      ddiNote: preset.ddiNote,
      transitionStep: preset.transitionStep,
    };
  }

  const evidenceTag = row?.evidence || noteText?.evidence_level || "CPIC Actionable";
  const actionSummary =
    symbol === "TOXICITY"
      ? `Avoid ${medName} or transition to an alternative non-interacting therapy due to elevated toxicity risk.`
      : symbol === "INEFFICACY"
        ? `Avoid standard ${medName} dosing due to predicted lack of therapeutic activation/efficacy; select alternative agent.`
        : symbol === "REDUCE"
          ? `Reduce initial ${medName} starting dose (25-50%) and titrate slowly with clinical & laboratory monitoring.`
          : `Consider higher starting dose or therapeutic drug monitoring for ${medName} due to accelerated metabolism.`;

  return {
    priorityNumber: idx + 1,
    medicine: medName,
    drugLabel: `${medName} - ${row?.drug_class || "Targeted Therapy"}`,
    geneCallLabel: `${geneCallLabel} | ${evidenceTag}`,
    symbol,
    severity: row?.severity || "Moderate",
    isActiveConflict,
    action: actionSummary,
    keyMonitoring: `Evaluate clinical response, adverse symptom checklist, and laboratory safety parameters within 2-4 weeks of initiation or change.`,
    rationale: noteText?.summary || `Patient genotype profile confers altered ${geneCallLabel} pharmacokinetics/pharmacodynamics affecting ${medName}.`,
    alternatives: [
      `Consult clinical pharmacogenomics specialty table for alternative ${row?.drug_class || "regimen"} options`,
      `Verify concurrent drug interactions and hepatic/renal clearance before adjusting dose`,
    ],
    patientMessage: `"Your DNA profile affects how your body processes ${medName}. Discuss this report with your clinician before starting or altering your dose."`,
    ddiNote: `Screen concomitant strong enzyme inhibitors/inducers to prevent additive phenoconversion effects.`,
    transitionStep: `Days 1-3: Review ${medName} therapy with prescriber (${actionSummary.split(".")[0]}).`,
  };
}

export function buildTranslationalReportModel(analysis, patientInfo = {}, centerInfo = {}, activeChartMeds = []) {
  const safeAnalysis = analysis || {};
  const geneResults = Array.isArray(safeAnalysis.gene_results) ? safeAnalysis.gene_results : [];
  const fullRows = Array.isArray(safeAnalysis.full_recommendation_table) ? safeAnalysis.full_recommendation_table : [];
  const notes = Array.isArray(safeAnalysis.recommendation_notes) ? safeAnalysis.recommendation_notes : [];
  const phenoAlerts = Array.isArray(safeAnalysis.phenoconversion_alerts) ? safeAnalysis.phenoconversion_alerts : [];

  const geneMap = new Map();
  geneResults.forEach((gr) => {
    if (gr?.gene) {
      geneMap.set(gr.gene.toUpperCase(), gr);
    }
  });

  const recByDrug = new Map();
  fullRows.forEach((r) => {
    if (r?.medicine) {
      recByDrug.set(r.medicine.trim().toLowerCase(), r);
    }
  });

  const noteByDrug = new Map();
  notes.forEach((n) => {
    if (n?.drug) {
      noteByDrug.set(n.drug.trim().toLowerCase(), n);
    }
  });

  const rawMedStrings = [
    patientInfo?.currentMedications,
    ...(Array.isArray(safeAnalysis.current_medications) ? safeAnalysis.current_medications : []),
    ...(Array.isArray(activeChartMeds) ? activeChartMeds : []),
  ]
    .filter(Boolean)
    .join(",");

  const activeMedsSeen = new Set();
  const activeMeds = [];
  rawMedStrings
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter((s) => s && !s.toLowerCase().includes("none documented") && !s.toLowerCase().includes("none reported"))
    .forEach((med) => {
      const k = med.toLowerCase();
      if (!activeMedsSeen.has(k)) {
        activeMedsSeen.add(k);
        activeMeds.push(med);
      }
    });

  const findRecForDrugName = (drugLabel) => {
    const low = drugLabel.toLowerCase().trim();
    if (recByDrug.has(low)) return recByDrug.get(low);
    const cleaned = low.replace(/\(.*?\)/g, "").trim();
    if (recByDrug.has(cleaned)) return recByDrug.get(cleaned);
    for (const part of cleaned.split(/[/+]/)) {
      const token = part.trim().split(" ")[0];
      if (token && recByDrug.has(token)) return recByDrug.get(token);
      if (token === "5-fluorouracil" && recByDrug.has("fluorouracil")) return recByDrug.get("fluorouracil");
      if (token === "rifampicin" && recByDrug.has("rifampin")) return recByDrug.get("rifampin");
      if (token === "glibenclamide" && recByDrug.has("glyburide")) return recByDrug.get("glyburide");
    }
    return null;
  };

  const findPrimaryGeneResult = (geneField) => {
    const upper = String(geneField || "").toUpperCase();
    for (const [gName, gr] of geneMap.entries()) {
      if (upper.includes(gName)) {
        return gr;
      }
    }
    return null;
  };

  const directoryCoveredKeys = new Set();

  const specialties = TRANSLATIONAL_SPECIALTIES.map((spec) => {
    const items = spec.items.map((item) => {
      const lowItem = item.drug.toLowerCase();
      directoryCoveredKeys.add(lowItem);
      directoryCoveredKeys.add(lowItem.replace(/\(.*?\)/g, "").trim());
      lowItem.split(/[/+]/).forEach((p) => {
        const cleanTok = p.replace(/\(.*?\)/g, "").trim();
        if (cleanTok) directoryCoveredKeys.add(cleanTok);
      });
      if (lowItem.includes("fluorouracil")) directoryCoveredKeys.add("fluorouracil");
      if (lowItem.includes("rifampicin")) directoryCoveredKeys.add("rifampin");

      const matchedRow = findRecForDrugName(item.drug);
      const primaryGr = findPrimaryGeneResult(item.gene);

      let finalSymbol = item.symbol;
      let geneLine = `Gene: ${item.gene}`;
      let subLine = item.sub;
      let doseText = item.dose;
      let altText = item.alt;

      if (primaryGr) {
        if (primaryGr.data_available) {
          geneLine = `Gene: ${item.gene} (${primaryGr.diplotype})`;
          subLine = `${primaryGr.phenotype}`;
        } else {
          geneLine = `Gene: ${item.gene} (Default Ref: ${primaryGr.diplotype})`;
          subLine = "No variant calls in file (assumed reference)";
        }
      }

      if (matchedRow) {
        const badge = formatRecommendationBadge(matchedRow.recommendation);
        if (primaryGr && primaryGr.data_available) {
          finalSymbol = badge;
        } else if (badge !== "STANDARD") {
          finalSymbol = badge;
        } else if (item.symbol === "REFLEX") {
          finalSymbol = "REFLEX";
        }

        const matchedNote = noteByDrug.get(matchedRow.medicine.toLowerCase());
        if (matchedNote && badge !== "STANDARD") {
          doseText = matchedNote.summary;
          if (PRIORITY_CLINICAL_GUIDANCE[matchedRow.medicine.toLowerCase()]) {
            altText = PRIORITY_CLINICAL_GUIDANCE[matchedRow.medicine.toLowerCase()].alternatives[0];
          }
        }
      }

      return {
        ...item,
        symbol: finalSymbol,
        geneLine,
        subLine,
        dose: doseText,
        alt: altText,
      };
    });

    return {
      id: spec.id,
      name: spec.name,
      items,
      alertCount: items.filter((i) => i.symbol === "TOXICITY" || i.symbol === "INEFFICACY" || i.symbol === "REDUCE" || i.symbol === "INCREASE").length,
      reflexCount: items.filter((i) => i.symbol === "REFLEX").length,
    };
  });

  const extraPanelItems = [];
  fullRows.forEach((r) => {
    const mLow = (r.medicine || "").toLowerCase().trim();
    if (!mLow || directoryCoveredKeys.has(mLow)) return;
    directoryCoveredKeys.add(mLow);
    const badge = formatRecommendationBadge(r.recommendation);
    const matchedNote = noteByDrug.get(mLow);
    extraPanelItems.push({
      drug: r.medicine.charAt(0).toUpperCase() + r.medicine.slice(1),
      gene: r.specialty || "General Panel",
      sub: r.evidence || "Evaluated Clinical Panel",
      symbol: badge,
      strength: badge === "STANDARD" ? "[Strong]" : `[${r.severity || "Alert"}]`,
      drugClass: `${r.specialty} · ${r.drug_class || "Medication"}`,
      evidenceNote: `PGx Evaluated (${r.evidence || "Actionable"})`,
      dose: matchedNote?.summary || (badge === "STANDARD" ? "Standard clinical prescribing per institutional guidelines." : `Clinical modification indicated (${r.recommendation}).`),
      alt: badge === "STANDARD" ? "Standard guideline therapy appropriate." : "Consult non-standard PGx alert cross-reference.",
      geneLine: `Specialty: ${r.specialty || "General"}`,
      subLine: `Tier: ${r.tier || "Preferred"} (${r.evidence || "Informative"})`,
    });
  });

  if (extraPanelItems.length > 0) {
    specialties.push({
      id: "additional-panel",
      name: "UROLOGY & GENERAL PANEL MEDICATIONS",
      items: extraPanelItems,
      alertCount: extraPanelItems.filter((i) => i.symbol !== "STANDARD" && i.symbol !== "REFLEX").length,
      reflexCount: 0,
    });
  }

  const allDirectoryItems = specialties.flatMap((s) => s.items);
  const toxicityCount = allDirectoryItems.filter((i) => i.symbol === "TOXICITY").length;
  const inefficacyCount = allDirectoryItems.filter((i) => i.symbol === "INEFFICACY").length;
  const reducedCount = allDirectoryItems.filter((i) => i.symbol === "REDUCE").length;
  const increasedCount = allDirectoryItems.filter((i) => i.symbol === "INCREASE").length;
  const standardCount = allDirectoryItems.filter((i) => i.symbol === "STANDARD").length;
  const reflexCount = allDirectoryItems.filter((i) => i.symbol === "REFLEX").length;
  const totalEvaluated = allDirectoryItems.length;

  const nonStandardRows = fullRows.filter((r) => r.severity && r.severity !== "Minimal");
  const abnormalGeneCount = geneResults.filter((g) => g.data_available && g.tier !== 2).length;
  const genomicCollisionPts = Math.min(48, Math.max(abnormalGeneCount * 10, nonStandardRows.length * 4 + toxicityCount * 2));
  const phenoconversionPts = Math.min(28, phenoAlerts.length * 14);
  const antithromboticAlert = nonStandardRows.some((r) =>
    ["clopidogrel", "warfarin", "acenocoumarol", "fluorouracil", "capecitabine", "simvastatin"].includes((r.medicine || "").toLowerCase())
  );
  const antithromboticPts = antithromboticAlert ? 18 : Math.min(12, Math.round((reducedCount + toxicityCount) / 6));
  const mrsScore = Math.min(100, genomicCollisionPts + phenoconversionPts + antithromboticPts);
  const mrsRiskLevel = mrsScore >= 60 ? "HIGH REGIMEN BURDEN" : mrsScore >= 25 ? "MODERATE REGIMEN BURDEN" : "LOW GENOMIC BURDEN";

  const molecularGenes = geneResults.map((gr) => {
    const actionMeta = formatActionLevel(gr.tier);
    const mech = gr.gene === "VKORC1" ? "[PD]" : "[PK]";
    return {
      gene: gr.gene,
      mechanism: mech,
      diplotype: gr.data_available ? gr.diplotype : `${gr.diplotype} (Assumed)`,
      phenotype: gr.activity_score != null ? `${gr.phenotype} (AS: ${gr.activity_score})` : gr.phenotype,
      tier: "CPIC Tier 1",
      actionLevel: gr.data_available ? actionMeta.label : "No Call (Ref Assumed)",
      actionTone: gr.data_available ? actionMeta.tone : "standard",
      dataAvailable: Boolean(gr.data_available),
      testedAlleles: Array.isArray(gr.tested_alleles) ? gr.tested_alleles : [],
      detectedCount: Array.isArray(gr.detected_variants) ? gr.detected_variants.length : 0,
    };
  });

  const testedTargets = molecularGenes
    .filter((g) => g.dataAvailable)
    .map((g) => ({
      gene: g.gene,
      alleles: g.testedAlleles.length ? g.testedAlleles.join(", ") : "Core panel alleles",
      status: `${g.phenotype} (${g.diplotype})`,
    }));

  const untestedTargets = [
    ...molecularGenes
      .filter((g) => !g.dataAvailable)
      .map((g) => ({
        gene: g.gene,
        alleles: g.testedAlleles.length ? g.testedAlleles.join(", ") : "Targeted panel SNPs",
        risk: "No variant calls present in uploaded genome file; absence of calls does NOT rule out rare variants.",
      })),
    ...UNTESTED_HIGH_IMPACT_GENES,
  ];

  const activeConflicts = [];
  activeMeds.forEach((medName, idx) => {
    const matchedRow = findRecForDrugName(medName);
    const medLower = medName.toLowerCase();
    const phenoMatch = phenoAlerts.find(
      (a) =>
        (a?.medication && a.medication.toLowerCase() === medLower) ||
        (a?.perpetrator && a.perpetrator.toLowerCase() === medLower)
    );
    if ((matchedRow && matchedRow.severity && matchedRow.severity !== "Minimal") || phenoMatch) {
      const matchedNote = matchedRow?.medicine ? noteByDrug.get(matchedRow.medicine.toLowerCase()) : null;
      const relatedGene = matchedNote?.gene ? geneMap.get(matchedNote.gene.split(" ")[0].toUpperCase()) : null;
      activeConflicts.push(
        getClinicalGuidanceCard(medName, matchedRow, relatedGene, matchedNote, true, idx)
      );
    }
  });

  const genotypePriorityDirectives = [];
  if (activeConflicts.length > 0) {
    activeConflicts.forEach((c) => genotypePriorityDirectives.push(c));
  } else {
    const sortedAlerts = [...nonStandardRows].sort((a, b) => {
      if (a.severity === b.severity) return 0;
      return a.severity === "Major" ? -1 : 1;
    });
    const chosenMeds = sortedAlerts.slice(0, 4);
    chosenMeds.forEach((row, idx) => {
      const matchedNote = noteByDrug.get((row.medicine || "").toLowerCase());
      const relatedGene = matchedNote?.gene ? geneMap.get(matchedNote.gene.split(" ")[0].toUpperCase()) : null;
      genotypePriorityDirectives.push(
        getClinicalGuidanceCard(row.medicine, row, relatedGene, matchedNote, false, idx)
      );
    });
  }

  const actionGuideRows = ACTION_GUIDE_ITEMS.map((item) => {
    if (!item.testedInPanel) {
      return {
        drug: item.drug,
        use: item.use,
        geneStatus: `${item.gene} (Not Tested)`,
        tag: item.tag || "[Not Tested in Panel]",
        categoryCode: "5. NOT TESTED",
        categoryTone: "reflex",
        plainTitle: item.plainTitle,
        plainDesc: item.plainDesc,
        action: item.defaultAction,
        saferOption: item.saferOption,
        strength: item.strength,
        evidence: item.evidence,
      };
    }

    const primaryGene = geneMap.get((item.matchGenes?.[0] || "").toUpperCase());
    const secondaryGene = item.matchGenes?.[1] ? geneMap.get(item.matchGenes[1].toUpperCase()) : null;
    const matchedRow = findRecForDrugName(item.matchDrug || item.drug);
    const matchedNote = item.matchDrug ? noteByDrug.get(item.matchDrug.toLowerCase()) : null;

    let diplotypeLabel = item.gene;
    if (primaryGene && secondaryGene) {
      diplotypeLabel = `${item.gene} (${primaryGene.gene}: ${primaryGene.diplotype} | ${secondaryGene.gene}: ${secondaryGene.diplotype})`;
    } else if (primaryGene) {
      diplotypeLabel = `${primaryGene.gene} (${primaryGene.diplotype})`;
    }

    const anyAvailable = primaryGene?.data_available || secondaryGene?.data_available;
    if (!anyAvailable && !matchedRow) {
      return {
        drug: item.drug,
        use: item.use,
        geneStatus: `${diplotypeLabel} - No Panel Call`,
        tag: "[Reflex Verification Advised]",
        categoryCode: "5. NOT TESTED",
        categoryTone: "reflex",
        plainTitle: "No direct calls recorded in uploaded genomic file.",
        plainDesc: `Reference status (*1/*1) assumed per missing-SNP default rule. Verify targeted ${item.gene} genotyping before high-risk therapy.`,
        action: "Confirm gene status or apply standard clinical monitoring.",
        saferOption: item.saferOption,
        strength: "[Reflex]",
        evidence: item.evidence,
      };
    }

    const recType = formatRecommendationBadge(matchedRow?.recommendation || "Standard");
    let categoryCode = "4. TESTED NORMAL";
    let categoryTone = "standard";
    let plainTitle = "Tested Normal: Standard response expected.";
    let plainDesc = `Your genetics indicate typical ${item.gene} enzymatic response for ${item.drug.split("(")[0].trim()}. Standard guideline dosing applies.`;
    let action = "Standard dosing safe. Normal response expected.";

    if (recType === "TOXICITY" || recType === "INEFFICACY") {
      categoryCode = "1. AVOID";
      categoryTone = "avoid";
      plainTitle =
        recType === "TOXICITY"
          ? "High Toxicity Risk: Elevated adverse effect susceptibility."
          : "Reduced Activation / Efficacy Risk: Altered response expected.";
      plainDesc = matchedNote?.summary || `Your ${primaryGene?.phenotype || "altered"} genotype impairs safe or effective response with this medication.`;
      action = recType === "TOXICITY" ? "Avoid medicine or select safer alternative due to toxicity liability." : "Avoid standard therapy due to risk of reduced efficacy.";
    } else if (recType === "REDUCE") {
      categoryCode = "2. REDUCE DOSE";
      categoryTone = "reduce";
      plainTitle = "Slower Clearance / Increased Sensitivity: Lower dose needed.";
      plainDesc = matchedNote?.summary || `Your body clears or responds more strongly to ${item.drug.split("(")[0].trim()}. Starting at a reduced dose reduces adverse side-effect risk.`;
      action = "Initiate at reduced starting dose or adjust with monitoring.";
    } else if (recType === "INCREASE") {
      categoryCode = "3. INCREASE DOSE";
      categoryTone = "increase";
      plainTitle = "Rapid Metabolism / Clearance: Higher dose may be required.";
      plainDesc = matchedNote?.summary || `Faster enzyme activity reduces plasma drug levels; higher initial dosing or an alternative may be needed.`;
      action = "Consider increased starting dose or alternative non-CYP agent.";
    }

    return {
      drug: item.drug,
      use: item.use,
      geneStatus: diplotypeLabel,
      tag: isDrugInList(item.drug, activeMeds) ? "[Active Rx]" : "[Tested Future Precaution]",
      categoryCode,
      categoryTone,
      plainTitle,
      plainDesc,
      action,
      saferOption: item.saferOption,
      strength: item.strength,
      evidence: item.evidence,
    };
  });

  const sortedActionGuide = [...actionGuideRows].sort((a, b) => {
    const order = { avoid: 0, reduce: 1, increase: 2, standard: 3, reflex: 4 };
    const diff = (order[a.categoryTone] ?? 5) - (order[b.categoryTone] ?? 5);
    return diff !== 0 ? diff : a.drug.localeCompare(b.drug);
  });

  const pName = patientInfo?.patientName || patientInfo?.name || "Patient";
  const ageStr = patientInfo?.age ? `${patientInfo.age} yo` : "Adult";
  const genderStr = patientInfo?.gender || patientInfo?.sex || "Unspecified";
  const mrnStr = patientInfo?.sample_id || patientInfo?.patientId || patientInfo?.mrn || patientInfo?.id || "PGX-REF-2026";
  const clinicianName = patientInfo?.ordering_physician || patientInfo?.referringDoctor || centerInfo?.clinicianName || "Attending Clinician";
  const specimenStr = patientInfo?.specimen_type || patientInfo?.specimen || "EDTA Whole Blood / DNA Export";
  const ancestryStr = patientInfo?.ancestry || "Multi-Ethnic Clinical Cohort";
  const indicationStr = patientInfo?.indication || patientInfo?.clinicalIndication || "Comprehensive Pharmacogenomic Clinical Decision Support";
  const organModulatorsStr = patientInfo?.organModulators || "Renal & Hepatic Baseline Assumed Normal · Evaluate Organ Clearance Clinical History";
  const reportDate = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return {
    patientMeta: {
      patientName: pName,
      mrn: mrnStr,
      ageSex: `${ageStr} / ${genderStr}`,
      physician: clinicianName,
      specimen: specimenStr,
      ancestry: ancestryStr,
      indication: indicationStr,
      organModulators: organModulatorsStr,
      activeRxText: activeMeds.length > 0 ? activeMeds.join(", ") : "None Reported",
      activeMeds,
      reportDate,
      reportId: `PGX-${String(mrnStr).replace(/[^A-Z0-9-]/gi, "")}`,
      formatLabel: safeAnalysis.format_label || "Clinical Genotype File",
      variantsDetected: safeAnalysis.variants_detected ?? 0,
      panelSize: safeAnalysis.panel_size ?? 39,
    },
    metrics: {
      toxicityCount,
      inefficacyCount,
      reducedCount,
      increasedCount,
      standardCount,
      reflexCount,
      totalEvaluated,
      actionableAlertsTotal: nonStandardRows.length,
    },
    mrs: {
      score: mrsScore,
      riskLevel: mrsRiskLevel,
      genomicCollisionPts,
      phenoconversionPts,
      antithromboticPts,
    },
    activeRxBanner:
      activeConflicts.length > 0
        ? {
            hasConflicts: true,
            text: `[ALERT] ${activeConflicts.length} active prescription pharmacogenomic or phenoconversion conflict(s) detected. Review Immediate Clinical Action Plan below.`,
          }
        : {
            hasConflicts: false,
            text: "[OK] No active prescription collisions detected. Standard clinical surveillance recommended for active medications.",
          },
    priorityDirectives: genotypePriorityDirectives,
    phenoconversionAlerts: phenoAlerts,
    pediatricNotice: safeAnalysis.pediatric_notice || null,
    molecularGenes,
    testedTargets,
    untestedTargets,
    actionGuideRows: sortedActionGuide,
    specialties,
    methodology: METHODOLOGY_AND_SCOPE,
    references: PEER_REVIEWED_REFERENCES,
    glossary: TERMINOLOGY_GLOSSARY,
  };
}

function isDrugInList(drugLabel, medList) {
  if (!medList || medList.length === 0) return false;
  const tokens = drugLabel
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .split(/[/+,]/)
    .map((t) => t.trim())
    .filter((t) => t.length > 3);
  return medList.some((m) => {
    const ml = m.toLowerCase();
    return tokens.some((tok) => ml.includes(tok));
  });
}
