// import React, { useState } from "react";
// import "./DrugInfo.css";

// function DrugInfo() {
//   const [search, setSearch] = useState("");

//   const handleSearch = () => {
//     console.log("Search:", search);
//   };

//   return (
//     <div className="drug-page">
//       <h2 className="heading">Search Drug Information, Images</h2>

//       <div className="search-wrapper">
//         <input
//           type="text"
//           placeholder="Search Drugs..."
//           value={search}
//           onChange={(e) => setSearch(e.target.value)}
//         />

//         <button onClick={handleSearch}>Search</button>
//       </div>
//     </div>
//   );
// }

// export default DrugInfo;
// import React, { useState } from "react";
// import "./DrugInfo.css";

// function DrugInfo() {
//   const [search, setSearch] = useState("");

//   const handleSearch = () => {
//     console.log("Search:", search);
//   };

//   const alphabets = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

//   return (
//     <div className="drug-page">
//       <h2 className="heading">Search Drug Information, Images</h2>

//       <div className="search-wrapper">
//         <input
//           type="text"
//           placeholder="Search Drugs..."
//           value={search}
//           onChange={(e) => setSearch(e.target.value)}
//         />

//         <button onClick={handleSearch}>Search</button>
//       </div>

//       {/* A-Z Section Added Below */}
//       <div className="az-section">
//         <h3>Browse Drugs A to Z</h3>

//         <div className="az-grid">
//           {alphabets.map((letter) => (
//             <span
//               key={letter}
//               className="az-letter"
//               onClick={() => console.log("Clicked:", letter)}
//             >
//               {letter}
//             </span>
//           ))}
//         </div>
//       </div>
//     </div>
//   );
// }

// export default DrugInfo;
// import React, { useState, useEffect } from "react";
// import "./DrugInfo.css";

// const API_BASE = "http://localhost:5050";

// function DrugInfo() {
//   const [search, setSearch] = useState("");
//   const [results, setResults] = useState([]);
//   const [products, setProducts] = useState([]);
//   const [loading, setLoading] = useState(false);
//   const [openIndex, setOpenIndex] = useState(null);
//   const [showDropdown, setShowDropdown] = useState(false);

//   const alphabets = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

//   // 🔍 AUTOCOMPLETE SEARCH
//   useEffect(() => {
//     if (search.length < 2) {
//       setResults([]);
//       return;
//     }

//     const fetchData = async () => {
//       setLoading(true);
//       try {
//         const res = await fetch(
//           `${API_BASE}/api/search?q=${encodeURIComponent(search)}`
//         );
//         const data = await res.json();
//         setResults(Array.isArray(data) ? data : []);
//       } catch (err) {
//         console.error("Search error:", err);
//         setResults([]);
//       }
//       setLoading(false);
//     };

//     const delay = setTimeout(fetchData, 400);
//     return () => clearTimeout(delay);
//   }, [search]);

//   // 🔥 FETCH PRODUCTS
//   const fetchProducts = async (query = "", alpha = "", category = "") => {
//     setLoading(true);
//     try {
//       const res = await fetch(
//         `${API_BASE}/api/products?q=${encodeURIComponent(
//           query
//         )}&alpha=${encodeURIComponent(alpha)}&category=${encodeURIComponent(category)}`
//       );

//       const data = await res.json();
//       setProducts(Array.isArray(data) ? data : []);
//     } catch (err) {
//       console.error("Products error:", err);
//       setProducts([]);
//     }
//     setLoading(false);
//   };

//   // ❌ Close dropdown on outside click
//   useEffect(() => {
//     const handleClickOutside = () => {
//       setShowDropdown(false);
//     };

//     document.addEventListener("click", handleClickOutside);
//     return () => document.removeEventListener("click", handleClickOutside);
//   }, []);

//   // A-Z click
//   const handleAlphaClick = (letter) => {
//     fetchProducts("", letter, "");
//   };

