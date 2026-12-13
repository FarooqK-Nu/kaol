from fractions import Fraction

import pytest

from app.rendering.frame_size import (
    UnsupportedRotation,
    compute_display_size,
    normalize_rotation,
    parse_ratio,
)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("16:9", Fraction(16, 9)),
        ("30000/1001", Fraction(30000, 1001)),
        ("4:3", Fraction(4, 3)),
        ("1:1", Fraction(1, 1)),
        ("0:1", None),
        ("0/0", None),
        ("N/A", None),
        ("", None),
        (None, None),
        ("-1:1", None),
    ],
)
def test_parse_ratio(raw: str | None, expected: Fraction | None) -> None:
    assert parse_ratio(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (0, 0),
        (-90, 270),
        (90, 90),
        (180, 180),
        (-180, 180),
        (270, 270),
        (360, 0),
        (450, 90),
        (-90.0, 270),
    ],
)
def test_normalize_rotation_valid(raw: int | float, expected: int) -> None:
    assert normalize_rotation(raw) == expected


@pytest.mark.parametrize("bad", [45, -15, 90.5, True])
def test_normalize_rotation_rejects_non_right_angles(bad: int | float) -> None:
    with pytest.raises(UnsupportedRotation):
        normalize_rotation(bad)


def test_compute_display_size_variants() -> None:
    assert compute_display_size(1920, 1080, Fraction(1, 1), 0) == (1920, 1080)
    assert compute_display_size(1920, 1080, Fraction(1, 1), 90) == (1080, 1920)
    assert compute_display_size(1920, 1080, Fraction(1, 1), -90) == (1080, 1920)
    assert compute_display_size(1920, 1080, Fraction(1, 1), 180) == (1920, 1080)
    assert compute_display_size(1440, 1080, Fraction(4, 3), 0) == (1920, 1080)
    assert compute_display_size(1440, 1080, Fraction(4, 3), 270) == (1080, 1920)
