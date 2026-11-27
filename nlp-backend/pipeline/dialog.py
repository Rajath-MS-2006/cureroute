"""Step 4 - Dialog management with Rasa (slot state + follow-up questions).

Flow per turn:
  1. ClinicalBERT/rules fill slots on our side (Rasa NLU is bypassed).
  2. Slots are pushed into the Rasa tracker as `slot` events.
  3. The intent `/request_triage` is sent through Rasa's REST channel. The
     `triage_form` in rasa_bot/domain.yml skips filled slots and asks for the
     first empty one, or finishes with `utter_triage_complete`
     (custom payload {"triage_complete": true}).
If Rasa is unreachable and DIALOG_FALLBACK_LOCAL is on, a local policy that
reads the SAME domain.yml (slot order + question texts) takes over and the
response says so (`engine = "local-fallback"`).
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Dict, List, Optional

import requests
import yaml

import config
from .sessions import Session

logger = logging.getLogger("cureroute.dialog")


class DialogEngineError(RuntimeError):
    pass


@dataclass
class Decision:
    complete: bool
    missing: List[str] = field(default_factory=list)
    question_en: Optional[str] = None
    engine: str = "local"
    note: Optional[str] = None


def _domain_questions() -> Dict[str, str]:
    """Read utter_ask_* texts from the Rasa domain so both engines agree."""
    try:
        with open(config.RASA_DOMAIN_PATH, "r", encoding="utf-8") as fh:
            domain = yaml.safe_load(fh) or {}
        responses = domain.get("responses", {})
        out = {}
        for slot in config.REQUIRED_SLOTS:
            variants = responses.get(f"utter_ask_{slot}") or []
            if variants and isinstance(variants[0], dict) and variants[0].get("text"):
                out[slot] = variants[0]["text"]
        return out
    except Exception:  # noqa: BLE001
        logger.warning("Could not read %s; using built-in question texts", config.RASA_DOMAIN_PATH)
        return {}


def _local_step(slots: Dict[str, Optional[str]], engine: str = "local", note: Optional[str] = None) -> Decision:
    missing = [s for s in config.REQUIRED_SLOTS if not slots.get(s)]
    if not missing:
        return Decision(True, [], None, engine, note)
    return Decision(False, missing, _domain_questions().get(missing[0]), engine, note)


class RasaClient:
    def __init__(self, base_url: str, timeout: float) -> None:
        self.base = base_url.rstrip("/")
        self.timeout = timeout

    def ping(self, timeout: float = 1.5) -> bool:
        try:
            return requests.get(f"{self.base}/version", timeout=timeout).ok
        except requests.RequestException:
            return False

    def step(self, sender: str, slots: Dict[str, Optional[str]]) -> Decision:
        events = [{"event": "slot", "name": k, "value": v} for k, v in slots.items() if v]
        try:
            if events:
                r = requests.post(f"{self.base}/conversations/{sender}/tracker/events",
                                  params={"include_events": "NONE"}, json=events, timeout=self.timeout)
                r.raise_for_status()
            r = requests.post(f"{self.base}/webhooks/rest/webhook",
                              json={"sender": sender, "message": "/request_triage"}, timeout=self.timeout)
            r.raise_for_status()
            messages = r.json()
            if any(isinstance(m.get("custom"), dict) and m["custom"].get("triage_complete") for m in messages):
                return Decision(True, [], None, "rasa")
            t = requests.get(f"{self.base}/conversations/{sender}/tracker",
                             params={"include_events": "NONE"}, timeout=self.timeout)
            t.raise_for_status()
            requested = (t.json().get("slots") or {}).get("requested_slot")
        except (requests.RequestException, ValueError) as exc:
            raise DialogEngineError(f"Rasa request failed: {exc}") from exc

        text = next((m.get("text") for m in messages if m.get("text")), None)
        if requested in config.REQUIRED_SLOTS and not slots.get(requested):
            return Decision(False, [requested], text, "rasa")
        # Rasa and our slot view disagree -> do not loop; decide locally and say so.
        return _local_step(slots, "rasa+local", "Rasa requested an already-filled slot; used local check.")


_rasa = RasaClient(config.RASA_URL, config.RASA_TIMEOUT)


def rasa_reachable() -> bool:
    return _rasa.ping()


def decide(session: Session) -> Decision:
    slots = session.slots()
    if config.DIALOG_ENGINE == "local":
        return _local_step(slots)
    try:
        return _rasa.step(session.rasa_sender, slots)
    except DialogEngineError as exc:
        if not config.DIALOG_FALLBACK_LOCAL:
            raise
        logger.warning("%s - using local dialog policy", exc)
        return _local_step(slots, "local-fallback", str(exc))