//   // Select search suggestion
//   const handleSelect = (term) => {
//     setSearch(term);
//     setResults([]);
//     setShowDropdown(false);
//     fetchProducts(term, "", "");
//   };

//   // CIMS classes
//   const cimsClasses = [
//     "Gastrointestinal & Hepatobiliary System",
//     "Cardiovascular & Hematopoietic System",
//     "Respiratory System",
//     "Central Nervous System",
//     "Musculo-Skeletal System",
//     "Hormones",
//     "Contraceptive Agents",
//     "Anti-Infectives (Systemic)",
//     "Oncology",
//     "Genito-Urinary System",
//     "Endocrine & Metabolic System",
//     "Allergy & Immune System",
//     "Nutrition",
//     "Eye",
//     "Ear & Mouth / Throat",
//     "Dermatological Therapy",
//     "Anaesthetics, Surgical Preparations & Wound Care",
//     "Antidotes, Detoxifying Agents & Drugs Used in Substance Dependence",
//     "Intravenous & Other Sterile Solutions",
//     "Radiographic & Diagnostic Agents",
//     "Other Therapeutic Products",
//     "Vitamins & Minerals",
//     "Health Supplements & Food",
//     "Dermatological & Personal Care"
//   ];

//   return (
//     <div className="drug-page">
//       <h2 className="heading">Search Drug Information</h2>

//       {/* SEARCH BOX */}
//       <div
//         className="search-wrapper"
//         onClick={(e) => e.stopPropagation()}
//       >
//         <input
//           type="text"
//           placeholder="Search Drugs..."
//           value={search}
//           onChange={(e) => {
//             setSearch(e.target.value);
//             setShowDropdown(true);
//           }}
//           onFocus={() => setShowDropdown(true)}
//         />

//         {/* DROPDOWN */}
//         {showDropdown && search.length >= 2 && (
//           <div className="results-box">
//             {loading ? (
//               <p>Loading...</p>
//             ) : results.length === 0 ? (
//               <p className="no-result">No results found</p>
//             ) : (
//               results.map((item, index) => (
//                 <div
//                   key={index}
//                   className="result-item"
//                   onClick={() => handleSelect(item.term)}
//                 >
//                   <strong>{item.term}</strong>
//                   <span className="type"> ({item.type})</span>
//                 </div>
//               ))
//             )}
//           </div>
//         )}
//       </div>

//       {/* A-Z SECTION */}
//       <div className="az-section">
//         <h3>Browse Drugs A to Z</h3>
//         <div className="az-grid">
//           {alphabets.map((letter) => (
//             <span
//               key={letter}
//               className="az-letter"
//               onClick={() => handleAlphaClick(letter)}
//             >
//               {letter}
//             </span>
//           ))}
//         </div>
//       </div>

//       {/* CIMS SECTION */}
//       <div className="cims-section">
//         <h3>Browse by CIMS Class</h3>

//         <div className="cims-grid">
//           {cimsClasses.map((item, index) => (
//             <div key={index} className="cims-item">
//               <div
//                 className="cims-header"
//                 onClick={() => {
//                   setOpenIndex(openIndex === index ? null : index);
//                   fetchProducts("", "", item);
//                 }}
//               >
//                 <span>
//                   {index + 1}. {item}
//                 </span>
//                 <span>{openIndex === index ? "-" : "+"}</span>
//               </div>
//             </div>
//           ))}
//         </div>
//       </div>

//       {/* PRODUCTS */}
//       <div className="results-grid">
//         {loading ? (
//           <p>Loading products...</p>
//         ) : products.length === 0 ? (
//           <p>No products found</p>
//         ) : (
//           products.map((drug, i) => (
//             <div key={i} className="drug-card">
//               <h4>{drug.name}</h4>
//               <p><strong>Brand:</strong> {drug.brand}</p>
//               <p><strong>Generic:</strong> {drug.generic_name}</p>
//               <p><strong>Use:</strong> {drug.uses}</p>
//             </div>
//           ))
//         )}
//       </div>
//     </div>
//   );
// }

