"""Fetch only the two published UNSW-NB15 flow partitions from a pinned mirror."""

import argparse
import hashlib
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from sentinel.unsw_source import MIRROR, PARTITIONS  # noqa: E402


def sha256(path):
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest()


def acquire(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for source in PARTITIONS.values():
        remote, expected_size, expected_hash = source.remote, source.size, source.digest
        target = folder / source.local
        if (
            not target.is_file()
            or target.stat().st_size != expected_size
            or sha256(target) != expected_hash
        ):
            temporary = target.with_suffix(".part")
            with (
                urllib.request.urlopen(MIRROR + remote, timeout=60) as response,
                temporary.open("wb") as out,
            ):
                while chunk := response.read(65536):
                    if out.tell() + len(chunk) > expected_size:
                        raise RuntimeError("Download exceeds the published file size.")
                    out.write(chunk)
            if (
                temporary.stat().st_size != expected_size
                or sha256(temporary) != expected_hash
            ):
                raise RuntimeError("Dataset transfer did not match the published size.")
            temporary.replace(target)
        print(target.name, expected_hash)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("folder", type=Path, nargs="?", default=Path(".runtime/unsw"))
    acquire(cli.parse_args().folder)
