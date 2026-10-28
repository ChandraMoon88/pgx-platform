
import BASE_URL from "../api";
// // import React, { useState } from "react";
// // import "./FoodBeforeMedication.css";

// // function FoodBeforeMedication() {
// //   const [foods, setFoods] = useState([""]);
// //   const [drugs, setDrugs] = useState([""]);

// //   const [foodSuggestions, setFoodSuggestions] = useState({});
// //   const [drugSuggestions, setDrugSuggestions] = useState({});

// //   const [result, setResult] = useState("");
// //   const [loading, setLoading] = useState(false);

// //   const BASE_URL = "http://127.0.0.1:5001";

// //   // -----------------------------
// //   // ADD / REMOVE
// //   // -----------------------------
// //   const addFood = () => setFoods([...foods, ""]);
// //   const addDrug = () => setDrugs([...drugs, ""]);

// //   const removeFood = (index) => {
// //     setFoods(foods.filter((_, i) => i !== index));
// //   };

// //   const removeDrug = (index) => {
// //     setDrugs(drugs.filter((_, i) => i !== index));
// //   };

// //   // -----------------------------
// //   // FETCH SUGGESTIONS
// //   // -----------------------------
// //   const fetchSuggestions = async (value, type, index) => {
// //     if (value.length < 2) return; // ✅ fix

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`); // ✅ fix
// //       const data = await res.json();

// //       if (type === "food") {
// //         setFoodSuggestions((prev) => ({ ...prev, [index]: data || [] }));
// //       } else {
// //         setDrugSuggestions((prev) => ({ ...prev, [index]: data || [] }));
// //       }
// //     } catch (err) {
// //       console.error("Suggestion error:", err);
// //     }
// //   };

// //   // -----------------------------
// //   // HANDLE INPUT CHANGE
// //   // -----------------------------
// //   const handleFoodChange = (index, value) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);

// //     fetchSuggestions(value, "food", index);
// //   };

// //   const handleDrugChange = (index, value) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);

// //     fetchSuggestions(value, "drug", index);
// //   };

// //   // -----------------------------
// //   // SELECT SUGGESTION
// //   // -----------------------------
// //   const selectSuggestion = (value, type, index) => {
// //     if (type === "food") {
// //       const updated = [...foods];
// //       updated[index] = value;
// //       setFoods(updated);
// //       setFoodSuggestions((prev) => ({ ...prev, [index]: [] }));
// //     } else {
// //       const updated = [...drugs];
// //       updated[index] = value;
// //       setDrugs(updated);
// //       setDrugSuggestions((prev) => ({ ...prev, [index]: [] }));
// //     }
// //   };

// //   // -----------------------------
// //   // ANALYZE
// //   // -----------------------------
// //   const analyzeInteractions = async () => {
// //     setLoading(true);
// //     setResult("");

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
// //         method: "POST",
// //         headers: {
// //           "Content-Type": "application/json",
// //         },
// //         body: JSON.stringify({
// //           food: foods.filter((f) => f.trim() !== ""),
// //           drugs: drugs.filter((d) => d.trim() !== ""),
// //         }),
// //       });

// //       const data = await res.json();

// //       setResult(data.insight || "<p>No interaction data found.</p>"); // ✅ improved

// //     } catch (err) {
// //       console.error(err);
// //       setResult("<p>Error fetching data.</p>");
// //     }

// //     setLoading(false);
// //   };

// //   return (
// //     <div className="fbm-container">
// //       <h2 className="fbm-title">Food Before Medication</h2>
// //       <p className="fbm-subtitle">
// //         Analyze food consumed prior to drug administration for potential interactions.
// //       </p>

// //       <div className="fbm-card">

// //         {/* FOOD SECTION */}
// //         <div className="fbm-section">
// //           <h3>Food Items</h3>

// //           {foods.map((food, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter food item..."
// //                 value={food}
// //                 onChange={(e) => handleFoodChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeFood(index)}>
// //                 ✕
// //               </button>

// //               {/* DROPDOWN */}
// //               {foodSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {foodSuggestions[index].map((item, i) => (
// //                     <li
// //                       key={i}
// //                       onClick={() => selectSuggestion(item, "food", index)}
// //                     >
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}

// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addFood}>
// //             + Add Food Item
// //           </button>
// //         </div>

// //         {/* DRUG SECTION */}
// //         <div className="fbm-section">
// //           <h3>Drug Names</h3>

// //           {drugs.map((drug, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter drug name..."
// //                 value={drug}
// //                 onChange={(e) => handleDrugChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeDrug(index)}>
// //                 ✕
// //               </button>

// //               {/* DROPDOWN */}
// //               {drugSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {drugSuggestions[index].map((item, i) => (
// //                     <li
// //                       key={i}
// //                       onClick={() => selectSuggestion(item, "drug", index)}
// //                     >
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}

// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addDrug}>
// //             + Add Drug
// //           </button>
// //         </div>

// //         {/* BUTTON */}
// //         <button className="analyze-btn" onClick={analyzeInteractions}>
// //           {loading ? "Analyzing..." : "Analyze Interactions"}
// //         </button>

// //         {/* RESULT */}
// //         {result && (
// //           <div className="result-section">
// //             <h3>Analysis Result</h3>
// //             <div
// //               className="result-card"
// //               dangerouslySetInnerHTML={{ __html: result }}
// //             />
// //           </div>
// //         )}

// //       </div>
// //     </div>
// //   );
// // }

// // export default FoodBeforeMedication;
// // import React, { useState } from "react";
// // import "./FoodBeforeMedication.css";

// // function FoodBeforeMedication() {
// //   const [foods, setFoods] = useState([""]);
// //   const [drugs, setDrugs] = useState([""]);

// //   const [foodSuggestions, setFoodSuggestions] = useState({});
// //   const [drugSuggestions, setDrugSuggestions] = useState({});

// //   const [result, setResult] = useState("");
// //   const [loading, setLoading] = useState(false);

// //   const BASE_URL = "http://127.0.0.1:5001";

// //   // -----------------------------
// //   // FORMAT RESULT (✨ NEW)
// //   // -----------------------------
// //   const formatResult = (text) => {
// //     if (!text) return "";

// //     let formatted = text;

// //     formatted = formatted.replace(/(Avoid|Warning|Danger)/gi, '<h4 class="danger">$1</h4>');
// //     formatted = formatted.replace(/(Caution|Moderate)/gi, '<h4 class="warning">$1</h4>');
// //     formatted = formatted.replace(/(Safe|No Interaction)/gi, '<h4 class="safe">$1</h4>');
// //     formatted = formatted.replace(/(Advice|Recommendation)/gi, '<h4 class="info">$1</h4>');

// //     formatted = formatted.replace(/\n/g, "<br/>");

// //     return formatted;
// //   };

// //   // -----------------------------
// //   // ADD / REMOVE
// //   // -----------------------------
// //   const addFood = () => setFoods([...foods, ""]);
// //   const addDrug = () => setDrugs([...drugs, ""]);

// //   const removeFood = (index) => {
// //     setFoods(foods.filter((_, i) => i !== index));
// //   };

// //   const removeDrug = (index) => {
// //     setDrugs(drugs.filter((_, i) => i !== index));
// //   };

// //   // -----------------------------
// //   // FETCH SUGGESTIONS
// //   // -----------------------------
// //   const fetchSuggestions = async (value, type, index) => {
// //     if (value.length < 2) return;

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`);
// //       const data = await res.json();

// //       if (type === "food") {
// //         setFoodSuggestions((prev) => ({ ...prev, [index]: data || [] }));
// //       } else {
// //         setDrugSuggestions((prev) => ({ ...prev, [index]: data || [] }));
// //       }
// //     } catch (err) {
// //       console.error("Suggestion error:", err);
// //     }
// //   };

// //   // -----------------------------
// //   // HANDLE INPUT CHANGE
// //   // -----------------------------
// //   const handleFoodChange = (index, value) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);

// //     fetchSuggestions(value, "food", index);
// //   };

// //   const handleDrugChange = (index, value) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);

// //     fetchSuggestions(value, "drug", index);
// //   };

// //   // -----------------------------
// //   // SELECT SUGGESTION
// //   // -----------------------------
// //   const selectSuggestion = (value, type, index) => {
// //     if (type === "food") {
// //       const updated = [...foods];
// //       updated[index] = value;
// //       setFoods(updated);
// //       setFoodSuggestions((prev) => ({ ...prev, [index]: [] }));
// //     } else {
// //       const updated = [...drugs];
// //       updated[index] = value;
// //       setDrugs(updated);
// //       setDrugSuggestions((prev) => ({ ...prev, [index]: [] }));
// //     }
// //   };

// //   // -----------------------------
// //   // ANALYZE
// //   // -----------------------------
// //   const analyzeInteractions = async () => {
// //     setLoading(true);
// //     setResult("");

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
// //         method: "POST",
// //         headers: {
// //           "Content-Type": "application/json",
// //         },
// //         body: JSON.stringify({
// //           food: foods.filter((f) => f.trim() !== ""),
// //           drugs: drugs.filter((d) => d.trim() !== ""),
// //         }),
// //       });

// //       const data = await res.json();

// //       setResult(data.insight || "<p>No interaction data found.</p>");
// //     } catch (err) {
// //       console.error(err);
// //       setResult("<p>Error fetching data.</p>");
// //     }

// //     setLoading(false);
// //   };

// //   return (
// //     <div className="fbm-container">
// //       <h2 className="fbm-title">Food Before Medication</h2>
// //       <p className="fbm-subtitle">
// //         Analyze food consumed prior to drug administration for potential interactions.
// //       </p>

// //       <div className="fbm-card">

// //         {/* FOOD */}
// //         <div className="fbm-section">
// //           <h3>Food Items</h3>

// //           {foods.map((food, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter food item..."
// //                 value={food}
// //                 onChange={(e) => handleFoodChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeFood(index)}>
// //                 ✕
// //               </button>

// //               {foodSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {foodSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectSuggestion(item, "food", index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}

// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addFood}>
// //             + Add Food Item
// //           </button>
// //         </div>

// //         {/* DRUG */}
// //         <div className="fbm-section">
// //           <h3>Drug Names</h3>

// //           {drugs.map((drug, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter drug name..."
// //                 value={drug}
// //                 onChange={(e) => handleDrugChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeDrug(index)}>
// //                 ✕
// //               </button>

// //               {drugSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {drugSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectSuggestion(item, "drug", index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}

// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addDrug}>
// //             + Add Drug
// //           </button>
// //         </div>

// //         {/* BUTTON */}
// //         <button className="analyze-btn" onClick={analyzeInteractions}>
// //           {loading ? "Analyzing..." : "Analyze Interactions"}
// //         </button>

// //         {/* RESULT */}
// //         {result && (
// //           <div className="result-section">
// //             <h3>Analysis Result</h3>
// //             <div
// //               className="result-card"
// //               dangerouslySetInnerHTML={{ __html: formatResult(result) }}
// //             />
// //           </div>
// //         )}

// //       </div>
// //     </div>
// //   );
// // }

// // export default FoodBeforeMedication;

// // import React, { useState } from "react";
// // import "./FoodBeforeMedication.css";

// // function FoodBeforeMedication() {
// //   const [foods, setFoods] = useState([""]);
// //   const [drugs, setDrugs] = useState([""]);

// //   const [foodSuggestions, setFoodSuggestions] = useState({});
// //   const [drugSuggestions, setDrugSuggestions] = useState({});

// //   const [result, setResult] = useState("");
// //   const [loading, setLoading] = useState(false);

// //   const BASE_URL = "http://127.0.0.1:5001";

// //   // -----------------------------
// //   // ✅ FORMAT RESULT (FIXED)
// //   // -----------------------------
// // const formatResult = (text) => {
// //   if (!text) return "";

// //   // -----------------------------
// //   // RISK DETECTION
// //   // -----------------------------
// //   let riskClass = "risk-unknown";
// //   let riskText = "UNKNOWN RISK";

// //   if (/high risk|severe|danger/i.test(text)) {
// //     riskClass = "risk-high";
// //     riskText = "HIGH RISK";
// //   } else if (/moderate|caution/i.test(text)) {
// //     riskClass = "risk-moderate";
// //     riskText = "MODERATE RISK";
// //   } else if (/safe|low risk|no interaction/i.test(text)) {
// //     riskClass = "risk-low";
// //     riskText = "LOW RISK";
// //   }

// //   // -----------------------------
// //   // SPLIT TEXT
// //   // -----------------------------
// //   const sentences = text.split(".").filter(s => s.trim() !== "");

// //   const summary = sentences[0] || "";

// //   // -----------------------------
// //   // SECTION GROUPING LOGIC
// //   // -----------------------------
// //   const majorInteractions = [];
// //   const schedule = [];
// //   const avoidFoods = [];
// //   const supplements = [];

// //   sentences.slice(1).forEach((line) => {
// //     const l = line.toLowerCase();

// //     if (/interact|increase|decrease|affect|absorption/i.test(l)) {
// //       majorInteractions.push(line);
// //     } 
// //     else if (/before|after|empty stomach|with food|timing/i.test(l)) {
// //       schedule.push(line);
// //     } 
// //     else if (/avoid|do not take|restrict/i.test(l)) {
// //       avoidFoods.push(line);
// //     } 
// //     else if (/vitamin|supplement|deficiency|mineral/i.test(l)) {
// //       supplements.push(line);
// //     }
// //   });

// //   // -----------------------------
// //   // HELPER TO BUILD CARD
// //   // -----------------------------
// //   const buildSection = (title, items) => {
// //     if (items.length === 0) return "";

