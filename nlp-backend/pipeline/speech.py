"""Read-aloud speech for any text, in the language it is written in.

Used by the web app's "Read aloud" buttons so Kannada text is spoken by a Kannada
voice, Tamil by a Tamil voice, and so on - independent of whether the full
FastSpeech2 pipeline (pipeline/tts.py) is installed.

Provider (env SPEECH_PROVIDER):
  edge  Microsoft neural voices through the `edge-tts` package (default). No API key,
        CPU-only, so it fits small hosts such as Render's free tier. NOTE: edge-tts uses
        the endpoint behind Microsoft Edge's "Read aloud" feature; it is not an official,
        documented API and may change. Swap in Azure Speech / Google Cloud TTS for production.
  none  disabled; GET /health reports capabilities.speech = false and the web app
        falls back to the browser's own voices.
"""
from __future__ import annotations

import hashlib
import importlib.util
import logging
import re
import threading
from collections import OrderedDict
from typing import Optional

import config
from .registry import ModelUnavailable

logger = logging.getLogger("cureroute.speech")

VOICES = {
    "en": config.env("SPEECH_VOICE_EN", "en-IN-NeerjaNeural"),
    "hi": config.env("SPEECH_VOICE_HI", "hi-IN-SwaraNeural"),
    "kn": config.env("SPEECH_VOICE_KN", "kn-IN-SapnaNeural"),
    "ta": config.env("SPEECH_VOICE_TA", "ta-IN-PallaviNeural"),
    "te": config.env("SPEECH_VOICE_TE", "te-IN-ShrutiNeural"),
}
PROVIDER = config.env("SPEECH_PROVIDER", "edge").strip().lower()
MAX_CHARS = config.env_int("SPEECH_MAX_CHARS", 1500)
_CACHE_SIZE = 64

_cache: "OrderedDict[str, bytes]" = OrderedDict()
_cache_lock = threading.Lock()

_EMOJI = re.compile("[\U0001F300-\U0001FAFF☀-➿️]")


def available() -> bool:
    return PROVIDER == "edge" and importlib.util.find_spec("edge_tts") is not None


def clean(text: str) -> str:
    """Strip markdown and emoji so the voice reads words, not symbols."""
    t = re.sub(r"^#{1,6}\s*", "", text or "", flags=re.M)
    t = re.sub(r"\*\*(.+?)\*\*", r"\1", t)
    t = re.sub(r"^\s*[-*•]\s+", "", t, flags=re.M)
    t = _EMOJI.sub("", t)
    t = re.sub(r"\s*\n+\s*", ". ", t)
    t = re.sub(r"\.\s*\.", ".", t)
    return re.sub(r"\s{2,}", " ", t).strip(" .") + "."


def _key(text: str, lang: str) -> str:
    return hashlib.sha1(f"{lang}\x00{text}".encode("utf-8")).hexdigest()


async def synthesize(text: str, lang: str) -> bytes:
    """Return MP3 bytes of `text` spoken by the `lang` voice. Raises ModelUnavailable."""
    if not available():
        raise ModelUnavailable("Read-aloud speech is not enabled on this server (SPEECH_PROVIDER / edge-tts).")
    voice: Optional[str] = VOICES.get(lang)
    if not voice:
        raise ValueError(f"No voice configured for language '{lang}'.")
    spoken = clean(text)[:MAX_CHARS]
    key = _key(spoken, lang)
    with _cache_lock:
        if key in _cache:
            _cache.move_to_end(key)
            return _cache[key]

    import edge_tts

    audio = bytearray()
    try:
        async for chunk in edge_tts.Communicate(spoken, voice).stream():
            if chunk.get("type") == "audio":
                audio.extend(chunk["data"])
    except Exception as exc:  # noqa: BLE001 - provider/network failures surface as 502
        logger.warning("edge-tts failed for %s: %s", lang, exc)
        raise RuntimeError(f"Speech service failed: {type(exc).__name__}") from exc
    if not audio:
        raise RuntimeError("Speech service returned no audio.")

    data = bytes(audio)
    with _cache_lock:
        _cache[key] = data
        while len(_cache) > _CACHE_SIZE:
            _cache.popitem(last=False)
    return data