// export default DrugInfo;
// import React, { useState, useEffect } from "react";
// import "./DrugInfo.css";

// const API_BASE = "http://localhost:5050";

// function DrugInfo() {
//   const [search, setSearch] = useState("");
//   const [results, setResults] = useState([]);
//   const [products, setProducts] = useState([]);
//   const [loading, setLoading] = useState(false);
//   const [openIndex, setOpenIndex] = useState(null);
//   const [showDropdown, setShowDropdown] = useState(false);

//   const alphabets = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

//   // 🔍 AUTOCOMPLETE SEARCH
//   useEffect(() => {
//     if (search.length < 2) {
//       setResults([]);
//       return;
//     }

//     const fetchData = async () => {
//       setLoading(true);
//       try {
//         const res = await fetch(
//           `${API_BASE}/api/search?q=${encodeURIComponent(search)}`
//         );
//         const data = await res.json();
//         setResults(Array.isArray(data) ? data : []);
//       } catch (err) {
//         console.error("Search error:", err);
//         setResults([]);
//       }
//       setLoading(false);
//     };

//     const delay = setTimeout(fetchData, 400);
//     return () => clearTimeout(delay);
//   }, [search]);

//   // 🔥 FETCH PRODUCTS (UPDATED SMART QUERY)
//   const fetchProducts = async (query = "", alpha = "", category = "") => {
//     setLoading(true);
//     try {
//       const res = await fetch(
//         `${API_BASE}/api/products?q=${encodeURIComponent(
//           query
//         )}&alpha=${encodeURIComponent(alpha)}&category=${encodeURIComponent(category)}`
//       );

//       const data = await res.json();
//       setProducts(Array.isArray(data) ? data : []);
//     } catch (err) {
//       console.error("Products error:", err);
//       setProducts([]);
//     }
//     setLoading(false);

//     // 🔥 auto scroll to results after click
//     setTimeout(() => {
//       document.querySelector(".results-grid")?.scrollIntoView({
//         behavior: "smooth",
//       });
//     }, 200);
//   };

//   // ❌ Close dropdown on outside click
//   useEffect(() => {
//     const handleClickOutside = () => {
//       setShowDropdown(false);
//     };

//     document.addEventListener("click", handleClickOutside);
//     return () => document.removeEventListener("click", handleClickOutside);
//   }, []);

//   // A-Z click
//   const handleAlphaClick = (letter) => {
//     fetchProducts("", letter, "");
//   };

//   // ✅ UPDATED CLICK HANDLER (IMPORTANT FIX)
//   const handleSelect = (term) => {
//     setSearch(term);
//     setResults([]);
//     setShowDropdown(false);

//     // 🔥 SMART SEARCH (better results from backend LIKE query)
//     fetchProducts(term, "", "");
//   };

//   // CIMS classes
//   const cimsClasses = [
//     "Gastrointestinal & Hepatobiliary System",
//     "Cardiovascular & Hematopoietic System",
//     "Respiratory System",
//     "Central Nervous System",
//     "Musculo-Skeletal System",
//     "Hormones",
//     "Contraceptive Agents",
//     "Anti-Infectives (Systemic)",
//     "Oncology",
//     "Genito-Urinary System",
//     "Endocrine & Metabolic System",
//     "Allergy & Immune System",
//     "Nutrition",
//     "Eye",
//     "Ear & Mouth / Throat",
//     "Dermatological Therapy",
//     "Anaesthetics, Surgical Preparations & Wound Care",
//     "Antidotes, Detoxifying Agents & Drugs Used in Substance Dependence",
//     "Intravenous & Other Sterile Solutions",
//     "Radiographic & Diagnostic Agents",
//     "Other Therapeutic Products",
//     "Vitamins & Minerals",
//     "Health Supplements & Food",
//     "Dermatological & Personal Care"
//   ];

