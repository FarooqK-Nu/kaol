import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { SurahMeta } from "@kaol/shared-types";
import { ChevronDown } from "lucide-react";
import { filterSurahs } from "./filterSurahs";

interface SurahSelectProps {
  value: number | null;
  onChange: (value: number | null) => void;
  surahs: SurahMeta[];
  disabled?: boolean;
}

const AUTO_DETECT_LABEL = "Detect automatically (all surahs)";

function formatSurahLabel(surah: SurahMeta): string {
  return `${surah.number}. ${surah.nameEnglish} (${surah.nameArabic}) · ${surah.ayahCount} ayahs`;
}

export function SurahSelect({
  value,
  onChange,
  surahs,
  disabled = false,
}: SurahSelectProps) {
  const inputId = useId();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedSurah = useMemo(
    () => (value === null ? null : surahs.find((s) => s.number === value) ?? null),
    [surahs, value]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const filteredSurahs = useMemo(() => filterSurahs(surahs, query), [surahs, query]);

  // Option 0 is always "Detect automatically (all surahs)" -> null, followed by filtered surahs
  const totalOptions = 1 + filteredSurahs.length;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const activeEl = listRef.current.children[activeIndex] as HTMLElement | undefined;
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, isOpen]);

  const selectOptionAtIndex = (index: number) => {
    if (index === 0) {
      onChange(null);
    } else {
      const surah = filteredSurahs[index - 1];
      if (surah) {
        onChange(surah.number);
      }
    }
    setIsOpen(false);
    setQuery("");
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else {
        setActiveIndex((prev) => (prev + 1) % totalOptions);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(totalOptions - 1);
      } else {
        setActiveIndex((prev) => (prev - 1 + totalOptions) % totalOptions);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
      } else {
        selectOptionAtIndex(activeIndex);
      }
    } else if (e.key === "Escape") {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
        setQuery("");
      }
    }
  };

  const displayValue = isOpen
    ? query
    : selectedSurah
      ? formatSurahLabel(selectedSurah)
      : AUTO_DETECT_LABEL;

  const activeOptionId = isOpen ? `${listboxId}-option-${activeIndex}` : undefined;

  return (
    <div ref={containerRef} className="relative w-full space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-medium text-slate-700">
        Surah (optional)
      </label>

      <div className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={activeOptionId}
          disabled={disabled}
          value={displayValue}
          placeholder={AUTO_DETECT_LABEL}
          onFocus={() => {
            if (!disabled) {
              setIsOpen(true);
              setQuery("");
              setActiveIndex(0);
            }
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
          className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-3 pr-9 text-sm text-slate-800 shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
        />
        <ChevronDown
          className={`pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </div>

      {isOpen && !disabled && (
        <ul
          ref={listRef}
          id={listboxId}
          role="listbox"
          className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg"
        >
          <li
            id={`${listboxId}-option-0`}
            role="option"
            aria-selected={value === null}
            onMouseEnter={() => setActiveIndex(0)}
            onMouseDown={(e) => {
              e.preventDefault();
              selectOptionAtIndex(0);
            }}
            className={`cursor-pointer px-3 py-2 ${
              activeIndex === 0
                ? "bg-emerald-50 text-emerald-900"
                : value === null
                  ? "bg-slate-50 font-medium text-slate-900"
                  : "text-slate-700 hover:bg-slate-50"
            }`}
          >
            {AUTO_DETECT_LABEL}
          </li>

          {filteredSurahs.map((surah, idx) => {
            const optionIndex = idx + 1;
            const isSelected = value === surah.number;
            const isActive = activeIndex === optionIndex;

            return (
              <li
                key={surah.number}
                id={`${listboxId}-option-${optionIndex}`}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(optionIndex)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  selectOptionAtIndex(optionIndex);
                }}
                className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 ${
                  isActive
                    ? "bg-emerald-50 text-emerald-900"
                    : isSelected
                      ? "bg-slate-50 font-medium text-slate-900"
                      : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span className="truncate">
                  {surah.number}. {surah.nameEnglish}{" "}
                  <span className="text-slate-500">
                    (<span dir="rtl">{surah.nameArabic}</span>) · {surah.ayahCount} ayahs
                  </span>
                </span>
              </li>
            );
          })}

          {filteredSurahs.length === 0 && (
            <li className="px-3 py-2 text-xs text-slate-500">No matching surahs</li>
          )}
        </ul>
      )}
    </div>
  );
}
