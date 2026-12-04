"""Academic cross-capture transfer check using compatible UQ NetFlow V3 columns."""

import argparse
import hashlib
import json
import sys
import subprocess
from concurrent.futures import ThreadPoolExecutor
from tempfile import TemporaryFile
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedGroupKFold
from threadpoolctl import threadpool_limits

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from sentinel.ml import _rates  # noqa: E402
from sentinel.network import validation_threshold  # noqa: E402
from sentinel.resources import measure  # noqa: E402

REVISION = "59b97b2fa47e2ce45488812289c83adefe877355"
SOURCE = f"https://huggingface.co/datasets/keys-i/netFlow/resolve/{REVISION}/data/"
DATA = {
    "NF-UNSW-NB15-v3": (
        105425657,
        "780ae4846881a047d1c8ddb08cdbae17ab9dcb8acbbd42982e45bab07beb8d59",
        2365424,
    ),
    "NF-BoT-IoT-v3": (
        70270946,
        "4228c33fea2c599d572d92e4d25256153e1113b8b1ac2aea01ff236144a7ae34",
        16933808,
    ),
}
SAMPLE_DIGESTS = {
    "NF-UNSW-NB15-v3-27-16.csv": "8f792ae4ff6c9c24b4ce3eea09f6d40d0eb3d55951814b60bc352a92350cd617",
    "NF-BoT-IoT-v3-63-24.csv": "a8a7bb5fde46189eaafc1f9374ef08705cd81f33508abebeaa9f183c5e2f34e3",
}
FEATURES = [
    "PROTOCOL",
    "IN_BYTES",
    "OUT_BYTES",
    "IN_PKTS",
    "OUT_PKTS",
    "FLOW_DURATION_MILLISECONDS",
]
CLOCK = "FLOW_START_MILLISECONDS"


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def byte_range(name, start, end):
    # The mirror supports range reads. Avoid fetching unrelated columns and raw captures.
    suffix = f"?download=true&sentinel_slice={start}-{end}"
    response = subprocess.run(
        [
            "curl",
            "--fail",
            "--silent",
            "--show-error",
            "--location",
            "--max-time",
            "35",
            "--retry",
            "2",
            "--range",
            f"{start}-{end}",
            "--max-filesize",
            str(end - start + 1),
            SOURCE + name + ".parquet" + suffix,
        ],
        capture_output=True,
        check=True,
        timeout=120,
    ).stdout
    if len(response) != end - start + 1:
        raise ValueError("Mirror returned a different range length.")
    return start, response


def sample(folder, name, rate, seed, groups):
    from pyarrow.parquet import ParquetFile

    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{name}-{seed}-{groups}.csv"
    if path.is_file() and digest(path) == SAMPLE_DIGESTS[path.name]:
        return pd.read_csv(path)
    size, _, expected_rows = DATA[name]
    metadata_start, footer = byte_range(name, size - 8, size - 1)
    meta_length = int.from_bytes(footer[:4], "little")
    if footer[-4:] != b"PAR1" or not 1 <= meta_length <= 10_000_000:
        raise ValueError("Unexpected Parquet footer.")
    rng = np.random.default_rng(seed)
    columns = [*FEATURES, CLOCK, "Label"]
    with TemporaryFile() as local:
        local.write(b"PAR1")
        start, metadata = byte_range(name, metadata_start - meta_length, size - 1)
        local.seek(start)
        local.write(metadata)
        local.flush()
        file = ParquetFile(local)
        if file.metadata.num_rows != expected_rows or any(
            c not in file.schema.names for c in columns
        ):
            raise ValueError("Unexpected row count or columns for the pinned dataset.")
        selected = sorted(
            rng.choice(
                file.num_row_groups,
                size=min(groups, file.num_row_groups),
                replace=False,
            )
        )
        ranges = []
        for index in selected:
            row_group = file.metadata.row_group(index)
            for field in columns:
                col = row_group.column(file.schema.names.index(field))
                offset = col.dictionary_page_offset or col.data_page_offset
                ranges.append((offset, offset + col.total_compressed_size - 1))
        with ThreadPoolExecutor(max_workers=6) as readers:
            for offset, chunk in readers.map(
                lambda pair: byte_range(name, *pair), ranges
            ):
                local.seek(offset)
                local.write(chunk)
        local.flush()
        file = ParquetFile(local)
        pieces = []
        for batch in file.iter_batches(
            row_groups=selected, batch_size=100_000, columns=columns, use_threads=False
        ):
            pieces.append(batch.to_pandas().loc[rng.random(batch.num_rows) < rate])
    rows = pd.concat(pieces, ignore_index=True)
    if rows.isna().any().any() or not rows.Label.isin([0, 1]).all():
        raise ValueError("Unexpected nonnumeric values or target labels.")
    temporary = path.with_suffix(".tmp")
    rows.to_csv(temporary, index=False, lineterminator="\r\n")
    if digest(temporary) != SAMPLE_DIGESTS[path.name]:
        temporary.unlink(missing_ok=True)
        raise ValueError("Downloaded ranges did not reproduce the pinned sample.")
    temporary.replace(path)
    return rows


