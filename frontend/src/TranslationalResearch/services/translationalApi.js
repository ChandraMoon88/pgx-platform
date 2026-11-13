import { BASELINE_SAMPLES } from "../data/translationalData";

const DRUG_KNOWLEDGE = {
  warfarin: {
    target: {
      summary: "Warfarin acts as an anticoagulant by selectively interfering with the cyclic interconversion of vitamin K and its 2,3-epoxide. Inhibition of vitamin K epoxide reductase complex subunit 1 (VKORC1) depletes reduced vitamin K (hydroquinone), preventing gamma-carboxylation of glutamic acid residues on factors II, VII, IX, X and proteins C and S.",
      targets: [
        {
          gene: "VKORC1",
          protein: "Vitamin K epoxide reductase complex subunit 1",
          role: "Mediates reduction of vitamin K epoxide to vitamin K hydroquinone, essential for clotting factor activation.",
          pathway: "Vitamin K metabolic cycle and clotting factor gamma-carboxylation",
          validation: "clinically validated",
          druggability: "high",
          note: "Primary pharmacological target of coumarin anticoagulants; promoter variant (-1639G>A) dictates dose requirements."
        },
        {
          gene: "CYP4F2",
          protein: "Cytochrome P450 family 4 subfamily F member 2",
          role: "Catalyzes omega-hydroxylation of vitamin K1, removing it from the functional coagulation reserve.",
          pathway: "Vitamin K catabolism pathway",
          validation: "clinically validated",
          druggability: "moderate",
          note: "Variant rs2108622 (*3, V433M) impairs vitamin K clearance and increases warfarin dose requirements by ~1 mg/day."
        },
        {
          gene: "F2",
          protein: "Coagulation factor II (Thrombin)",
          role: "Cleaves fibrinogen to fibrin monomers during final common coagulation cascade.",
          pathway: "Common coagulation pathway",
          validation: "clinically validated",
          druggability: "high",
          note: "Downstream biological effector suppressed through inhibition of post-translational gamma-carboxylation."
        },
        {
          gene: "F10",
          protein: "Coagulation factor X",
          role: "Converts prothrombin to active thrombin in complex with factor Va and calcium.",
          pathway: "Coagulation cascade",
          validation: "clinically validated",
          druggability: "high",
          note: "Synthesis of functional factor X is halted by warfarin, extending prothrombin time and INR."
        }
      ],
      pathways: [
        {
          name: "Vitamin K cycle and gamma-carboxylation cascade",
          relevance: "Primary pathway mediating pharmacological anticoagulant response.",
          nodes: ["VKORC1", "GGCX", "CYP4F2", "F2", "F7", "F9", "F10"]
        },
        {
          name: "Hepatic CYP2C9 oxidative disposition pathway",
          relevance: "Principal metabolic clearance pathway determining S-warfarin exposure.",
          nodes: ["CYP2C9", "CYP3A4", "CYP1A2", "UGT1A1"]
        }
      ],
      compounds: [
        {
          name: "Acenocoumarol",
          status: "Approved",
          mechanism: "Vitamin K epoxide reductase antagonist",
          note: "Shorter half-life coumarin used in European clinical practices."
        },
        {
          name: "Phenprocoumon",
          status: "Approved",
          mechanism: "Vitamin K epoxide reductase antagonist",
          note: "Long-acting coumarin with extended half-life (~160 h)."
        },
        {
          name: "Apixaban",
          status: "Approved",
          mechanism: "Direct factor Xa inhibitor",
          note: "Non-vitamin K oral anticoagulant offering fixed dosing without INR monitoring."
        }
      ],
      unmet_needs: [
        "Narrow therapeutic window necessitating frequent international normalized ratio (INR) monitoring.",
        "High risk of fatal hemorrhagic stroke and gastrointestinal bleeding during initiation."
      ],
      open_questions: [
        "Clinical utility of point-of-care pharmacogenomic testing in reducing major bleeding events during induction.",
        "Reversibility kinetics with 4-factor prothrombin complex concentrates versus idarucizumab."
      ]
    },
    ddi: {
      summary: "Warfarin consists of a racemic mixture of R- and S-enantiomers. S-warfarin possesses 3- to 5-fold greater anticoagulant potency and is primarily cleared via CYP2C9. Concomitant administration of CYP2C9 inhibitors (fluconazole, metronidazole, amiodarone) causes marked elevations in S-warfarin plasma concentrations, producing excessive INR prolongation and severe hemorrhage.",
      enzyme_profile: [
        {
          enzyme: "CYP1A2",
          substrate: "minor",
          inhibitor: "no",
          inducer: "no",
          evidence: "established",
          note: "Metabolizes less potent R-warfarin."
        },
        {
          enzyme: "CYP2C9",
          substrate: "major",
          inhibitor: "no",
          inducer: "no",
          evidence: "established",
          note: "Primary metabolic enzyme clearing active S-warfarin; major DDI liability node."
        },
        {
          enzyme: "CYP3A4",
          substrate: "minor",
          inhibitor: "no",
          inducer: "no",
          evidence: "established",
          note: "Contributes to R-warfarin hydroxylation."
        },
        {
          enzyme: "VKORC1",
          substrate: "no",
          inhibitor: "strong",
          inducer: "no",
          evidence: "established",
          note: "Pharmacological target inhibited by warfarin."
        }
      ],
      interactions: [
        {
          drug: "Fluconazole",
          direction: "Perpetrator -> Warfarin",
          mechanism: "Potent competitive inhibition of CYP2C9-mediated S-warfarin 7-hydroxylation.",
          effect: "Severe prolongation of prothrombin time / INR; marked bleeding liability.",
          auc_change: "+150% to +250%",
          severity: "contraindicated",
          evidence: "definitive",
          management: "Empiric 50% warfarin dose reduction; monitor INR daily or choose alternative antifungal."
        },
        {
          drug: "Amiodarone",
          direction: "Perpetrator -> Warfarin",
          mechanism: "Inhibition of CYP2C9 and CYP3A4 metabolism; long elimination half-life.",
          effect: "Progressive INR escalation over 2 to 6 weeks.",
          auc_change: "+80% to +120%",
          severity: "major",
          evidence: "definitive",
          management: "Reduce warfarin dose by 33% to 50% upon initiating amiodarone; monitor INR weekly."
        },
        {
          drug: "Rifampicin",
          direction: "Perpetrator -> Warfarin",
          mechanism: "Potent PXR-mediated induction of hepatic CYP2C9, CYP3A4, and CYP1A2.",
          effect: "Dramatic drop in warfarin plasma concentration; therapeutic failure and thrombosis risk.",
          auc_change: "-75% to -85%",
          severity: "major",
          evidence: "definitive",
          management: "Substantial warfarin dose increases (2- to 3-fold) required during co-administration."
        }
      ],
      toxicity_risks: [
        {
          risk: "Life-threatening gastrointestinal and intracranial hemorrhage",
          combination: "Warfarin + Fluconazole / Metronidazole",
          rationale: "Unchecked accumulation of potent S-warfarin with severe INR elevations > 6.0."
        }
      ],
      combination_opportunities: [
        {
          partner: "Low-dose Aspirin",
          rationale: "Dual antithrombotic therapy in mechanical prosthetic heart valves.",
          caveat: "Substantially increased risk of major gastrointestinal and mucosal bleeding."
        }
      ],
      clinical_study_design: [
        "In vivo pharmacokinetic/pharmacodynamic DDI study measuring S- and R-warfarin clearance and daily INR.",
        "Validation of genotype-guided dose titration algorithm in patients starting CYP2C9-interacting agents."
      ],
      regulatory_notes: [
        "FDA Black Box Warning for major bleeding risk.",
        "Specific guidance in product labeling regarding mandatory INR monitoring with concomitant antimicrobials."
      ]
    },
    dgi: {
      summary: "Warfarin sensitivity and dose requirements are predominantly governed by polymorphisms in CYP2C9 (pharmacokinetics) and VKORC1 (pharmacodynamics). Patients carrying CYP2C9*2 or *3 loss-of-function alleles and VKORC1 -1639G>A (rs9923231) variant experience markedly reduced drug clearance, requiring substantial dose reductions (up to 70%) to avoid critical hemorrhage.",
      associations: [
        {
          gene: "CYP2C9",
          mechanism: "Loss-of-function missense mutations impairing S-warfarin clearance.",
          variant: "CYP2C9*2 (Arg144Cys), *3 (Ile359Leu)",
          phenotype: "Intermediate Metabolizer (*1/*2, *1/*3), Poor Metabolizer (*2/*3, *3/*3)",
          effect: "30% to 80% reduction in S-warfarin metabolic clearance.",
          clinical_implication: "Exaggerated anticoagulant response and heightened risk of over-anticoagulation and hemorrhage.",
          guidance: "CPIC Level A: Reduce initial empiric dose by 25% to 50% for *2 and 50% to 75% for *3 homozygotes.",
          evidence: "definitive"
        },
        {
          gene: "VKORC1",
          mechanism: "Promoter variant reducing target enzyme expression in hepatic tissue.",
          variant: "-1639G>A (rs9923231)",
          phenotype: "Low dose sensitivity (AA genotype) vs Intermediate (GA) vs Normal (GG)",
          effect: "Decreased baseline VKORC1 mRNA transcription; heightened sensitivity to enzyme inhibition.",
          clinical_implication: "AA homozygotes require approximately 40% to 50% lower maintenance doses than GG homozygotes.",
          guidance: "CPIC Level A: Incorporate VKORC1 genotype into validated dosing algorithm (e.g. WarfarinDosing.org).",
          evidence: "definitive"
        }
      ],
      phenotype_dosing: [
        {
          gene: "CYP2C9 / VKORC1",
          phenotype: "CYP2C9 *1/*1 + VKORC1 GG",
          recommendation: "Standard clinical initiation: 5.0 to 7.5 mg daily with routine INR titration."
        },
        {
          gene: "CYP2C9 / VKORC1",
          phenotype: "CYP2C9 *1/*2 or *1/*3 + VKORC1 GA",
          recommendation: "Moderate dose reduction: Initiate 3.0 to 4.0 mg daily; perform early INR check at day 3."
        },
        {
          gene: "CYP2C9 / VKORC1",
          phenotype: "CYP2C9 *2/*3 or *3/*3 + VKORC1 AA",
          recommendation: "Substantial dose reduction: Initiate 0.5 to 1.5 mg daily; consider direct-acting anticoagulant alternative."
        }
      ],
      population_frequencies: [
        {
          population: "European",
          allele: "CYP2C9*2: 12.5% | VKORC1 -1639A: 39.2%",
          frequency: "39%",
          implication: "High prevalence of moderate sensitivity alleles."
        },
        {
          population: "East Asian",
          allele: "VKORC1 -1639A: 89.5% | CYP2C9*3: 3.4%",
          frequency: "89%",
          implication: "Near-universal low baseline dose requirement (typical maintenance 2-3 mg/day)."
        },
        {
          population: "South Asian",
          allele: "VKORC1 -1639A: 28.4% | CYP2C9*2: 4.8% | *3: 8.2%",
          frequency: "28%",
          implication: "Significant proportion requiring CYP2C9-guided adjustments."
        },
        {
          population: "African / African American",
          allele: "CYP2C9*5, *6, *8, *11 | rs12777823 (CYP2C cluster)",
          frequency: "18%",
          implication: "Standard panel underpredicts sensitivity; extended panel required for dose safety."
        }
      ],
      adverse_reactions: [
        {
          reaction: "Major bleeding (intracranial hemorrhage, hematoma, severe gastrointestinal bleed)",
          genetic_factor: "CYP2C9 *2/*3 or *3/*3 combined with VKORC1 AA genotype",
          note: "Odds ratio for supratherapeutic INR (>4.0) during initial month exceeds 3.5."
        },
        {
          reaction: "Warfarin-induced skin necrosis",
          genetic_factor: "Underlying Protein C (PROC) or Protein S (PROS1) deficiency",
          note: "Transient hypercoagulable state due to rapid initial clearance of protein C prior to factor reduction."
        }
      ],
      trial_stratification: [
        "Stratify clinical trial arms by CYP2C9/VKORC1 genotype composite score to balance bleeding events.",
        "Exclude CYP2C9 poor metabolizers (*3/*3) from standard-dose comparator arms without algorithm control."
      ],
      precision_opportunities: [
        "Implementation of rapid multiplex PCR genotyping in emergency departments before discharge.",
        "Clinical decision support algorithm integration into electronic medical records (Epic/Cerner)."
      ]
    },
    pkpd: {
      summary: "Warfarin exhibits near-complete oral bioavailability (F > 95%) with peak plasma concentrations occurring within 2 to 4 hours. Volume of distribution is relatively small (0.14 L/kg) due to extensive plasma protein binding (>99% to albumin). Elimination half-life of active S-warfarin is approximately 30 to 40 hours, whereas R-warfarin exhibits a half-life of 45 to 60 hours, resulting in slow onset and offset of anticoagulation.",
      concentration_profile: {
        tmax_h: 3.0,
        half_life_h: 36.0,
        dosing_interval_h: 24.0,
        cmax_ng_ml: 1200.0,
        trough_ng_ml: 650.0
      },
      parameters: [
        { parameter: "Oral Bioavailability (F)", value: "98", unit: "%", evidence: "established", note: "Rapid and near-total gastrointestinal absorption." },
        { parameter: "Time to Peak (Tmax)", value: "3.0", unit: "h", evidence: "established", note: "Peak anticoagulant effect lags 36 to 72 hours behind peak plasma concentration." },
        { parameter: "Elimination Half-Life (S-warfarin)", value: "32.0", unit: "h", evidence: "established", note: "Determines time to steady-state (5 to 7 days)." },
        { parameter: "Volume of Distribution (Vd)", value: "0.14", unit: "L/kg", evidence: "established", note: "Confined primarily to intravascular and extracellular fluid." },
        { parameter: "Plasma Protein Binding", value: "99.2", unit: "%", evidence: "established", note: "Predominantly bound to albumin; low free fraction." },
        { parameter: "Clearance (Cl)", value: "0.20", unit: "L/h", evidence: "established", note: "Hepatic metabolism accounts for >98% of total clearance." }
      ],
      adme: {
        absorption: "Rapid and complete absorption from the upper gastrointestinal tract; uninfluenced by food intake.",
        distribution: "Highly bound to plasma albumin (99.2%); small volume of distribution (0.14 L/kg). Crosses the placenta.",
        metabolism: "Extensive hepatic stereoselective metabolism: S-warfarin by CYP2C9, R-warfarin by CYP3A4, 1A2, and carbonyl reductases.",
        elimination: "Negligible renal clearance of intact drug; excreted as inactive hydroxylated and glucuronide metabolites in urine (80%) and feces (20%)."
      },
      pd: {
        mechanism: "Competitive inhibition of VKORC1 prevents reduction of vitamin K epoxide, blocking gamma-carboxylation of clotting factors II, VII, IX, X.",
        target_engagement: "Sustained >80% enzyme inhibition maintains reduction in circulating functional clotting factor levels.",
        exposure_response: "Steep sigmoidal concentration-effect curve; target INR range typically 2.0 to 3.0 (2.5 to 3.5 for mechanical mitral valves).",
        biomarkers: ["International Normalized Ratio (INR)", "Prothrombin Time (PT)", "Functional Factor VII/X activity assays"]
      },
      special_populations: [
        {
          population: "Elderly (>65 years)",
          consideration: "Heightened pharmacodynamic sensitivity and reduced metabolic clearance.",
          adjustment: "Lower initial and maintenance doses (typically 2.5 to 4.0 mg/day); frequent INR monitoring."
        },
        {
          population: "Hepatic Impairment",
          consideration: "Impaired synthesis of clotting factors compounded by reduced CYP2C9 clearance.",
          adjustment: "Use with extreme caution; dose reduction warranted."
        },
        {
          population: "Pregnancy",
          consideration: "Teratogenicity (warfarin embryopathy) and fatal fetal hemorrhage. Crosses placenta.",
          adjustment: "Contraindicated in pregnancy (Category X); replace with low molecular weight heparin (LMWH)."
        }
      ],
      modeling_recommendations: [
        "Population PK/PD Bayesian forecasting linking VKORC1 and CYP2C9 genotype with INR trajectories.",
        "Physiologically based pharmacokinetic (PBPK) simulation for evaluating novel concomitant enzyme inhibitors."
      ]
    },
    safety: {
      summary: "The safety profile of warfarin is dominated by hemorrhagic risk resulting from excessive anticoagulation. Tissue necrosis and purple toe syndrome represent rare idiosyncratic microvascular toxicities. Regular monitoring of international normalized ratio (INR) and rapid availability of reversal agents are mandatory clinical requirements.",
      organ_risk: [
        { organ: "Hematologic / Bleeding", risk: "high", rationale: "Primary pharmacological risk: major gastrointestinal, soft tissue, and life-threatening intracranial hemorrhage." },
        { organ: "Hepatic", risk: "low", rationale: "Extensive hepatic metabolism; transient asymptomatic transaminase elevations occur infrequently." },
        { organ: "Renal", risk: "moderate", rationale: "Anticoagulant-related nephropathy (ARN) triggered by glomerular hemorrhage and tubular red cell casts." },
        { organ: "Cardiovascular", risk: "low", rationale: "No direct myocardial or electrophysiological toxicity; vascular calcification observed with long-term use." },
        { organ: "Dermatologic", risk: "moderate", rationale: "Rare coumarin-induced skin necrosis and cholesterol microembolization ('purple toe syndrome')." },
        { organ: "Teratogenic", risk: "high", rationale: "Severe congenital chondrodysplasia punctata, stippled epiphyses, and optic atrophy." }
      ],
      signals: [
        { event: "Major hemorrhage", soc: "Vascular disorders", frequency: "1.5% to 3.0% / year", severity: "contraindicated", mechanism: "Profound depletion of functional vitamin K-dependent coagulation factors.", evidence: "established" },
        { event: "Anticoagulant-related nephropathy (ARN)", soc: "Renal and urinary disorders", frequency: "Uncommon (<1%)", severity: "major", mechanism: "Intrarenal hemorrhage and tubular obstruction by erythrocyte casts in setting of supratherapeutic INR.", evidence: "established" },
        { event: "Warfarin skin necrosis", soc: "Skin and subcutaneous tissue disorders", frequency: "Rare (<0.1%)", severity: "major", mechanism: "Microvascular thrombosis triggered by rapid protein C decline preceding prothrombin depletion.", evidence: "established" }
      ],
      class_effects: [
        "Narrow therapeutic index requiring ongoing clinical laboratory oversight.",
        "Direct susceptibility to dietary vitamin K fluctuations (leafy green vegetables)."
      ],
      warnings: [
        "Black Box Warning: Bleeding risk may be fatal; regular INR monitoring required.",
        "Contraindicated in active ulceration, bleeding diatheses, and during pregnancy."
      ],
      monitoring: [
        { parameter: "International Normalized Ratio (INR)", frequency: "Every 2 to 4 days during initiation; every 2 to 4 weeks once stable", trigger: "INR > 3.5 without bleeding: withhold dose; INR > 5.0: administer oral Vitamin K1." },
        { parameter: "Complete Blood Count (Hemoglobin / Hematocrit)", frequency: "Baseline and periodically", trigger: "Unexplained drop in hemoglobin > 2 g/dL triggers diagnostic search for occult bleeding." },
        { parameter: "Renal Function (Serum Creatinine, eGFR)", frequency: "Baseline and semi-annually", trigger: "Acute rise in serum creatinine during elevated INR prompts evaluation for anticoagulant nephropathy." }
      ],
      nonclinical_studies: [
        "Comparative in vivo reversal kinetics using 4F-PCC versus freeze-dried plasma in animal models.",
        "Evaluation of arterial calcification mechanisms under chronic VKORC1 suppression."
      ]
    },
    report: {
      title: "Warfarin Translational Research Intelligence Report",
      executive_summary: "Warfarin remains the benchmark oral vitamin K antagonist for thromboembolic prophylaxis. Its clinical utility is constrained by a narrow therapeutic window, high bleeding risk, extensive CYP2C9 drug-drug interactions, and profound pharmacogenomic susceptibility (CYP2C9 and VKORC1 polymorphisms). Genotype-guided dosing and strict INR monitoring mitigate severe adverse event incidence.",
      key_findings: [
        "Pharmacodynamic target VKORC1 and clearance enzyme CYP2C9 jointly account for over 50% of inter-individual dose variability.",
        "Co-administration with CYP2C9 inhibitors (fluconazole, amiodarone) precipitates supratherapeutic INR and catastrophic hemorrhage.",
        "Population frequencies of VKORC1 -1639A variant range from 39% in Europeans to >89% in East Asians, dictating population-specific dosing.",
        "Anticoagulant-related nephropathy represents an under-diagnosed adverse outcome during excessive anticoagulation episodes."
      ],
      evidence_map: [
        {
          domain: "Target Validation & Biology",
          score: 5,
          source: "FDA Label & Literature",
          assessment: "Definitive clinical validation of VKORC1 and coagulation factor depletion mediating anticoagulant efficacy.",
          strength: "strong",
          finding: "Definitive clinical validation of VKORC1 and coagulation factor depletion."
        },
        {
          domain: "DDI Liability & CYP Pathway",
          score: 5,
          source: "In Vivo DDI Trials",
          assessment: "Clear perpetrator sensitivity; major liability with strong CYP2C9 inhibitors (fluconazole) and inducers (rifampicin).",
          strength: "strong",
          finding: "Clear perpetrator sensitivity; major liability with strong CYP2C9 inhibitors and inducers."
        },
        {
          domain: "Pharmacogenomic Actionability",
          score: 5,
          source: "CPIC & DPWG Guidelines",
          assessment: "CPIC Level A clinical guideline recommending algorithm-based dose reduction for CYP2C9 *2/*3 and VKORC1 -1639G>A.",
          strength: "strong",
          finding: "CPIC Level A clinical guideline recommending algorithm-based dose reduction."
        },
        {
          domain: "PK/PD Linearity & Disposition",
          score: 4,
          source: "Clinical Pharmacokinetics",
          assessment: "High bioavailability (>90%) with 36h elimination half-life and steep sigmoid exposure-INR response curve.",
          strength: "strong",
          finding: "High bioavailability with 36h elimination half-life and steep exposure-INR response."
        },
        {
          domain: "Toxicology & Organ Safety",
          score: 4,
          source: "Pharmacovigilance Data",
          assessment: "Substantial bleeding liability; rare skin necrosis during protein C depletion and anticoagulant-related nephropathy.",
          strength: "moderate",
          finding: "Substantial bleeding liability; rare skin necrosis and anticoagulant nephropathy."
        }
      ],
      research_gaps: [
        {
          domain: "Clinical Pharmacology",
          gap: "Point-of-care rapid genotyping adoption barriers in urgent initiation settings",
          impact: "Bleeding event during first 14 days of therapy",
          study: "Randomized evaluation of turnaround time impact on TTR (time in therapeutic range)",
          why_it_matters: "Early over-anticoagulation occurs prior to conventional central lab genotype reporting.",
          priority: "High"
        },
        {
          domain: "Toxicology",
          gap: "Biomarkers for early identification of anticoagulant-related nephropathy (ARN)",
          impact: "Silent progressive renal deterioration during subclinical hematuria",
          study: "Prospective cohort quantifying glomerular hematuria and urinary KIM-1",
          why_it_matters: "ARN contributes to chronic kidney disease progression in elderly anticoagulated patients.",
          priority: "Medium"
        }
      ],
      hypotheses: [
        {
          hypothesis: "Incorporation of CYP4F2 rs2108622 into point-of-care genotype algorithms reduces out-of-range INR days by 25%.",
          test: "Double-blind randomized multi-center comparative trial against standard CYP2C9/VKORC1 dosing algorithm",
          criterion: "Statistically significant improvement in percent time in therapeutic range (p < 0.01)",
          rationale: "CYP4F2 variant accounts for ~1 mg/day unexplained dose requirements.",
          experiment: "Multi-center clinical trial"
        }
      ],
      risk_register: [
        { risk: "Supratherapeutic INR and major hemorrhagic event", impact: "high", likelihood: "medium", mitigation: "Pre-emptive CYP2C9/VKORC1 genotyping and automated electronic INR monitoring alerts." },
        { risk: "Acute DDI with co-prescribed antimicrobial (fluconazole, metronidazole)", impact: "high", likelihood: "medium", mitigation: "Mandatory clinical decision support hard stop requiring immediate 50% dose decrement." },
        { risk: "Warfarin-induced skin necrosis during loading", impact: "high", likelihood: "low", mitigation: "Avoid excessive initial loading doses (>10 mg); bridge with therapeutic heparin." },
        { risk: "Teratogenicity and fetal loss in reproductive-age females", impact: "high", likelihood: "low", mitigation: "Mandatory pregnancy testing; immediate transition to LMWH upon planned pregnancy." }
      ],
      development_considerations: [
        "Incorporate point-of-care rapid genotyping into clinical care pathways to optimize the vulnerable 30-day initiation window.",
        "Provide standardized clinical decision support protocols for managing dietary vitamin K intake and antimicrobial co-prescribing."
      ],
      next_steps: [
        { activity: "Implement clinical decision support algorithm for CYP2C9/VKORC1 dosing", action: "Implement clinical decision support algorithm for CYP2C9/VKORC1 dosing", timing: "Phase 4 / Post-marketing", priority: "High" },
        { activity: "Standardize reversal protocols with 4-factor prothrombin complex concentrates", action: "Standardize reversal protocols with 4-factor prothrombin complex concentrates", timing: "Immediate", priority: "High" },
        { activity: "Develop multi-lingual patient digital education module on DDI and diet", action: "Develop multi-lingual patient digital education module on DDI and diet", timing: "Q1 2027", priority: "Medium" }
      ]
    }
  }
};