//   return (
//     <div className="drug-page">
//       <h2 className="heading">Search Drug Information</h2>

//       {/* SEARCH BOX */}
//       <div
//         className="search-wrapper"
//         onClick={(e) => e.stopPropagation()}
//       >
//         <input
//           type="text"
//           placeholder="Search Drugs..."
//           value={search}
//           onChange={(e) => {
//             setSearch(e.target.value);
//             setShowDropdown(true);
//           }}
//           onFocus={() => setShowDropdown(true)}
//         />

//         {/* DROPDOWN */}
//         {showDropdown && search.length >= 2 && (
//           <div className="results-box">
//             {loading ? (
//               <p>Loading...</p>
//             ) : results.length === 0 ? (
//               <p className="no-result">No results found</p>
//             ) : (
//               results.map((item, index) => (
//                 <div
//                   key={index}
//                   className="result-item"
//                   onClick={() => handleSelect(item.term)}
//                 >
//                   <strong>{item.term}</strong>
//                   <span className="type"> ({item.type})</span>
//                 </div>
//               ))
//             )}
//           </div>
//         )}
//       </div>

//       {/* A-Z SECTION */}
//       <div className="az-section">
//         <h3>Browse Drugs A to Z</h3>
//         <div className="az-grid">
//           {alphabets.map((letter) => (
//             <span
//               key={letter}
//               className="az-letter"
//               onClick={() => handleAlphaClick(letter)}
//             >
//               {letter}
//             </span>
//           ))}
//         </div>
//       </div>

//       {/* CIMS SECTION */}
//       <div className="cims-section">
//         <h3>Browse by CIMS Class</h3>

//         <div className="cims-grid">
//           {cimsClasses.map((item, index) => (
//             <div key={index} className="cims-item">
//               <div
//                 className="cims-header"
//                 onClick={() => {
//                   setOpenIndex(openIndex === index ? null : index);
//                   fetchProducts("", "", item);
//                 }}
//               >
//                 <span>
//                   {index + 1}. {item}
//                 </span>
//                 <span>{openIndex === index ? "-" : "+"}</span>
//               </div>
//             </div>
//           ))}
//         </div>
//       </div>

//       {/* PRODUCTS */}
//       <div className="results-grid">
//         {loading ? (
//           <p>Loading products...</p>
//         ) : products.length === 0 ? (
//           <p>No products found</p>
//         ) : (
//           products.map((drug, i) => (
//             <div key={i} className="drug-card">
//               <h4>{drug.name}</h4>
//               <p><strong>Brand:</strong> {drug.brand}</p>
//               <p><strong>Generic:</strong> {drug.generic_name}</p>
//               <p><strong>Use:</strong> {drug.uses}</p>
//             </div>
//           ))
//         )}
//       </div>
//     </div>
//   );
// }

// export default DrugInfo;
// import React, { useState, useEffect } from "react";
// import "./DrugInfo.css";

// const API_BASE = "http://localhost:5050";

// function DrugInfo() {
//   const [search, setSearch] = useState("");
//   const [results, setResults] = useState([]);
//   const [products, setProducts] = useState([]);
//   const [categories, setCategories] = useState({});
//   const [openIndex, setOpenIndex] = useState(null);
//   const [loading, setLoading] = useState(false);
//   const [showDropdown, setShowDropdown] = useState(false);

//   const alphabets = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

//   // =========================
//   // 🔍 AUTOCOMPLETE SEARCH
//   // =========================
//   useEffect(() => {
//     if (search.length < 2) {
//       setResults([]);
//       return;
//     }

//     const fetchData = async () => {
//       setLoading(true);
//       try {
//         const res = await fetch(
//           `${API_BASE}/api/search?q=${encodeURIComponent(search)}`
//         );
//         const data = await res.json();
//         setResults(Array.isArray(data) ? data : []);
//       } catch (err) {
//         console.error(err);
//         setResults([]);
//       }
//       setLoading(false);
//     };

