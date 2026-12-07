"""Manifest loading, asset location and sha256 verification."""

import hashlib
import json
import shutil
import tempfile
import urllib.request
from dataclasses import dataclass
from pathlib import Path


class AssetError(RuntimeError):
    """Raised when a raw asset is missing or does not match its pinned checksum."""


@dataclass(frozen=True)
class AssetSpec:
    id: str
    filename: str
    url: str | None
    source_page: str
    sha256: str | None
    licence: str
    attribution: str


def load_manifest(path: Path) -> list[AssetSpec]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return [
        AssetSpec(
            id=a["id"],
            filename=a["filename"],
            url=a.get("url"),
            source_page=a.get("sourcePage", ""),
            sha256=a.get("sha256"),
            licence=a.get("licence", ""),
            attribution=a.get("attribution", ""),
        )
        for a in data["assets"]
    ]


def sha256_of(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _verify(spec: AssetSpec, path: Path) -> str:
    actual = sha256_of(path)
    if spec.sha256 and actual != spec.sha256:
        raise AssetError(
            f"Checksum mismatch for {spec.filename}: expected {spec.sha256}, got {actual}"
        )
    return actual


def _download(url: str, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(delete=False, dir=destination.parent) as tmp:
        tmp_path = Path(tmp.name)
        with urllib.request.urlopen(url) as response:  # noqa: S310 - pinned manifest URL
            shutil.copyfileobj(response, tmp)
    tmp_path.replace(destination)


def ensure_asset(spec: AssetSpec, raw_dir: Path, offline: bool = False) -> tuple[Path, str]:
    """Return (path, sha256) of a verified raw asset, downloading it if allowed."""
    path = raw_dir / spec.filename
    if not path.is_file():
        if offline or not spec.url:
            raise AssetError(
                f"Missing raw asset '{spec.filename}'. Download it manually from "
                f"{spec.source_page or 'QUL'} and place it at {path}."
            )
        _download(spec.url, path)
        try:
            return path, _verify(spec, path)
        except AssetError:
            path.unlink(missing_ok=True)
            raise
    return path, _verify(spec, path)


def format_checksums(specs: list[AssetSpec], raw_dir: Path) -> str:
    """Lines for the deliberate first pin; the manifest is never rewritten automatically."""
    lines = []
    for spec in specs:
        path = raw_dir / spec.filename
        digest = sha256_of(path) if path.is_file() else "MISSING"
        lines.append(f"{spec.id}: {digest}  ({spec.filename})")
    return "\n".join(lines)
