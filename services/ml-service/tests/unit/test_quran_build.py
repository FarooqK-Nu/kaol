import io
import json
import zipfile
from pathlib import Path

import pytest
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

from app.schemas.quran import AyahRecord, GlyphRun, join_glyph_runs
from scripts.build_quran_data import BuildError, build_ayah_records, run_build
from scripts.quran_build.english import clean_saheeh_text
from scripts.quran_build.glyph_runs import build_glyph_runs, crosscheck_glyphs
from scripts.quran_build.manifest import AssetError, AssetSpec, ensure_asset, sha256_of
from scripts.quran_build.sources import RawWord
from scripts.quran_build.validation import Expectation, validate_build

EXPECTED = Expectation(surah_count=2, ayah_count=3, spot_checks={"1:1": 1, "2:1": 2})
A, B, C, D = "", "", "", ""  # D < C => new page


def _font_bytes(flavor: str | None) -> bytes:
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder([".notdef"])
    fb.setupCharacterMap({})
    fb.setupGlyf({".notdef": TTGlyphPen(None).glyph()})
    fb.setupHorizontalMetrics({".notdef": (500, 0)})
    fb.setupHorizontalHeader()
    fb.setupNameTable({"familyName": "T", "styleName": "R"})
    fb.setupOS2()
    fb.setupPost()
    fb.font.flavor = flavor
    buffer = io.BytesIO()
    fb.save(buffer)
    return buffer.getvalue()


def _font_zip(path: Path, ext: str, flavor: str | None) -> None:
    data = _font_bytes(flavor)
    with zipfile.ZipFile(path, "w") as z:
        for page in range(1, 605):
            z.writestr(f"p{page}.{ext}", data)