//     const delay = setTimeout(fetchData, 400);
//     return () => clearTimeout(delay);
//   }, [search]);

//   // =========================
//   // 📦 FETCH PRODUCTS
//   // =========================
//   const fetchProducts = async (query = "", alpha = "", category = "") => {
//     setLoading(true);
//     try {
//       const res = await fetch(
//         `${API_BASE}/api/products?q=${query}&alpha=${alpha}&category=${category}`
//       );
//       const data = await res.json();
//       setProducts(Array.isArray(data) ? data : []);
//     } catch (err) {
//       console.error(err);
//       setProducts([]);
//     }
//     setLoading(false);
//   };

//   // =========================
//   // 🧠 FETCH CATEGORIES (CIMS)
//   // =========================
//   useEffect(() => {
//     const fetchCategories = async () => {
//       try {
//         const res = await fetch(`${API_BASE}/api/categories`);
//         const data = await res.json();
//         setCategories(data || {});
//       } catch (err) {
//         console.error("Category error:", err);
//         setCategories({});
//       }
//     };

//     fetchCategories();
//   }, []);

//   // =========================
//   // SEARCH HANDLERS
//   // =========================
//   const handleSelect = (term) => {
//     setSearch(term);
//     setResults([]);
//     setShowDropdown(false);
//     fetchProducts(term);
//   };

//   const handleAlphaClick = (letter) => {
//     fetchProducts("", letter, "");
//   };

//   // =========================
//   // OUTSIDE CLICK CLOSE
//   // =========================
//   useEffect(() => {
//     const handleClick = () => setShowDropdown(false);
//     document.addEventListener("click", handleClick);
//     return () => document.removeEventListener("click", handleClick);
//   }, []);

//   return (
//     <div className="drug-page">

//       {/* ================= SEARCH ================= */}
//       <h2 className="heading">Search Drug Information</h2>

//       <div className="search-wrapper" onClick={(e) => e.stopPropagation()}>
//         <input
//           type="text"
//           placeholder="Search Drugs..."
//           value={search}
//           onChange={(e) => {
//             setSearch(e.target.value);
//             setShowDropdown(true);
//           }}
//           onFocus={() => setShowDropdown(true)}
//         />

//         {showDropdown && search.length >= 2 && (
//           <div className="results-box">
//             {loading ? (
//               <p>Loading...</p>
//             ) : results.length === 0 ? (
//               <p>No results</p>
//             ) : (
//               results.map((item, i) => (
//                 <div
//                   key={i}
//                   className="result-item"
//                   onClick={() => handleSelect(item.term)}
//                 >
//                   <strong>{item.term}</strong>
//                   <span> ({item.type})</span>
//                 </div>
//               ))
//             )}
//           </div>
//         )}
//       </div>

//       {/* ================= A-Z ================= */}
//       <div className="az-section">
//         <h3>A to Z</h3>
//         <div className="az-grid">
//           {alphabets.map((l) => (
//             <span key={l} onClick={() => handleAlphaClick(l)}>
//               {l}
//             </span>
//           ))}
//         </div>
//       </div>

//       {/* ================= CIMS ================= */}
//       <div className="cims-section">
//         <h3>CIMS Categories</h3>

//         <div className="cims-grid">
//           {Object.keys(categories).length === 0 ? (
//             <p>No categories found</p>
//           ) : (
//             Object.entries(categories).map(([key, value], index) => (
//               <div key={key} className="cims-item">

//                 <div
//                   className="cims-header"
//                   onClick={() => {
//                     setOpenIndex(openIndex === index ? null : index);
//                     fetchProducts("", "", value.name);
//                   }}
//                 >
//                   <span>
//                     {key}. {value.name}
//                   </span>
//                   <span>{openIndex === index ? "-" : "+"}</span>
//                 </div>

