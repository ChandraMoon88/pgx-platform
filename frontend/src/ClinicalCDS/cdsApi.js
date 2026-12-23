import { apiFetch, parseApiError } from "../api";

export const LEGACY_SEED_CASE_IDS = new Set(["CDS-2026-0811", "CDS-2026-0794"]);

async function parseJsonSafe(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function fetchCdsCatalog() {
  const [specRes, testsRes, refRes] = await Promise.all([
    apiFetch("/api/cds/specialties"),
    apiFetch("/api/cds/diagnostic-tests"),
    apiFetch("/api/cds/reference-catalog"),
  ]);

  const specialtiesRaw = specRes.ok ? await parseJsonSafe(specRes) : [];
  const diagnosticTests = testsRes.ok ? await parseJsonSafe(testsRes) : [];
  const refCatalog = refRes.ok ? await parseJsonSafe(refRes) : { genes: [], alleles: [], drugs: [], release: null };

  const testCounts = {};
  for (const t of diagnosticTests || []) {
    const sid = (t.specialty_id || "").toLowerCase();
    testCounts[sid] = (testCounts[sid] || 0) + 1;
  }

  const specialties = (specialtiesRaw || [])
    .filter((s) => !s.canonical_specialty_id)
    .map((s) => ({
      ...s,
      testCount: testCounts[(s.id || "").toLowerCase()] || 0,
    }));

  return {
    specialties: specialties.length > 0 ? specialties : specialtiesRaw || [],
    diagnosticTests: diagnosticTests || [],
    genes: refCatalog?.genes || [],
    alleles: refCatalog?.alleles || [],
    drugs: refCatalog?.drugs || [],
    release: refCatalog?.release || null,
  };
}

export async function fetchCdsPatients() {
  const res = await apiFetch("/api/cds/patients");
  if (!res.ok) throw new Error("Failed to load clinical patients");
  return (await parseJsonSafe(res)) || [];
}

export async function fetchRegisteredPatients() {
  try {
    const res = await apiFetch("/api/auth/patient-list");
    if (!res.ok) return [];
    const data = await parseJsonSafe(res);
    return data?.patients || [];
  } catch {
    return [];
  }
}

export async function searchDrugsAutocomplete(query) {
  if (!query || query.trim().length < 2) return [];
  try {
    const res = await apiFetch(`/api/autocomplete?q=${encodeURIComponent(query.trim())}`);
    if (!res.ok) return [];
    return (await parseJsonSafe(res)) || [];
  } catch {
    return [];
  }
}

export async function fetchPatientBundle(patientId) {
  const [labsRes, medsRes, evalsRes, auditRes] = await Promise.all([
    apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/labs`),
    apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/medications`),
    apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/evaluations`),
    apiFetch(`/api/cds/audit-logs?patient_id=${encodeURIComponent(patientId)}&limit=50`),
  ]);

  return {
    labs: labsRes.ok ? (await parseJsonSafe(labsRes)) || [] : [],
    medications: medsRes.ok ? (await parseJsonSafe(medsRes)) || [] : [],
    evaluations: evalsRes.ok ? (await parseJsonSafe(evalsRes)) || [] : [],
    auditLogs: auditRes.ok ? (await parseJsonSafe(auditRes)) || [] : [],
  };
}

export function mapDbPatientToUiCase(patient, bundle = {}, catalog = {}) {
  const labs = bundle.labs || [];
  const meds = bundle.medications || [];
  const evaluations = bundle.evaluations || [];
  const auditLogs = bundle.auditLogs || [];
  const latestEval = evaluations[0] || null;
  const specObj = (catalog.specialties || []).find((s) => s.id === patient.specialty_id) || {
    id: patient.specialty_id || "other",
    name: patient.specialty_id || "Clinical PGx",
  };

  let caseStatus = "Draft";
  let isLocked = false;
  if (latestEval) {
    const dec = (latestEval.physician_decision || "").toLowerCase();
    if (dec === "approved") {
      caseStatus = "Approved";
      isLocked = true;
    } else if (dec === "rejected") {
      caseStatus = "Rejected";
      isLocked = true;
    } else if (dec === "pending review") {
      caseStatus = "Pending sign-off";
    }
  }

  const mappedMeds =
    meds.length > 0
      ? meds.map((m) => ({
          dbId: m.id,
          name: m.drug_name,
          brandName: "",
          dose: m.dose || "Standard",
          form: m.route || "Oral Tablet",
          frequency: m.frequency || "QD",
          rxnorm: "",
          atc: "",
          hasGuideline: true,
          assessmentRequired: true,
          confirmed: Boolean(m.is_active),
        }))
      : patient.current_drug
        ? [
            {
              name: patient.current_drug,
              brandName: "",
              dose: patient.current_dose || "Standard",
              form: "Oral Tablet",
              frequency: patient.frequency || "QD",
              rxnorm: "",
              atc: "",
              hasGuideline: true,
              assessmentRequired: true,
              confirmed: true,
            },
          ]
        : [];

  const matchedDrugMeta = (catalog.drugs || []).find(
    (d) => mappedMeds[0] && (d.name || "").toLowerCase() === mappedMeds[0].name.toLowerCase()
  );
  if (mappedMeds[0] && matchedDrugMeta) {
    mappedMeds[0].rxnorm = matchedDrugMeta.rxnorm || "";
    mappedMeds[0].atc = matchedDrugMeta.atc || "";
  }

  const testsById = {};
  for (const t of catalog.diagnosticTests || []) {
    testsById[t.id] = t;
  }

  const monitoring = [];
  const safety = [];
  for (const lab of labs) {
    const def = testsById[lab.test_id] || testsById[lab.canonical_test_id] || {};
    const unitVal = lab.unit || def.unit || "";
    const unitStatus = lab.unit_status || (String(unitVal).trim() ? "known" : "unknown");
    const entry = {
      test_id: lab.test_id,
      canonical_test_id: lab.canonical_test_id,
      specialty_id: lab.specialty_id || patient.specialty_id || "other",
      name: lab.test_name || def.name || lab.test_id,
      loinc: lab.loinc || def.loinc_code || "",
      unit: unitVal,
      unit_status: unitStatus,
      value: lab.value || "",
      status: lab.value ? "Resulted" : "Ordered",
      reference:
        def.reference_low != null || def.reference_high != null
          ? `${def.reference_low ?? ""} - ${def.reference_high ?? ""}`.trim()
          : "Clinical Ref",
      flag: lab.flag || "Normal",
      outOfRange: Boolean(lab.flag && lab.flag.toLowerCase() !== "normal"),
    };
    if ((def.category || "").toLowerCase() === "safety") {
      safety.push(entry);
    } else {
      monitoring.push(entry);
    }
  }

  const factors = Array.isArray(latestEval?.contributing_factors) ? latestEval.contributing_factors : [];
  const alts = Array.isArray(latestEval?.ranked_alternatives) ? latestEval.ranked_alternatives : [];
  const phenoFactors = factors.filter((f) => (f.title || "").toLowerCase().includes("phenoconversion"));
  const statusUpper = (latestEval?.current_drug_status || "").toUpperCase();
  const tier = statusUpper.includes("CONTRAINDICATED")
    ? "RED"
    : statusUpper.includes("ACTIONABLE") || statusUpper.includes("ADJUST") || statusUpper.includes("MODIFY")
      ? "AMBER"
      : "GREEN";

  const rel = catalog.release;
  const kbVersion = rel
    ? `${rel.release_code} (${rel.clinical_validation_status || "provisional"})`
    : "PostgreSQL Active Release";

  return {
    id: patient.id,
    isPersisted: true,
    version: "1.0",
    isLocked,
    caseStatus,
    patient: {
      name: patient.name || "",
      mrn: patient.mrn || "",
      dob: patient.date_of_birth || "",
      age: patient.age ?? "",
      sex: patient.gender || "Female",
      weight: patient.weight_kg ?? "",
      height: patient.height_cm ?? "",
      pregnancyStatus: "Not pregnant / lactating",
      ancestry: "Not recorded",
      allergies: patient.allergies || "NKDA",
      currentMeds: mappedMeds.map((m) => `${m.name} ${m.dose}`.trim()).join(", "),
      consentStatus: patient.consent_status || "Pending",
      attendingPhysician: patient.attending_physician || "",
      urgencyTier: patient.urgency_tier || "Routine",
    },
    specialty: {
      id: specObj.id,
      name: specObj.name,
      secondaries: [],
    },
    indication: {
      id: patient.indication || `${specObj.id}-general`,
      name: patient.primary_diagnosis || patient.indication || `${specObj.name} Evaluation`,
      icd10: "Z13.7",
      snomed: "405824009",
    },
    medications: mappedMeds,
    selectedTestIds: patient.selected_test_ids || [],
    labPanel: {
      genetic: [
        {
          gene: patient.gene || "Not Tested",
          method: "Clinical Molecular Assay",
          status: patient.genotype || patient.phenotype ? "Resulted" : "Pending",
          diplotype: patient.genotype || patient.variant || "Not Tested",
        },
      ],
      monitoring,
      safety,
      metadata: {
        labName: "Clinical Reference Laboratory",
        accreditation: "CAP / ISO 15189",
        methodology: "Targeted PGx Panel",
        accessionId: patient.id,
        collectionDate: (patient.created_at || "").slice(0, 10),
        resultDate: (patient.updated_at || patient.created_at || "").slice(0, 10),
      },
    },
    phenotype: {
      gene: patient.gene || "",
      diplotype: patient.genotype || patient.variant || "",
      term: patient.phenotype || "Not Tested",
      originalTerm: patient.phenotype || "Not Tested",
      overrideReason: "",
      phenoconversion: {
        detected: phenoFactors.length > 0,
        originalPhenotype: patient.phenotype || "Not Tested",
        adjustedPhenotype:
          phenoFactors.length > 0
            ? phenoFactors[0].description || "Phenoconversion Alert"
            : patient.phenotype || "Not Tested",
        interactingDrug: phenoFactors.map((p) => p.title).join("; "),
      },
    },
    decision: {
      evaluationId: latestEval?.id || null,
      geneticPhenotype: `${patient.gene || "PGx"} ${patient.phenotype || "Pending Evaluation"}`.trim(),
      guideline: {
        source: latestEval?.evidence_level || "PostgreSQL CDS Rules",
        version: rel?.cpic_version || rel?.release_code || "Active DB Release",
        strength: latestEval ? latestEval.current_drug_status : "Not Yet Evaluated",
        recommendation: latestEval
          ? `${latestEval.current_drug_action}\n\nRationale: ${latestEval.current_drug_rationale}`
          : "Click 'Run CDS Evaluation' to evaluate patient labs, genotype, medications, and active PostgreSQL PGx rules.",
      },
      riskTriage: {
        tier,
        label: latestEval?.primary_reason || "Pending CDS Evaluation",
        icon: "AlertTriangle",
        rationale: latestEval?.current_drug_rationale || "",
      },
      contributingFactors: factors,
      otherFactors: factors.map((f) => `${f.title}: ${f.description}`),
      alternatives: alts,
      missingDataPrompts: [],
    },
    signoff: {
      checklist: {
        medicationsConfirmed: caseStatus === "Approved",
        genotypeConfirmed: caseStatus === "Approved",
        labsConfirmed: caseStatus === "Approved",
        recommendationsReviewed: caseStatus === "Approved",
        overridesReviewed: caseStatus === "Approved",
      },
      reviewer:
        caseStatus === "Approved"
          ? {
              name: latestEval?.prescriber_name || patient.attending_physician || "Clinician",
              role: "Attending Clinician",
              license: "Verified",
              hospital: "Clinical Center",
              signedAt: latestEval?.decision_timestamp || patient.updated_at || "",
              signatureHash: `EVAL-${latestEval?.id || patient.id}`,
            }
          : null,
      reviewComment: latestEval?.decision_notes || "",
      rejectionReason: caseStatus === "Rejected" ? latestEval?.decision_notes || "" : "",
    },
    kbVersion,
    kbValidationStatus: rel?.clinical_validation_status || "unvalidated_provisional",
    createdAt: patient.created_at || "",
    updatedAt: patient.updated_at || "",
    auditTrail: auditLogs.map((a) => ({
      action: a.action,
      user: a.user_identity,
      reason: a.details,
      timestamp: a.created_at,
    })),
  };
}

export async function savePatientAndProtocol(uiCase) {
  const primaryMed = uiCase.medications?.[0] || {};
  const payload = {
    name: uiCase.patient?.name || "Unnamed Patient",
    mrn: uiCase.patient?.mrn || `MRN-${Date.now()}`,
    age: uiCase.patient?.age ? Number(uiCase.patient.age) : 45,
    gender: uiCase.patient?.sex || "Female",
    date_of_birth: uiCase.patient?.dob || null,
    specialty_id: uiCase.specialty?.id || "other",
    primary_diagnosis: uiCase.indication?.name || null,
    indication: uiCase.indication?.name || null,
    current_drug: primaryMed.name || null,
    current_dose: primaryMed.dose || null,
    frequency: primaryMed.frequency || null,
    allergies: uiCase.patient?.allergies || "NKDA",
    weight_kg: uiCase.patient?.weight ? Number(uiCase.patient.weight) : null,
    height_cm: uiCase.patient?.height ? Number(uiCase.patient.height) : null,
    gene: uiCase.phenotype?.gene || null,
    variant: uiCase.phenotype?.diplotype || null,
    genotype: uiCase.phenotype?.diplotype || null,
    phenotype: uiCase.phenotype?.term || null,
    clinical_implication: uiCase.phenotype?.overrideReason || null,
    attending_physician: uiCase.patient?.attendingPhysician || null,
    urgency_tier: uiCase.patient?.urgencyTier || "Routine",
  };

  let savedPatient;
  if (uiCase.isPersisted && uiCase.id) {
    const res = await apiFetch(`/api/cds/patients/${encodeURIComponent(uiCase.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await parseJsonSafe(res);
      throw new Error(err?.detail || "Failed to update patient profile");
    }
    savedPatient = await res.json();
  } else {
    const res = await apiFetch("/api/cds/patients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...payload,
        consent_status: "Granted",
        consent_version: "v2.0-api",
      }),
    });
    if (!res.ok) {
      const err = await parseJsonSafe(res);
      throw new Error(err?.detail || "Failed to create patient intake");
    }
    savedPatient = await res.json();
  }

  const pid = savedPatient.id;

  await apiFetch(`/api/cds/patients/${encodeURIComponent(pid)}/protocol`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      specialty_id: uiCase.specialty?.id || "other",
      selected_test_ids: uiCase.selectedTestIds || [],
    }),
  });

  const combinedLabs = [...(uiCase.labPanel?.safety || []), ...(uiCase.labPanel?.monitoring || [])].filter(
    (l) => l.test_id || l.name
  );
  if (combinedLabs.length > 0) {
    await apiFetch(`/api/cds/patients/${encodeURIComponent(pid)}/labs`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        labs: combinedLabs.map((l) => ({
          test_id: l.test_id || l.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          test_name: l.name,
          specialty_id: l.specialty_id || uiCase.specialty?.id || "other",
          value: String(l.value ?? ""),
          unit: l.unit || "",
          flag: l.flag || (l.outOfRange ? "Abnormal" : "Normal"),
          loinc: l.loinc || null,
        })),
      }),
    });
  }

  return savedPatient;
}