def rates(pipe, rows, threshold):
    scores = pipe.predict_proba(rows[FEATURES])[:, 1]
    result = _rates(rows.Label, scores >= threshold, scores)
    (tn, fp), (fn, tp) = result["binary_confusion_matrix"]
    return {
        "evaluated_rows": len(rows),
        "normal_flows": tn + fp,
        "intrusion_flows": fn + tp,
        **result,
    }


def run(folder):
    develop = sample(folder, "NF-UNSW-NB15-v3", 0.05, 27, 16)
    groups = develop[CLOCK] // 600_000
    split = StratifiedGroupKFold(5, shuffle=True, random_state=27)
    fit_idx, val_idx = next(split.split(develop, develop.Label, groups))
    earlier, later = develop.iloc[fit_idx], develop.iloc[val_idx]
    keys = pd.util.hash_pandas_object(earlier[FEATURES], index=False)
    fit = earlier.loc[~keys.duplicated()]
    later = later.loc[
        ~pd.util.hash_pandas_object(later[FEATURES], index=False).isin(keys)
    ]
    if min(fit.Label.nunique(), later.Label.nunique()) != 2:
        raise ValueError("Grouped development split lacks one class.")
    model = RandomForestClassifier(
        n_estimators=64,
        max_depth=11,
        min_samples_leaf=5,
        class_weight="balanced",
        n_jobs=1,
        random_state=27,
    )
    with threadpool_limits(limits=1):
        with measure() as resources:
            model.fit(fit[FEATURES], fit.Label)
        score = model.predict_proba(later[FEATURES])[:, 1]
        threshold = validation_threshold(score, later.Label.to_numpy(dtype=bool))
        val = rates(model, later, threshold)
        independent = sample(folder, "NF-BoT-IoT-v3", 0.10, 63, 24)
        external = rates(model, independent, threshold)
    return {
        "protocol": "uq-netflow-v3-transfer",
        "features": FEATURES,
        "fit_rows": len(fit),
        "threshold": threshold,
        "development_group_milliseconds": 600_000,
        "development_fit_groups": int(groups.iloc[fit_idx].nunique()),
        "development_validation_groups": int(groups.iloc[val_idx].nunique()),
        "development_sample_rate": 0.05,
        "development_row_groups": 16,
        "external_sample_rate": 0.10,
        "external_row_groups": 24,
        "sample_sha256": {name: digest(folder / name) for name in SAMPLE_DIGESTS},
        "validation": val,
        "independent_evaluation": external,
        "resources": resources,
        "datasets": {
            name: {"bytes": size, "mirror_lfs_sha256": sha, "record_count": count}
            for name, (size, sha, count) in DATA.items()
        },
    }


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--folder", type=Path, default=ROOT / ".runtime" / "netflow")
    print(json.dumps(run(cli.parse_args().folder), allow_nan=False))
