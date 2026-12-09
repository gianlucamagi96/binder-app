"""Comprime data/index/ e lo carica nel bucket Railway da cui il servizio lo scarica.

Le chiavi del bucket stanno in apps/recognizer/.env.bucket (escluso da git),
copiate dal tab Credentials del bucket nel pannello Railway:

    INDEX_S3_ENDPOINT=https://t3.storageapi.dev
    INDEX_S3_BUCKET=<nome del bucket>
    INDEX_S3_REGION=auto
    AWS_ACCESS_KEY_ID=<access key>
    AWS_SECRET_ACCESS_KEY=<secret key>

Dopo il caricamento basta riavviare il servizio recognizer su Railway: vede il
nuovo archivio (ETag diverso) e lo scarica.
"""

import argparse
import os
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQUIRED = ["INDEX_S3_BUCKET", "INDEX_S3_ENDPOINT", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"]


def load_env(path: Path) -> None:
    for line in path.read_text("utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            name, _, value = line.partition("=")
            os.environ.setdefault(name.strip(), value.strip().strip('"'))


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--index-dir", type=Path, default=ROOT / "data" / "index")
    parser.add_argument("--env-file", type=Path, default=ROOT / ".env.bucket")
    parser.add_argument("--key", default="index.tar.gz")
    args = parser.parse_args()

    if args.env_file.exists():
        load_env(args.env_file)
    missing = [name for name in REQUIRED if not os.environ.get(name)]
    if missing:
        print(f"Mancano {', '.join(missing)} (in {args.env_file}).", file=sys.stderr)
        return 1
    if not (args.index_dir / "manifest.json").exists():
        print(f"Nessun indice in {args.index_dir}: costruiscilo con scripts/build_index.py.", file=sys.stderr)
        return 1

    import boto3

    client = boto3.client(
        "s3",
        endpoint_url=os.environ["INDEX_S3_ENDPOINT"],
        region_name=os.environ.get("INDEX_S3_REGION") or "auto",
    )
    with tempfile.TemporaryDirectory() as tmp:
        archive = Path(tmp) / "index.tar.gz"
        print(f"Comprimo {args.index_dir}…", flush=True)
        with tarfile.open(archive, "w:gz") as tar:
            for item in sorted(args.index_dir.iterdir()):
                if not item.name.startswith("."):
                    tar.add(item, arcname=item.name)
        size = archive.stat().st_size / (1024 * 1024)
        print(f"Carico {size:.0f} MB in {os.environ['INDEX_S3_BUCKET']}/{args.key}…", flush=True)
        client.upload_file(str(archive), os.environ["INDEX_S3_BUCKET"], args.key)

    head = client.head_object(Bucket=os.environ["INDEX_S3_BUCKET"], Key=args.key)
    print(f"Caricato ({head['ContentLength'] / (1024 * 1024):.0f} MB, ETag {head['ETag']}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
