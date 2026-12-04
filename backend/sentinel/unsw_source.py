"""Transport filenames are retained for compatibility. The digest defines the research partition."""

from dataclasses import dataclass

MIRROR = "https://huggingface.co/datasets/Mireu-Lab/UNSW-NB15/resolve/3eb02c4/"


@dataclass(frozen=True)
class Partition:
    remote: str
    local: str
    size: int
    digest: str
    counts: tuple[int, int]


PARTITIONS = {
    "development": Partition(
        "test.csv",
        "UNSW_NB15_testing-set.csv",
        32293018,
        "bec7dd5ec88dc2a0ccc7a07879d338395ed7421750f675fd0339e07dfe0648fa",
        (56000, 119341),
    ),
    "evaluation": Partition(
        "train.csv",
        "UNSW_NB15_training-set.csv",
        15380800,
        "734fe6642edf758f7c94d7d9149426b49d202fe8e7bf0bef47392489c3c0a559",
        (37000, 45332),
    ),
}