def _write(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


@pytest.fixture(scope="module")
def synthetic(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, Path]:
    data_dir = tmp_path_factory.mktemp("quran")
    raw = data_dir / "raw"
    _write(raw / "ayah.json", {
        "1:1": {"text": f"{A} {B}", "page_number": 1},
        "1:2": {"text": f"{A} {B} {C}", "page_number": 1},
        "2:1": {"text": f"{A} {C} {D}", "page_number": 2},
    })
    word = lambda s, a, w, t: {"surah": str(s), "ayah": str(a), "word": str(w), "text": t}
    _write(raw / "words.json", {  # deliberately unordered
        "3": word(2, 1, 3, D), "1": word(1, 1, 1, A), "2": word(1, 1, 2, B),
        "5": word(1, 2, 2, B), "4": word(1, 2, 1, A), "6": word(1, 2, 3, C),
        "8": word(2, 1, 2, C), "7": word(2, 1, 1, A),
    })
    _write(raw / "imlaei.json", {
        "1:1": {"text": "بسم الله"}, "1:2": {"text": "الحمد لله رب"}, "2:1": {"text": "الم ذلك"},
    })
    _write(raw / "saheeh.json", {
        "1:1": {"t": 'In the name<sup foot_note="1">1</sup> of Allāh.'},
        "1:2": {"t": "Praise be."}, "2:1": {"t": "Alif."},
    })
    _write(raw / "surahs.json", {
        "1": {"id": 1, "name_simple": "Al-Fatihah", "name_arabic": "الفاتحة", "verses_count": 2},
        "2": {"id": 2, "name_simple": "Al-Baqarah", "name_arabic": "البقرة", "verses_count": 1},
    })
    _font_zip(raw / "w.zip", "woff2", "woff2")
    _font_zip(raw / "t.zip", "ttf", None)

    entries = [("qpc-v2-ayah-glyphs", "ayah.json"), ("qpc-v2-words", "words.json"),
               ("imlaei-simple", "imlaei.json"), ("saheeh-international", "saheeh.json"),
               ("surahs", "surahs.json"), ("qpc-v2-fonts-woff2", "w.zip"), ("qpc-v2-fonts-ttf", "t.zip")]
    manifest = data_dir / "manifest.json"
    _write(manifest, {"assets": [
        {"id": i, "filename": f, "url": None, "sha256": sha256_of(raw / f)} for i, f in entries
    ]})
    return data_dir, manifest


def test_glyph_runs_single_and_page_crossing():
    words = [RawWord(1, A), RawWord(2, B), RawWord(3, C)]
    assert [r.page_number for r in build_glyph_runs(words, 5)] == [5]
    crossing = build_glyph_runs([*words, RawWord(4, D)], 5)
    assert [(r.page_number, r.glyphs) for r in crossing] == [(5, f"{A} {B} {C}"), (6, D)]


def test_crosscheck_mismatch_raises():
    runs = [GlyphRun(page_number=1, glyphs=f"{A} {B}")]
    crosscheck_glyphs("1:1", runs, f"{A}{B}")
    with pytest.raises(ValueError, match="1:1"):
        crosscheck_glyphs("1:1", runs, f"{A}{C}")


def test_clean_saheeh_text():
    assert clean_saheeh_text('Allāh,<sup foot_note="2">1</sup> the [All] Merciful [1] ( X ) .') == "Allāh, the [All] Merciful ( X )."
    assert clean_saheeh_text("the Qur’ān “said”") == 'the Qur\'ān "said"'


def test_asset_checksum_and_missing(tmp_path: Path):
    spec = AssetSpec("x", "x.json", None, "https://qul.example/x", "0" * 64, "", "")
    with pytest.raises(AssetError, match="qul.example"):
        ensure_asset(spec, tmp_path, offline=True)
    (tmp_path / "x.json").write_text("{}")
    with pytest.raises(AssetError, match="mismatch"):
        ensure_asset(spec, tmp_path)


def test_full_build_idempotent_and_roundtrip(synthetic: tuple[Path, Path]):
    data_dir, manifest = synthetic
    report = run_build(data_dir, manifest, offline=True, expected=EXPECTED)
    assert report.page_crossing_ayahs == ["2:1"]
    build = data_dir / "build"
    first = {n: (build / n).read_bytes() for n in ("ayahs.json", "surahs.json", "build-info.json")}
    font = data_dir / "fonts" / "qpc-v2" / "QCF_P604.woff2"
    mtime = font.stat().st_mtime_ns

    run_build(data_dir, manifest, offline=True, expected=EXPECTED)
    assert {n: (build / n).read_bytes() for n in first} == first
    assert font.stat().st_mtime_ns == mtime

    records = [AyahRecord.model_validate(r) for r in json.loads(first["ayahs.json"])]
    assert [len(r.glyph_runs) for r in records] == [1, 1, 2]
    assert records[0].english_text == "In the name of Allāh."


def test_validation_failures(synthetic: tuple[Path, Path]):
    data_dir, manifest = synthetic
    run_build(data_dir, manifest, offline=True, expected=EXPECTED)
    fonts = data_dir / "fonts" / "qpc-v2"
    records = [AyahRecord.model_validate(r) for r in json.loads((data_dir / "build" / "ayahs.json").read_text(encoding="utf-8"))]
    surahs = json.loads((data_dir / "build" / "surahs.json").read_text(encoding="utf-8"))
    assert validate_build(records, surahs, fonts, EXPECTED).ok

    assert not validate_build(records[:2], surahs, fonts, EXPECTED).ok  # count mismatch
    assert not validate_build(records, surahs, data_dir / "nofonts", EXPECTED).ok  # missing font
    empty_en = records[0].model_copy(update={"english_text": " "})
    assert not validate_build([empty_en, *records[1:]], surahs, fonts, EXPECTED).ok
    decreasing = records[0].model_copy(update={"glyph_runs": [GlyphRun(page_number=3, glyphs="a"), GlyphRun(page_number=1, glyphs="b")]})
    assert not validate_build([decreasing, *records[1:]], surahs, fonts, EXPECTED).ok
    out_of_range = records[0].model_copy(update={"glyph_runs": [GlyphRun.model_construct(page_number=999, glyphs="a")]})
    assert not validate_build([out_of_range, *records[1:]], surahs, fonts, EXPECTED).ok
    assert not validate_build(records, surahs, fonts, Expectation(2, 3, {"1:1": 9})).ok


def test_ayah_record_rejects_inconsistent_data():
    runs = [GlyphRun(page_number=1, glyphs="a")]
    base = dict(surah=1, ayah=1, ayah_key="1:1", page_number=1, glyph_runs=runs,
                qpc_v2_glyphs=join_glyph_runs(runs), normalized_arabic="ا", english_text="x")
    AyahRecord(**base)
    with pytest.raises(ValueError):
        AyahRecord(**{**base, "ayah_key": "1:2"})
    with pytest.raises(ValueError):
        AyahRecord(**{**base, "qpc_v2_glyphs": "zzz"})


def test_build_error_on_validation_failure(synthetic: tuple[Path, Path], tmp_path: Path):
    data_dir, manifest = synthetic
    with pytest.raises(BuildError):
        run_build(data_dir, manifest, offline=True, expected=Expectation(2, 99, {}))