// //     return `
// //       <div class="section-card">
// //         <h3>${title}</h3>
// //         <ul>
// //           ${items.map(i => `<li>${i.trim()}.</li>`).join("")}
// //         </ul>
// //       </div>
// //     `;
// //   };

// //   // -----------------------------
// //   // FINAL HTML
// //   // -----------------------------
// //   return `
// //     <div class="result-container">

// //       <div class="risk-card ${riskClass}">
// //         ${riskText}
// //       </div>

// //       <div class="summary-card">
// //         ${summary}.
// //       </div>

// //       ${buildSection("Major Food-Drug Interactions", majorInteractions)}
// //       ${buildSection("Eating Schedule Recommendations", schedule)}
// //       ${buildSection("Foods to Avoid", avoidFoods)}
// //       ${buildSection("Nutrient Supplementation Advice", supplements)}

// //     </div>
// //   `;
// // };
// //   // -----------------------------
// //   // ADD / REMOVE
// //   // -----------------------------
// //   const addFood = () => setFoods([...foods, ""]);
// //   const addDrug = () => setDrugs([...drugs, ""]);

// //   const removeFood = (index) => {
// //     setFoods(foods.filter((_, i) => i !== index));
// //   };

// //   const removeDrug = (index) => {
// //     setDrugs(drugs.filter((_, i) => i !== index));
// //   };

// //   // -----------------------------
// //   // FETCH SUGGESTIONS
// //   // -----------------------------
// //   const fetchSuggestions = async (value, type, index) => {
// //     if (value.length < 2) return;

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`);
// //       const data = await res.json();

// //       if (type === "food") {
// //         setFoodSuggestions((prev) => ({ ...prev, [index]: data || [] }));
// //       } else {
// //         setDrugSuggestions((prev) => ({ ...prev, [index]: data || [] }));
// //       }
// //     } catch (err) {
// //       console.error("Suggestion error:", err);
// //     }
// //   };

// //   // -----------------------------
// //   // HANDLE INPUT
// //   // -----------------------------
// //   const handleFoodChange = (index, value) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);
// //     fetchSuggestions(value, "food", index);
// //   };

// //   const handleDrugChange = (index, value) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);
// //     fetchSuggestions(value, "drug", index);
// //   };

// //   // -----------------------------
// //   // SELECT SUGGESTION
// //   // -----------------------------
// //   const selectSuggestion = (value, type, index) => {
// //     if (type === "food") {
// //       const updated = [...foods];
// //       updated[index] = value;
// //       setFoods(updated);
// //       setFoodSuggestions((prev) => ({ ...prev, [index]: [] }));
// //     } else {
// //       const updated = [...drugs];
// //       updated[index] = value;
// //       setDrugs(updated);
// //       setDrugSuggestions((prev) => ({ ...prev, [index]: [] }));
// //     }
// //   };

// //   // -----------------------------
// //   // ANALYZE
// //   // -----------------------------
// //   const analyzeInteractions = async () => {
// //     setLoading(true);
// //     setResult("");

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
// //         method: "POST",
// //         headers: {
// //           "Content-Type": "application/json",
// //         },
// //         body: JSON.stringify({
// //           food: foods.filter((f) => f.trim() !== ""),
// //           drugs: drugs.filter((d) => d.trim() !== ""),
// //         }),
// //       });

// //       const data = await res.json();
// //       setResult(data.insight || "No interaction data found.");
// //     } catch (err) {
// //       console.error(err);
// //       setResult("Error fetching data.");
// //     }

// //     setLoading(false);
// //   };

// //   return (
// //     <div className="fbm-container">
// //       <h2 className="fbm-title">Food Before Medication</h2>
// //       <p className="fbm-subtitle">
// //         Analyze food consumed prior to drug administration for potential interactions.
// //       </p>

// //       <div className="fbm-card">

// //         {/* FOOD */}
// //         <div className="fbm-section">
// //           <h3>Food Items</h3>

// //           {foods.map((food, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter food item..."
// //                 value={food}
// //                 onChange={(e) => handleFoodChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeFood(index)}>✕</button>

// //               {foodSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {foodSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectSuggestion(item, "food", index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}
// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addFood}>+ Add Food Item</button>
// //         </div>

// //         {/* DRUG */}
// //         <div className="fbm-section">
// //           <h3>Drug Names</h3>

// //           {drugs.map((drug, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter drug name..."
// //                 value={drug}
// //                 onChange={(e) => handleDrugChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeDrug(index)}>✕</button>

// //               {drugSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {drugSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectSuggestion(item, "drug", index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}
// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addDrug}>+ Add Drug</button>
// //         </div>

// //         {/* BUTTON */}
// //         <button className="analyze-btn" onClick={analyzeInteractions}>
// //           {loading ? "Analyzing..." : "Analyze Interactions"}
// //         </button>

// //         {/* RESULT */}
// //         {result && (
// //           <div className="result-section">
// //             <h3>Analysis Result</h3>
// //             <div
// //               className="result-card"
// //               dangerouslySetInnerHTML={{ __html: formatResult(result) }}
// //             />
// //           </div>
// //         )}

// //       </div>
// //     </div>
// //   );
// // }

// // export default FoodBeforeMedication;

// // import React, { useState } from "react";
// // import "./FoodBeforeMedication.css";

// // function FoodBeforeMedication() {
// //   const [foods, setFoods] = useState([""]);
// //   const [drugs, setDrugs] = useState([""]);

// //   const [foodSuggestions, setFoodSuggestions] = useState({});
// //   const [drugSuggestions, setDrugSuggestions] = useState({});

// //   const [result, setResult] = useState("");
// //   const [loading, setLoading] = useState(false);

// //   const BASE_URL = "http://127.0.0.1:5001";

// //   // ✅ DUMMY FOOD LIST
// //   const DUMMY_FOODS = [
// //     "Apple","Banana","Orange","Milk","Eggs","Chicken","Rice","Bread",
// //     "Cheese","Yogurt","Spinach","Broccoli","Carrot","Potato",
// //     "Tomato","Fish","Almonds","Peanuts","Oats","Grapes"
// //   ];

// //   // -----------------------------
// //   // ✅ FORMAT RESULT (NO RISK)
// //   // -----------------------------
// //   const formatResult = (text) => {
// //     if (!text) return "";

// //     const sentences = text.split(".").filter(s => s.trim() !== "");
// //     const summary = sentences[0] || "";

// //     const majorInteractions = [];
// //     const schedule = [];
// //     const avoidFoods = [];
// //     const supplements = [];

// //     sentences.slice(1).forEach((line) => {
// //       const l = line.toLowerCase();

// //       if (/interact|increase|decrease|affect|absorption/i.test(l)) {
// //         majorInteractions.push(line);
// //       } 
// //       else if (/before|after|empty stomach|with food|timing/i.test(l)) {
// //         schedule.push(line);
// //       } 
// //       else if (/avoid|do not take|restrict/i.test(l)) {
// //         avoidFoods.push(line);
// //       } 
// //       else if (/vitamin|supplement|deficiency|mineral/i.test(l)) {
// //         supplements.push(line);
// //       }
// //     });

// //     const buildSection = (title, items) => {
// //       if (items.length === 0) return "";
// //       return `
// //         <div class="section-card">
// //           <h3>${title}</h3>
// //           <ul>
// //             ${items.map(i => `<li>${i.trim()}.</li>`).join("")}
// //           </ul>
// //         </div>
// //       `;
// //     };

// //     return `
// //       <div class="result-container">

// //         <div class="summary-card">
// //           ${summary}.
// //         </div>

// //         ${buildSection("Major Food-Drug Interactions", majorInteractions)}
// //         ${buildSection("Eating Schedule Recommendations", schedule)}
// //         ${buildSection("Foods to Avoid", avoidFoods)}
// //         ${buildSection("Nutrient Supplementation Advice", supplements)}

// //       </div>
// //     `;
// //   };

// //   // -----------------------------
// //   // ADD / REMOVE
// //   // -----------------------------
// //   const addFood = () => setFoods([...foods, ""]);
// //   const addDrug = () => setDrugs([...drugs, ""]);

// //   const removeFood = (index) => {
// //     setFoods(foods.filter((_, i) => i !== index));
// //   };

// //   const removeDrug = (index) => {
// //     setDrugs(drugs.filter((_, i) => i !== index));
// //   };

// //   // -----------------------------
// //   // ✅ FOOD SUGGESTIONS (DUMMY)
// //   // -----------------------------
// //   const fetchFoodSuggestions = (value, index) => {
// //     if (value.trim() === "") {
// //       setFoodSuggestions((prev) => ({ ...prev, [index]: [] }));
// //       return;
// //     }

// //     const filtered = DUMMY_FOODS.filter(item =>
// //       item.toLowerCase().includes(value.toLowerCase())
// //     );

// //     setFoodSuggestions((prev) => ({
// //       ...prev,
// //       [index]: filtered
// //     }));
// //   };

// //   // -----------------------------
// //   // DRUG SUGGESTIONS (API)
// //   // -----------------------------
// //   const fetchDrugSuggestions = async (value, index) => {
// //     if (value.length < 2) return;

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`);
// //       const data = await res.json();

// //       setDrugSuggestions((prev) => ({
// //         ...prev,
// //         [index]: data || []
// //       }));
// //     } catch (err) {
// //       console.error("Suggestion error:", err);
// //     }
// //   };

// //   // -----------------------------
// //   // HANDLE INPUT
// //   // -----------------------------
// //   const handleFoodChange = (index, value) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);

// //     fetchFoodSuggestions(value, index);
// //   };

// //   const handleDrugChange = (index, value) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);

// //     fetchDrugSuggestions(value, index);
// //   };

// //   // -----------------------------
// //   // SELECT
// //   // -----------------------------
// //   const selectFood = (value, index) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);

// //     setFoodSuggestions((prev) => ({ ...prev, [index]: [] }));
// //   };

// //   const selectDrug = (value, index) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);

// //     setDrugSuggestions((prev) => ({ ...prev, [index]: [] }));
// //   };

// //   // -----------------------------
// //   // ANALYZE
// //   // -----------------------------
// //   const analyzeInteractions = async () => {
// //     setLoading(true);
// //     setResult("");

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
// //         method: "POST",
// //         headers: {
// //           "Content-Type": "application/json",
// //         },
// //         body: JSON.stringify({
// //           food: foods.filter((f) => f.trim() !== ""),
// //           drugs: drugs.filter((d) => d.trim() !== ""),
// //         }),
// //       });

// //       const data = await res.json();
// //       setResult(data.insight || "No interaction data found.");
// //     } catch (err) {
// //       console.error(err);
// //       setResult("Error fetching data.");
// //     }

// //     setLoading(false);
// //   };

// //   return (
// //     <div className="fbm-container">
// //       <h2 className="fbm-title">Food Before Medication</h2>
// //       <p className="fbm-subtitle">
// //         Analyze food consumed prior to drug administration for potential interactions.
// //       </p>

// //       <div className="fbm-card">

// //         {/* FOOD */}
// //         <div className="fbm-section">
// //           <h3>Food Items</h3>

// //           {foods.map((food, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter food item..."
// //                 value={food}
// //                 onChange={(e) => handleFoodChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeFood(index)}>✕</button>

// //               {foodSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {foodSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectFood(item, index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}

// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addFood}>
// //             + Add Food Item
// //           </button>
// //         </div>

// //         {/* DRUG */}
// //         <div className="fbm-section">
// //           <h3>Drug Names</h3>

// //           {drugs.map((drug, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter drug name..."
// //                 value={drug}
// //                 onChange={(e) => handleDrugChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeDrug(index)}>✕</button>

// //               {drugSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {drugSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectDrug(item, index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}

// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addDrug}>
// //             + Add Drug
// //           </button>
// //         </div>

// //         {/* BUTTON */}
// //         <button className="analyze-btn" onClick={analyzeInteractions}>
// //           {loading ? "Analyzing..." : "Analyze Interactions"}
// //         </button>

// //         {/* RESULT */}
// //         {result && (
// //           <div className="result-section">
// //             <h3>Analysis Result</h3>
// //             <div
// //               dangerouslySetInnerHTML={{ __html: formatResult(result) }}
// //             />
// //           </div>
// //         )}

// //       </div>
// //     </div>
// //   );
// // }

// // export default FoodBeforeMedication;
// // import React, { useState } from "react";
// // import "./FoodBeforeMedication.css";

// // function FoodBeforeMedication() {
// //   const [foods, setFoods] = useState([""]);
// //   const [drugs, setDrugs] = useState([""]);

// //   const [foodSuggestions, setFoodSuggestions] = useState({});
// //   const [drugSuggestions, setDrugSuggestions] = useState({});

// //   const [result, setResult] = useState("");
// //   const [loading, setLoading] = useState(false);

// //   const BASE_URL = "http://127.0.0.1:5001";

// //   const DUMMY_FOODS = [
// //     "Apple","Banana","Orange","Milk","Eggs","Chicken","Rice","Bread",
// //     "Cheese","Yogurt","Spinach","Broccoli","Carrot","Potato",
// //     "Tomato","Fish","Almonds","Peanuts","Oats","Grapes"
// //   ];

// //   // =============================
// //   // ✅ FORMAT RESULT (FIXED)
// //   // =============================
// //   const formatResult = (text) => {
// //     if (!text) return "";

// //     const sentences = text
// //       .split(".")
// //       .map(s => s.trim())
// //       .filter(s => s.length > 3);

// //     const summary = sentences[0] || "";

// //     const majorInteractions = [];
// //     const schedule = [];
// //     const avoidFoods = [];
// //     const supplements = [];

// //     sentences.slice(1).forEach((line) => {
// //       const l = line.toLowerCase();

// //       if (/interact|increase|decrease|affect|absorption/i.test(l)) {
// //         majorInteractions.push(line);
// //       } 
// //       else if (/before|after|empty stomach|with food|timing/i.test(l)) {
// //         schedule.push(line);
// //       } 
// //       else if (/avoid|do not take|restrict/i.test(l)) {
// //         avoidFoods.push(line);
// //       } 
// //       else if (/vitamin|supplement|deficiency|mineral/i.test(l)) {
// //         supplements.push(line);
// //       }
// //     });

// //     const buildSection = (title, items) => {
// //       const cleanItems = items
// //         .map(i => i.trim())
// //         .filter(i => i && i.length > 3);

// //       if (cleanItems.length === 0) return "";

// //       return `
// //         <div class="section-card">
// //           <h3>${title}</h3>
// //           <ul>
// //             ${cleanItems.map(i => `<li>${i.endsWith(".") ? i : i + "."}</li>`).join("")}
// //           </ul>
// //         </div>
// //       `;
// //     };

