"""Words -> page-split glyph runs."""

from app.schemas.quran import QPC_GLYPH_SEPARATOR, GlyphRun

from .sources import RawWord


def _first_codepoint(glyphs: str) -> int:
    return ord(glyphs[0])


def _last_codepoint(glyphs: str) -> int:
    return ord(glyphs[-1])


def assign_word_pages(words: list[RawWord], first_page: int) -> list[int]:
    """QPC v2 code points restart low on each page, so a drop means a new page."""
    pages: list[int] = []
    page = first_page
    for index, word in enumerate(words):
        if index and _first_codepoint(word.glyphs) < _last_codepoint(words[index - 1].glyphs):
            page += 1
        pages.append(page)
    return pages


def build_glyph_runs(words: list[RawWord], first_page: int) -> list[GlyphRun]:
    """Group consecutive same-page words; the end marker stays with the last word."""
    runs: list[tuple[int, list[str]]] = []
    for word, page in zip(words, assign_word_pages(words, first_page)):
        if runs and runs[-1][0] == page:
            runs[-1][1].append(word.glyphs)
        else:
            runs.append((page, [word.glyphs]))
    return [GlyphRun(page_number=page, glyphs=QPC_GLYPH_SEPARATOR.join(g)) for page, g in runs]


def crosscheck_glyphs(ayah_key: str, runs: list[GlyphRun], ayah_glyphs: str) -> None:
    joined = "".join("".join(run.glyphs.split()) for run in runs)
    if joined != "".join(ayah_glyphs.split()):
        raise ValueError(f"Glyph cross-check failed for ayah {ayah_key}")