//                 {/* SUB CATEGORIES */}
//                 {openIndex === index && (
//                   <div className="cims-subs">
//                     {value.subs?.map((sub, i) => (
//                       <div
//                         key={i}
//                         className="cims-subitem"
//                         onClick={() => fetchProducts("", "", sub)}
//                       >
//                         {sub}
//                       </div>
//                     ))}
//                   </div>
//                 )}
//               </div>
//             ))
//           )}
//         </div>
//       </div>

//       {/* ================= PRODUCTS ================= */}
//       <div className="results-grid">
//         {loading ? (
//           <p>Loading products...</p>
//         ) : products.length === 0 ? (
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
//             </div>
//           ))
//         )}
//       </div>

//     </div>
//   );
// }

// export default DrugInfo;
// import React, { useState, useEffect } from "react";
// import "./DrugInfo.css";

// const API_BASE = "http://localhost:5050";

// function DrugInfo() {
//   const [search, setSearch] = useState("");
//   const [results, setResults] = useState([]);
//   const [products, setProducts] = useState([]);
//   const [categories, setCategories] = useState({});
//   const [openIndex, setOpenIndex] = useState(null);
//   const [loading, setLoading] = useState(false);
//   const [showDropdown, setShowDropdown] = useState(false);
//   const [selectedAlpha, setSelectedAlpha] = useState("");

//   const alphabets = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

//   // =========================
//   // 🔍 SEARCH AUTOCOMPLETE
//   // =========================
//   useEffect(() => {
//     if (search.length < 2) {
//       setResults([]);
//       return;
//     }

//     const delay = setTimeout(async () => {
//       setLoading(true);
//       try {
//         const res = await fetch(
//           `${API_BASE}/api/search?q=${encodeURIComponent(search)}`
//         );
//         const data = await res.json();
//         setResults(Array.isArray(data) ? data : []);
//       } catch (err) {
//         console.error(err);
//         setResults([]);
//       }
//       setLoading(false);
//     }, 300);

//     return () => clearTimeout(delay);
//   }, [search]);

//   // =========================
//   // 📦 FETCH PRODUCTS
//   // =========================
//   const fetchProducts = async (query = "", alpha = "", category = "") => {
//     setLoading(true);
//     try {
//       const res = await fetch(
//         `${API_BASE}/api/products?q=${query}&alpha=${alpha}&category=${category}`
//       );
//       const data = await res.json();
//       setProducts(Array.isArray(data) ? data : []);
//     } catch (err) {
//       console.error(err);
//       setProducts([]);
//     }
//     setLoading(false);
//   };

//   // =========================
//   // 🧠 FETCH CIMS CATEGORIES
//   // =========================
//   useEffect(() => {
//     const fetchCategories = async () => {
//       try {
//         const res = await fetch(`${API_BASE}/api/categories`);
//         const data = await res.json();
//         setCategories(data || {});
//       } catch (err) {
//         console.error("Category error:", err);
//         setCategories({});
//       }
//     };

//     fetchCategories();
//   }, []);

//   // =========================
//   // SELECT FROM SEARCH
//   // =========================
//   const handleSelect = (term) => {
//     setSearch(term);
//     setResults([]);
//     setShowDropdown(false);
//     fetchProducts(term);
//   };

//   // =========================
//   // A-Z CLICK
//   // =========================
//   const handleAlphaClick = (letter) => {
//     setSelectedAlpha(letter);
//     fetchProducts("", letter, "");
//   };

//   // =========================
//   // CLOSE DROPDOWN
//   // =========================
//   useEffect(() => {
//     const handleClick = () => setShowDropdown(false);
//     document.addEventListener("click", handleClick);
//     return () => document.removeEventListener("click", handleClick);
//   }, []);

//   return (
//     <div className="drug-page">

//       {/* ================= SEARCH ================= */}
//       <h2 className="heading">Search Drug Information</h2>