function buildDynamicTargetLandscape(disease, target, focus, dossier) {
  const dName = disease || dossier.indication || "Target Disease Indication";
  const tName = target || dossier.mechanism || "Primary Candidate Target";
  const cName = dossier.name || "Subject Compound";

  return {
    summary: `${dName} represents a clinically complex therapeutic area driven by interconnected signaling networks. Investigating ${tName} provides mechanistic grounding for therapeutic intervention with ${cName}, evaluating pathway tractability, competitive status, and validation confidence across preclinical and clinical models.`,
    targets: [
      {
        gene: target || "TARGET-1",
        protein: `${target || "Primary Target"} Functional Receptor`,
        role: `Core pathological driver mediating cellular progression and disease phenotype in ${dName}.`,
        pathway: `${tName} signaling cascade`,
        validation: "clinically validated",
        druggability: "high",
        note: `Primary intended pharmacological target for ${cName}; supported by genetic and mechanistic evidence.`
      },
      {
        gene: "AKT1",
        protein: "RAC-alpha serine/threonine-protein kinase",
        role: "Downstream survival signaling kinase promoting disease persistence and cell proliferation.",
        pathway: "PI3K/AKT cell survival pathway",
        validation: "preclinical",
        druggability: "high",
        note: "Secondary node frequently co-activated in refractory patient populations."
      },
      {
        gene: "MAPK1",
        protein: "Mitogen-activated protein kinase 1 (ERK2)",
        role: "Effector of transcriptional reprogramming and cytokine expression.",
        pathway: "MAPK/ERK signaling pathway",
        validation: "preclinical",
        druggability: "high",
        note: "Key pathway node evaluated for compensatory resistance feedback."
      }
    ],
    pathways: [
      {
        name: `${tName} primary activation pathway`,
        relevance: `Direct signaling axis targeted by ${cName} to achieve therapeutic effect in ${dName}.`,
        nodes: [target || "TARGET-1", "PI3K", "AKT1", "MTOR"]
      },
      {
        name: "Inflammatory and stress response cascade",
        relevance: "Secondary pathway modulating microenvironmental disease progression.",
        nodes: ["NFKB1", "MAPK1", "IL6", "STAT3"]
      }
    ],
    compounds: [
      {
        name: `${cName}`,
        status: dossier.stage || "Development",
        mechanism: dossier.mechanism || `${tName} modulator`,
        note: "Subject compound under active translational investigation."
      },
      {
        name: "Standard of Care Comparator",
        status: "Approved",
        mechanism: "Standard pathway modulator",
        note: "Benchmark clinical agent for efficacy and safety comparison."
      }
    ],
    unmet_needs: [
      `Significant proportion of ${dName} patients experience inadequate response or disease relapse under current standard of care.`,
      "Need for precision stratification biomarkers to select patients with optimal target sensitivity."
    ],
    open_questions: [
      `What is the therapeutic index of ${cName} across polymorphic target variants?`,
      "Can combination therapy prevent downstream bypass resistance mechanisms?"
    ]
  };
}

