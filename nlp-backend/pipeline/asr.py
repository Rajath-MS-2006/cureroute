"""Step 1 - Speech-to-text with IndicWav2Vec (wav2vec2-CTC family).

Browser audio (webm/opus, mp4, ogg) is decoded to 16 kHz mono float32 with
ffmpeg, then transcribed with a per-language CTC model (see config.ASR_MODELS).
"""
from __future__ import annotations

import shutil
import subprocess
import threading
from typing import Any, Dict

import numpy as np

import config
from .registry import ModelUnavailable, get_device, registry

SAMPLE_RATE = 16000


class AudioDecodeError(ValueError):
    """Uploaded audio could not be decoded."""


def decode_to_pcm16k(raw: bytes, max_seconds: int | None = None) -> np.ndarray:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise ModelUnavailable("ffmpeg was not found on PATH. Install it (e.g. `sudo apt install ffmpeg`).")
    limit = str(max_seconds or config.ASR_MAX_SECONDS)
    try:
        proc = subprocess.run(
            [ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error", "-i", "pipe:0",
             "-t", limit, "-f", "f32le", "-acodec", "pcm_f32le", "-ac", "1", "-ar", str(SAMPLE_RATE), "pipe:1"],
            input=raw, capture_output=True, timeout=60, check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise AudioDecodeError("Audio decoding timed out.") from exc
    if proc.returncode != 0 or not proc.stdout:
        detail = proc.stderr.decode("utf-8", "ignore").strip()[:300]
        raise AudioDecodeError(f"Could not decode the uploaded audio. {detail}")
    audio = np.frombuffer(proc.stdout, dtype=np.float32).copy()
    return audio


def _load(model_id: str) -> Dict[str, Any]:
    import torch
    from transformers import AutoModelForCTC, AutoProcessor

    device = get_device()
    dtype = torch.float16 if device == "cuda" else torch.float32
    processor = AutoProcessor.from_pretrained(model_id)
    model = AutoModelForCTC.from_pretrained(model_id, torch_dtype=dtype).to(device).eval()
    return {"processor": processor, "model": model, "device": device, "adapter": None, "lock": threading.Lock()}


def transcribe(raw: bytes, lang: str) -> Dict[str, Any]:
    """Transcribe audio in `lang`. Returns {transcript, model, duration_seconds, warning}."""
    if lang not in config.ASR_MODELS:
        raise ValueError(f"Unsupported language '{lang}'.")
    audio = decode_to_pcm16k(raw)
    duration = round(len(audio) / SAMPLE_RATE, 2)
    model_id = config.ASR_MODELS[lang]
    if duration < 0.3:
        return {"transcript": "", "model": model_id, "duration_seconds": duration,
                "warning": "The recording was too short. Please try again."}
    if float(np.abs(audio).max()) < 1e-3:
        return {"transcript": "", "model": model_id, "duration_seconds": duration,
                "warning": "The recording appears silent. Check your microphone."}

    bundle = registry.get(f"asr:{model_id}", lambda: _load(model_id), label=f"ASR model {model_id}")
    import torch

    with bundle["lock"]:
        adapter = config.MMS_ADAPTERS.get(lang) if "mms" in model_id.lower() else None
        if adapter and bundle["adapter"] != adapter:
            bundle["processor"].tokenizer.set_target_lang(adapter)
            bundle["model"].load_adapter(adapter)
            bundle["adapter"] = adapter
        model, processor = bundle["model"], bundle["processor"]
        inputs = processor(audio, sampling_rate=SAMPLE_RATE, return_tensors="pt")
        values = inputs.input_values.to(bundle["device"], dtype=model.dtype)
        with torch.inference_mode():
            logits = model(values).logits
        ids = torch.argmax(logits, dim=-1)
        text = processor.batch_decode(ids)[0].strip()

    return {"transcript": text, "model": model_id, "duration_seconds": duration,
            "warning": None if text else "No speech was recognised. Please try again."}
