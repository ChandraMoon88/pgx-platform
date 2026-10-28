import React, { useEffect, useRef, useState } from "react";
import BASE_URL from "../api";
import { Chip } from "./ui/Primitives";
import "./MedInput.css";

/**
 * Generic autocomplete tag input. Not tied to the medication chart context,
 * so it doubles as the food-item input too -- one implementation instead of
 * four near-identical copies (the old ChronicDisease/CurrentPrescription/
 * Dietrarey/FoodBeforeMedication pages each had their own).
 */
export default function MedInput({
  items,
  onAdd,
  onRemove,
  placeholder = "Type a name and press Enter",
  chipTone = "brand",
  maxItems = 25,
  disabled = false,
  enableAutocomplete = true,
}) {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!enableAutocomplete) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) return; // short-query clearing happens in onChange instead
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${BASE_URL}/api/autocomplete?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        setSuggestions(Array.isArray(data) ? data.slice(0, 8) : []);
        setOpen(true);
        setHighlighted(-1);
      } catch {
        setSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query, enableAutocomplete]);

  const commit = (value) => {
    const name = (value || query).trim();
    if (!name) return;
    onAdd(name);
    setQuery("");
    setSuggestions([]);
    setOpen(false);
    setHighlighted(-1);
  };

  const handleKeyDown = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, suggestions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlighted >= 0 && suggestions[highlighted]) {
        commit(suggestions[highlighted]);
      } else {
        commit();
      }
    } else if (e.key === "Escape") {
      setOpen(false);
    } else if (e.key === "Backspace" && !query && items.length > 0) {
      onRemove(items[items.length - 1]);
    }
  };

  const atLimit = items.length >= maxItems;

  return (
    <div className="med-input" ref={containerRef}>
      <div className={`med-input-box ${disabled || atLimit ? "med-input-disabled" : ""}`}>
        {items.map((item) => (
          <Chip key={item} tone={chipTone} onRemove={() => onRemove(item)}>
            {item}
          </Chip>
        ))}
        <input
          type="text"
          value={query}
          onChange={(e) => {
            const val = e.target.value;
            setQuery(val);
            if (val.trim().length < 2) {
              setSuggestions([]);
              setOpen(false);
            }
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => suggestions.length > 0 && setOpen(true)}
          placeholder={atLimit ? `Limit reached (${maxItems})` : placeholder}
          disabled={disabled || atLimit}
          aria-autocomplete="list"
          aria-expanded={open}
        />
      </div>

      {open && suggestions.length > 0 && (
        <ul className="med-input-suggestions" role="listbox">
          {suggestions.map((s, i) => (
            <li
              key={`${s}-${i}`}
              role="option"
              aria-selected={i === highlighted}
              className={i === highlighted ? "highlighted" : ""}
              onMouseDown={(e) => {
                e.preventDefault();
                commit(s);
              }}
              onMouseEnter={() => setHighlighted(i)}
            >
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