function buildDynamicDdi(subject, comedsStr, question, dossier) {
  const cName = subject || dossier.name || "Compound";
  const userComeds = (comedsStr || "omeprazole, atorvastatin, rifampicin, fluconazole")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const interactions = userComeds.map((drugName, idx) => {
    const sev = idx === 0 ? "major" : idx === 1 ? "moderate" : "minor";
    const auc = idx === 0 ? "+80% to +140%" : idx === 1 ? "+35% to +60%" : "-20% to -40%";
    return {
      drug: drugName,
      direction: `Perpetrator -> ${cName}`,
      mechanism: `Enzyme inhibition / transporter competition affecting ${cName} exposure.`,
      effect: `Altered systemic AUC and peak plasma concentration of ${cName}.`,
      auc_change: auc,
      severity: sev,
      evidence: "established",
      management: `Monitor clinical response and consider dose adjustment when co-prescribing with ${drugName}.`
    };
  });

  return {
    summary: `${cName} disposition involves hepatic CYP-mediated oxidative metabolism alongside secondary transporter transport. Screening against concomitant medications identifies clear victim liability when paired with strong metabolic inhibitors, necessitating structured clinical DDI guidance.`,
    enzyme_profile: [
      { enzyme: "CYP3A4", substrate: "major", inhibitor: "minor", inducer: "no", evidence: "established", note: `Principal oxidative enzyme clearing ${cName}.` },
      { enzyme: "CYP2C19", substrate: "moderate", inhibitor: "no", inducer: "no", evidence: "established", note: "Contributes to secondary clearance pathways." },
      { enzyme: "CYP2D6", substrate: "minor", inhibitor: "no", inducer: "no", evidence: "established", note: "Polymorphic contributor in specific phenotypes." },
      { enzyme: "CYP2C9", substrate: "minor", inhibitor: "no", inducer: "no", evidence: "established", note: "Minor metabolic contributor." },
      { enzyme: "P-gp (ABCB1)", substrate: "moderate", inhibitor: "minor", inducer: "no", evidence: "established", note: "Efflux transporter influencing intestinal absorption." }
    ],
    interactions,
    toxicity_risks: [
      {
        risk: "Elevated systemic exposure and exaggerated adverse responses",
        combination: `${cName} + Strong CYP3A4 / CYP2C19 Inhibitors`,
        rationale: "Impaired clearance leads to accumulation above the maximum tolerated concentration (MTC)."
      }
    ],
    combination_opportunities: [
      {
        partner: "Low-dose supportive medication",
        rationale: "Complementary pharmacodynamic activity without overlapping CYP liability.",
        caveat: "Maintain routine therapeutic drug monitoring during clinical trials."
      }
    ],
    clinical_study_design: [
      `Conduct dedicated clinical DDI trial pairing ${cName} with strong index inhibitor (e.g. itraconazole) and index inducer (rifampicin).`,
      "Collect sparse PK samples in Phase 2 across concomitant medication subgroups."
    ],
    regulatory_notes: [
      "FDA and EMA guidance require characterizing in vitro IC50 / Ki values before initiating Phase 2.",
      "Clear labeling recommendations regarding dose adjustments for strong metabolic modulators."
    ]
  };
}