// //     return `
// //       <div class="result-container">

// //         <div class="summary-card">
// //           ${summary.endsWith(".") ? summary : summary + "."}
// //         </div>

// //         ${buildSection("Major Food-Drug Interactions", majorInteractions)}
// //         ${buildSection("Eating Schedule Recommendations", schedule)}
// //         ${buildSection("Foods to Avoid", avoidFoods)}
// //         ${buildSection("Nutrient Supplementation Advice", supplements)}

// //       </div>
// //     `;
// //   };

// //   // =============================
// //   // ADD / REMOVE
// //   // =============================
// //   const addFood = () => setFoods([...foods, ""]);
// //   const addDrug = () => setDrugs([...drugs, ""]);

// //   const removeFood = (index) => {
// //     setFoods(foods.filter((_, i) => i !== index));
// //   };

// //   const removeDrug = (index) => {
// //     setDrugs(drugs.filter((_, i) => i !== index));
// //   };

// //   // =============================
// //   // FOOD SUGGESTIONS
// //   // =============================
// //   const fetchFoodSuggestions = (value, index) => {
// //     if (value.trim() === "") {
// //       setFoodSuggestions((prev) => ({ ...prev, [index]: [] }));
// //       return;
// //     }

// //     const filtered = DUMMY_FOODS.filter(item =>
// //       item.toLowerCase().includes(value.toLowerCase())
// //     );

// //     setFoodSuggestions((prev) => ({
// //       ...prev,
// //       [index]: filtered
// //     }));
// //   };

// //   // =============================
// //   // DRUG SUGGESTIONS
// //   // =============================
// //   const fetchDrugSuggestions = async (value, index) => {
// //     if (value.length < 2) return;

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`);
// //       const data = await res.json();

// //       setDrugSuggestions((prev) => ({
// //         ...prev,
// //         [index]: data || []
// //       }));
// //     } catch (err) {
// //       console.error("Suggestion error:", err);
// //     }
// //   };

// //   // =============================
// //   // INPUT HANDLING
// //   // =============================
// //   const handleFoodChange = (index, value) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);
// //     fetchFoodSuggestions(value, index);
// //   };

// //   const handleDrugChange = (index, value) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);
// //     fetchDrugSuggestions(value, index);
// //   };

// //   // =============================
// //   // SELECT
// //   // =============================
// //   const selectFood = (value, index) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);
// //     setFoodSuggestions((prev) => ({ ...prev, [index]: [] }));
// //   };

// //   const selectDrug = (value, index) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);
// //     setDrugSuggestions((prev) => ({ ...prev, [index]: [] }));
// //   };

// //   // =============================
// //   // ANALYZE
// //   // =============================
// //   const analyzeInteractions = async () => {
// //     setLoading(true);
// //     setResult("");

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
// //         method: "POST",
// //         headers: {
// //           "Content-Type": "application/json",
// //         },
// //         body: JSON.stringify({
// //           food: foods.filter((f) => f.trim() !== ""),
// //           drugs: drugs.filter((d) => d.trim() !== ""),
// //         }),
// //       });

// //       const data = await res.json();
// //       setResult(data.insight || "No interaction data found.");
// //     } catch (err) {
// //       console.error(err);
// //       setResult("Error fetching data.");
// //     }

// //     setLoading(false);
// //   };

// //   return (
// //     <div className="fbm-container">
// //       <h2 className="fbm-title">Food Before Medication</h2>
// //       <p className="fbm-subtitle">
// //         Analyze food consumed prior to drug administration for potential interactions.
// //       </p>

// //       <div className="fbm-card">

// //         {/* FOOD */}
// //         <div className="fbm-section">
// //           <h3>Food Items</h3>

// //           {foods.map((food, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter food item..."
// //                 value={food}
// //                 onChange={(e) => handleFoodChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeFood(index)}>✕</button>

// //               {foodSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {foodSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectFood(item, index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}
// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addFood}>
// //             + Add Food Item
// //           </button>
// //         </div>

// //         {/* DRUG */}
// //         <div className="fbm-section">
// //           <h3>Drug Names</h3>

// //           {drugs.map((drug, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 placeholder="Enter drug name..."
// //                 value={drug}
// //                 onChange={(e) => handleDrugChange(index, e.target.value)}
// //               />

// //               <button className="remove-btn" onClick={() => removeDrug(index)}>✕</button>

// //               {drugSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {drugSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectDrug(item, index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}
// //             </div>
// //           ))}

// //           <button className="add-btn" onClick={addDrug}>
// //             + Add Drug
// //           </button>
// //         </div>

// //         {/* BUTTON */}
// //         <button className="analyze-btn" onClick={analyzeInteractions}>
// //           {loading ? "Analyzing..." : "Analyze Interactions"}
// //         </button>

// //         {/* RESULT */}
// //         {result && (
// //           <div className="result-section">
// //             <h3>Analysis Result</h3>
// //             <div
// //               dangerouslySetInnerHTML={{ __html: formatResult(result) }}
// //             />
// //           </div>
// //         )}

// //       </div>
// //     </div>
// //   );
// // }

// // export default FoodBeforeMedication;
// // import React, { useState } from "react";
// // import "./FoodBeforeMedication.css";

// // function FoodBeforeMedication() {
// //   const [foods, setFoods] = useState([""]);
// //   const [drugs, setDrugs] = useState([""]);

// //   const [foodSuggestions, setFoodSuggestions] = useState({});
// //   const [drugSuggestions, setDrugSuggestions] = useState({});

// //   const [result, setResult] = useState("");
// //   const [loading, setLoading] = useState(false);

// //   const BASE_URL = "http://127.0.0.1:5001";

// //   const DUMMY_FOODS = [
// //     "Apple","Banana","Orange","Milk","Eggs","Chicken","Rice","Bread",
// //     "Cheese","Yogurt","Spinach","Broccoli","Carrot","Potato",
// //     "Tomato","Fish","Almonds","Peanuts","Oats","Grapes"
// //   ];

// //   // =============================
// //   // ✅ FINAL FORMAT (STRUCTURE SAFE)
// //   // =============================
// //   const formatResult = (text) => {
// //     if (!text) return "";

// //     // 🔥 CLEAN ONLY HTML (DON'T BREAK STRUCTURE)
// //     const cleaned = text
// //       .replace(/<\/?[^>]+(>|$)/g, "") // remove HTML tags
// //       .replace(/\r/g, "")
// //       .trim();

// //     // ✅ SPLIT BY LINE (IMPORTANT FIX)
// //     const lines = cleaned
// //       .split("\n")
// //       .map(l => l.trim())
// //       .filter(l => l.length > 0);

// //     if (lines.length === 0) {
// //       return `<div class="summary-card">No meaningful data found.</div>`;
// //     }

// //     const summary = lines[0];

// //     const sections = {
// //       interactions: [],
// //       schedule: [],
// //       avoid: [],
// //       supplements: []
// //     };

// //     // ✅ KEEP ALL POINTS (NO LOSS)
// //     lines.slice(1).forEach((line) => {
// //       const l = line.toLowerCase();

// //       if (l.includes("interaction")) {
// //         sections.interactions.push(line);
// //       } 
// //       else if (l.includes("before") || l.includes("after") || l.includes("timing")) {
// //         sections.schedule.push(line);
// //       } 
// //       else if (l.includes("avoid")) {
// //         sections.avoid.push(line);
// //       } 
// //       else if (l.includes("vitamin") || l.includes("supplement")) {
// //         sections.supplements.push(line);
// //       } 
// //       else {
// //         // fallback → NOTHING IS LOST
// //         sections.interactions.push(line);
// //       }
// //     });

// //     // ✅ BUILD SECTION SAFELY
// //     const buildSection = (title, items) => {
// //       if (!items.length) return "";

// //       return `
// //         <div class="section-card">
// //           <h3>${title}</h3>
// //           <ul>
// //             ${items.map(i => `<li>${i}</li>`).join("")}
// //           </ul>
// //         </div>
// //       `;
// //     };

// //     return `
// //       <div class="result-container">

// //         <div class="summary-card">
// //           ${summary}
// //         </div>

// //         ${buildSection("Major Food-Drug Interactions", sections.interactions)}
// //         ${buildSection("Eating Schedule Recommendations", sections.schedule)}
// //         ${buildSection("Foods to Avoid", sections.avoid)}
// //         ${buildSection("Nutrient Supplementation Advice", sections.supplements)}

// //       </div>
// //     `;
// //   };

// //   // =============================
// //   // ADD / REMOVE
// //   // =============================
// //   const addFood = () => setFoods([...foods, ""]);
// //   const addDrug = () => setDrugs([...drugs, ""]);

// //   const removeFood = (index) => {
// //     setFoods(foods.filter((_, i) => i !== index));
// //   };

// //   const removeDrug = (index) => {
// //     setDrugs(drugs.filter((_, i) => i !== index));
// //   };

// //   // =============================
// //   // FOOD SUGGESTIONS
// //   // =============================
// //   const fetchFoodSuggestions = (value, index) => {
// //     if (value.trim() === "") {
// //       setFoodSuggestions(prev => ({ ...prev, [index]: [] }));
// //       return;
// //     }

// //     const filtered = DUMMY_FOODS.filter(item =>
// //       item.toLowerCase().includes(value.toLowerCase())
// //     );

// //     setFoodSuggestions(prev => ({
// //       ...prev,
// //       [index]: filtered
// //     }));
// //   };

