"""Build data/quran/build/* from pinned QUL raw assets.

Usage (from services/ml-service):
    python -m scripts.build_quran_data [--offline] [--force-fonts] [--print-checksums] [--data-dir PATH]
"""

import argparse
import json
import logging
import sys
from datetime import datetime, timezone
from pathlib import Path

from app.config.settings import REPO_ROOT, settings
from app.normalization import normalize_arabic
from app.schemas.quran import AyahRecord, BuildInfo, join_glyph_runs

from . import quran_build
from .quran_build import sources
from .quran_build.english import clean_saheeh_text
from .quran_build.fonts import build_fonts
from .quran_build.glyph_runs import build_glyph_runs, crosscheck_glyphs
from .quran_build.manifest import AssetError, ensure_asset, format_checksums, load_manifest
from .quran_build.validation import FULL_QURAN, BuildReport, Expectation, validate_build
from .quran_build.writer import write_json_atomic

log = logging.getLogger("build_quran_data")

DEFAULT_MANIFEST = REPO_ROOT / "scripts" / "quran-data" / "manifest.json"


class BuildError(RuntimeError):
    pass


def build_ayah_records(
    ayah_glyphs: dict[str, tuple[str, int]],
    words: dict[str, list[sources.RawWord]],
    imlaei: dict[str, str],
    saheeh: dict[str, str],
) -> list[AyahRecord]:
    records: list[AyahRecord] = []
    for key in sorted(ayah_glyphs, key=sources.ayah_sort_key):
        glyph_string, first_page = ayah_glyphs[key]
        runs = build_glyph_runs(words[key], first_page)
        crosscheck_glyphs(key, runs, glyph_string)
        surah, ayah = sources.ayah_sort_key(key)
        records.append(
            AyahRecord(
                surah=surah,
                ayah=ayah,
                ayah_key=key,
                page_number=runs[0].page_number,
                glyph_runs=runs,
                qpc_v2_glyphs=join_glyph_runs(runs),
                normalized_arabic=normalize_arabic(imlaei[key]),
                english_text=clean_saheeh_text(saheeh[key]),
            )
        )
    return records


def _read_previous_sources(build_dir: Path) -> dict[str, str] | None:
    path = build_dir / "build-info.json"
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8")).get("sourceSha256")
    except (OSError, ValueError):
        return None


def _ensure_assets(manifest_path: Path, raw_dir: Path, offline: bool) -> tuple[dict[str, Path], dict[str, str]]:
    paths: dict[str, Path] = {}
    digests: dict[str, str] = {}
    for spec in load_manifest(manifest_path):
        paths[spec.id], digests[spec.id] = ensure_asset(spec, raw_dir, offline)
    return paths, digests


def _existing_ayahs_json(build_dir: Path) -> bytes | None:
    path = build_dir / "ayahs.json"
    return path.read_bytes() if path.is_file() else None


def _write_outputs(
    build_dir: Path,
    records: list[AyahRecord],
    surahs: list[dict],
    digests: dict[str, str],
    report: BuildReport,
    font_page_count: int,
) -> None:
    previous = _read_previous_sources(build_dir)
    write_json_atomic(build_dir / "ayahs.json", [r.model_dump(by_alias=True) for r in records])
    write_json_atomic(build_dir / "surahs.json", surahs)
    if previous == digests and (build_dir / "build-info.json").is_file():
        return  # nothing changed; keep builtAt stable
    info = BuildInfo(
        built_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        script_version=quran_build.SCRIPT_VERSION,
        source_sha256=digests,
        surah_count=len(surahs),
        ayah_count=len(records),
        page_crossing_ayah_count=len(report.page_crossing_ayahs),
        font_page_count=font_page_count,
    )
    write_json_atomic(build_dir / "build-info.json", info.model_dump(by_alias=True))


def run_build(
    data_dir: Path,
    manifest_path: Path = DEFAULT_MANIFEST,
    offline: bool = False,
    force_fonts: bool = False,
    expected: Expectation = FULL_QURAN,
) -> BuildReport:
    raw_dir, build_dir = data_dir / "raw", data_dir / "build"
    fonts_dir = data_dir / "fonts" / "qpc-v2"
    paths, digests = _ensure_assets(manifest_path, raw_dir, offline)

    records = build_ayah_records(
        sources.parse_ayah_glyphs(paths["qpc-v2-ayah-glyphs"]),
        sources.parse_words(paths["qpc-v2-words"]),
        sources.parse_imlaei(paths["imlaei-simple"]),
        sources.parse_saheeh(paths["saheeh-international"]),
    )
    surahs = sources.parse_surahs(paths["surahs"])

    font_keys = ("qpc-v2-fonts-woff2", "qpc-v2-fonts-ttf")
    font_sources = {k: digests[k] for k in font_keys}
    previous = _read_previous_sources(build_dir)
    previous_fonts = {k: previous[k] for k in font_keys if k in previous} if previous else None
    wrote = build_fonts(
        paths[font_keys[0]], paths[font_keys[1]], fonts_dir, previous_fonts, font_sources, force_fonts
    )
    log.info("fonts %s", "written" if wrote else "up to date (skipped)")

    report = validate_build(records, surahs, fonts_dir, expected)
    if not report.ok:
        raise BuildError("validation failed:\n  " + "\n  ".join(report.errors[:20]))
    _write_outputs(build_dir, records, surahs, digests, report, 604 if expected is FULL_QURAN else len(list(fonts_dir.glob("*.woff2"))))
    log.info(
        "built %d surahs, %d ayahs, %d page-crossing ayahs",
        len(surahs), len(records), len(report.page_crossing_ayahs),
    )
    return report


def _parse_args(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build the local Quran dataset.")
    parser.add_argument("--offline", action="store_true", help="never download; use raw/ only")
    parser.add_argument("--force-fonts", action="store_true", help="re-extract fonts")
    parser.add_argument("--print-checksums", action="store_true", help="print sha256 of raw files and exit")
    parser.add_argument("--data-dir", type=Path, default=None)
    parser.add_argument("--manifest", type=Path, default=DEFAULT_MANIFEST)
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    args = _parse_args(argv)
    data_dir = settings.resolve_quran_data_dir(args.data_dir)
    if args.print_checksums:
        print(format_checksums(load_manifest(args.manifest), data_dir / "raw"))
        return 0
    try:
        run_build(data_dir, args.manifest, args.offline, args.force_fonts)
    except (AssetError, BuildError, ValueError, KeyError) as exc:
        log.error("Quran data build failed: %s", exc)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
