






















































import React, { useState, useMemo } from "react";
import { useLocation } from "react-router-dom";
import "./DrugInfo.css";

function ResultsPage() {

  const location = useLocation();

  const {
    products = [],
    query: _query,
    alpha: _alpha,
    category: _category,
  } = location.state || {};

  const [expanded, setExpanded] = useState({});

  const stableProducts = useMemo(() => {
    return [...products];
  }, [products]);

  const toggleExpand = (index) => {

    setExpanded((prev) => ({
      ...prev,
      [index]: !prev[index],
    }));
  };

  return (

    <div className="drug-page">

      <div className="results-grid">

        {stableProducts.length === 0 ? (

          <p>No products found</p>

        ) : (

          stableProducts.map((drug, i) => {

            const sideText =
              drug.side_effects || "Not Available";

            const isLong = sideText.length > 80;

            const imageUrl =
              drug.image &&
              drug.image.startsWith("http")
                ? drug.image
                : "https://via.placeholder.com/120";

            return (

              <div
                key={drug.id || drug.name || i}
                className="drug-card"
              >

                <img
                  className="drug-image"
                  src={imageUrl}
                  alt={drug.name}
                />

                <div className="drug-card-content">

                  <div className="drug-header">

                    <h4 className="drug-name">
                      {drug.name}
                    </h4>

                  <span className={`tag ${drug.product_type?.toLowerCase()}`}>
  {drug.product_type || "UNKNOWN"}
</span>

                  </div>

                  <p>
                    <b>Generic Name :</b>{" "}
                    {drug.generic_name || "N/A"}
                  </p>

                  <p>
                    <b>Brand :</b>{" "}
                    {drug.brand || "N/A"}
                  </p>

                  <p>
                    <b>MRP :</b> ₹
                    {drug.mrp || "N/A"}
                  </p>

                  <p>
                    <b>Use :</b>{" "}
                    {drug.uses || "N/A"}
                  </p>

                  <p className="side-effects">

                    <b>Side Effects :</b>{" "}

                    {isLong && !expanded[i]
                      ? sideText.substring(0, 80) + "..."
                      : sideText}

                  </p>

                  {isLong && (

                    <span
                      className="read-more"
                      onClick={() =>
                        toggleExpand(i)
                      }
                    >
                      {expanded[i]
                        ? "Show less"
                        : "Read more"}
                    </span>

                  )}

                </div>

              </div>
            );
          })
        )}

      </div>

    </div>
  );
}

export default ResultsPage;