// //   // =============================
// //   // DRUG SUGGESTIONS
// //   // =============================
// //   const fetchDrugSuggestions = async (value, index) => {
// //     if (value.length < 2) return;

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`);
// //       const data = await res.json();

// //       setDrugSuggestions(prev => ({
// //         ...prev,
// //         [index]: data || []
// //       }));
// //     } catch (err) {
// //       console.error(err);
// //     }
// //   };

// //   // =============================
// //   // INPUT HANDLING
// //   // =============================
// //   const handleFoodChange = (index, value) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);
// //     fetchFoodSuggestions(value, index);
// //   };

// //   const handleDrugChange = (index, value) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);
// //     fetchDrugSuggestions(value, index);
// //   };

// //   // =============================
// //   // SELECT
// //   // =============================
// //   const selectFood = (value, index) => {
// //     const updated = [...foods];
// //     updated[index] = value;
// //     setFoods(updated);
// //     setFoodSuggestions(prev => ({ ...prev, [index]: [] }));
// //   };

// //   const selectDrug = (value, index) => {
// //     const updated = [...drugs];
// //     updated[index] = value;
// //     setDrugs(updated);
// //     setDrugSuggestions(prev => ({ ...prev, [index]: [] }));
// //   };

// //   // =============================
// //   // ANALYZE
// //   // =============================
// //   const analyzeInteractions = async () => {
// //     setLoading(true);
// //     setResult("");

// //     try {
// //       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
// //         method: "POST",
// //         headers: {
// //           "Content-Type": "application/json",
// //         },
// //         body: JSON.stringify({
// //           food: foods.filter(f => f.trim() !== ""),
// //           drugs: drugs.filter(d => d.trim() !== ""),
// //         }),
// //       });

// //       const data = await res.json();
// //       setResult(data.insight || "No interaction data found.");

// //     } catch (err) {
// //       console.error(err);
// //       setResult("Error fetching data.");
// //     }

// //     setLoading(false);
// //   };

// //   return (
// //     <div className="fbm-container">
// //       <h2 className="fbm-title">Food Before Medication</h2>

// //       <div className="fbm-card">

// //         {/* FOOD */}
// //         <div className="fbm-section">
// //           <h3>Food Items</h3>

// //           {foods.map((food, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 value={food}
// //                 placeholder="Enter food item..."
// //                 onChange={(e) => handleFoodChange(index, e.target.value)}
// //               />

// //               <button onClick={() => removeFood(index)}>✕</button>

// //               {foodSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {foodSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectFood(item, index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}

// //             </div>
// //           ))}

// //           <button onClick={addFood}>+ Add Food Item</button>
// //         </div>

// //         {/* DRUG */}
// //         <div className="fbm-section">
// //           <h3>Drug Names</h3>

// //           {drugs.map((drug, index) => (
// //             <div key={index} className="row autocomplete-wrapper">

// //               <input
// //                 type="text"
// //                 value={drug}
// //                 placeholder="Enter drug name..."
// //                 onChange={(e) => handleDrugChange(index, e.target.value)}
// //               />

// //               <button onClick={() => removeDrug(index)}>✕</button>

// //               {drugSuggestions[index]?.length > 0 && (
// //                 <ul className="dropdown">
// //                   {drugSuggestions[index].map((item, i) => (
// //                     <li key={i} onClick={() => selectDrug(item, index)}>
// //                       {item}
// //                     </li>
// //                   ))}
// //                 </ul>
// //               )}

// //             </div>
// //           ))}

// //           <button onClick={addDrug}>+ Add Drug</button>
// //         </div>

// //         {/* BUTTON */}
// //         <button className="analyze-btn" onClick={analyzeInteractions}>
// //           {loading ? "Analyzing..." : "Analyze Interactions"}
// //         </button>

// //         {/* RESULT */}
// //         {result && (
// //           <div className="result-section">
// //             <h3>Analysis Result</h3>
// //             <div
// //               dangerouslySetInnerHTML={{ __html: formatResult(result) }}
// //             />
// //           </div>
// //         )}

// //       </div>
// //     </div>
// //   );
// // }

// // export default FoodBeforeMedication;
// import React, { useState } from "react";
// import "./FoodBeforeMedication.css";

// function FoodBeforeMedication() {
//   const [foods, setFoods] = useState([""]);
//   const [drugs, setDrugs] = useState([""]);

//   const [foodSuggestions, setFoodSuggestions] = useState({});
//   const [drugSuggestions, setDrugSuggestions] = useState({});

//   const [result, setResult] = useState("");
//   const [loading, setLoading] = useState(false);

//   const BASE_URL = "http://127.0.0.1:5001";

//   const DUMMY_FOODS = [
//     "Apple","Banana","Orange","Milk","Eggs","Chicken","Rice","Bread",
//     "Cheese","Yogurt","Spinach","Broccoli","Carrot","Potato",
//     "Tomato","Fish","Almonds","Peanuts","Oats","Grapes"
//   ];

//   // =============================
//   // ✅ FINAL STRUCTURED FORMAT
//   // =============================
//   const formatResult = (text) => {
//     if (!text) return "";

//     const cleaned = text
//       .replace(/<\/?[^>]+(>|$)/g, "")
//       .replace(/\r/g, "")
//       .trim();

//     const lines = cleaned
//       .split("\n")
//       .map(l => l.trim())
//       .filter(l => l.length > 0);

//     if (lines.length === 0) {
//       return `<div class="summary-card">No meaningful data found.</div>`;
//     }

//     let summary = "";
//     let currentSection = null;
//     const sections = {};

//     lines.forEach((line, index) => {
//       // ✅ detect "1. Heading"
//       const match = line.match(/^\d+\.\s*(.*)/);

//       // FIRST LINE = SUMMARY
//       if (index === 0 && !match) {
//         summary = line;
//         return;
//       }

//       if (match) {
//         currentSection = match[1].toLowerCase().trim();
//         sections[currentSection] = [];
//         return;
//       }

//       if (currentSection) {
//         sections[currentSection].push(line);
//       }
//     });

//     const buildSection = (title, keyNames) => {
//       for (let key of keyNames) {
//         if (sections[key] && sections[key].length > 0) {
//           return `
//             <div class="section-card">
//               <h3>${title}</h3>
//               <ul>
//                 ${sections[key]
//                   .filter(i => i.trim().length > 2)
//                   .map(i => `<li>${i}</li>`)
//                   .join("")}
//               </ul>
//             </div>
//           `;
//         }
//       }
//       return "";
//     };

//     return `
//       <div class="result-container">

//         ${summary ? `
//           <div class="summary-card">
//             ${summary}
//           </div>
//         ` : ""}

//         ${buildSection("Major Food-Drug Interactions", [
//           "major food-drug interactions",
//           "food-drug interactions"
//         ])}

//         ${buildSection("Eating Schedule Recommendations", [
//           "eating schedule recommendations"
//         ])}

//         ${buildSection("Foods to Avoid", [
//           "foods to avoid"
//         ])}

//         ${buildSection("Nutrient Supplementation Advice", [
//           "supplement advice",
//           "nutrient supplementation advice"
//         ])}

//       </div>
//     `;
//   };

//   // =============================
//   // ADD / REMOVE
//   // =============================
//   const addFood = () => setFoods([...foods, ""]);
//   const addDrug = () => setDrugs([...drugs, ""]);

//   const removeFood = (index) => {
//     setFoods(foods.filter((_, i) => i !== index));
//   };

//   const removeDrug = (index) => {
//     setDrugs(drugs.filter((_, i) => i !== index));
//   };

//   // =============================
//   // FOOD SUGGESTIONS
//   // =============================
//   const fetchFoodSuggestions = (value, index) => {
//     if (value.trim() === "") {
//       setFoodSuggestions(prev => ({ ...prev, [index]: [] }));
//       return;
//     }

//     const filtered = DUMMY_FOODS.filter(item =>
//       item.toLowerCase().includes(value.toLowerCase())
//     );

//     setFoodSuggestions(prev => ({
//       ...prev,
//       [index]: filtered
//     }));
//   };

//   // =============================
//   // DRUG SUGGESTIONS
//   // =============================
//   const fetchDrugSuggestions = async (value, index) => {
//     if (value.length < 2) return;

//     try {
//       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`);
//       const data = await res.json();

//       setDrugSuggestions(prev => ({
//         ...prev,
//         [index]: data || []
//       }));
//     } catch (err) {
//       console.error(err);
//     }
//   };

//   // =============================
//   // INPUT HANDLING
//   // =============================
//   const handleFoodChange = (index, value) => {
//     const updated = [...foods];
//     updated[index] = value;
//     setFoods(updated);
//     fetchFoodSuggestions(value, index);
//   };

//   const handleDrugChange = (index, value) => {
//     const updated = [...drugs];
//     updated[index] = value;
//     setDrugs(updated);
//     fetchDrugSuggestions(value, index);
//   };

//   // =============================
//   // SELECT
//   // =============================
//   const selectFood = (value, index) => {
//     const updated = [...foods];
//     updated[index] = value;
//     setFoods(updated);
//     setFoodSuggestions(prev => ({ ...prev, [index]: [] }));
//   };

//   const selectDrug = (value, index) => {
//     const updated = [...drugs];
//     updated[index] = value;
//     setDrugs(updated);
//     setDrugSuggestions(prev => ({ ...prev, [index]: [] }));
//   };

//   // =============================
//   // ANALYZE
//   // =============================
//   const analyzeInteractions = async () => {
//     setLoading(true);
//     setResult("");

//     try {
//       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
//         method: "POST",
//         headers: {
//           "Content-Type": "application/json",
//         },
//         body: JSON.stringify({
//           food: foods.filter(f => f.trim() !== ""),
//           drugs: drugs.filter(d => d.trim() !== ""),
//         }),
//       });

//       const data = await res.json();
//       setResult(data.insight || "No interaction data found.");

//     } catch (err) {
//       console.error(err);
//       setResult("Error fetching data.");
//     }

//     setLoading(false);
//   };

//   return (
//     <div className="fbm-container">
//       <h2 className="fbm-title">Food Before Medication</h2>

//       <div className="fbm-card">

//         {/* FOOD */}
//         <div className="fbm-section">
//           <h3>Food Items</h3>

//           {foods.map((food, index) => (
//             <div key={index} className="row autocomplete-wrapper">

//               <input
//                 type="text"
//                 value={food}
//                 placeholder="Enter food item..."
//                 onChange={(e) => handleFoodChange(index, e.target.value)}
//               />

//               <button className="remove-btn" onClick={() => removeFood(index)}>✕</button>

//               {foodSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">
//                   {foodSuggestions[index].map((item, i) => (
//                     <li key={i} onClick={() => selectFood(item, index)}>
//                       {item}
//                     </li>
//                   ))}
//                 </ul>
//               )}
//             </div>
//           ))}

//           <button className="add-btn" onClick={addFood}>+ Add Food Item</button>
//         </div>

//         {/* DRUG */}
//         <div className="fbm-section">
//           <h3>Drug Names</h3>

//           {drugs.map((drug, index) => (
//             <div key={index} className="row autocomplete-wrapper">

//               <input
//                 type="text"
//                 value={drug}
//                 placeholder="Enter drug name..."
//                 onChange={(e) => handleDrugChange(index, e.target.value)}
//               />

//               <button className="remove-btn" onClick={() => removeDrug(index)}>✕</button>

//               {drugSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">
//                   {drugSuggestions[index].map((item, i) => (
//                     <li key={i} onClick={() => selectDrug(item, index)}>
//                       {item}
//                     </li>
//                   ))}
//                 </ul>
//               )}
//             </div>
//           ))}

//           <button className="add-btn" onClick={addDrug}>+ Add Drug</button>
//         </div>

//         {/* BUTTON */}
//         <button className="analyze-btn" onClick={analyzeInteractions}>
//           {loading ? "Analyzing..." : "Analyze Interactions"}
//         </button>

//         {/* RESULT */}
//         {result && (
//           <div className="result-section">
//             <h3>Analysis Result</h3>
//             <div
//               dangerouslySetInnerHTML={{ __html: formatResult(result) }}
//             />
//           </div>
//         )}

//       </div>
//     </div>
//   );
// }

// export default FoodBeforeMedication;
// import React, { useState } from "react";
// import "./FoodBeforeMedication.css";

// function FoodBeforeMedication() {
//   const [foods, setFoods] = useState([""]);
//   const [drugs, setDrugs] = useState([""]);

//   const [foodSuggestions, setFoodSuggestions] = useState({});
//   const [drugSuggestions, setDrugSuggestions] = useState({});

//   const [result, setResult] = useState("");
//   const [loading, setLoading] = useState(false);

//   // ✅ PGX STATE (ADDED)
//   const [pgxData, setPgxData] = useState([]);
//   const [showPGX, setShowPGX] = useState(false);

//   const BASE_URL = "http://127.0.0.1:5001";

//   const DUMMY_FOODS = [
//     "Apple","Banana","Orange","Milk","Eggs","Chicken","Rice","Bread",
//     "Cheese","Yogurt","Spinach","Broccoli","Carrot","Potato",
//     "Tomato","Fish","Almonds","Peanuts","Oats","Grapes"
//   ];

//   // =============================
//   // FORMAT RESULT
//   // =============================
//   const formatResult = (text) => {
//     if (!text) return "";

//     const cleaned = text
//       .replace(/<\/?[^>]+(>|$)/g, "")
//       .replace(/\r/g, "")
//       .trim();

//     const lines = cleaned
//       .split("\n")
//       .map(l => l.trim())
//       .filter(l => l.length > 0);

//     if (lines.length === 0) {
//       return `<div class="summary-card">No meaningful data found.</div>`;
//     }

//     let summary = "";
//     let currentSection = null;
//     const sections = {};

//     lines.forEach((line, index) => {
//       const match = line.match(/^\d+\.\s*(.*)/);

//       if (index === 0 && !match) {
//         summary = line;
//         return;
//       }

//       if (match) {
//         currentSection = match[1].toLowerCase().trim();
//         sections[currentSection] = [];
//         return;
//       }

//       if (currentSection) {
//         sections[currentSection].push(line);
//       }
//     });

//     const buildSection = (title, keyNames) => {
//       for (let key of keyNames) {
//         if (sections[key] && sections[key].length > 0) {
//           return `
//             <div class="section-card">
//               <h3>${title}</h3>
//               <ul>
//                 ${sections[key]
//                   .filter(i => i.trim().length > 2)
//                   .map(i => `<li>${i}</li>`)
//                   .join("")}
//               </ul>
//             </div>
//           `;
//         }
//       }
//       return "";
//     };

//     return `
//       <div class="result-container">

//         ${summary ? `
//           <div class="summary-card">
//             ${summary}
//           </div>
//         ` : ""}

//         ${buildSection("Major Food-Drug Interactions", [
//           "major food-drug interactions",
//           "food-drug interactions"
//         ])}

//         ${buildSection("Eating Schedule Recommendations", [
//           "eating schedule recommendations"
//         ])}

//         ${buildSection("Foods to Avoid", [
//           "foods to avoid"
//         ])}

//         ${buildSection("Nutrient Supplementation Advice", [
//           "supplement advice",
//           "nutrient supplementation advice"
//         ])}

//       </div>
//     `;
//   };

//   // =============================
//   // ADD / REMOVE
//   // =============================
//   const addFood = () => setFoods([...foods, ""]);
//   const addDrug = () => setDrugs([...drugs, ""]);

//   const removeFood = (index) => {
//     setFoods(foods.filter((_, i) => i !== index));
//   };

//   const removeDrug = (index) => {
//     setDrugs(drugs.filter((_, i) => i !== index));
//   };

//   // =============================
//   // FOOD SUGGESTIONS
//   // =============================
//   const fetchFoodSuggestions = (value, index) => {
//     if (value.trim() === "") {
//       setFoodSuggestions(prev => ({ ...prev, [index]: [] }));
//       return;
//     }

//     const filtered = DUMMY_FOODS.filter(item =>
//       item.toLowerCase().includes(value.toLowerCase())
//     );

//     setFoodSuggestions(prev => ({
//       ...prev,
//       [index]: filtered
//     }));
//   };

//   // =============================
//   // DRUG SUGGESTIONS
//   // =============================
//   const fetchDrugSuggestions = async (value, index) => {
//     if (value.length < 2) return;

//     try {
//       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`);
//       const data = await res.json();

