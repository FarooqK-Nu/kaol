"""Extract QPC v2 page fonts from the QUL archives and check they open."""

import re
import shutil
import zipfile
from pathlib import Path

from fontTools.ttLib import TTFont

from app.schemas.quran import MUSHAF_PAGE_COUNT

_PAGE_FILE_RE = re.compile(r"(?:^|/)p(\d+)\.(ttf|woff2)$")


def font_filename(page: int, extension: str) -> str:
    return f"QCF_P{page:03d}.{extension}"


def _page_members(archive: zipfile.ZipFile, extension: str) -> dict[int, str]:
    members: dict[int, str] = {}
    for name in archive.namelist():
        match = _PAGE_FILE_RE.search(name)
        if match and match.group(2) == extension:
            members[int(match.group(1))] = name
    return members


def _extract_pages(archive_path: Path, extension: str, out_dir: Path) -> None:
    # QUL ships these as ZIP archives despite the .bz2 name, so open by content.
    with zipfile.ZipFile(archive_path) as archive:
        members = _page_members(archive, extension)
        if sorted(members) != list(range(1, MUSHAF_PAGE_COUNT + 1)):
            raise ValueError(f"{archive_path.name} must hold exactly pages 1..{MUSHAF_PAGE_COUNT}")
        for page, name in members.items():
            with archive.open(name) as src, (out_dir / font_filename(page, extension)).open("wb") as dst:
                shutil.copyfileobj(src, dst)


def _verify_opens(out_dir: Path) -> None:
    for page in range(1, MUSHAF_PAGE_COUNT + 1):
        path = out_dir / font_filename(page, "woff2")
        try:
            TTFont(path).close()
        except Exception as exc:  # fontTools raises many types
            raise ValueError(f"Font {path.name} failed to open: {exc}") from exc


def fonts_complete(out_dir: Path) -> bool:
    return all(
        (out_dir / font_filename(p, ext)).is_file()
        for p in range(1, MUSHAF_PAGE_COUNT + 1)
        for ext in ("woff2", "ttf")
    )


def build_fonts(
    woff2_archive: Path,
    ttf_archive: Path,
    out_dir: Path,
    previous_sources: dict[str, str] | None = None,
    current_sources: dict[str, str] | None = None,
    force: bool = False,
) -> bool:
    """Write fonts/qpc-v2. Returns False when skipped because already up to date."""
    up_to_date = (
        not force
        and previous_sources is not None
        and previous_sources == current_sources
        and fonts_complete(out_dir)
    )
    if up_to_date:
        return False
    out_dir.mkdir(parents=True, exist_ok=True)
    _extract_pages(woff2_archive, "woff2", out_dir)
    _extract_pages(ttf_archive, "ttf", out_dir)
    _verify_opens(out_dir)
    return True
