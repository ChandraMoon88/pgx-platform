
// import React from "react";
// import { useNavigate } from "react-router-dom";
// import "./DrugInteraction.css";

// function DrugInteraction() {
//   const navigate = useNavigate();

//   return (  
//     <div className="interaction-page">
//       <h2 className="title">Drug Interaction</h2>

//       <div className="card-wrapper">

//         {/* Drug–Drug */}
//         <div className="interaction-card">
//           <div className="icon"></div>
//           <h3>Drug - Drug</h3>
//           <p>Check interactions between two medications to avoid side effects.</p>

//           <button onClick={() => navigate("/drug-drug")}>
//             Explore
//           </button>
//         </div>

//         {/* Drug–Food ✅ FIXED */}
//         <div className="interaction-card">
//           <div className="icon"></div>
//           <h3>Drug - Food</h3>
//           <p>Identify foods that may interfere with drug effectiveness.</p>

//           <button onClick={() => navigate("/drug-food")}>
//             Explore
//           </button>
//         </div>

//         {/* Symptoms ✅ (add route later) */}
//         <div className="interaction-card">
//           <div className="icon"></div>
//           <h3>Symptoms</h3>
//           <p>Analyze symptoms and get AI-powered medication insights.</p>

//           <button onClick={() => navigate("/symptoms")}>
//             Explore
//           </button>
//         </div>

//       </div>
//     </div>
//   );
// }

// export default DrugInteraction;
import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./DrugInteraction.css";

function DrugInteraction() {
  const navigate = useNavigate();

  // TRACK OPEN CARD
  const [openCard, setOpenCard] = useState(null);

  // TOGGLE FUNCTION
  const toggleCard = (cardName) => {
    if (openCard === cardName) {
      setOpenCard(null);
    } else {
      setOpenCard(cardName);
    }
  };

  return (
    <div className="interaction-page">
      {/* <h2 className="title">
        Drug Interaction
      </h2> */}

      <div className="card-wrapper">

        {/* DRUG DRUG */}
        <div className="interaction-card">

          <h3
            onClick={() => toggleCard("drugdrug")}
            style={{ cursor: "pointer" }}
          >
            Drug - Drug  Interaction 
          </h3>

          {openCard === "drugdrug" && (
            <>
              <p>
                Check interactions between two
                medications to avoid side effects.
              </p>

              <button
                onClick={() =>
                  navigate("/drug-drug")
                }
              >
                Explore
              </button>
            </>
          )}
        </div>

        {/* DRUG FOOD */}
        <div className="interaction-card">

          <h3
            onClick={() => toggleCard("drugfood")}
            style={{ cursor: "pointer" }}
          >
            Drug - Food  Interaction
          </h3>

          {openCard === "drugfood" && (
            <>
              <p>
                Identify foods that may
                interfere with drug
                effectiveness.
              </p>

              <button
                onClick={() =>
                  navigate("/drug-food")
                }
              >
                Explore
              </button>
            </>
          )}
        </div>

        {/* SYMPTOMS */}
        <div className="interaction-card">

          <h3
            onClick={() => toggleCard("symptoms")}
            style={{ cursor: "pointer" }}
          >
            Symptoms
          </h3>

          {openCard === "symptoms" && (
            <>
              <p>
                Analyze symptoms and get
                AI-powered medication
                insights.
              </p>

              <button
                onClick={() =>
                  navigate("/symptoms")
                }
              >
                Explore
              </button>
            </>
          )}
        </div>

      </div>
    </div>
  );
}

export default DrugInteraction;