export async function runServerCdsEvaluation(patientId) {
  await apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/consent`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: "Granted", version: "clinical-cds-v2" }),
  });

  const res = await apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/evaluate-cds`, {
    method: "POST",
  });
  if (!res.ok) {
    const err = await parseJsonSafe(res);
    throw new Error(err?.detail || "CDS evaluation failed");
  }
  return res.json();
}

export async function submitPrescriberDecision(patientId, decisionPayload) {
  const res = await apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(decisionPayload),
  });
  if (!res.ok) {
    const errInfo = await parseApiError(res, "Failed to save prescriber decision.");
    const err = new Error(errInfo.message);
    err.status = res.status;
    err.code = errInfo.code;
    err.rawMessage = errInfo.rawMessage;
    err.action = errInfo.action;
    err.requestId = errInfo.requestId;
    throw err;
  }
  return res.json();
}

export async function fetchPatientReports(patientId) {
  const [consultRes, walletRes, fhirRes] = await Promise.all([
    apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/consult-report`),
    apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/wallet-card`),
    apiFetch(`/api/cds/patients/${encodeURIComponent(patientId)}/fhir-report`),
  ]);
  return {
    consult: consultRes.ok ? await parseJsonSafe(consultRes) : null,
    wallet: walletRes.ok ? await parseJsonSafe(walletRes) : null,
    fhir: fhirRes.ok ? await parseJsonSafe(fhirRes) : null,
  };
}
