"""In-memory conversation state (slots, turns, allergies) keyed by session id.

The Next.js client only sends a session id; slot state lives server-side and
is mirrored into Rasa's tracker on every turn.
"""
from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

import config

SESSION_ID_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
MAX_SESSIONS = 2000


@dataclass
class Session:
    id: str
    created: float = field(default_factory=time.time)
    touched: float = field(default_factory=time.time)
    symptoms: List[str] = field(default_factory=list)
    duration: Optional[str] = None
    severity: Optional[str] = None
    turns_en: List[str] = field(default_factory=list)
    allergies: List[str] = field(default_factory=list)
    medications: List[str] = field(default_factory=list)
    awaiting: Optional[str] = None
    ask_counts: Dict[str, int] = field(default_factory=dict)
    round: int = 0
    last_parts: Optional[Dict[str, Any]] = None
    lock: threading.RLock = field(default_factory=threading.RLock, repr=False)

    def slots(self) -> Dict[str, Optional[str]]:
        return {
            "symptoms": ", ".join(self.symptoms) if self.symptoms else None,
            "duration": self.duration,
            "severity": self.severity,
        }

    def missing(self) -> List[str]:
        s = self.slots()
        return [k for k in config.REQUIRED_SLOTS if not s.get(k)]

    @property
    def rasa_sender(self) -> str:
        return f"{self.id}-{self.round}"

    def new_round(self) -> None:
        """Start a fresh triage while keeping allergies / medications."""
        self.symptoms = []
        self.duration = None
        self.severity = None
        self.turns_en = []
        self.awaiting = None
        self.ask_counts = {}
        self.round += 1


class SessionStore:
    def __init__(self) -> None:
        self._data: Dict[str, Session] = {}
        self._guard = threading.Lock()

    def _evict(self) -> None:
        now = time.time()
        for sid in [k for k, v in self._data.items() if now - v.touched > config.SESSION_TTL_SECONDS]:
            self._data.pop(sid, None)
        if len(self._data) > MAX_SESSIONS:
            oldest = sorted(self._data.values(), key=lambda s: s.touched)[: len(self._data) - MAX_SESSIONS]
            for s in oldest:
                self._data.pop(s.id, None)

    def get(self, session_id: str, create: bool = True) -> Optional[Session]:
        with self._guard:
            self._evict()
            sess = self._data.get(session_id)
            if sess is None and create:
                sess = Session(id=session_id)
                self._data[session_id] = sess
            if sess:
                sess.touched = time.time()
            return sess

    def drop(self, session_id: str) -> None:
        with self._guard:
            self._data.pop(session_id, None)

    def count(self) -> int:
        return len(self._data)


store = SessionStore()