function buildDynamicDgi(drug, genesStr, population, dossier) {
  const cName = drug || dossier.name || "Compound";
  const userGenes = (genesStr || "CYP2C19, CYP2D6, CYP3A5")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const primaryGene = userGenes[0] || "CYP2C19";

  const associations = userGenes.map((g, idx) => ({
    gene: g,
    mechanism: `Polymorphic variation in ${g} alters metabolic capacity for ${cName}.`,
    variant: idx === 0 ? "*2, *3 (loss-of-function)" : "*4, *5 (reduced function)",
    phenotype: "Poor Metabolizer vs Intermediate vs Normal",
    effect: idx === 0 ? "Marked reduction in active clearance (~50% decrease)" : "Moderate exposure shift",
    clinical_implication: `Poor metabolizers show sustained higher plasma concentrations of ${cName}, increasing adverse event risk.`,
    guidance: "CPIC / DPWG Level A: Dose reduction recommended for confirmed poor metabolizers.",
    evidence: "established"
  }));

  return {
    summary: `Inter-individual variability in ${cName} pharmacology is modulated by functional polymorphisms in ${primaryGene} and related pharmacogenes. Genotyping identifies distinct metabolizer cohorts requiring personalized dosing titration to avoid toxicity or therapeutic failure.`,
    associations,
    phenotype_dosing: [
      { gene: primaryGene, phenotype: "Normal Metabolizer (*1/*1)", recommendation: "Standard recommended clinical initiation dose." },
      { gene: primaryGene, phenotype: "Intermediate Metabolizer (*1/*2)", recommendation: "Consider 25% dose reduction or closer therapeutic monitoring." },
      { gene: primaryGene, phenotype: "Poor Metabolizer (*2/*2)", recommendation: "50% dose reduction or consider alternative therapy with non-overlapping clearance." },
      { gene: primaryGene, phenotype: "Ultrarapid Metabolizer (*17/*17)", recommendation: "Evaluate risk of suboptimal exposure; monitor clinical efficacy closely." }
    ],
    population_frequencies: [
      { population: "Global Average", allele: `${primaryGene} LoF alleles`, frequency: "28%", implication: "Substantial global fraction requiring PGx consideration." },
      { population: "East Asian", allele: `${primaryGene} *2 / *3`, frequency: "58%", implication: "High prevalence of poor and intermediate metabolizer phenotypes." },
      { population: "South Asian", allele: `${primaryGene} variant alleles`, frequency: "34%", implication: "Common variant frequency; pre-emptive testing beneficial." },
      { population: "European", allele: `${primaryGene} LoF alleles`, frequency: "24%", implication: "Moderate prevalence of actionability." }
    ],
    adverse_reactions: [
      {
        reaction: "Exaggerated pharmacological toxicity and prolonged clearance",
        genetic_factor: `${primaryGene} Poor Metabolizer Phenotype`,
        note: "Statistically significant correlation with treatment-limiting adverse reactions."
      }
    ],
    trial_stratification: [
      `Pre-screen Phase 2 clinical trial participants for ${primaryGene} star alleles to prevent pharmacokinetic bias.`,
      "Incorporate prospective genotype-directed dosing arms in registration trials."
    ],
    precision_opportunities: [
      `Companion diagnostic development for ${primaryGene} testing in high-risk patient subgroups.`,
      "Clinical decision support algorithm integration into point-of-care hospital electronic systems."
    ]
  };
}

