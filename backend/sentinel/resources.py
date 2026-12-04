"""Measure the fitting process, including native allocations, on the local machine."""

import threading
from contextlib import contextmanager
from time import perf_counter

import psutil


@contextmanager
def measure():
    process = psutil.Process()
    memory = process.memory_info().rss
    result = {"rss_before_bytes": memory, "peak_sampled_rss_bytes": memory}
    finished = threading.Event()

    def sample():
        while not finished.wait(0.025):
            result["peak_sampled_rss_bytes"] = max(
                result["peak_sampled_rss_bytes"], process.memory_info().rss
            )

    worker = threading.Thread(target=sample, daemon=True)
    started = perf_counter()
    cpu = process.cpu_times()
    worker.start()
    try:
        yield result
    finally:
        finished.set()
        worker.join()
        seconds = perf_counter() - started
        end = process.cpu_times()
        result.update(
            training_seconds=seconds,
            rss_after_bytes=process.memory_info().rss,
            process_cpu_percent=100
            * (end.user + end.system - cpu.user - cpu.system)
            / max(seconds, 1e-9),
        )
        result["peak_sampled_rss_bytes"] = max(
            result["peak_sampled_rss_bytes"], result["rss_after_bytes"]
        )
