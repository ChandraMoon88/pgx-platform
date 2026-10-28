// import React from "react";
// import { useLocation } from "react-router-dom";
// import "./DrugInfo.css";

// function ResultsPage() {
//   const location = useLocation();
//   const { products = [], query, alpha, category } = location.state || {};

//   return (
//     <div className="drug-page">

//       <h2 className="heading">Results</h2>

//       {query && <p>Search: {query}</p>}
//       {alpha && <p>Alphabet: {alpha}</p>}
//       {category && <p>Category: {category}</p>}

//       <div className="results-grid">
//         {products.length === 0 ? (
//           <p>No products found</p>
//         ) : (
//           products.map((drug, i) => (
//             <div key={i} className="drug-card">

//               <img
//                 src={drug.image}
//                 alt={drug.name}
//                 onError={(e) => {
//                   e.target.src =
//                     "https://via.placeholder.com/300x200?text=No+Image";
//                 }}
//               />

//               <h4>{drug.name}</h4>
//               <p><b>Brand:</b> {drug.brand}</p>
//               <p><b>Generic:</b> {drug.generic_name}</p>
//               <p><b>Use:</b> {drug.uses}</p>
//               <p className="price">₹ MRP {drug.mrp || "N/A"}</p>
// <p className="side-effects">
//   Side Effects :{drug.side_effects || "Not Available"}
// </p>
//             </div>
//           ))
//         )}
//       </div>

//     </div>
//   );
// }

// export default ResultsPage;
// import React from "react";
// import { useLocation } from "react-router-dom";
// import "./DrugInfo.css";

// function ResultsPage() {
//   const location = useLocation();
//   const { products = [], query, alpha, category } = location.state || {};

//   return (
//     <div className="drug-page">

//       <h2 className="heading">Results</h2>

//       {/* Optional Filters Info */}
//       <div style={{ marginBottom: "20px", color: "#555" }}>
//         {query && <p><b>Search:</b> {query}</p>}
//         {alpha && <p><b>Alphabet:</b> {alpha}</p>}
//         {category && <p><b>Category:</b> {category}</p>}
//       </div>

//       {/* RESULTS */}
//       <div className="results-grid">
//         {products.length === 0 ? (
//           <p>No products found</p>
//         ) : (
//           products.map((drug, i) => (
//             <div key={i} className="drug-card">

//               {/* IMAGE */}
//               <img
//                 src={drug.image}
//                 alt={drug.name}
//                 onError={(e) => {
//                   e.target.src = "https://via.placeholder.com/120";
//                 }}
//               />

//               {/* CONTENT */}
//               <div className="drug-card-content">

//                 <h4>{drug.name}</h4>

//                 <p><b>Generic Name:</b> {drug.generic_name || "N/A"}</p>
//                 <p><b>Brand:</b> {drug.brand || "N/A"}</p>
//                 <p className="price">
//                   <b>MRP:</b> ₹{drug.mrp || "N/A"}
//                 </p>
//                 <p><b>Use:</b> {drug.uses || "N/A"}</p>
//                 <p className="side-effects">
//                   <b>Side Effects:</b> {drug.side_effects || "Not Available"}
//                 </p>

//               </div>

//             </div>
//           ))
//         )}
//       </div>

//     </div>
//   );
// }

// export default ResultsPage;
// import React, { useState } from "react";
// import { useLocation } from "react-router-dom";
// import "./DrugInfo.css";

// function ResultsPage() {
//   const location = useLocation();
//   const { products = [], query, alpha, category } = location.state || {};

//   const [expanded, setExpanded] = useState({});

//   const toggleExpand = (index) => {
//     setExpanded((prev) => ({
//       ...prev,
//       [index]: !prev[index],
//     }));
//   };

//   return (
//     <div className="drug-page">

//       {/* <h2 className="heading">Results</h2> */}

//       {/* <div style={{ marginBottom: "20px", color: "#555" }}>
//         {query && <p><b>Search:</b> {query}</p>}
//         {alpha && <p><b>Alphabet:</b> {alpha}</p>}
//         {category && <p><b>Category:</b> {category}</p>}
//       </div> */}

//       <div className="results-grid">
//         {products.length === 0 ? (
//           <p>No products found</p>
//         ) : (
//           products.map((drug, i) => {
//             const sideText = drug.side_effects || "Not Available";
//             const isLong = sideText.length > 80;

//             return (
//               <div key={i} className="drug-card">

//                 {/* IMAGE */}
//                 <img
//                   src={drug.image}
//                   alt={drug.name}
//                   onError={(e) => {
//                     e.target.src = "https://via.placeholder.com/120";
//                   }}
//                 />

//                 {/* CONTENT */}
//                 <div className="drug-card-content">

//                   <h4>{drug.name}</h4>