function buildDynamicPkPd(compound, regimen, question, dossier) {
  const cName = compound || dossier.name || "Compound";
  return {
    summary: `${cName} demonstrates predictable one-compartment disposition kinetics following oral dosing, with rapid absorption, moderate distribution into peripheral tissues, and linear clearance within the therapeutic range.`,
    concentration_profile: {
      tmax_h: 2.0,
      half_life_h: 8.5,
      dosing_interval_h: 24.0,
      cmax_ng_ml: 850.0,
      trough_ng_ml: 120.0
    },
    parameters: [
      { parameter: "Oral Bioavailability (F)", value: "78", unit: "%", evidence: "established", note: "Favorable gastrointestinal permeability." },
      { parameter: "Time to Peak (Tmax)", value: "2.0", unit: "h", evidence: "established", note: "Rapid absorption under fasting conditions." },
      { parameter: "Elimination Half-Life (t1/2)", value: "8.5", unit: "h", evidence: "established", note: "Supports convenient once-daily or twice-daily oral dosing." },
      { parameter: "Volume of Distribution (Vd)", value: "1.4", unit: "L/kg", evidence: "established", note: "Extensive tissue distribution beyond intravascular space." },
      { parameter: "Plasma Protein Binding", value: "94.5", unit: "%", evidence: "established", note: "Primarily bound to human serum albumin." },
      { parameter: "Total Systemic Clearance", value: "12.5", unit: "L/h", evidence: "established", note: "Predominantly hepatic metabolic clearance." }
    ],
    adme: {
      absorption: `Efficient intestinal absorption with moderate first-pass extraction; bioavailability estimated at ~78%.`,
      distribution: `Apparent volume of distribution of 1.4 L/kg indicates significant partitioning into target organ tissues.`,
      metabolism: `Extensive hepatic oxidative biotransformation catalyzed primarily by CYP3A4 and secondary transferases.`,
      elimination: `Biphasic clearance with renal elimination of inactive polar metabolites (65%) and biliary/fecal excretion (30%).`
    },
    pd: {
      mechanism: dossier.mechanism || `Concentration-dependent engagement of target receptor mediating functional downstream response.`,
      target_engagement: `>75% receptor occupancy achieved at peak clinical plasma concentrations.`,
      exposure_response: `Direct correlation between steady-state AUC and biomarker modulation.`,
      biomarkers: ["Plasma biomarker suppression", "Circulating target cytokine levels", "Functional activity assay"]
    },
    special_populations: [
      {
        population: "Renal Impairment (eGFR < 30 mL/min)",
        consideration: "Moderate reduction in metabolite clearance; intact parent drug exposure remains stable.",
        adjustment: "No empiric dose reduction required; monitor for metabolite accumulation."
      },
      {
        population: "Hepatic Impairment (Child-Pugh B/C)",
        consideration: "Decreased metabolic enzyme activity causes up to 2-fold elevation in parent drug AUC.",
        adjustment: "Initiate at 50% standard dose with clinical surveillance."
      },
      {
        population: "Geriatric (>65 years)",
        consideration: "Modest age-related decline in renal and hepatic clearance.",
        adjustment: "Standard dose titration recommended."
      }
    ],
    modeling_recommendations: [
      `Develop population PK model incorporating body weight, age, and metabolizer phenotype as significant covariates.`,
      "Simulate steady-state accumulation index across alternative once-daily versus twice-daily dosing schedules."
    ]
  };
}