//       setDrugSuggestions(prev => ({
//         ...prev,
//         [index]: data || []
//       }));
//     } catch (err) {
//       console.error(err);
//     }
//   };

//   // =============================
//   // INPUT HANDLING
//   // =============================
//   const handleFoodChange = (index, value) => {
//     const updated = [...foods];
//     updated[index] = value;
//     setFoods(updated);
//     fetchFoodSuggestions(value, index);
//   };

//   const handleDrugChange = (index, value) => {
//     const updated = [...drugs];
//     updated[index] = value;
//     setDrugs(updated);
//     fetchDrugSuggestions(value, index);
//   };

//   // =============================
//   // SELECT
//   // =============================
//   const selectFood = (value, index) => {
//     const updated = [...foods];
//     updated[index] = value;
//     setFoods(updated);
//     setFoodSuggestions(prev => ({ ...prev, [index]: [] }));
//   };

//   const selectDrug = (value, index) => {
//     const updated = [...drugs];
//     updated[index] = value;
//     setDrugs(updated);
//     setDrugSuggestions(prev => ({ ...prev, [index]: [] }));
//   };

//   // =============================
//   // ANALYZE
//   // =============================
//   const analyzeInteractions = async () => {
//     setLoading(true);
//     setResult("");

//     try {
//       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
//         method: "POST",
//         headers: {
//           "Content-Type": "application/json",
//         },
//         body: JSON.stringify({
//           food: foods.filter(f => f.trim() !== ""),
//           drugs: drugs.filter(d => d.trim() !== ""),
//         }),
//       });

//       const data = await res.json();

//       setResult(data.insight || "No interaction data found.");
//       setPgxData(data.pgx || []); // ✅ ADDED

//     } catch (err) {
//       console.error(err);
//       setResult("Error fetching data.");
//       setPgxData([]); // ✅ SAFE RESET
//     }

//     setLoading(false);
//   };

//   return (
//     <div className="fbm-container">
//       <h2 className="fbm-title">Food Before Medication</h2>

//       <div className="fbm-card">

//         {/* FOOD */}
//         <div className="fbm-section">
//           <h3>Food Items</h3>

//           {foods.map((food, index) => (
//             <div key={index} className="row autocomplete-wrapper">

//               <input
//                 type="text"
//                 value={food}
//                 placeholder="Enter food item..."
//                 onChange={(e) => handleFoodChange(index, e.target.value)}
//               />

//               <button className="remove-btn" onClick={() => removeFood(index)}>✕</button>

//               {foodSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">
//                   {foodSuggestions[index].map((item, i) => (
//                     <li key={i} onClick={() => selectFood(item, index)}>
//                       {item}
//                     </li>
//                   ))}
//                 </ul>
//               )}
//             </div>
//           ))}

//           <button className="add-btn" onClick={addFood}>+ Add Food Item</button>
//         </div>

//         {/* DRUG */}
//         <div className="fbm-section">
//           <h3>Drug Names</h3>

//           {drugs.map((drug, index) => (
//             <div key={index} className="row autocomplete-wrapper">

//               <input
//                 type="text"
//                 value={drug}
//                 placeholder="Enter drug name..."
//                 onChange={(e) => handleDrugChange(index, e.target.value)}
//               />

//               <button className="remove-btn" onClick={() => removeDrug(index)}>✕</button>

//               {drugSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">
//                   {drugSuggestions[index].map((item, i) => (
//                     <li key={i} onClick={() => selectDrug(item, index)}>
//                       {item}
//                     </li>
//                   ))}
//                 </ul>
//               )}
//             </div>
//           ))}

//           <button className="add-btn" onClick={addDrug}>+ Add Drug</button>
//         </div>

//         {/* BUTTON */}
//         <button className="analyze-btn" onClick={analyzeInteractions}>
//           {loading ? "Analyzing..." : "Analyze Interactions"}
//         </button>

//         {/* RESULT */}
//         {result && (
//           <div className="result-section">
//             <h3>Analysis Result</h3>

//             <div
//               dangerouslySetInnerHTML={{ __html: formatResult(result) }}
//             />

//             {/* ================= PGX ================= */}
//             {pgxData.length > 0 && (
//               <div className="pgx-container">

//                 <div
//                   className="pgx-pill-card"
//                   onClick={() => setShowPGX(!showPGX)}
//                 >
//                   Pharmacogenomics
//                 </div>

//                 {showPGX && (
//                   <div className="pgx-details">
//                     {pgxData.map((pgx, index) => (
//                       <div key={index} className="pgx-info-card">

//                         <div className="pgx-header">
//                           <div className="pgx-tags">
//                             <span className="gene-badge">
//                               {pgx?.gene_symbols || "N/A"}
//                             </span>
//                             <span className="drug-badge">
//                               {pgx?.matched_drug || "N/A"}
//                             </span>
//                           </div>

//                           <span className="pgx-year">
//                             {pgx?.year || pgx?.publication_year || "N/A"}
//                           </span>
//                         </div>

//                         <p className="pgx-variant">
//                           {pgx?.variation_name || "No variant"}
//                         </p>

//                         <p className="pgx-description">
//                           {pgx?.publication_text || "No detailed annotation available"}
//                         </p>

//                         <div className="pgx-footer">
//                           {pgx?.pmid ? (
//                             <a
//                               href={`https://pubmed.ncbi.nlm.nih.gov/${pgx.pmid}/`}
//                               target="_blank"
//                               rel="noopener noreferrer"
//                             >
//                               View Publication
//                             </a>
//                           ) : (
//                             "No PMID"
//                           )}
//                         </div>

//                       </div>
//                     ))}
//                   </div>
//                 )}
//               </div>
//             )}

//           </div>
//         )}

//       </div>
//     </div>
//   );
// }

// export default FoodBeforeMedication;
// import React, { useState } from "react";
// import "./FoodBeforeMedication.css";

// function FoodBeforeMedication() {
//   const [foods, setFoods] = useState([""]);
//   const [drugs, setDrugs] = useState([""]);

//   const [foodSuggestions, setFoodSuggestions] = useState({});
//   const [drugSuggestions, setDrugSuggestions] = useState({});

//   const [result, setResult] = useState("");
//   const [loading, setLoading] = useState(false);

//   // ✅ PGX STATE
//   const [pgxData, setPgxData] = useState([]);
//   const [showPGX, setShowPGX] = useState(false);

//   const BASE_URL = "http://127.0.0.1:5001";

//   const DUMMY_FOODS = [
//     "Apple","Banana","Orange","Milk","Eggs","Chicken","Rice","Bread",
//     "Cheese","Yogurt","Spinach","Broccoli","Carrot","Potato",
//     "Tomato","Fish","Almonds","Peanuts","Oats","Grapes"
//   ];

//   // =============================
//   // FORMAT RESULT
//   // =============================
//   const formatResult = (text) => {
//     if (!text) return "";

//     const cleaned = text
//       .replace(/<\/?[^>]+(>|$)/g, "")
//       .replace(/\r/g, "")
//       .trim();

//     const lines = cleaned
//       .split("\n")
//       .map(l => l.trim())
//       .filter(l => l.length > 0);

//     if (lines.length === 0) {
//       return `<div class="summary-card">No meaningful data found.</div>`;
//     }

//     let summary = "";
//     const sections = {
//       interactions: [],
//       schedule: [],
//       avoid: [],
//       supplements: []
//     };

//     let currentSection = null;

//     lines.forEach((line, index) => {
//       const headerMatch = line.match(/^(Major Food-Drug Interactions|Eating Schedule Recommendations|Foods to Avoid|Nutrient Supplementation Advice)/i);

//       if (index === 0 && !headerMatch) {
//         summary = line;
//         return;
//       }

//       if (headerMatch) {
//         switch(headerMatch[1].toLowerCase()) {
//           case "major food-drug interactions": currentSection = "interactions"; break;
//           case "eating schedule recommendations": currentSection = "schedule"; break;
//           case "foods to avoid": currentSection = "avoid"; break;
//           case "nutrient supplementation advice": currentSection = "supplements"; break;
//           default: currentSection = null;
//         }
//         return;
//       }

//       if (currentSection) {
//         sections[currentSection].push(line);
//       }
//     });

//     const buildSection = (title, items) => {
//       if (!items || items.length === 0) return "";
//       return `
//         <div class="section-card">
//           <h3>${title}</h3>
//           <ul>
//             ${items.map(i => `<li>${i}</li>`).join("")}
//           </ul>
//         </div>
//       `;
//     };

//     return `
//       <div class="result-container">
//         ${summary ? `<div class="summary-card">${summary}</div>` : ""}
//         ${buildSection("Major Food-Drug Interactions", sections.interactions)}
//         ${buildSection("Eating Schedule Recommendations", sections.schedule)}
//         ${buildSection("Foods to Avoid", sections.avoid)}
//         ${buildSection("Nutrient Supplementation Advice", sections.supplements)}
//       </div>
//     `;
//   };

//   // =============================
//   // ADD / REMOVE ITEMS
//   // =============================
//   const addFood = () => setFoods([...foods, ""]);
//   const addDrug = () => setDrugs([...drugs, ""]);
//   const removeFood = (index) => setFoods(foods.filter((_, i) => i !== index));
//   const removeDrug = (index) => setDrugs(drugs.filter((_, i) => i !== index));

//   // =============================
//   // FOOD SUGGESTIONS
//   // =============================
//   const fetchFoodSuggestions = (value, index) => {
//     if (value.trim() === "") {
//       setFoodSuggestions(prev => ({ ...prev, [index]: [] }));
//       return;
//     }

//     const filtered = DUMMY_FOODS.filter(item =>
//       item.toLowerCase().includes(value.toLowerCase())
//     );

//     setFoodSuggestions(prev => ({ ...prev, [index]: filtered }));
//   };

//   // =============================
//   // DRUG SUGGESTIONS
//   // =============================
//   const fetchDrugSuggestions = async (value, index) => {
//     if (value.length < 2) return;

//     try {
//       const res = await fetch(`${BASE_URL}/api/autocomplete?q=${value}`);
//       const data = await res.json();
//       setDrugSuggestions(prev => ({ ...prev, [index]: data || [] }));
//     } catch (err) {
//       console.error(err);
//     }
//   };

//   // =============================
//   // INPUT HANDLING
//   // =============================
//   const handleFoodChange = (index, value) => {
//     const updated = [...foods];
//     updated[index] = value;
//     setFoods(updated);
//     fetchFoodSuggestions(value, index);
//   };

//   const handleDrugChange = (index, value) => {
//     const updated = [...drugs];
//     updated[index] = value;
//     setDrugs(updated);
//     fetchDrugSuggestions(value, index);
//   };

//   // =============================
//   // SELECT FROM DROPDOWN
//   // =============================
//   const selectFood = (value, index) => {
//     const updated = [...foods];
//     updated[index] = value;
//     setFoods(updated);
//     setFoodSuggestions(prev => ({ ...prev, [index]: [] }));
//   };

//   const selectDrug = (value, index) => {
//     const updated = [...drugs];
//     updated[index] = value;
//     setDrugs(updated);
//     setDrugSuggestions(prev => ({ ...prev, [index]: [] }));
//   };

//   // =============================
//   // ANALYZE INTERACTIONS
//   // =============================
//   const analyzeInteractions = async () => {
//     setLoading(true);
//     setResult("");
//     setPgxData([]);
//     setShowPGX(false);

//     try {
//       const res = await fetch(`${BASE_URL}/api/analyze-food`, {
//         method: "POST",
//         headers: { "Content-Type": "application/json" },
//         body: JSON.stringify({
//           food: foods.filter(f => f.trim() !== ""),
//           drugs: drugs.filter(d => d.trim() !== "")
//         }),
//       });

//       const data = await res.json();
//       setResult(data.insight || "No interaction data found.");
//       setPgxData(data.pgx || []);
//     } catch (err) {
//       console.error(err);
//       setResult("Error fetching data.");
//       setPgxData([]);
//     }

//     setLoading(false);
//   };

//   // =============================
//   // RENDER
//   // =============================
//   return (
//     <div className="fbm-container">
//       <h2 className="fbm-title">Food Before Medication</h2>

//       <div className="fbm-card">

//         {/* FOOD */}
//         <div className="fbm-section">
//           <h3>Food Items</h3>
//           {foods.map((food, index) => (
//             <div key={index} className="row autocomplete-wrapper">
//               <input
//                 type="text"
//                 value={food}
//                 placeholder="Enter food item..."
//                 onChange={(e) => handleFoodChange(index, e.target.value)}
//               />
//               <button className="remove-btn" onClick={() => removeFood(index)}>✕</button>

//               {foodSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">
//                   {foodSuggestions[index].map((item, i) => (
//                     <li key={i} onClick={() => selectFood(item, index)}>{item}</li>
//                   ))}
//                 </ul>
//               )}
//             </div>
//           ))}
//           <button className="add-btn" onClick={addFood}>+ Add Food Item</button>
//         </div>

//         {/* DRUG */}
//         <div className="fbm-section">
//           <h3>Drug Names</h3>
//           {drugs.map((drug, index) => (
//             <div key={index} className="row autocomplete-wrapper">
//               <input
//                 type="text"
//                 value={drug}
//                 placeholder="Enter drug name..."
//                 onChange={(e) => handleDrugChange(index, e.target.value)}
//               />
//               <button className="remove-btn" onClick={() => removeDrug(index)}>✕</button>

