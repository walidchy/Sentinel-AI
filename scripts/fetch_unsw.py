"""Fetch only the two published UNSW-NB15 flow partitions from a pinned mirror."""

import argparse
import hashlib
import urllib.request
from pathlib import Path

MIRROR = "https://huggingface.co/datasets/Mireu-Lab/UNSW-NB15/resolve/3eb02c4/"
FILES = {
    "training": (
        "train.csv",
        15380800,
        "734fe6642edf758f7c94d7d9149426b49d202fe8e7bf0bef47392489c3c0a559",
    ),
    "testing": (
        "test.csv",
        32293018,
        "bec7dd5ec88dc2a0ccc7a07879d338395ed7421750f675fd0339e07dfe0648fa",
    ),
}


def sha256(path):
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest()


def acquire(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for partition, (remote, expected_size, expected_hash) in FILES.items():
        target = folder / f"UNSW_NB15_{partition}-set.csv"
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
