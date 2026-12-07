export const SURAH_COUNT = 114;
export const MUSHAF_PAGE_COUNT = 604;

/** QPC v2 glyphs for consecutive words on one Mushaf page (font QCF_P{page:03}). */
export interface GlyphRun {
  pageNumber: number; // 1..604
  glyphs: string; // opaque PUA codepoints: never normalize, trim or re-order
}

export type AyahSegmentKind = "ayah" | "basmala";

/** Item of GET /api/quran/surahs. */
export interface SurahMeta {
  number: number; // 1..114
  nameArabic: string;
  nameEnglish: string;
  ayahCount: number;
}
