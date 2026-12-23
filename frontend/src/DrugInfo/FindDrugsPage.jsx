import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../api";
import { Search as SearchIcon, X, ChevronDown, ChevronUp, Pill } from "lucide-react";
import "./FindDrugsPage.css";

const CIMS_DEPARTMENTS = [
  {
    name: "1. Gastrointestinal & Hepatobiliary System",
    subs: [
      "1a. Antacids, Antireflux Agents & Antiulcerants",
      "1b. GIT Regulators, Antiflatulents & Anti-Inflammatories",
      "1c. Antispasmodics",
      "1d. Antidiarrheals",
      "1e. Laxatives, Purgatives",
      "1f. Digestives",
      "1g. Cholagogues, Cholelitholytics & Hepatic Protectors",
      "1h. Anorectal Preparations",
      "1i. Antiemetics",
      "1j. Other Gastrointestinal Drugs"
    ]
  },
  {
    name: "2. Cardiovascular & Hematopoietic System",
    subs: [
      "2a. Cardiac Drugs",
      "2b. Anti-Anginal Drugs",
      "2c. ACE Inhibitors/Direct Renin Inhibitors",
      "2d. Beta-Blockers",
      "2e. Calcium Antagonists",
      "2f. Angiotensin II Antagonists",
      "2g. Other Anthypertensives",
      "2h. Diuretics",
      "2i. Antidiuretics",
      "2j. Peripheral Vasodilators & Cerebral Activators",
      "2k. Vasoconstrictors",
      "2l. Dyslipidaemic Agents",
      "2m. Haemostatics",
      "2n. Anticoagulants, Antiplatelets & Fibrinolytics",
      "2p. Phlebitis & Varicose Preparations",
      "2q. Haemorrheologicals",
      "2r. Haematopoietic Agents",
      "2s. Other Cardiovascular Drugs"
    ]
  },
  {
    name: "3. Respiratory System",
    subs: [
      "3a. Respiratory Stimulants",
      "3b. Antiasthmatic & COPD Preparations",
      "3c. Cough & Cold Preparations",
      "3d. Nasal Decongestants & Other Nasal Preparations",
      "3e. Other Drugs Acting on the Respiratory System"
    ]
  },
  {
    name: "4. Central Nervous System",
    subs: [
      "4a. Anxiolytics",
      "4b. Hypnotics & Sedatives",
      "4c. Antidepressants",
      "4d. Antipsychotics",
      "4e. Anticonvulsants",
      "4f. Other CNS Drugs & Agents for ADHD",
      "4g. Neurodegenerative Disease Drugs",
      "4h. Antiparkinsonian Drugs",
      "4i. Antivertigo Drugs",
      "4j. Analgesics (Opioid)",
      "4k. Analgesics (Non-Opioid) & Antipyretics",
      "4l. Nonsteroidal Anti-Inflammatory Drugs (NSAIDs)",
      "4m. Drugs for Neuropathic Pain",
      "4n. Antimigraine Preparations",
      "4p. Nootropics & Neurotonics/Neurotrophics"
    ]
  },
  {
    name: "5. Musculo-Skeletal System",
    subs: [
      "5a. Disease-Modifying Anti-Rheumatic Drugs (DMARDs)",
      "5b. Hyperuricemia & Gout Preparations",
      "5c. Muscle Relaxants",
      "5d. Anti-Inflammatory Enzymes",
      "5e. Neuromuscular Disorder Drugs",
      "5f. Other Drugs Acting on Musculo-Skeletal System"
    ]
  },
  {
    name: "6. Hormones",
    subs: [
      "6a. Androgens & Related Synthetic Drugs",
      "6b. Oestrogens, Progesterones & Related Synthetic Drugs",
      "6c. Combined Sex Hormones",
      "6d. Corticosteroid Hormones",
      "6e. Trophic Hormones & Related Synthetic Drugs",
      "6f. Anabolic Agents",
      "6g. Other Drugs Affecting Hormonal Regulation"
    ]
  },
  {
    name: "8. Anti-Infectives (Systemic)",
    subs: [
      "8a. Aminoglycosides",
      "8b. Cephalosporins",
      "8c. Penicillins",
      "8d. Other Beta-Lactams",
      "8e. Chloramphenicols",
      "8f. Macrolides",
      "8g. Quinolones",
      "8h. Tetracyclines",
      "8i. Sulphonamides",
      "8j. Antibacterial Combinations",
      "8k. Other Antibiotics",
      "8l. Anti-TB Agents",
      "8m. Antileprotics",
      "8n. Antifungals",
      "8p. Antivirals",
      "8q. Anthelmintics",
      "8r. Antimalarials",
      "8s. Antiamoebics",
      "8t. Other Antiprotozoal Agents"
    ]
  },
  {
    name: "9. Oncology",
    subs: [
      "9a. Cytotoxic Chemotherapy",
      "9b. Cancer Hormone Therapy",
      "9c. Cancer Immunotherapy",
      "9d. Targeted Cancer Therapy",
      "9e. Supportive Care Therapy"
    ]
  },
  {
    name: "10. Genito-Urinary System",
    subs: [
      "10a. Preparations for Vaginal Conditions",
      "10b. Urinary Antiseptics",
      "10c. Drugs Acting on the Uterus",
      "10d. Drugs for Erectile Dysfunction & Ejaculatory Disorders",
      "10e. Drugs for Bladder & Prostate Disorders",
      "10f. Other Drugs Acting on the Genito-Urinary System"
    ]
  },
  {
    name: "11. Endocrine & Metabolic System",
    subs: [
      "11a. Insulin Preparations",
      "11b. Antidiabetic Agents",
      "11c. Thyroid Hormones",
      "11d. Antithyroid Agents",
      "11e. Anti-Obesity Agents",
      "11f. Agents Affecting Bone Metabolism",
      "11g. Other Agents Affecting Metabolism"
    ]
  },
  {
    name: "12. Allergy & Immune System",
    subs: [
      "12a. Antihistamines & Antiallergics",
      "12b. Vaccines, Antisera & Immunologicals",
      "12c. Immunosuppressants"
    ]
  },
  {
    name: "13. Nutrition",
    subs: [
      "13a. Infant Nutritional Products",
      "13b. Enteral/Nutritional Products",
      "13c. Parenteral Nutritional Products",
      "13d. Electrolytes"
    ]
  },
  {
    name: "14. Eye",
    subs: [
      "14a. Eye Anti-Infectives & Antiseptics",
      "14b. Eye Antiseptics with Corticosteroids",
      "14c. Eye Corticosteroids",
      "14d. Mydriatic Drugs",
      "14e. Miotic Drugs",
      "14f. Antiglaucoma Preparations",
      "14g. Ophthalmic Decongestants, Anesthetics, Anti-Inflammatories",
      "14h. Ophthalmic Lubricants",
      "14i. Other Eye Preparations"
    ]
  },
  {
    name: "15. Ear & Mouth / Throat",
    subs: [
      "15a. Ear Anti-Infectives & Antiseptics",
      "15b. Ear Antiseptics with Corticosteroids",
      "15c. Ear Corticosteroids",
      "15d. Other Ear Preparations",
      "15e. Preparations for Oral Ulceration & Inflammation",
      "15f. Oropharyngeal Anti-Infectives"
    ]
  },
  {
    name: "16. Dermatological Therapy",
    subs: [
      "16a. Topical Antibiotics",
      "16b. Topical Antifungals & Antiparasites",
      "16c. Topical Antivirals",
      "16d. Topical Anti-Infectives with Corticosteroids",
      "16e. Topical Corticosteroids",
      "16f. Acne Treatment Preparations",
      "16g. Topical Antihistamines/Antipruritics",
      "16h. Psoriasis, Seborrhea & Ichthyosis Preparations",
      "16i. Warts & Calluses Preparations",
      "16j. Skin Antiseptics & Disinfectants",
      "16k. Other Dermatologicals"
    ]
  },
  {
    name: "30. Vitamins & Minerals",
    subs: [
      "30a. Vitamins A, D & E",
      "30b. Vitamin B-Complex/with C",
      "30c. Vitamin C",
      "30d. Calcium/with Vitamins",
      "30e. Vitamins &/or Minerals",
      "30f. Vitamins & Minerals (Geriatric)",
      "30g. Vitamins & Minerals (Paediatric)",
      "30h. Vitamins & Minerals (Pre & Post Natal) / Antianemics"
    ]
  }
];