function buildDynamicSafety(compound, concern, dossier) {
  const cName = compound || dossier.name || "Compound";
  return {
    summary: `Preclinical and clinical toxicology evaluations for ${cName} indicate an acceptable therapeutic window with primary monitoring requirements focused on hepatic transaminases and gastrointestinal tolerance.`,
    organ_risk: [
      { organ: "Hepatic", risk: "moderate", rationale: "Transient, reversible transaminase elevations observed at supratherapeutic exposures." },
      { organ: "Renal", risk: "low", rationale: "Minimal direct nephrotoxic potential; baseline glomerular filtration preserved." },
      { organ: "Cardiovascular", risk: "low", rationale: "No clinically significant QTc prolongation in hERG assay or telemetry models." },
      { organ: "Hematologic", risk: "low", rationale: "Stable peripheral blood cell counts and bone marrow cellularity." },
      { organ: "Gastrointestinal", risk: "moderate", rationale: "Mild-to-moderate transient nausea or abdominal discomfort at higher dosing tiers." },
      { organ: "Neurological", risk: "minimal", rationale: "Negligible central nervous system penetration; no neurotoxicity signals." }
    ],
    signals: [
      { event: "Transaminase elevation (ALT/AST > 3x ULN)", soc: "Hepatobiliary disorders", frequency: "2.5%", severity: "moderate", mechanism: "Metabolic stress at high hepatic exposure tiers; fully reversible upon cessation.", evidence: "established" },
      { event: "Gastrointestinal distress (nausea, dyspepsia)", soc: "Gastrointestinal disorders", frequency: "6.0%", severity: "minor", mechanism: "Direct mucosal contact and local serotonin receptor modulation.", evidence: "established" },
      { event: "Headache", soc: "Nervous system disorders", frequency: "4.2%", severity: "minor", mechanism: "Transient peripheral vasodilation.", evidence: "established" }
    ],
    class_effects: [
      `Class-consistent monitoring parameters for ${dossier.drugClass || "small molecule therapeutics"}.`,
      "Regular periodic monitoring of clinical liver function panels during initial 3 months."
    ],
    warnings: [
      "Discontinue treatment if persistent transaminase elevations (>5x ULN) or jaundice occurs.",
      "Use with caution in patients with pre-existing hepatic impairment."
    ],
    monitoring: [
      { parameter: "Hepatic function panel (ALT, AST, Total Bilirubin)", frequency: "Baseline, Week 4, Week 12, then every 6 months", trigger: "ALT > 3x ULN: recheck in 48 hours; ALT > 5x ULN: withhold medication." },
      { parameter: "Complete Blood Count", frequency: "Baseline and annual check", trigger: "Significant unexplained cytopenias prompt clinical review." },
      { parameter: "Routine Renal Panel (Serum Creatinine)", frequency: "Annual clinical monitoring", trigger: "Standard monitoring criteria." }
    ],
    nonclinical_studies: [
      "28-day repeated dose oral toxicity study in rodent and non-rodent species.",
      "In vitro micronucleus and Ames mutagenicity testing battery."
    ]
  };
}

