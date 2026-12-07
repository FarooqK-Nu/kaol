"""One parser per raw QUL asset. Each returns plain typed data."""

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class RawWord:
    position: int
    glyphs: str


def _load_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def ayah_sort_key(ayah_key: str) -> tuple[int, int]:
    surah, ayah = ayah_key.split(":")[:2]
    return int(surah), int(ayah)


def parse_ayah_glyphs(path: Path) -> dict[str, tuple[str, int]]:
    """ayah key -> (glyph string, page_number of the ayah's first word)."""
    return {k: (v["text"], int(v["page_number"])) for k, v in _load_json(path).items()}


def parse_words(path: Path) -> dict[str, list[RawWord]]:
    """ayah key -> words in reading order (the file itself is unordered)."""
    grouped: dict[str, list[RawWord]] = {}
    for entry in _load_json(path).values():
        key = f"{int(entry['surah'])}:{int(entry['ayah'])}"
        grouped.setdefault(key, []).append(RawWord(int(entry["word"]), entry["text"]))
    return {k: sorted(words, key=lambda w: w.position) for k, words in grouped.items()}


def parse_imlaei(path: Path) -> dict[str, str]:
    return {k: v["text"] for k, v in _load_json(path).items()}


def parse_saheeh(path: Path) -> dict[str, str]:
    """ayah key -> raw English with footnote markup still in place."""
    return {k: v["t"] for k, v in _load_json(path).items()}


def parse_surahs(path: Path) -> list[dict[str, Any]]:
    """Surah metadata as camelCase dicts, ordered by surah number."""
    raw = _load_json(path)
    return [
        {
            "number": int(v["id"]),
            "nameArabic": v["name_arabic"],
            "nameEnglish": v["name_simple"],
            "ayahCount": int(v["verses_count"]),
        }
        for v in sorted(raw.values(), key=lambda v: int(v["id"]))
    ]
