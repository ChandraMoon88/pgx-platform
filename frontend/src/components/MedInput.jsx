import React, { useEffect, useRef, useState } from "react";
import { apiFetch } from "../api";
import { searchMedications } from "../data/medicationCatalog";
import { Chip } from "./ui/Primitives";
import "./MedInput.css";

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
    if (trimmed.length < 2) return;
    const local = searchMedications(trimmed, 8);
    if (local.length > 0) {
      setSuggestions(local);
      setOpen(true);
      setHighlighted(-1);
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/autocomplete?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        const rawList = Array.isArray(data) ? data : [];
        const seen = new Set(local.map((s) => s.toLowerCase()));
        const merged = [...local];
        rawList.forEach((item) => {
          const name = (typeof item === "string" ? item : (item?.name || item?.term || "")).trim();
          const key = name.toLowerCase();
          if (name && !seen.has(key)) {
            seen.add(key);
            merged.push(name);
          }
        });
        setSuggestions(merged.slice(0, 8));
        setOpen(merged.length > 0);
      } catch {
        if (local.length > 0) {
          setSuggestions(local);
          setOpen(true);
        }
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
