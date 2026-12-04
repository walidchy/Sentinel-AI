import hashlib
import hmac
import io
import os
import re
from functools import lru_cache
from pathlib import Path

import joblib
from .db import ROOT, SECRET


def location(model_id):
    if not re.fullmatch(r"[0-9a-f]{32}", model_id):
        raise ValueError("Invalid model identifier.")
    return Path(os.getenv("ARTIFACT_DIR", ROOT / ".runtime" / "artifacts")) / (
        model_id + ".joblib"
    )


def signature(model_id, data):
    return hmac.new(
        SECRET.encode(), model_id.encode() + data, hashlib.sha256
    ).hexdigest()


def save(model_id, artifact):
    path = location(model_id)
    path.parent.mkdir(parents=True, exist_ok=True)
    buffer = io.BytesIO()
    joblib.dump(artifact, buffer, compress=3)
    content = buffer.getvalue()
    temporary = path.with_suffix(".tmp")
    temporary.write_bytes(content)
    temporary.replace(path)
    return {"signature": signature(model_id, content), "artifact_bytes": len(content)}


@lru_cache(maxsize=8)
def load(model_id, mac):
    content = location(model_id).read_bytes()
    if not hmac.compare_digest(signature(model_id, content), mac):
        raise ValueError("Artifact integrity verification failed.")
    return joblib.load(io.BytesIO(content))