//                   <p><b>Generic Name :</b> {drug.generic_name || "N/A"}</p>
//                   <p><b>Brand :</b> {drug.brand || "N/A"}</p>
//                   <p><b>MRP :</b> ₹{drug.mrp || "N/A"}</p>
//                   <p><b>Use :</b> {drug.uses || "N/A"}</p>

//                   {/* 🔥 SIDE EFFECTS WITH EXPAND */}
//                   <p className="side-effects">
//                     <b>Side Effects :</b>{" "}
//                     {isLong && !expanded[i]
//                       ? sideText.substring(0, 80) + "..."
//                       : sideText}
//                   </p>

//                   {/* 🔥 BUTTON */}
//                   {isLong && (
//                     <span
//                       className="read-more"
//                       onClick={() => toggleExpand(i)}
//                     >
//                       {expanded[i] ? "Show less" : "Read more"}
//                     </span>
//                   )}

//                 </div>
//               </div>
//             );
//           })
//         )}
//       </div>

//     </div>
//   );
// }

// export default ResultsPage;
// import React, { useState } from "react";
// import { useLocation } from "react-router-dom";
// import "./DrugInfo.css";

// function ResultsPage() {
//   const location = useLocation();
//   const { products = [], query, alpha, category } = location.state || {};

//   const [expanded, setExpanded] = useState({});

//   const toggleExpand = (index) => {
//     setExpanded((prev) => ({
//       ...prev,
//       [index]: !prev[index],
//     }));
//   };

//   return (
//     <div className="drug-page">

//       <div className="results-grid">
//         {products.length === 0 ? (
//           <p>No products found</p>
//         ) : (
//           products.map((drug, i) => {
//             const sideText = drug.side_effects || "Not Available";
//             const isLong = sideText.length > 80;

//             return (
//               <div key={i} className="drug-card">

//                 {/* IMAGE */}
//                 <img
//   src={drug.image || "https://via.placeholder.com/120"}
//   alt={drug.name}
//   className="drug-image"
//   loading="lazy"
//   onError={(e) => {
//     e.currentTarget.onerror = null;
//     e.currentTarget.src = "https://via.placeholder.com/120";
//   }}
// />

//                 {/* CONTENT */}
//                 <div className="drug-card-content">

//                   {/* NAME + TYPE BADGE */}
//                   <div className="drug-header">
//   <h4 className="drug-name">{drug.name}</h4>

//   <span className={`tag ${drug.product_type?.toLowerCase()}`}>
//     {drug.product_type || "UNKNOWN"}
//   </span>
// </div>

//                   <p><b>Generic Name :</b> {drug.generic_name || "N/A"}</p>
//                   <p><b>Brand :</b> {drug.brand || "N/A"}</p>
//                   <p><b>MRP :</b> ₹{drug.mrp || "N/A"}</p>
//                   <p><b>Use :</b> {drug.uses || "N/A"}</p>

//                   {/* SIDE EFFECTS */}
//                   <p className="side-effects">
//                     <b>Side Effects :</b>{" "}
//                     {isLong && !expanded[i]
//                       ? sideText.substring(0, 80) + "..."
//                       : sideText}
//                   </p>

//                   {/* READ MORE */}
//                   {/* {isLong && (
//                     <span
//                       className="read-more"
//                       onClick={() => toggleExpand(i)}
//                     >
//                       {expanded[i] ? "Show less" : "Read more"}
//                     </span>
//                   )} */}

//                 </div>
//               </div>
//             );
//           })
//         )}
//       </div>

//     </div>
//   );
// }

// export default ResultsPage;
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

  // =========================
  // STABLE PRODUCTS
  // =========================
  const stableProducts = useMemo(() => {
    return [...products];
  }, [products]);

  // =========================
  // TOGGLE
  // =========================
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

            // =========================
            // STABLE IMAGE
            // =========================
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

                {/* ================= IMAGE ================= */}
                <img
                  className="drug-image"
                  src={imageUrl}
                  alt={drug.name}
                />

                {/* ================= CONTENT ================= */}
                <div className="drug-card-content">

                  {/* ================= HEADER ================= */}
                  <div className="drug-header">

                    <h4 className="drug-name">
                      {drug.name}
                    </h4>

                  <span className={`tag ${drug.product_type?.toLowerCase()}`}>
  {drug.product_type || "UNKNOWN"}
</span>

                  </div>

                  {/* ================= DETAILS ================= */}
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

                  {/* ================= SIDE EFFECTS ================= */}
                  <p className="side-effects">

                    <b>Side Effects :</b>{" "}

                    {isLong && !expanded[i]
                      ? sideText.substring(0, 80) + "..."
                      : sideText}

                  </p>

                  {/* ================= READ MORE ================= */}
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