//       <div className="search-wrapper" onClick={(e) => e.stopPropagation()}>
//         <input
//           type="text"
//           placeholder="Search Drugs..."
//           value={search}
//           onChange={(e) => {
//             setSearch(e.target.value);
//             setShowDropdown(true);
//           }}
//           onFocus={() => setShowDropdown(true)}
//         />

//         {showDropdown && search.length >= 2 && (
//           <div className="results-box">
//             {loading ? (
//               <p>Loading...</p>
//             ) : results.length === 0 ? (
//               <p>No results</p>
//             ) : (
//               results.map((item, i) => (
//                 <div
//                   key={i}
//                   className="result-item"
//                   onClick={() => handleSelect(item.term)}
//                 >
//                   <strong>{item.term}</strong>
//                   <span> ({item.type})</span>
//                 </div>
//               ))
//             )}
//           </div>
//         )}
//       </div>

//       {/* ================= A-Z ================= */}
//       <div className="az-section">
//         <h3>A to Z</h3>
//         <div className="az-grid">
//           {alphabets.map((l) => (
//             <span
//               key={l}
//               className={`az-letter ${selectedAlpha === l ? "active" : ""}`}
//               onClick={() => handleAlphaClick(l)}
//             >
//               {l}
//             </span>
//           ))}
//         </div>
//       </div>

//       {/* ================= CIMS ================= */}
//       <div className="cims-section">
//         <h3>CIMS Categories</h3>

//         <div className="cims-grid">
//           {Object.keys(categories).length === 0 ? (
//             <p>No categories found</p>
//           ) : (
//             Object.entries(categories).map(([key, value], index) => (
//               <div key={key} className="cims-item">

//                 {/* MAIN CATEGORY */}
//                 <div
//                   className="cims-header"
//                   onClick={() => {
//                     setOpenIndex(openIndex === index ? null : index);
//                     fetchProducts("", "", value.name);
//                   }}
//                 >
//                   <span>{value.name}</span>
//                   <span>{openIndex === index ? "-" : "+"}</span>
//                 </div>

//                 {/* SUB CATEGORIES */}
//                 {openIndex === index && (
//                   <div className="cims-sublist">
//                     {value.subs?.length > 0 ? (
//                       value.subs.map((sub, i) => (
//                         <div
//                           key={i}
//                           className="cims-subitem"
//                           onClick={() => fetchProducts("", "", sub)}
//                         >
//                           {sub}
//                         </div>
//                       ))
//                     ) : (
//                       <p>No sub categories</p>
//                     )}
//                   </div>
//                 )}
//               </div>
//             ))
//           )}
//         </div>
//       </div>

//       {/* ================= PRODUCTS ================= */}
//       <div className="results-grid">
//         {loading ? (
//           <p>Loading products...</p>
//         ) : products.length === 0 ? (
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
//             </div>
//           ))
//         )}
//       </div>

//     </div>
//   );
// }

// export default DrugInfo;
import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import "./DrugInfo.css";

import API_BASE from "../api";