const ALPHABETS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").concat(["#"]);

export default function FindDrugsPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [openDeptIndex, setOpenDeptIndex] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const searchBoxRef = useRef(null);

  useEffect(() => {
    if (query.trim().length < 2) {
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setSuggestions(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Autocomplete fetch error:", err);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setShowSuggestions(false);
    if (query.trim()) {
      navigate(`/results?search=${encodeURIComponent(query.trim())}`);
    } else {
      navigate("/results");
    }
  };

  const handleSuggestionSelect = (term) => {
    setQuery(term);
    setShowSuggestions(false);
    navigate(`/results?search=${encodeURIComponent(term)}`);
  };

  const handleAlphaSelect = (letter) => {
    navigate(`/results?alpha=${letter}`);
  };

  const handleCategorySelect = (catName) => {
    navigate(`/results?category=${encodeURIComponent(catName)}`);
  };

  return (
    <div className="find-drugs-page">
      <section className="find-drugs-hero">
        <div className="find-drugs-hero-container">
          <h1 className="find-drugs-title">Find Drugs &amp; Medical Information</h1>

          <form onSubmit={handleSearchSubmit} className="find-drugs-search-form" ref={searchBoxRef}>
            <div className="search-input-group">
              <SearchIcon className="search-input-icon" size={20} />
              <input
                type="text"
                className="find-drugs-search-input"
                placeholder="Search by Drug Name, Brand Name, or Composition..."
                value={query}
                onChange={(e) => {
                  const next = e.target.value;
                  setQuery(next);
                  if (next.trim().length < 2) setSuggestions([]);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
              />
              {query && (
                <button
                  type="button"
                  className="clear-search-btn"
                  onClick={() => {
                    setQuery("");
                    setShowSuggestions(false);
                  }}
                >
                  <X size={18} />
                </button>
              )}
            </div>

            <button type="submit" className="find-drugs-search-btn">
              SEARCH
            </button>

            {showSuggestions && query.trim().length >= 2 && (
              <div className="suggestions-dropdown">
                {suggestions.length === 0 ? (
                  <div className="no-suggestion">No matching drug names found</div>
                ) : (
                  suggestions.map((item, idx) => (
                    <div
                      key={idx}
                      className="suggestion-item"
                      onClick={() => handleSuggestionSelect(item.term || item.name || item)}
                    >
                      <Pill size={14} color="#059669" />
                      <span className="suggestion-text">{item.term || item.name || item}</span>
                      {item.type && <span className="suggestion-type">({item.type})</span>}
                      {item.canonical_linked === false && (
                        <span
                          style={{
                            marginLeft: "6px",
                            fontSize: "10.5px",
                            fontFamily: "monospace",
                            padding: "1px 5px",
                            borderRadius: "4px",
                            background: "#FEF3C7",
                            color: "#92400E",
                            border: "1px solid #FCD34D",
                          }}
                        >
                          NO_LINKED_CANONICAL_DRUG
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </form>
        </div>
      </section>

      <div className="find-drugs-body-container">
        <section className="az-classification-section">
          <div className="section-header">
            <h3>Browse Drugs (A to Z)</h3>
          </div>
          <div className="az-letters-single-line">
            {ALPHABETS.map((letter) => (
              <button
                key={letter}
                className="az-letter-btn"
                onClick={() => handleAlphaSelect(letter)}
                title={`Browse drugs starting with ${letter}`}
              >
                {letter}
              </button>
            ))}
          </div>
        </section>

        <section className="dept-classification-section">
          <div className="section-header">
            <h3>Classifications</h3>
          </div>

          <div className="dept-single-col-rows">
            {CIMS_DEPARTMENTS.map((dept, index) => {
              const isOpen = openDeptIndex === index;

              return (
                <div key={index} className="dept-row-card">
                  <div
                    className="dept-row-header"
                    onClick={() => setOpenDeptIndex(isOpen ? null : index)}
                  >
                    <div className="dept-row-left">
                      <span className="dept-title">{dept.name}</span>
                    </div>

                    <div className="dept-row-actions">
                      <span className="dept-toggle-icon">
                        {isOpen ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                      </span>
                    </div>
                  </div>

                  {isOpen && dept.subs && dept.subs.length > 0 && (
                    <div className="dept-subclass-rows-container">
                      {dept.subs.map((subName, sIdx) => (
                        <div
                          key={sIdx}
                          className="dept-subclass-row"
                          onClick={() => handleCategorySelect(subName)}
                        >
                          <span className="subclass-name">• {subName}</span>
                          <span className="subclass-arrow">View →</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
