import re

_SUP_RE = re.compile(r"<sup\b[^>]*>.*?</sup>", re.IGNORECASE | re.DOTALL)
_TAG_RE = re.compile(r"<[^>]+>")
_DIGIT_REF_RE = re.compile(r"\[\s*\d+\s*\]")
_SUPERSCRIPT_RE = re.compile("[²³¹⁰-⁹]+")
_SPACE_BEFORE_PUNCT_RE = re.compile(r"\s+([,.;:!?])")
_WHITESPACE_RE = re.compile(r"\s+")
_QUOTES = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"'})


def clean_saheeh_text(raw: str) -> str:
    """Strip footnote markup; keep wording, case, diacritics, [ ] clarifications and ()."""
    text = _SUP_RE.sub("", raw)
    text = _TAG_RE.sub("", text)
    text = _DIGIT_REF_RE.sub("", text)
    text = _SUPERSCRIPT_RE.sub("", text)
    text = text.translate(_QUOTES)
    text = _WHITESPACE_RE.sub(" ", text).strip()
    return _SPACE_BEFORE_PUNCT_RE.sub(r"\1", text)