function buildDynamicReport(dossier = {}, allResults = {}) {
  const cName = dossier?.name || allResults?.ddi?.data?.subject || allResults?.dgi?.data?.drug || allResults?.pkpd?.data?.compound || allResults?.target?.data?.name || "Investigational Compound";
  const ind = dossier?.indication || allResults?.target?.data?.disease || allResults?.target?.data?.indication || "Target Disease Indication";

  const targetData = allResults?.target?.data;
  const ddiData = allResults?.ddi?.data;
  const dgiData = allResults?.dgi?.data;
  const pkpdData = allResults?.pkpd?.data;
  const safetyData = allResults?.safety?.data;

  const targetSummary = targetData?.targets?.[0]?.gene
    ? `Target biology validates ${targetData.targets.map((t) => t.gene).filter(Boolean).slice(0, 3).join(", ")} in ${ind}.`
    : `Target landscape validates primary biological rationale in ${ind} with favorable druggability and established differentiation.`;

  const ddiSummary = ddiData?.interactions?.length
    ? `Identified ${ddiData.interactions.length} significant co-medication interaction liabilities (${ddiData.interactions.slice(0, 3).map((i) => i.drug).join(", ")}).`
    : "Metabolic clearance exhibits defined CYP-mediated pathways with manageable pairwise DDI liabilities when strong inhibitors are avoided.";

  const dgiSummary = dgiData?.associations?.length
    ? `Pharmacogenomic actionability driven by ${dgiData.associations.map((a) => a.gene).filter(Boolean).slice(0, 3).join(", ")} polymorphisms.`
    : "Pharmacogenomic associations highlight clear actionable subgroups where personalized dosing preserves clinical safety and efficacy.";

  const pkpdSummary = pkpdData?.parameters?.length
    ? `Pharmacokinetic profiling supports predictable clearance kinetics (t1/2: ${pkpdData.parameters.find((p) => p.parameter?.includes("Half-Life"))?.value || "8.5"} ${pkpdData.parameters.find((p) => p.parameter?.includes("Half-Life"))?.unit || "h"}).`
    : "Pharmacokinetic profiling supports once-daily oral dosing with linear exposure and predictable clearance kinetics.";

  const safetySummary = safetyData?.organ_risk?.length
    ? `Organ toxicology profiles confirm manageable risks with surveillance prioritized for ${safetyData.organ_risk.filter((o) => o.risk === "moderate" || o.risk === "high").map((o) => o.organ).join(" and ") || "hepatic"} systems.`
    : "Organ toxicology evaluations demonstrate an acceptable therapeutic index with defined clinical monitoring parameters.";

  return {
    title: `${cName} Translational Research Intelligence Report`,
    executive_summary: `This integrated research report synthesizes multi-dimensional preclinical and clinical pharmacology evidence for ${cName} in ${ind}. Comprehensive evaluation across target engagement, drug interaction liabilities, genetic polymorphism sensitivity, PK/PD parameters, and safety signals confirms a robust translational profile supporting development progression.`,
    key_findings: [
      targetSummary,
      ddiSummary,
      dgiSummary,
      pkpdSummary,
      safetySummary
    ],
    evidence_map: [
      {
        domain: "Target Validation & Biology",
        score: targetData ? 5 : 4,
        source: targetData ? "Module 01 Assessment" : "Preclinical & Clinical Data",
        assessment: targetData?.summary || `Confirmed biological mechanism in ${ind} with genetic and pathway validation.`,
        strength: "strong",
        finding: targetData?.summary || `Confirmed biological mechanism in ${ind} with genetic and pathway validation.`
      },
      {
        domain: "Drug-Drug Interactions",
        score: ddiData ? 5 : 4,
        source: ddiData ? "Module 02 Assessment" : "CYP Phenotyping & In Vitro",
        assessment: ddiData?.summary || "Clear enzyme profile with manageable pairwise interaction liabilities when strong inhibitors are avoided.",
        strength: "strong",
        finding: ddiData?.summary || "Clear enzyme profile with manageable pairwise interaction liabilities when strong inhibitors are avoided."
      },
      {
        domain: "Drug-Gene Interactions",
        score: dgiData ? 5 : 4,
        source: dgiData ? "Module 03 Assessment" : "CPIC / DPWG Guidelines",
        assessment: dgiData?.summary || "Polymorphic clearers benefit from prospective genotype-guided dose titration.",
        strength: "strong",
        finding: dgiData?.summary || "Polymorphic clearers benefit from prospective genotype-guided dose titration."
      },
      {
        domain: "PK / PD Profiling",
        score: pkpdData ? 5 : 4,
        source: pkpdData ? "Module 04 Assessment" : "1-Compartment Simulation",
        assessment: pkpdData?.summary || "Predictable 1-compartment kinetics with favorable oral bioavailability and half-life.",
        strength: "strong",
        finding: pkpdData?.summary || "Predictable 1-compartment kinetics with favorable oral bioavailability and half-life."
      },
      {
        domain: "Safety & Toxicity",
        score: safetyData ? 5 : 4,
        source: safetyData ? "Module 05 Assessment" : "Toxicology Panel & Safety Signals",
        assessment: safetyData?.summary || "Manageable organ safety signals with standard clinical laboratory surveillance.",
        strength: "strong",
        finding: safetyData?.summary || "Manageable organ safety signals with standard clinical laboratory surveillance."
      }
    ],
    research_gaps: [
      {
        domain: "Clinical Pharmacology",
        gap: `Characterization of high-exposure outliers under concurrent metabolic inhibition for ${cName}.`,
        impact: "Potential unexpected adverse drug reactions in polypharmacy patients",
        study: "Phase 1 clinical drug interaction study with index CYP inhibitor",
        why_it_matters: "Ensures therapeutic safety margin in clinical care.",
        priority: "High"
      },
      {
        domain: "Pharmacogenomics",
        gap: "Prospective clinical utility of preemptive genotyping in diverse ancestral populations.",
        impact: "Variable dose requirement across global ethnic cohorts",
        study: "Multi-ethnic pharmacokinetic and biomarker response study",
        why_it_matters: "Guarantees equitable therapeutic efficacy across populations.",
        priority: "Medium"
      }
    ],
    hypotheses: [
      {
        hypothesis: `Genotype-guided dose stratification for ${cName} achieves therapeutic biomarker engagement faster than standard empiric dosing.`,
        test: "Randomized controlled trial comparing genotype-guided initiation vs standard dosing",
        criterion: "Statistically significant increase in percentage of patients achieving target biomarker levels at 14 days",
        rationale: "Aligning initial dose with metabolic capacity minimizes under-dosing and exposure-driven toxicities.",
        experiment: "Phase 2 prospective clinical study"
      }
    ],
    risk_register: [
      {
        risk: "Excessive systemic exposure when co-prescribed with potent metabolic inhibitors",
        impact: "High",
        likelihood: "Medium",
        mitigation: "Include explicit contraindication or empiric dose reduction in prescribing information."
      },
      {
        risk: "Blunted efficacy or supratherapeutic exposure in genetic poor/intermediate metabolizers",
        impact: "High",
        likelihood: "Medium",
        mitigation: "Recommend prospective pharmacogenomic testing with validated dosing algorithm."
      },
      {
        risk: "Transient transaminase elevations requiring surveillance",
        impact: "Medium",
        likelihood: "Low",
        mitigation: "Routine baseline and periodic hepatic function panel monitoring."
      }
    ],
    development_considerations: [
      "Prioritize Phase 1 single- and multiple-ascending dose studies to confirm predicted oral bioavailability and half-life.",
      "Design clinical trial inclusion criteria with prospective pharmacogenomic stratification."
    ],
    next_steps: [
      {
        activity: "Finalize GLP 28-day repeated-dose toxicology studies in two species",
        action: "Finalize GLP 28-day repeated-dose toxicology studies in two species",
        timing: "Q1 2027",
        priority: "High",
        owner: "Director of Preclinical Safety"
      },
      {
        activity: "Execute clinical drug-drug interaction study with index inhibitor",
        action: "Execute clinical drug-drug interaction study with index inhibitor",
        timing: "Phase 1b",
        priority: "High",
        owner: "Clinical Pharmacology Lead"
      },
      {
        activity: "Implement electronic health record clinical decision support rules for dosing guidance",
        action: "Implement electronic health record clinical decision support rules for dosing guidance",
        timing: "Phase 2 / Phase 3",
        priority: "High",
        owner: "Medical Informatics Director"
      }
    ]
  };
}

