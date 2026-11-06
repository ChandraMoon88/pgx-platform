











import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import "./DrugInteraction.css";

function DrugInteraction() {
  const navigate = useNavigate();

  const [openCard, setOpenCard] = useState(null);

  const toggleCard = (cardName) => {
    if (openCard === cardName) {
      setOpenCard(null);
    } else {
      setOpenCard(cardName);
    }
  };

  return (
    <div className="interaction-page">

      <div className="card-wrapper">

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
