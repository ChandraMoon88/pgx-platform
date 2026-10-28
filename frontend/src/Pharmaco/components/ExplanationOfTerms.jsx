import React from "react";

const TERMS = [
  { term: "Speciality", def: "Medical condition" },
  { term: "Class", def: "Chemical groups of medications" },
  { term: "Medicine", def: "Generic name of the medication" },
  { term: "Therapeutic Recommendation", def: "Information on safety and efficacy of medication" },
  { term: "Standard", def: "The medication is safe and effective at standard dose" },
  {
    term: "Lack of efficacy",
    def: "The bio-availability of medication is too low and hence is not sufficient to show response",
  },
  {
    term: "Reduced",
    def: "The bio-availability of medication is high and hence lower doses are enough to show response",
  },
  {
    term: "Increased",
    def: "The bio-availability of medication is slightly lower and hence increased dose of medication is required",
  },
  {
    term: "Toxicity",
    def: "The concentration of medication is likely to be higher in the blood and hence there is increased risk for side effects",
  },
  {
    term: "Actionable",
    def: "The genetic variant is responsible for change in efficacy, dosage, metabolism or toxicity of medication",
  },
  {
    term: "Informative",
    def: "Although genetic variant affects efficacy, dosage, metabolism or toxicity of medication, it's clinical significance is not yet fully established",
  },
];

function ExplanationOfTerms() {
  return (
    <section className="pgx-section">
      <h2 className="pgx-section-title">Explanation of terms</h2>
      <div className="pgx-terms-table">
        {TERMS.map((t) => (
          <div key={t.term} className="pgx-terms-row">
            <div className="pgx-terms-term">{t.term}</div>
            <div className="pgx-terms-def">{t.def}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default ExplanationOfTerms;
