import React, { useState } from "react";
import { Card } from "../../components/ui/Primitives";
import { ChevronDown, ChevronUp, Pill } from "lucide-react";
import "./DrugDetailList.css";

export default function DrugDetailList({ items }) {
  const [openCards, setOpenCards] = useState({});

  if (!items || items.length === 0) return null;

  const toggleCard = (id) => {
    setOpenCards((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const clean = (val, fallback = "") => {
    if (val === null || val === undefined) return fallback;
    const s = String(val).trim().toLowerCase();
    if (s === "" || s === "null" || s === "none" || s === "undefined" || s === "nan") return fallback;
    return String(val).trim();
  };

  return (
    <div className="drug-detail-list">
      <div className="section-title-wrap">
        <h3 className="section-title">Drug Information Details ({items.length})</h3>
      </div>

      <div className="drug-detail-grid-single-col">
        {items.map((d, i) => {
          const key = d.product_id || d.product_name || i;
          const isOpen = !!openCards[key];

          const fields = [
            ["Product ID", clean(d.product_id)],
            ["Product Name", clean(d.product_name)],
            ["Marketer / Manufacturer", clean(d.marketer || d.brand)],
            ["Salt Composition", clean(d.salt_composition)],
            ["Medicine Type", clean(d.medicine_type || d.product_type)],
            ["Primary Use", clean(d.primary_use || d.uses)],
            ["Common Side Effects", clean(d.common_side_effect || d.side_effects || d.extra_info)],
            ["How it Works", clean(d.how_it_works)],
            ["Safety Advice", clean(d.safety_advise)],
            ["Alcohol Interaction", clean(d.alcoholinteraction)],
            ["Pregnancy Guidance", clean(d.pregnancyinteraction)],
            ["Lactation Guidance", clean(d.lactationinteraction)],
            ["Driving Safety", clean(d.drivinginteraction)],
            ["Kidney Interaction", clean(d.kidneyinteraction)],
            ["Liver Interaction", clean(d.liverinteraction)],
            ["Storage", clean(d.storage)],
            ["Packaging", clean(d.packaging_detail)],
            ["MRP", clean(d.mrp ? `₹ ${d.mrp}` : null)],
          ].filter(([_, val]) => val !== "");

          return (
            <Card key={key} className="drug-detail-row-card">
              <div className="drug-row-card-header" onClick={() => toggleCard(key)}>
                <div className="header-left">
                  <Pill className="pill-icon" size={20} color="#059669" />
                  <div>
                    <h4 className="drug-row-title">{d.product_name || d.name || "Unnamed Medication"}</h4>
                    {d.salt_composition && (
                      <span className="drug-row-salt">{clean(d.salt_composition)}</span>
                    )}
                  </div>
                </div>

                <div className="header-right">
                  {d.marketer && <span className="drug-row-marketer">{d.marketer}</span>}
                  <button className="toggle-details-btn" type="button">
                    {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </button>
                </div>
              </div>

              {/* Primary Highlights always visible */}
              <div className="drug-row-highlights">
                {d.primary_use && (
                  <div className="highlight-item">
                    <span className="highlight-label">Primary Use:</span>
                    <span className="highlight-value">{clean(d.primary_use || d.uses)}</span>
                  </div>
                )}
                {(d.common_side_effect || d.side_effects) && (
                  <div className="highlight-item">
                    <span className="highlight-label">Side Effects:</span>
                    <span className="highlight-value">{clean(d.common_side_effect || d.side_effects)}</span>
                  </div>
                )}
              </div>

              {/* Full Technical Specifications Collapsible */}
              {isOpen && (
                <div className="drug-row-collapsible">
                  <div className="tech-specs-table-container">
                    <table className="tech-specs-table">
                      <tbody>
                        {fields.map(([label, val], idx) => (
                          <tr key={idx}>
                            <th className="spec-label">{label}</th>
                            <td className="spec-value">{val}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