//               {drugSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">
//                   {drugSuggestions[index].map((item, i) => (
//                     <li key={i} onClick={() => selectDrug(item, index)}>{item}</li>
//                   ))}
//                 </ul>
//               )}
//             </div>
//           ))}
//           <button className="add-btn" onClick={addDrug}>+ Add Drug</button>
//         </div>

//         {/* ANALYZE BUTTON */}
//         <button className="analyze-btn" onClick={analyzeInteractions}>
//           {loading ? "Analyzing..." : "Analyze Interactions"}
//         </button>

//         {/* RESULT */}
//         {result && (
//           <div className="result-section">
//             <h3>Analysis Result</h3>
//             <div dangerouslySetInnerHTML={{ __html: formatResult(result) }} />

//             {/* ================= PGX ================= */}
//             {pgxData.length > 0 && (
//               <div className="pgx-container">
//                 <div className="pgx-pill-card" onClick={() => setShowPGX(!showPGX)}>
//                   Pharmacogenomics
//                 </div>

//                 {showPGX && (
//                   <div className="pgx-details">
//                     {pgxData.map((pgx, index) => (
//                       <div key={index} className="pgx-info-card">
//                         <div className="pgx-header">
//                           <div className="pgx-tags">
//                             <span className="gene-badge">{pgx?.gene_symbols || "N/A"}</span>
//                             <span className="drug-badge">{pgx?.matched_drug || "N/A"}</span>
//                           </div>
//                           <span className="pgx-year">{pgx?.year || pgx?.publication_year || "N/A"}</span>
//                         </div>
//                         <p className="pgx-variant">{pgx?.variation_name || "No variant"}</p>
//                         <p className="pgx-description">{pgx?.publication_text || "No detailed annotation available"}</p>
//                         <div className="pgx-footer">
//                           {pgx?.pmid ? (
//                             <a href={`https://pubmed.ncbi.nlm.nih.gov/${pgx.pmid}/`} target="_blank" rel="noopener noreferrer">
//                               View Publication
//                             </a>
//                           ) : "No PMID"}
//                         </div>
//                       </div>
//                     ))}
//                   </div>
//                 )}
//               </div>
//             )}
//           </div>
//         )}
//       </div>
//     </div>
//   );
// }

// export default FoodBeforeMedication;
// import React, { useState } from "react";
// import "./FoodBeforeMedication.css";

// function FoodBeforeMedication() {

//   const [foods, setFoods] = useState([""]);
//   const [drugs, setDrugs] = useState([""]);

//   const [foodSuggestions, setFoodSuggestions] = useState({});
//   const [drugSuggestions, setDrugSuggestions] = useState({});

//   const [result, setResult] = useState("");
//   const [loading, setLoading] = useState(false);

//   // ✅ PGX STATE
//   const [pgxData, setPgxData] = useState([]);

//   // ✅ TOGGLE STATES
//   const [showPGX, setShowPGX] = useState(false);
//   const [showInteractions, setShowInteractions] = useState(false);

//   const BASE_URL = "http://127.0.0.1:5001";

//   const DUMMY_FOODS = [
//     "Apple",
//     "Banana",
//     "Orange",
//     "Milk",
//     "Eggs",
//     "Chicken",
//     "Rice",
//     "Bread",
//     "Cheese",
//     "Yogurt",
//     "Spinach",
//     "Broccoli",
//     "Carrot",
//     "Potato",
//     "Tomato",
//     "Fish",
//     "Almonds",
//     "Peanuts",
//     "Oats",
//     "Grapes",
//   ];

//   // =============================
//   // FORMAT RESULT
//   // =============================
//   const formatResult = (text) => {

//     if (!text) return "";

//     const cleaned = text
//       .replace(/<\/?[^>]+(>|$)/g, "")
//       .replace(/\r/g, "")
//       .trim();

//     const lines = cleaned
//       .split("\n")
//       .map((l) => l.trim())
//       .filter((l) => l.length > 0);

//     if (lines.length === 0) {
//       return `
//         <div class="summary-card">
//           No meaningful data found.
//         </div>
//       `;
//     }

//     let summary = "";

//     const sections = {
//       interactions: [],
//       schedule: [],
//       avoid: [],
//       supplements: [],
//     };

//     let currentSection = null;

//     lines.forEach((line, index) => {

//       const lower = line.toLowerCase();

//       if (lower.includes("major food-drug interactions")) {
//         currentSection = "interactions";
//       }

//       else if (lower.includes("eating schedule recommendations")) {
//         currentSection = "schedule";
//       }

//       else if (lower.includes("foods to avoid")) {
//         currentSection = "avoid";
//       }

//       else if (
//         lower.includes("nutrient supplementation advice") ||
//         lower.includes("supplement advice")
//       ) {
//         currentSection = "supplements";
//       }

//       else if (index === 0) {
//         summary = line;
//       }

//       else if (currentSection) {
//         sections[currentSection].push(
//           line.replace(/^\d+\.\s*/, "")
//         );
//       }
//     });

//     const buildSection = (title, items) => {

//       if (!items || items.length === 0) return "";

//       return `
//         <div class="section-card">
//           <h3>${title}</h3>

//           <ul>
//             ${items.map((i) => `<li>${i}</li>`).join("")}
//           </ul>
//         </div>
//       `;
//     };

//     return `
//       <div class="result-container">

//         ${
//           summary
//             ? `<div class="summary-card">${summary}</div>`
//             : ""
//         }

//         ${buildSection(
//           "Major Food-Drug Interactions",
//           sections.interactions
//         )}

//         ${buildSection(
//           "Eating Schedule Recommendations",
//           sections.schedule
//         )}

//         ${buildSection(
//           "Foods to Avoid",
//           sections.avoid
//         )}

//         ${buildSection(
//           "Nutrient Supplementation Advice",
//           sections.supplements
//         )}

//       </div>
//     `;
//   };

//   // =============================
//   // ADD / REMOVE
//   // =============================
//   const addFood = () => {
//     setFoods([...foods, ""]);
//   };

//   const addDrug = () => {
//     setDrugs([...drugs, ""]);
//   };

//   const removeFood = (index) => {
//     setFoods(foods.filter((_, i) => i !== index));
//   };

//   const removeDrug = (index) => {
//     setDrugs(drugs.filter((_, i) => i !== index));
//   };

//   // =============================
//   // FOOD SUGGESTIONS
//   // =============================
//   const fetchFoodSuggestions = (value, index) => {

//     if (!value.trim()) {

//       setFoodSuggestions((prev) => ({
//         ...prev,
//         [index]: [],
//       }));

//       return;
//     }

//     const filtered = DUMMY_FOODS.filter((item) =>
//       item.toLowerCase().includes(value.toLowerCase())
//     );

//     setFoodSuggestions((prev) => ({
//       ...prev,
//       [index]: filtered,
//     }));
//   };

//   // =============================
//   // DRUG SUGGESTIONS
//   // =============================
//   const fetchDrugSuggestions = async (value, index) => {

//     if (value.length < 2) return;

//     try {

//       const res = await fetch(
//         `${BASE_URL}/api/autocomplete?q=${value}`
//       );

//       const data = await res.json();

//       setDrugSuggestions((prev) => ({
//         ...prev,
//         [index]: data || [],
//       }));

//     } catch (err) {
//       console.error(err);
//     }
//   };

//   // =============================
//   // INPUT HANDLING
//   // =============================
//   const handleFoodChange = (index, value) => {

//     const updated = [...foods];

//     updated[index] = value;

//     setFoods(updated);

//     fetchFoodSuggestions(value, index);
//   };

//   const handleDrugChange = (index, value) => {

//     const updated = [...drugs];

//     updated[index] = value;

//     setDrugs(updated);

//     fetchDrugSuggestions(value, index);
//   };

//   // =============================
//   // SELECT SUGGESTION
//   // =============================
//   const selectFood = (value, index) => {

//     const updated = [...foods];

//     updated[index] = value;

//     setFoods(updated);

//     setFoodSuggestions((prev) => ({
//       ...prev,
//       [index]: [],
//     }));
//   };

//   const selectDrug = (value, index) => {

//     const updated = [...drugs];

//     updated[index] = value;

//     setDrugs(updated);

//     setDrugSuggestions((prev) => ({
//       ...prev,
//       [index]: [],
//     }));
//   };

//   // =============================
//   // ANALYZE
//   // =============================
//   const analyzeInteractions = async () => {

//     setLoading(true);

//     setResult("");

//     setPgxData([]);

//     // ✅ HIDE BOTH SECTIONS INITIALLY
//     setShowPGX(false);

//     setShowInteractions(false);

//     try {

//       const res = await fetch(
//         `${BASE_URL}/api/analyze-food`,
//         {
//           method: "POST",

//           headers: {
//             "Content-Type": "application/json",
//           },

//           body: JSON.stringify({
//             food: foods.filter((f) => f.trim() !== ""),
//             drugs: drugs.filter((d) => d.trim() !== ""),
//           }),
//         }
//       );

//       const data = await res.json();

//       setResult(
//         data.insight || "No interaction data found."
//       );

//       setPgxData(data.pgx || []);

//     } catch (err) {

//       console.error(err);

//       setResult("Error fetching data.");

//       setPgxData([]);
//     }

//     setLoading(false);
//   };

//   // =============================
//   // RENDER
//   // =============================
//   return (

//     <div className="fbm-container">

//       <h2 className="fbm-title">
//         Food Before Medication
//       </h2>

//       <div className="fbm-card">

//         {/* ================= FOOD ================= */}
//         <div className="fbm-section">

//           <h3>Food Items</h3>

//           {foods.map((food, index) => (

//             <div
//               key={index}
//               className="row autocomplete-wrapper"
//             >

//               <input
//                 type="text"
//                 value={food}
//                 placeholder="Enter food item..."
//                 onChange={(e) =>
//                   handleFoodChange(index, e.target.value)
//                 }
//               />

//               {/* REMOVE BUTTON */}
//               {foods.length > 1 && (
//                 <button
//                   className="remove-btn"
//                   onClick={() => removeFood(index)}
//                 >
//                   ✕
//                 </button>
//               )}

//               {/* ADD BUTTON */}
//               {index === foods.length - 1 && (
//                 <button
//                   className="add-btn-side"
//                   onClick={addFood}
//                 >
//                   +
//                 </button>
//               )}

//               {/* DROPDOWN */}
//               {foodSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">

//                   {foodSuggestions[index].map(
//                     (item, i) => (

//                       <li
//                         key={i}
//                         onClick={() =>
//                           selectFood(item, index)
//                         }
//                       >
//                         {item}
//                       </li>

//                     )
//                   )}

//                 </ul>
//               )}

//             </div>
//           ))}

//         </div>

//         {/* ================= DRUG ================= */}
//         <div className="fbm-section">

//           <h3>Drug Names</h3>

//           {drugs.map((drug, index) => (

//             <div
//               key={index}
//               className="row autocomplete-wrapper"
//             >

//               <input
//                 type="text"
//                 value={drug}
//                 placeholder="Enter drug name..."
//                 onChange={(e) =>
//                   handleDrugChange(index, e.target.value)
//                 }
//               />

//               {/* REMOVE BUTTON */}
//               {drugs.length > 1 && (
//                 <button
//                   className="remove-btn"
//                   onClick={() => removeDrug(index)}
//                 >
//                   ✕
//                 </button>
//               )}

//               {/* ADD BUTTON */}
//               {index === drugs.length - 1 && (
//                 <button
//                   className="add-btn-side"
//                   onClick={addDrug}
//                 >
//                   +
//                 </button>
//               )}

//               {/* DROPDOWN */}
//               {drugSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">

//                   {drugSuggestions[index].map(
//                     (item, i) => (

//                       <li
//                         key={i}
//                         onClick={() =>
//                           selectDrug(item, index)
//                         }
//                       >
//                         {item}
//                       </li>

//                     )
//                   )}

//                 </ul>
//               )}

//             </div>
//           ))}

//         </div>

//         {/* ================= ANALYZE ================= */}
//         <button
//           className="analyze-btn"
//           onClick={analyzeInteractions}
//         >
//           {loading
//             ? "Analyzing..."
//             : "Analyze Interactions"}
//         </button>

//         {/* ================= TOP BUTTONS ================= */}
//         {result && (

//           <div className="top-result-buttons">

//             {/* INTERACTIONS BUTTON */}
//             <button
//               className={`toggle-btn ${
//                 showInteractions
//                   ? "active-btn"
//                   : ""
//               }`}
//               onClick={() => {

//                 setShowInteractions(
//                   !showInteractions
//                 );

//                 setShowPGX(false);
//               }}
//             >
//               Interactions
//             </button>

//             {/* PGX BUTTON */}
//             {pgxData.length > 0 && (
//               <button
//                 className={`toggle-btn ${
//                   showPGX
//                     ? "active-btn"
//                     : ""
//                 }`}
//                 onClick={() => {

//                   setShowPGX(!showPGX);

//                   setShowInteractions(false);
//                 }}
//               >
//                 Pharmacogenomics
//               </button>
//             )}

//           </div>
//         )}

//         {/* ================= INTERACTION RESULT ================= */}
//         {showInteractions && result && (

//           <div className="result-section">

//             <div
//               dangerouslySetInnerHTML={{
//                 __html: formatResult(result),
//               }}
//             />

//           </div>
//         )}

//         {/* ================= PGX ================= */}
//         {showPGX && pgxData.length > 0 && (

//           <div className="pgx-container">

//             <div className="pgx-details">

//               {pgxData.map((pgx, index) => (

//                 <div
//                   key={index}
//                   className="pgx-info-card"
//                 >

