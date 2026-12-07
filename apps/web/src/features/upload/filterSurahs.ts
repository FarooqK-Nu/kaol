import type { SurahMeta } from "@kaol/shared-types";

function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Filters surahs by number or English name (case- and diacritic-insensitive).
 */
export function filterSurahs(surahs: SurahMeta[], query: string): SurahMeta[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) {
    return surahs;
  }

  return surahs.filter((surah) => {
    if (String(surah.number).includes(normalizedQuery)) {
      return true;
    }
    return normalizeSearchText(surah.nameEnglish).includes(normalizedQuery);
  });
}