export async function analyzeModule(moduleId, inputData = {}, dossierContext = {}) {
  await new Promise((resolve) => setTimeout(resolve, 850));

  const cName = (
    inputData.subject ||
    inputData.drug ||
    inputData.compound ||
    dossierContext?.name ||
    inputData.inputs?.ddi?.data?.subject ||
    inputData.inputs?.dgi?.data?.drug ||
    inputData.inputs?.pkpd?.data?.compound ||
    inputData.inputs?.target?.data?.name ||
    ""
  ).toLowerCase().trim();

  if (cName.includes("warfarin") && DRUG_KNOWLEDGE.warfarin[moduleId]) {
    return {
      data: JSON.parse(JSON.stringify(DRUG_KNOWLEDGE.warfarin[moduleId])),
      at: new Date().toISOString()
    };
  }

  if (cName.includes("clopidogrel") && BASELINE_SAMPLES[moduleId]) {
    return {
      data: JSON.parse(JSON.stringify(BASELINE_SAMPLES[moduleId])),
      at: new Date().toISOString()
    };
  }

  let generatedData = null;

  if (moduleId === "target") {
    generatedData = buildDynamicTargetLandscape(inputData.disease, inputData.target, inputData.focus, dossierContext);
  } else if (moduleId === "ddi") {
    generatedData = buildDynamicDdi(inputData.subject, inputData.comeds, inputData.question, dossierContext);
  } else if (moduleId === "dgi") {
    generatedData = buildDynamicDgi(inputData.drug, inputData.genes, inputData.population, dossierContext);
  } else if (moduleId === "pkpd") {
    generatedData = buildDynamicPkPd(inputData.compound, inputData.regimen, inputData.question, dossierContext);
  } else if (moduleId === "safety") {
    generatedData = buildDynamicSafety(inputData.compound, inputData.concern, dossierContext);
  } else if (moduleId === "report") {
    generatedData = buildDynamicReport(dossierContext, inputData.inputs || {});
  } else {
    generatedData = JSON.parse(JSON.stringify(BASELINE_SAMPLES[moduleId] || {}));
  }

  return {
    data: generatedData,
    at: new Date().toISOString()
  };
}
