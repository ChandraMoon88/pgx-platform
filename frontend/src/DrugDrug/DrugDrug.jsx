// import React from "react";
// import { useNavigate } from "react-router-dom";
// import "./DrugDrug.css";

// function DrugDrug() {
//   const navigate = useNavigate();

//   return (
//     <div className="ddi-container">
//       <div className="top-line"></div>

//       <h2 className="ddi-title">DRUG–DRUG INTERACTION</h2>

//       <div className="ddi-cards">
        
//         {/* Card 1 */}
//         <div
//           className="ddi-card"
//           onClick={() => navigate("/chronic")}
//         >
//           <div className="icon">🩺</div>
//           <h3>Chronic Disease & New Prescription</h3>
//           <p>
//             Check interactions for patients with chronic conditions when adding
//             a new prescription.
//           </p>
//         </div>

//         {/* Card 2 ✅ FIXED */}
//         <div
//           className="ddi-card"
//           onClick={() => navigate("/current")}   // ✅ ADD THIS
//         >
//           <div className="icon">📋</div>
//           <h3>Current Prescription</h3>
//           <p>
//             Review interactions within the patient's existing medication list.
//           </p>
//         </div>

//       </div>
//     </div>
//   );
// }

// export default DrugDrug;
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

        {/* CARD 1 */}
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

        {/* CARD 2 */}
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
