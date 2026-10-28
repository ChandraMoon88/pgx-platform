import React, { useState } from "react";
import "./DrugFood.css";
import { useNavigate } from "react-router-dom";

const DrugFood = () => {
  const navigate = useNavigate();

  const [openCard, setOpenCard] = useState(null);

  const toggleCard = (card) => {
    setOpenCard(openCard === card ? null : card);
  };

  return (
    <div className="df-container">
      <h2 className="df-title">Drug–Food Interaction</h2>

      <div className="df-card-wrapper">

        {/* Card 1 */}
        <div className="df-card">

          <div className="df-header">
            <h3 onClick={() => toggleCard("food")}>
              Food Before Medication
            </h3>
          </div>

          {openCard === "food" && (
            <div className="df-dropdown">
              <p>
                Check whether medication should be taken before or after food
                for better absorption and effectiveness.
              </p>

              <button
                className="explore-btn"
                onClick={() => navigate("/food-before-medication")}
              >
                Explore
              </button>
            </div>
          )}
        </div>

        {/* Card 2 */}
        <div className="df-card">

          <div className="df-header">
            <h3 onClick={() => toggleCard("diet")}>
              Dietary Suggestion
            </h3>
          </div>

          {openCard === "diet" && (
            <div className="df-dropdown">
              <p>
                Get personalized dietary recommendations based on medication
                and health conditions.
              </p>

              <button
                className="explore-btn"
                onClick={() => navigate("/dietary-suggestions")}
              >
                Explore
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
};

export default DrugFood;
