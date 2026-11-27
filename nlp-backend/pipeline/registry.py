"""Thread-safe lazy model registry with cached load failures.

Heavy models (LLaVA 7B, MMS-1B, ...) are loaded on first use, not at import,
so the API starts fast and a missing model only affects the endpoints that
need it. A failed load is remembered for RETRY_AFTER seconds to avoid
re-attempting a multi-GB load on every request.
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Any, Callable, Dict, Tuple

logger = logging.getLogger("cureroute.registry")


class ModelUnavailable(RuntimeError):
    """A required model/library/binary is missing or failed to load."""


class Registry:
    RETRY_AFTER = 60.0

    def __init__(self) -> None:
        self._items: Dict[str, Any] = {}
        self._errors: Dict[str, Tuple[str, float]] = {}
        self._locks: Dict[str, threading.Lock] = {}
        self._guard = threading.Lock()

    def _lock_for(self, key: str) -> threading.Lock:
        with self._guard:
            return self._locks.setdefault(key, threading.Lock())

    def get(self, key: str, loader: Callable[[], Any], label: str | None = None) -> Any:
        if key in self._items:
            return self._items[key]
        with self._lock_for(key):
            if key in self._items:
                return self._items[key]
            cached = self._errors.get(key)
            if cached and time.time() - cached[1] < self.RETRY_AFTER:
                raise ModelUnavailable(cached[0])
            try:
                logger.info("Loading %s ...", label or key)
                obj = loader()
            except ModelUnavailable as exc:
                self._errors[key] = (str(exc), time.time())
                raise
            except Exception as exc:  # noqa: BLE001 - surface every failure uniformly
                msg = f"{label or key} could not be loaded: {type(exc).__name__}: {exc}"
                logger.exception(msg)
                self._errors[key] = (msg, time.time())
                raise ModelUnavailable(msg) from exc
            self._items[key] = obj
            self._errors.pop(key, None)
            logger.info("Loaded %s", label or key)
            return obj

    def status(self) -> Dict[str, Any]:
        return {
            "loaded": sorted(self._items),
            "failed": {k: v[0] for k, v in self._errors.items()},
        }


registry = Registry()


def get_device() -> str:
    """Return 'cuda' when available, else 'cpu'. Never raises."""
    try:
        import torch

        return "cuda" if torch.cuda.is_available() else "cpu"
    except Exception:  # noqa: BLE001
        return "cpu"
