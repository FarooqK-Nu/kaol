from fractions import Fraction
from typing import Optional


class UnsupportedRotation(ValueError):
    """Raised when video rotation metadata is not a multiple of 90 degrees."""


def parse_ratio(text: Optional[str]) -> Optional[Fraction]:
    """
    Parses a ratio string such as '16:9', '30000/1001', or '4:3'.
    Returns None for missing, non-positive, or sentinel values ('0:1', '0/0', 'N/A').
    """
    if not text or not isinstance(text, str):
        return None

    cleaned = text.strip()
    if not cleaned or cleaned.upper() == "N/A":
        return None

    for sep in (":", "/"):
        if sep in cleaned:
            parts = cleaned.split(sep, 1)
            try:
                num = int(parts[0].strip())
                den = int(parts[1].strip())
            except ValueError:
                return None
            if num <= 0 or den <= 0:
                return None
            return Fraction(num, den)

    try:
        value = Fraction(cleaned)
    except (ValueError, ZeroDivisionError):
        return None
    return value if value > 0 else None


def normalize_rotation(degrees: int | float) -> int:
    """
    Normalizes a rotation angle in degrees to {0, 90, 180, 270}.
    Raises UnsupportedRotation if the angle is not a multiple of 90 degrees.
    """
    if isinstance(degrees, bool):
        raise UnsupportedRotation(f"Invalid rotation value: {degrees!r}")

    rounded = round(float(degrees))
    if abs(float(degrees) - rounded) > 1e-6 or rounded % 90 != 0:
        raise UnsupportedRotation(f"Unsupported non-right-angle rotation: {degrees}")

    return rounded % 360


def compute_display_size(
    coded_width: int,
    coded_height: int,
    sample_aspect_ratio: Optional[Fraction] = None,
    rotation: int | float = 0,
) -> tuple[int, int]:
    """
    Computes the displayed (width, height) after applying Sample Aspect Ratio (SAR)
    to the coded width and rotating by normalized right-angle degrees.
    """
    if coded_width <= 0 or coded_height <= 0:
        raise ValueError(f"Coded dimensions must be positive, got {coded_width}x{coded_height}")

    sar = sample_aspect_ratio if sample_aspect_ratio is not None else Fraction(1, 1)
    if sar <= 0:
        raise ValueError(f"Sample aspect ratio must be positive, got {sar}")

    width = max(1, round(coded_width * sar))
    height = coded_height

    norm_rot = normalize_rotation(rotation)
    if norm_rot in (90, 270):
        return (height, width)
    return (width, height)
