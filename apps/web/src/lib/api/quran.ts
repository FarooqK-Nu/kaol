import type { SurahMeta } from "@kaol/shared-types";
import surahsStub from "../../features/upload/surahs.stub.json";

/**
 * Fetches the list of all 114 surahs.
 * Phase 8 stub: returns the static build JSON; Phase 18 swaps this for GET /api/quran/surahs.
 */
export async function fetchSurahs(): Promise<SurahMeta[]> {
  return surahsStub as SurahMeta[];
}
