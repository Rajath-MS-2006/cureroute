"""Step 9 - Text-to-speech with FastSpeech2 (IIT Madras `Fastspeech2_HS`).

AI4Bharat's Indic-TTS models are FastPitch, not FastSpeech2; the genuine
FastSpeech2 + HiFi-GAN checkpoints for Hindi/Kannada/Tamil/Telugu come from
https://github.com/smtiitm/Fastspeech2_HS . That repo pins its own old
dependencies (e.g. numpy 1.23), so it runs as an isolated subprocess with its
own interpreter (FS2_PYTHON) instead of being imported here:

    python inference.py --sample_text "..." --language kannada --gender female \
           --alpha 1 --output_file out.wav

If the repo / interpreter is missing, synthesize() raises ModelUnavailable and
the API returns the text with audio_url = null (the UI then falls back to the
browser's speech synthesis for read-aloud).
"""
from __future__ import annotations

import logging
import re
import subprocess
import time
import uuid
from pathlib import Path
from typing import Optional

import config
from .registry import ModelUnavailable

logger = logging.getLogger("cureroute.tts")

_MD = re.compile(r"[#*_>`]+")
_EMOJI = re.compile("[\U0001F300-\U0001FAFF\u2600-\u27BF\uFE0F\u26A0]")


def clean_for_speech(text: str) -> str:
    t = _EMOJI.sub("", text)
    t = _MD.sub("", t)
    t = re.sub(r"^\s*-\s+", "", t, flags=re.M)
    t = re.sub(r"\s*\n+\s*", ". ", t)
    t = re.sub(r"\.\s*\.", ".", t)
    return re.sub(r"\s{2,}", " ", t).strip()


def tts_status() -> dict:
    repo = config.FS2_REPO_DIR
    return {
        "repo_present": (repo / "inference.py").exists(),
        "python_configured": bool(config.FS2_PYTHON),
        "python_exists": bool(config.FS2_PYTHON) and Path(config.FS2_PYTHON).exists(),
    }


def cleanup_old_audio() -> None:
    config.AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    cutoff = time.time() - config.AUDIO_TTL_SECONDS
    for f in config.AUDIO_DIR.glob("*.wav"):
        try:
            if f.stat().st_mtime < cutoff:
                f.unlink()
        except OSError:
            pass


def synthesize(text: str, lang: str) -> Optional[str]:
    """Synthesize `text` and return the generated file *name* inside AUDIO_DIR."""
    st = tts_status()
    if not st["repo_present"]:
        raise ModelUnavailable(
            f"FastSpeech2 repo not found at {config.FS2_REPO_DIR}. "
            "Clone https://github.com/smtiitm/Fastspeech2_HS there (see SETUP_CHECKLIST.md)."
        )
    if not st["python_exists"]:
        raise ModelUnavailable("FS2_PYTHON must point to the Python interpreter of the Fastspeech2_HS environment.")
    fs2_lang = config.FS2_LANGUAGES.get(lang)
    if not fs2_lang:
        raise ModelUnavailable(f"No FastSpeech2 voice configured for language '{lang}'.")

    speech = clean_for_speech(text)
    if len(speech) > config.TTS_MAX_CHARS:
        cut = speech[: config.TTS_MAX_CHARS]
        speech = cut[: max(cut.rfind(". "), cut.rfind("। "), 0) + 1] or cut
    if not speech.strip():
        return None

    cleanup_old_audio()
    name = f"{uuid.uuid4().hex}.wav"
    out_path = (config.AUDIO_DIR / name).resolve()
    cmd = [config.FS2_PYTHON, "inference.py", "--sample_text", speech, "--language", fs2_lang,
           "--gender", config.FS2_GENDER, "--alpha", "1", "--output_file", str(out_path)]
    try:
        proc = subprocess.run(cmd, cwd=str(config.FS2_REPO_DIR), capture_output=True, text=True,
                              timeout=config.FS2_TIMEOUT, check=False)
    except subprocess.TimeoutExpired as exc:
        raise ModelUnavailable(f"FastSpeech2 timed out after {config.FS2_TIMEOUT}s.") from exc
    except OSError as exc:
        raise ModelUnavailable(f"Could not start FastSpeech2: {exc}") from exc
    if proc.returncode != 0 or not out_path.exists() or out_path.stat().st_size < 1000:
        tail = (proc.stderr or proc.stdout or "").strip()[-400:]
        raise ModelUnavailable(f"FastSpeech2 failed (exit {proc.returncode}): {tail}")
    return name
