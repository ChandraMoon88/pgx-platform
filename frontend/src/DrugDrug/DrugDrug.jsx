



        



import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./DrugDrug.css";

function DrugDrug() {
  const navigate = useNavigate();

  const [openCard, setOpenCard] = useState(null);

  const toggleCard = (card) => {
    setOpenCard(openCard === card ? null : card);
  };

  return (
    <div className="ddi-container">
      <div className="top-line"></div>

      <h2 className="ddi-title">DRUG–DRUG INTERACTION</h2>

      <div className="ddi-cards">

        <div className="ddi-card">
          
          <div className="ddi-header">
            <div className="icon"></div>

            <h3 onClick={() => toggleCard("chronic")}>
              Chronic Disease & New Prescription
            </h3>
          </div>

          {openCard === "chronic" && (
            <div className="ddi-dropdown">
              <p>
                Check interactions for patients with chronic conditions
                when adding a new prescription.
              </p>

              <button
                className="explore-btn"
                onClick={() => navigate("/chronic")}
              >
                Explore
              </button>
            </div>
          )}
        </div>

        <div className="ddi-card">

          <div className="ddi-header">
            <div className="icon"></div>

            <h3 onClick={() => toggleCard("current")}>
              Current Prescription
            </h3>
          </div>

          {openCard === "current" && (
            <div className="ddi-dropdown">
              <p>
                Review interactions within the patient's existing
                medication list.
              </p>

              <button
                className="explore-btn"
                onClick={() => navigate("/current")}
              >
                Explore
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

export default DrugDrug;