//                   <div className="pgx-header">

//                     <div className="pgx-tags">

//                       <span className="gene-badge">
//                         {pgx?.gene_symbols || "N/A"}
//                       </span>

//                       <span className="drug-badge">
//                         {pgx?.matched_drug || "N/A"}
//                       </span>

//                     </div>

//                     <span className="pgx-year">
//                       {pgx?.year ||
//                         pgx?.publication_year ||
//                         "N/A"}
//                     </span>

//                   </div>

//                   <p className="pgx-variant">
//                     {pgx?.variation_name ||
//                       "No variant"}
//                   </p>

//                   <p className="pgx-description">
//                     {pgx?.publication_text ||
//                       "No detailed annotation available"}
//                   </p>

//                   <div className="pgx-footer">

//                     {pgx?.pmid ? (
//                       <a
//                         href={`https://pubmed.ncbi.nlm.nih.gov/${pgx.pmid}/`}
//                         target="_blank"
//                         rel="noopener noreferrer"
//                       >
//                         View Publication
//                       </a>
//                     ) : (
//                       "No PMID"
//                     )}

//                   </div>

//                 </div>
//               ))}

//             </div>

//           </div>
//         )}

//       </div>
//     </div>
//   );
// }

// export default FoodBeforeMedication;
// import React, { useState } from "react";
// import "./FoodBeforeMedication.css";

// function FoodBeforeMedication() {

//   const [foods, setFoods] = useState([""]);
//   const [drugs, setDrugs] = useState([""]);

//   const [foodSuggestions, setFoodSuggestions] = useState({});
//   const [drugSuggestions, setDrugSuggestions] = useState({});

//   const [result, setResult] = useState("");
//   const [loading, setLoading] = useState(false);

//   // ✅ PGX STATE
//   const [pgxData, setPgxData] = useState([]);

//   // ✅ TOGGLE STATES
//   const [showPGX, setShowPGX] = useState(false);
//   const [showInteractions, setShowInteractions] = useState(false);

//   const BASE_URL = "http://127.0.0.1:5001";

//   const DUMMY_FOODS = [
//     "Apple",
//     "Banana",
//     "Orange",
//     "Milk",
//     "Eggs",
//     "Chicken",
//     "Rice",
//     "Bread",
//     "Cheese",
//     "Yogurt",
//     "Spinach",
//     "Broccoli",
//     "Carrot",
//     "Potato",
//     "Tomato",
//     "Fish",
//     "Almonds",
//     "Peanuts",
//     "Oats",
//     "Grapes",
//   ];

//   // =============================
//   // FORMAT RESULT
//   // =============================
//   const formatResult = (text) => {

//     if (!text) return "";

//     const cleaned = text
//       .replace(/<\/?[^>]+(>|$)/g, "")
//       .replace(/\r/g, "")
//       .trim();

//     const lines = cleaned
//       .split("\n")
//       .map((l) => l.trim())
//       .filter((l) => l.length > 0);

//     if (lines.length === 0) {
//       return `
//         <div class="summary-card">
//           No meaningful data found.
//         </div>
//       `;
//     }

//     let summary = "";

//     const sections = {
//       interactions: [],
//       schedule: [],
//       avoid: [],
//       supplements: [],
//     };

//     let currentSection = null;

//     lines.forEach((line, index) => {

//       const lower = line.toLowerCase();

//       if (lower.includes("major food-drug interactions")) {
//         currentSection = "interactions";
//       }

//       else if (lower.includes("eating schedule recommendations")) {
//         currentSection = "schedule";
//       }

//       else if (lower.includes("foods to avoid")) {
//         currentSection = "avoid";
//       }

//       else if (
//         lower.includes("nutrient supplementation advice") ||
//         lower.includes("supplement advice")
//       ) {
//         currentSection = "supplements";
//       }

//       else if (index === 0) {
//         summary = line;
//       }

//       else if (currentSection) {
//         sections[currentSection].push(
//           line.replace(/^\d+\.\s*/, "")
//         );
//       }
//     });

//     const buildSection = (title, items) => {

//       if (!items || items.length === 0) return "";

//       return `
//         <div class="section-card">
//           <h3>${title}</h3>

//           <ul>
//             ${items.map((i) => `<li>${i}</li>`).join("")}
//           </ul>
//         </div>
//       `;
//     };

//     return `
//       <div class="result-container">

//         ${
//           summary
//             ? `<div class="summary-card">${summary}</div>`
//             : ""
//         }

//         ${buildSection(
//           "Major Food-Drug Interactions",
//           sections.interactions
//         )}

//         ${buildSection(
//           "Eating Schedule Recommendations",
//           sections.schedule
//         )}

//         ${buildSection(
//           "Foods to Avoid",
//           sections.avoid
//         )}

//         ${buildSection(
//           "Nutrient Supplementation Advice",
//           sections.supplements
//         )}

//       </div>
//     `;
//   };

//   // =============================
//   // ADD FOOD
//   // =============================
//   const addFood = () => {

//     const lastFood = foods[foods.length - 1].trim();

//     // ✅ ADD TYPED FOOD VALUE
//     if (lastFood === "") return;

//     setFoods([...foods, ""]);
//   };

//   // =============================
//   // ADD DRUG
//   // =============================
//   const addDrug = () => {

//     const lastDrug = drugs[drugs.length - 1].trim();

//     // ✅ ADD TYPED DRUG VALUE
//     if (lastDrug === "") return;

//     setDrugs([...drugs, ""]);
//   };

//   // =============================
//   // REMOVE
//   // =============================
//   const removeFood = (index) => {
//     setFoods(foods.filter((_, i) => i !== index));
//   };

//   const removeDrug = (index) => {
//     setDrugs(drugs.filter((_, i) => i !== index));
//   };

//   // =============================
//   // FOOD SUGGESTIONS
//   // =============================
//   const fetchFoodSuggestions = (value, index) => {

//     if (!value.trim()) {

//       setFoodSuggestions((prev) => ({
//         ...prev,
//         [index]: [],
//       }));

//       return;
//     }

//     const filtered = DUMMY_FOODS.filter((item) =>
//       item.toLowerCase().includes(value.toLowerCase())
//     );

//     setFoodSuggestions((prev) => ({
//       ...prev,
//       [index]: filtered,
//     }));
//   };

//   // =============================
//   // DRUG SUGGESTIONS
//   // =============================
//   const fetchDrugSuggestions = async (value, index) => {

//     if (value.length < 2) {

//       setDrugSuggestions((prev) => ({
//         ...prev,
//         [index]: [],
//       }));

//       return;
//     }

//     try {

//       const res = await fetch(
//         `${BASE_URL}/api/autocomplete?q=${value}`
//       );

//       const data = await res.json();

//       setDrugSuggestions((prev) => ({
//         ...prev,
//         [index]: data || [],
//       }));

//     } catch (err) {
//       console.error(err);
//     }
//   };

//   // =============================
//   // INPUT HANDLING
//   // =============================
//   const handleFoodChange = (index, value) => {

//     const updated = [...foods];

//     updated[index] = value;

//     setFoods(updated);

//     fetchFoodSuggestions(value, index);
//   };

//   const handleDrugChange = (index, value) => {

//     const updated = [...drugs];

//     updated[index] = value;

//     setDrugs(updated);

//     fetchDrugSuggestions(value, index);
//   };

//   // =============================
//   // SELECT FOOD
//   // =============================
//   const selectFood = (value, index) => {

//     const updated = [...foods];

//     updated[index] = value;

//     setFoods(updated);

//     setFoodSuggestions((prev) => ({
//       ...prev,
//       [index]: [],
//     }));
//   };

//   // =============================
//   // SELECT DRUG
//   // =============================
//   const selectDrug = (value, index) => {

//     const updated = [...drugs];

//     updated[index] = value;

//     setDrugs(updated);

//     setDrugSuggestions((prev) => ({
//       ...prev,
//       [index]: [],
//     }));
//   };

//   // =============================
//   // ANALYZE
//   // =============================
//   const analyzeInteractions = async () => {

//     setLoading(true);

//     setResult("");

//     setPgxData([]);

//     setShowPGX(false);

//     setShowInteractions(false);

//     try {

//       const res = await fetch(
//         `${BASE_URL}/api/analyze-food`,
//         {
//           method: "POST",

//           headers: {
//             "Content-Type": "application/json",
//           },

//           body: JSON.stringify({
//             food: foods.filter((f) => f.trim() !== ""),
//             drugs: drugs.filter((d) => d.trim() !== ""),
//           }),
//         }
//       );

//       const data = await res.json();

//       setResult(
//         data.insight || "No interaction data found."
//       );

//       setPgxData(data.pgx || []);

//     } catch (err) {

//       console.error(err);

//       setResult("Error fetching data.");

//       setPgxData([]);
//     }

//     setLoading(false);
//   };

//   // =============================
//   // RENDER
//   // =============================
//   return (

//     <div className="fbm-container">

//       <h2 className="fbm-title">
//         Food Before Medication
//       </h2>

//       <div className="fbm-card">

//         {/* ================= FOOD ================= */}
//         <div className="fbm-section">

//           <h3>Food Items</h3>

//           {foods.map((food, index) => (

//             <div
//               key={index}
//               className="row autocomplete-wrapper"
//             >

//               <input
//                 type="text"
//                 value={food}
//                 placeholder="Enter food item..."
//                 onChange={(e) =>
//                   handleFoodChange(index, e.target.value)
//                 }
//               />

//               {/* REMOVE BUTTON */}
//               {foods.length > 1 && (
//                 <button
//                   className="remove-btn"
//                   onClick={() => removeFood(index)}
//                 >
//                   ✕
//                 </button>
//               )}

//               {/* ADD BUTTON */}
//               {index === foods.length - 1 && (
//                 <button
//                   className="add-btn-side"
//                   onClick={addFood}
//                 >
//                   +
//                 </button>
//               )}

//               {/* DROPDOWN */}
//               {foodSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">

//                   {foodSuggestions[index].map(
//                     (item, i) => (

//                       <li
//                         key={i}
//                         onClick={() =>
//                           selectFood(item, index)
//                         }
//                       >
//                         {item}
//                       </li>

//                     )
//                   )}

//                 </ul>
//               )}

//             </div>
//           ))}

//         </div>

//         {/* ================= DRUG ================= */}
//         <div className="fbm-section">

//           <h3>Drug Names</h3>

//           {drugs.map((drug, index) => (

//             <div
//               key={index}
//               className="row autocomplete-wrapper"
//             >

//               <input
//                 type="text"
//                 value={drug}
//                 placeholder="Enter drug name..."
//                 onChange={(e) =>
//                   handleDrugChange(index, e.target.value)
//                 }
//               />

//               {/* REMOVE BUTTON */}
//               {drugs.length > 1 && (
//                 <button
//                   className="remove-btn"
//                   onClick={() => removeDrug(index)}
//                 >
//                   ✕
//                 </button>
//               )}

//               {/* ADD BUTTON */}
//               {index === drugs.length - 1 && (
//                 <button
//                   className="add-btn-side"
//                   onClick={addDrug}
//                 >
//                   +
//                 </button>
//               )}

//               {/* DROPDOWN */}
//               {drugSuggestions[index]?.length > 0 && (
//                 <ul className="dropdown">

//                   {drugSuggestions[index].map(
//                     (item, i) => (

//                       <li
//                         key={i}
//                         onClick={() =>
//                           selectDrug(item, index)
//                         }
//                       >
//                         {item}
//                       </li>

//                     )
//                   )}

//                 </ul>
//               )}

//             </div>
//           ))}

//         </div>

//         {/* ================= ANALYZE ================= */}
//         <button
//           className="analyze-btn"
//           onClick={analyzeInteractions}
//         >
//           {loading
//             ? "Analyzing..."
//             : "Analyze Interactions"}
//         </button>

//         {/* ================= TOP BUTTONS ================= */}
//         {result && (

//           <div className="top-result-buttons">

//             {/* INTERACTIONS BUTTON */}
//             <button
//               className={`toggle-btn ${
//                 showInteractions
//                   ? "active-btn"
//                   : ""
//               }`}
//               onClick={() => {

//                 setShowInteractions(
//                   !showInteractions
//                 );

//                 setShowPGX(false);
//               }}
//             >
//               Interactions
//             </button>

//             {/* PGX BUTTON */}
//             {pgxData.length > 0 && (
//               <button
//                 className={`toggle-btn ${
//                   showPGX
//                     ? "active-btn"
//                     : ""
//                 }`}
//                 onClick={() => {

//                   setShowPGX(!showPGX);

//                   setShowInteractions(false);
//                 }}
//               >
//                 Pharmacogenomics
//               </button>
//             )}

//           </div>
//         )}

//         {/* ================= INTERACTION RESULT ================= */}
//         {showInteractions && result && (

//           <div className="result-section">

//             <div
//               dangerouslySetInnerHTML={{
//                 __html: formatResult(result),
//               }}
//             />

//           </div>
//         )}

//         {/* ================= PGX ================= */}
//         {showPGX && pgxData.length > 0 && (

//           <div className="pgx-container">

//             <div className="pgx-details">

//               {pgxData.map((pgx, index) => (

//                 <div
//                   key={index}
//                   className="pgx-info-card"
//                 >

//                   <div className="pgx-header">

//                     <div className="pgx-tags">

//                       <span className="gene-badge">
//                         {pgx?.gene_symbols || "N/A"}
//                       </span>

//                       <span className="drug-badge">
//                         {pgx?.matched_drug || "N/A"}
//                       </span>

//                     </div>

