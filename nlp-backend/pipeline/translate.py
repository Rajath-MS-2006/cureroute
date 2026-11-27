"""Steps 2 & 8 - MarianMT translation (regional -> English, English -> regional)."""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

import config
from .registry import ModelUnavailable, get_device, registry

# Unicode blocks of the supported scripts.
_SCRIPTS = {
    "hi": (0x0900, 0x097F),
    "kn": (0x0C80, 0x0CFF),
    "ta": (0x0B80, 0x0BFF),
    "te": (0x0C00, 0x0C7F),
}
_SENT_SPLIT = re.compile(r"(?<=[.!?।])\s+|\n+")


def detect_script_lang(text: str) -> Optional[str]:
    """Return hi/kn/ta/te if the text is mostly written in that script, else None.

    Script-based on purpose: it is deterministic and needs no extra model.
    Romanised input ("mujhe bukhar hai") is treated as English.
    """
    counts = {k: 0 for k in _SCRIPTS}
    letters = 0
    for ch in text:
        if ch.isalpha():
            letters += 1
            cp = ord(ch)
            for lang, (lo, hi) in _SCRIPTS.items():
                if lo <= cp <= hi:
                    counts[lang] += 1
                    break
    if not letters:
        return None
    lang, n = max(counts.items(), key=lambda kv: kv[1])
    return lang if n >= 2 and n / letters >= 0.3 else None


def split_sentences(text: str) -> List[str]:
    parts = [p.strip() for p in _SENT_SPLIT.split(text) if p and p.strip()]
    return parts or ([text.strip()] if text.strip() else [])


def _load(model_id: str) -> Dict[str, Any]:
    from transformers import MarianMTModel, MarianTokenizer

    tok = MarianTokenizer.from_pretrained(model_id)
    model = MarianMTModel.from_pretrained(model_id).to(get_device()).eval()
    return {"tok": tok, "model": model, "device": get_device()}


def _run(sentences: List[str], model_id: str, prefix: str = "", batch_size: int = 8) -> List[str]:
    bundle = registry.get(f"mt:{model_id}", lambda: _load(model_id), label=f"MarianMT {model_id}")
    import torch  # after registry.get: a missing library must surface as ModelUnavailable

    tok, model, device = bundle["tok"], bundle["model"], bundle["device"]
    out: List[str] = []
    for i in range(0, len(sentences), batch_size):
        chunk = [f"{prefix} {s}".strip() if prefix else s for s in sentences[i : i + batch_size]]
        enc = tok(chunk, return_tensors="pt", padding=True, truncation=True, max_length=256).to(device)
        with torch.inference_mode():
            gen = model.generate(**enc, num_beams=4, max_new_tokens=256)
        out.extend(tok.batch_decode(gen, skip_special_tokens=True))
    return out


def to_english(text: str, src_lang: str) -> str:
    if src_lang == "en" or not text.strip():
        return text
    if src_lang not in config.MT_TO_EN:
        raise ValueError(f"Unsupported source language '{src_lang}'.")
    model_id, prefix = config.MT_TO_EN[src_lang]
    return " ".join(_run(split_sentences(text), model_id, prefix)).strip()


def from_english(text: str, tgt_lang: str) -> str:
    if tgt_lang == "en" or not text.strip():
        return text
    if tgt_lang not in config.MT_FROM_EN:
        raise ValueError(f"Unsupported target language '{tgt_lang}'.")
    model_id, prefix = config.MT_FROM_EN[tgt_lang]
    return " ".join(_run(split_sentences(text), model_id, prefix)).strip()


def from_english_many(sentences: List[str], tgt_lang: str) -> List[str]:
    """Translate several independent English sentences, preserving order."""
    if tgt_lang == "en" or not sentences:
        return list(sentences)
    model_id, prefix = config.MT_FROM_EN[tgt_lang]
    return _run([s for s in sentences], model_id, prefix)


__all__ = ["detect_script_lang", "to_english", "from_english", "from_english_many", "ModelUnavailable"]
