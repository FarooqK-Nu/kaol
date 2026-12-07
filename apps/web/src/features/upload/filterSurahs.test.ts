import { describe, expect, it } from "bun:test";
import type { SurahMeta } from "@kaol/shared-types";
import { filterSurahs } from "./filterSurahs";
import surahsStub from "./surahs.stub.json";

const surahs = surahsStub as SurahMeta[];

describe("filterSurahs", () => {
  it("returns all 114 surahs when query is empty or whitespace", () => {
    expect(filterSurahs(surahs, "")).toHaveLength(114);
    expect(filterSurahs(surahs, "   ")).toHaveLength(114);
  });

  it("matches by surah number", () => {
    const matches = filterSurahs(surahs, "2");
    expect(matches.some((s) => s.number === 2 && s.nameEnglish === "Al-Baqarah")).toBe(true);
  });

  it("matches English name case-insensitively", () => {
    const matches = filterSurahs(surahs, "baq");
    expect(matches).toHaveLength(1);
    expect(matches[0]?.number).toBe(2);
    expect(matches[0]?.nameEnglish).toBe("Al-Baqarah");
  });

  it("matches English name diacritic-insensitively", () => {
    const matches = filterSurahs(surahs, "fatiḥah");
    expect(matches).toHaveLength(1);
    expect(matches[0]?.number).toBe(1);
  });

  it("returns empty array when no surah matches", () => {
    expect(filterSurahs(surahs, "zzzzzz")).toEqual([]);
  });
});