//                     <span className="pgx-year">
//                       {pgx?.year ||
//                         pgx?.publication_year ||
//                         "N/A"}
//                     </span>

//                   </div>

//                   <p className="pgx-variant">
//                     {pgx?.variation_name ||
//                       "No variant"}
//                   </p>

//                   <p className="pgx-description">
//                     {pgx?.publication_text ||
//                       "No detailed annotation available"}
//                   </p>

//                   <div className="pgx-footer">

//                     {pgx?.pmid ? (
//                       <a
//                         href={`https://pubmed.ncbi.nlm.nih.gov/${pgx.pmid}/`}
//                         target="_blank"
//                         rel="noopener noreferrer"
//                       >
//                         View Publication
//                       </a>
//                     ) : (
//                       "No PMID"
//                     )}

//                   </div>

//                 </div>
//               ))}

//             </div>

//           </div>
//         )}

//       </div>
//     </div>
//   );
// }

// export default FoodBeforeMedication;
import React, { useState } from "react";
import "./FoodBeforeMedication.css";

function FoodBeforeMedication() {

  const [foods, setFoods] = useState([""]);
  const [drugs, setDrugs] = useState([""]);

  const [foodSuggestions, setFoodSuggestions] = useState({});
  const [drugSuggestions, setDrugSuggestions] = useState({});

  const [result, setResult] = useState("");
  const [resultError, setResultError] = useState("");
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);

  // ✅ PGX STATE
  const [pgxData, setPgxData] = useState([]);

  // ✅ TOGGLE STATES
  const [showPGX, setShowPGX] = useState(false);
  const [showInteractions, setShowInteractions] = useState(false);


  const DUMMY_FOODS = [
    "Apple",
    "Banana",
    "Orange",
    "Milk",
    "Eggs",
    "Chicken",
    "Rice",
    "Bread",
    "Cheese",
    "Yogurt",
    "Spinach",
    "Broccoli",
    "Carrot",
    "Potato",
    "Tomato",
    "Fish",
    "Almonds",
    "Peanuts",
    "Oats",
    "Grapes",
  ];

  // =============================
  // FORMAT RESULT
  // =============================
  const formatResult = (text) => {

    if (!text) return "";

    const cleaned = text
      .replace(/<\/?[^>]+(>|$)/g, "")
      .replace(/\r/g, "")
      .trim();

    const lines = cleaned
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) {
      return `
        <div class="summary-card">
          No meaningful data found.
        </div>
      `;
    }

    let summary = "";

    const sections = {
      interactions: [],
      schedule: [],
      avoid: [],
      supplements: [],
    };

    let currentSection = null;

    lines.forEach((line, index) => {

      const lower = line.toLowerCase();

      if (lower.includes("major food-drug interactions")) {
        currentSection = "interactions";
      }

      else if (lower.includes("eating schedule recommendations")) {
        currentSection = "schedule";
      }

      else if (lower.includes("foods to avoid")) {
        currentSection = "avoid";
      }

      else if (
        lower.includes("nutrient supplementation advice") ||
        lower.includes("supplement advice")
      ) {
        currentSection = "supplements";
      }

      else if (index === 0) {
        summary = line;
      }

      else if (currentSection) {
        sections[currentSection].push(
          line.replace(/^\d+\.\s*/, "")
        );
      }
    });

    const buildSection = (title, items) => {

      if (!items || items.length === 0) return "";

      return `
        <div class="section-card">
          <h3>${title}</h3>

          <ul>
            ${items.map((i) => `<li>${i}</li>`).join("")}
          </ul>
        </div>
      `;
    };

    return `
      <div class="result-container">

        ${
          summary
            ? `<div class="summary-card">${summary}</div>`
            : ""
        }

        ${buildSection(
          "Major Food-Drug Interactions",
          sections.interactions
        )}

        ${buildSection(
          "Eating Schedule Recommendations",
          sections.schedule
        )}

        ${buildSection(
          "Foods to Avoid",
          sections.avoid
        )}

        ${buildSection(
          "Nutrient Supplementation Advice",
          sections.supplements
        )}

      </div>
    `;
  };

  // =============================
  // ADD FOOD
  // =============================
  const addFood = () => {

    const lastFood = foods[foods.length - 1].trim();

    // ✅ DON'T ADD EMPTY FIELD
    if (lastFood === "") return;

    // ✅ KEEP ONLY TYPED VALUE
    setFoods([...foods]);
  };

  // =============================
  // ADD DRUG
  // =============================
  const addDrug = () => {

    const lastDrug = drugs[drugs.length - 1].trim();

    // ✅ DON'T ADD EMPTY FIELD
    if (lastDrug === "") return;

    // ✅ KEEP ONLY TYPED VALUE
    setDrugs([...drugs]);
  };

  // =============================
  // REMOVE
  // =============================
  const removeFood = (index) => {
    setFoods(foods.filter((_, i) => i !== index));
  };

  const removeDrug = (index) => {
    setDrugs(drugs.filter((_, i) => i !== index));
  };

  // =============================
  // FOOD SUGGESTIONS
  // =============================
  const fetchFoodSuggestions = (value, index) => {

    if (!value.trim()) {

      setFoodSuggestions((prev) => ({
        ...prev,
        [index]: [],
      }));

      return;
    }

    const filtered = DUMMY_FOODS.filter((item) =>
      item.toLowerCase().includes(value.toLowerCase())
    );

    setFoodSuggestions((prev) => ({
      ...prev,
      [index]: filtered,
    }));
  };

  // =============================
  // DRUG SUGGESTIONS
  // =============================
  const fetchDrugSuggestions = async (value, index) => {

    if (value.length < 2) {

      setDrugSuggestions((prev) => ({
        ...prev,
        [index]: [],
      }));

      return;
    }

    try {

      const res = await fetch(
        `${BASE_URL}/api/autocomplete?q=${value}`
      );

      const data = await res.json();

      setDrugSuggestions((prev) => ({
        ...prev,
        [index]: data || [],
      }));

    } catch (err) {
      console.error(err);
    }
  };

  // =============================
  // INPUT HANDLING
  // =============================
  const handleFoodChange = (index, value) => {

    const updated = [...foods];

    updated[index] = value;

    setFoods(updated);

    fetchFoodSuggestions(value, index);
  };

  const handleDrugChange = (index, value) => {

    const updated = [...drugs];

    updated[index] = value;

    setDrugs(updated);

    fetchDrugSuggestions(value, index);
  };

  // =============================
  // SELECT FOOD
  // =============================
  const selectFood = (value, index) => {

    const updated = [...foods];

    updated[index] = value;

    setFoods(updated);

    setFoodSuggestions((prev) => ({
      ...prev,
      [index]: [],
    }));
  };

  // =============================
  // SELECT DRUG
  // =============================
  const selectDrug = (value, index) => {

    const updated = [...drugs];

    updated[index] = value;

    setDrugs(updated);

    setDrugSuggestions((prev) => ({
      ...prev,
      [index]: [],
    }));
  };

  // =============================
  // ANALYZE
  // =============================
  const analyzeInteractions = async () => {

    setFormError("");
    setResultError("");

    const cleanFoods = foods.filter((f) => f.trim() !== "");
    const cleanDrugs = drugs.filter((d) => d.trim() !== "");

    if (cleanDrugs.length === 0) {
      setFormError("Add at least one medication before checking food interactions.");
      return;
    }

    setLoading(true);

    setResult("");

    setPgxData([]);

    setShowPGX(false);

    setShowInteractions(false);

    try {

      const res = await fetch(
        `${BASE_URL}/api/analyze-food`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            food: cleanFoods,
            drugs: cleanDrugs,
          }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        // Distinguish a real backend failure from a genuinely empty result --
        // previously this fell through to a misleading "No interaction data
        // found" even when the request had actually failed server-side.
        const message = Array.isArray(data?.detail)
          ? data.detail.map((d) => d.msg).join(" ")
          : data?.detail || "Unable to analyze food interactions. Please try again.";
        setResultError(message);
        setLoading(false);
        return;
      }

      setResult(
        data.insight || "No interaction data found."
      );

      setPgxData(data.pgx || []);

    } catch (err) {

      console.error(err);

      setResultError("Unable to reach the server. Check your connection and try again.");

      setPgxData([]);
    }

    setLoading(false);
  };

  // =============================
  // RENDER
  // =============================
  return (

    <div className="fbm-container">

      <h2 className="fbm-title">
        Food Before Medication
      </h2>

      <div className="fbm-card">

        {/* ================= FOOD ================= */}
        <div className="fbm-section">

          <h3>Food Items</h3>

          {foods.map((food, index) => (

            <div
              key={index}
              className="row autocomplete-wrapper"
            >

              <input
                type="text"
                value={food}
                placeholder="Enter food item..."
                onChange={(e) =>
                  handleFoodChange(index, e.target.value)
                }
              />

              {/* REMOVE BUTTON */}
              {foods.length > 1 && (
                <button
                  className="remove-btn"
                  onClick={() => removeFood(index)}
                >
                  ✕
                </button>
              )}

              {/* ADD BUTTON */}
              {index === foods.length - 1 && (
                <button
                  className="add-btn-side"
                  onClick={addFood}
                >
                  +
                </button>
              )}

              {/* DROPDOWN */}
              {foodSuggestions[index]?.length > 0 && (
                <ul className="dropdown">

                  {foodSuggestions[index].map(
                    (item, i) => (

                      <li
                        key={i}
                        onClick={() =>
                          selectFood(item, index)
                        }
                      >
                        {item}
                      </li>

                    )
                  )}

                </ul>
              )}

            </div>
          ))}

        </div>

        {/* ================= DRUG ================= */}
        <div className="fbm-section">

          <h3>Drug Names</h3>

          {drugs.map((drug, index) => (

            <div
              key={index}
              className="row autocomplete-wrapper"
            >

              <input
                type="text"
                value={drug}
                placeholder="Enter drug name..."
                onChange={(e) =>
                  handleDrugChange(index, e.target.value)
                }
              />

              {/* REMOVE BUTTON */}
              {drugs.length > 1 && (
                <button
                  className="remove-btn"
                  onClick={() => removeDrug(index)}
                >
                  ✕
                </button>
              )}

              {/* ADD BUTTON */}
              {index === drugs.length - 1 && (
                <button
                  className="add-btn-side"
                  onClick={addDrug}
                >
                  +
                </button>
              )}

              {/* DROPDOWN */}
              {drugSuggestions[index]?.length > 0 && (
                <ul className="dropdown">

                  {drugSuggestions[index].map(
                    (item, i) => (

                      <li
                        key={i}
                        onClick={() =>
                          selectDrug(item, index)
                        }
                      >
                        {item}
                      </li>

                    )
                  )}

                </ul>
              )}

            </div>
          ))}

        </div>

        {/* ================= ANALYZE ================= */}
        <button
          className="analyze-btn"
          onClick={analyzeInteractions}
        >
          {loading
            ? "Analyzing..."
            : "Analyze Interactions"}
        </button>

        {formError && (
          <p style={{ color: "#b91c1c", fontWeight: 500 }}>{formError}</p>
        )}

        {resultError && (
          <p style={{ color: "#b91c1c", fontWeight: 500 }}>{resultError}</p>
        )}

        {/* ================= TOP BUTTONS ================= */}
        {result && !resultError && (

          <div className="top-result-buttons">

            {/* INTERACTIONS BUTTON */}
            <button
              className={`toggle-btn ${
                showInteractions
                  ? "active-btn"
                  : ""
              }`}
              onClick={() => {

                setShowInteractions(
                  !showInteractions
                );

                setShowPGX(false);
              }}
            >
              Interactions
            </button>

            {/* PGX BUTTON */}
            {pgxData.length > 0 && (
              <button
                className={`toggle-btn ${
                  showPGX
                    ? "active-btn"
                    : ""
                }`}
                onClick={() => {

                  setShowPGX(!showPGX);

                  setShowInteractions(false);
                }}
              >
                Pharmacogenomics
              </button>
            )}

          </div>
        )}

        {/* ================= INTERACTION RESULT ================= */}
        {showInteractions && result && (

          <div className="result-section">

            <div
              dangerouslySetInnerHTML={{
                __html: formatResult(result),
              }}
            />

          </div>
        )}

        {/* ================= PGX ================= */}
        {showPGX && pgxData.length > 0 && (

          <div className="pgx-container">

            <div className="pgx-details">

              {pgxData.map((pgx, index) => (

                <div
                  key={index}
                  className="pgx-info-card"
                >

                  <div className="pgx-header">

                    <div className="pgx-tags">

                      <span className="gene-badge">
                        {pgx?.gene_symbols || "N/A"}
                      </span>

                      <span className="drug-badge">
                        {pgx?.matched_drug || "N/A"}
                      </span>

                    </div>

                    <span className="pgx-year">
                      {pgx?.year ||
                        pgx?.publication_year ||
                        "N/A"}
                    </span>

                  </div>

                  <p className="pgx-variant">
                    {pgx?.variation_name ||
                      "No variant"}
                  </p>

                  <p className="pgx-description">
                    {pgx?.publication_text ||
                      "No detailed annotation available"}
                  </p>

                  <div className="pgx-footer">

                    {pgx?.pmid ? (
                      <a
                        href={`https://pubmed.ncbi.nlm.nih.gov/${pgx.pmid}/`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        View Publication
                      </a>
                    ) : (
                      "No PMID"
                    )}

                  </div>

                </div>
              ))}

            </div>

          </div>
        )}

      </div>
    </div>
  );
}

export default FoodBeforeMedication;
