"""Arabic normalization shared by the Quran index build and runtime matching.

Order follows Docs/Recitation_detection.md section 6. Pure functions, no I/O.
"""

import re
import unicodedata

_TATWEEL = "ـ"

# Diacritics, Quranic annotation marks and Arabic Extended-A Quranic marks.
_MARKS_RE = re.compile(
    "[ؐ-ًؚ-ٰٟۖ-ۭ࣓-ࣿ]"
)

_LETTER_MAP = str.maketrans(
    {
        "أ": "ا",
        "إ": "ا",
        "آ": "ا",
        "ٱ": "ا",
        "ى": "ي",
        "ة": "ه",
        "ؤ": "و",
        "ئ": "ي",
        "ء": "",
    }
)

_NON_ARABIC_RE = re.compile("[^ء-غف-ي ]")
_WHITESPACE_RE = re.compile(r"\s+")


def normalize_arabic(text: str) -> str:
    """Return the matching form of Arabic text: base letters only, single spaces."""
    text = unicodedata.normalize("NFKC", text).replace(_TATWEEL, "")
    text = _MARKS_RE.sub("", text)
    text = text.translate(_LETTER_MAP)
    # Whitespace is collapsed before the letter filter so tabs/newlines become spaces.
    text = _WHITESPACE_RE.sub(" ", text)
    text = _NON_ARABIC_RE.sub("", text)
    return _WHITESPACE_RE.sub(" ", text).strip()
