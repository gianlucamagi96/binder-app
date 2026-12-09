"""Scarica l'indice in INDEX_DIR prima dell'avvio del servizio (deploy su Railway).

Due sorgenti, nell'ordine:
- un bucket S3 (su Railway, il bucket privato del progetto) con INDEX_S3_BUCKET,
  INDEX_S3_ENDPOINT, INDEX_S3_REGION, INDEX_S3_KEY (default "index.tar.gz") e le
  chiavi in AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY;
- un URL con INDEX_URL (INDEX_AUTH_HEADER facoltativo, es. "Authorization: Bearer ...").

Riscarica solo se l'archivio è cambiato (ETag del bucket, o URL diverso). Senza
nessuna delle due non fa niente: in locale l'indice si monta già pronto
(docker-compose.yml).

L'archivio si crea e si carica dal PC con scripts/upload_index.py.
"""

from __future__ import annotations

import os
import shutil
import sys
import tarfile
import tempfile
import urllib.request
from collections.abc import Callable
from pathlib import Path

from recognizer.index import MANIFEST_FILE

SOURCE_FILE = ".source"
CHUNK = 1024 * 1024
DEFAULT_KEY = "index.tar.gz"


def s3_client():
    import boto3  # solo nel servizio: i test e lo sviluppo locale non ne hanno bisogno

    return boto3.client(
        "s3",
        endpoint_url=os.environ.get("INDEX_S3_ENDPOINT") or None,
        region_name=os.environ.get("INDEX_S3_REGION") or "auto",
    )


def from_s3(bucket: str) -> tuple[str, Callable[[Path], None]]:
    """Versione dell'archivio (bucket, chiave, ETag) e funzione che lo scarica."""
    key = os.environ.get("INDEX_S3_KEY", "").strip() or DEFAULT_KEY
    client = s3_client()
    etag = client.head_object(Bucket=bucket, Key=key)["ETag"].strip('"')
    return f"s3://{bucket}/{key}#{etag}", lambda path: client.download_file(bucket, key, str(path))


def from_url(url: str) -> tuple[str, Callable[[Path], None]]:
    def download(path: Path) -> None:
        request = urllib.request.Request(url)
        header = os.environ.get("INDEX_AUTH_HEADER", "").strip()
        if header:
            name, _, value = header.partition(":")
            request.add_header(name.strip(), value.strip())
        with urllib.request.urlopen(request, timeout=60) as response, path.open("wb") as out:
            while chunk := response.read(CHUNK):
                out.write(chunk)

    return url, download


def install(target: Path, version: str, download: Callable[[Path], None]) -> int:
    target.mkdir(parents=True, exist_ok=True)
    # Scarico ed estraggo in una cartella temporanea, poi sostituisco i file:
    # un download interrotto non lascia un indice a metà.
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(tmp) / "index.tar.gz"
        print(f"Scarico l'indice in {target}…", flush=True)
        download(archive)
        print(f"Scaricati {archive.stat().st_size / CHUNK:.0f} MB, estraggo…", flush=True)

        extracted = Path(tmp) / "index"
        with tarfile.open(archive) as tar:
            tar.extractall(extracted, filter="data")
        if not (extracted / MANIFEST_FILE).exists():
            print(f"L'archivio non contiene {MANIFEST_FILE}: indice non aggiornato.", file=sys.stderr)
            return 1

        for old in target.iterdir():
            if old.is_dir():
                shutil.rmtree(old)
            else:
                old.unlink()
        for item in extracted.iterdir():
            shutil.move(str(item), target / item.name)

    (target / SOURCE_FILE).write_text(version, "utf-8")
    print("Indice pronto.", flush=True)
    return 0


def main() -> int:
    target = Path(os.environ.get("INDEX_DIR", "data/index"))
    bucket = os.environ.get("INDEX_S3_BUCKET", "").strip()
    url = os.environ.get("INDEX_URL", "").strip()
    if bucket:
        version, download = from_s3(bucket)
    elif url:
        version, download = from_url(url)
    else:
        return 0

    source = target / SOURCE_FILE
    if (target / MANIFEST_FILE).exists() and source.exists() and source.read_text("utf-8").strip() == version:
        print("Indice già aggiornato, nessun download.", flush=True)
        return 0
    return install(target, version, download)


if __name__ == "__main__":
    sys.exit(main())