function DrugInfo() {
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [results, setResults] = useState([]);
  const [categories, setCategories] = useState({});
  const [openIndex, setOpenIndex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedAlpha, setSelectedAlpha] = useState("");

  const alphabets = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

  // =========================
  // 🔍 SEARCH AUTOCOMPLETE
  // =========================
  useEffect(() => {
    if (search.length < 2) {
      return;
    }

    const delay = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `${API_BASE}/api/search?q=${encodeURIComponent(search)}`
        );
        const data = await res.json();
        setResults(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error(err);
        setResults([]);
      }
      setLoading(false);
    }, 300);

    return () => clearTimeout(delay);
  }, [search]);

  const visibleResults = search.length < 2 ? [] : results;

  // =========================
  // 🚀 FETCH + NAVIGATE
  // =========================
  const fetchProducts = async (query = "", alpha = "", category = "") => {
    setLoading(true);
    try {
      const res = await fetch(
        `${API_BASE}/api/products?q=${query}&alpha=${alpha}&category=${category}`
      );
      const data = await res.json();

      navigate("/results", {
        state: {
          products: Array.isArray(data) ? data : [],
          query,
          alpha,
          category,
        },
      });

    } catch (err) {
      console.error(err);
    }
    setLoading(false);
  };

  // =========================
  // 🧠 FETCH CATEGORIES
  // =========================
  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/categories`);
        const data = await res.json();
        setCategories(data || {});
      } catch (err) {
        console.error("Category error:", err);
        setCategories({});
      }
    };

    fetchCategories();
  }, []);

  // =========================
  // SELECT FROM SEARCH
  // =========================
  const handleSelect = (term) => {
    setSearch(term);
    setResults([]);
    setShowDropdown(false);
    fetchProducts(term);
  };

  // =========================
  // A-Z CLICK
  // =========================
  const handleAlphaClick = (letter) => {
    setSelectedAlpha(letter);
    fetchProducts("", letter, "");
  };

  // =========================
  // CLOSE DROPDOWN
  // =========================
  useEffect(() => {
    const handleClick = () => setShowDropdown(false);
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, []);

  return (
    <div className="drug-page">

      {/* ================= SEARCH ================= */}
      <h2 className="heading">Search Drug Information</h2>

      <div className="search-wrapper" onClick={(e) => e.stopPropagation()}>
        <input
          type="text"
          placeholder="Search Drugs..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setShowDropdown(true);
          }}
          onFocus={() => setShowDropdown(true)}
        />

        {showDropdown && search.length >= 2 && (
          <div className="results-box">
            {loading ? (
              <p>Loading...</p>
            ) : visibleResults.length === 0 ? (
              <p>No results</p>
            ) : (
              visibleResults.map((item, i) => (
                <div
                  key={i}
                  className="result-item"
                  onClick={() => handleSelect(item.term)}
                >
                  <strong>{item.term}</strong>
                  <span> ({item.type})</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* ================= A-Z ================= */}
      <div className="az-section">
        <h3>Browse Drugs (A to Z)</h3>
      
        <div className="az-grid">
          {alphabets.map((l) => (
            <span
              key={l}
              className={`az-letter ${selectedAlpha === l ? "active" : ""}`}
              onClick={() => handleAlphaClick(l)}
            >
              {l}
            </span>
          ))}
        </div>
      </div>

      {/* ================= CIMS ================= */}
      <div className="cims-section">
        <h3>CIMS Categories</h3>

        <div className="cims-grid">
          {Object.keys(categories).length === 0 ? (
            <p>No categories found</p>
          ) : (
            Object.entries(categories).map(([key, value], index) => (
              <div key={key} className="cims-item">

                {/* MAIN CATEGORY (ONLY EXPAND) */}
                <div
                  className="cims-header"
                  onClick={() =>
                    setOpenIndex(openIndex === index ? null : index)
                  }
                >
                  {/* <span>{value.name}</span> */}
                  <span>
  {index + 1}.{" "}
  {value.name.includes(".")
    ? value.name.split(".").slice(1).join(".").trim()
    : value.name.replace(/^\d+\s*/, "").trim()}
</span>
                  <span>{openIndex === index ? "−" : "+"}</span>
                </div>

                {/* SUB CATEGORIES */}
                {openIndex === index && (
                  <div className="cims-sublist">
                    {value.subs?.length > 0 ? (
                      value.subs.map((sub, i) => (
                        <div
                          key={i}
                          className="cims-subitem"
                          onClick={() => fetchProducts("", "", sub)}
                        >
                          • {sub}
                        </div>
                      ))
                    ) : (
                      <div
                        className="cims-subitem"
                        onClick={() => fetchProducts("", "", value.name)}
                      >
                        • View {value.name}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

    </div>
  );
}

export default DrugInfo;
