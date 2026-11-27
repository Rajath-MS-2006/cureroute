"""Step 6 - Medical text generation with microsoft/BioGPT (replaces Llama 3.1).

BioGPT is a PubMed-pretrained base model: it continues text, it does not follow
instructions. It is therefore prompted with a continuation prefix and its output
is split into sentences that must pass safety.sentence_is_safe (no doses, no
prescription drugs, no study-abstract language, no allergens). The curated
baseline in safety.py is always included, so the answer is safe even when the
model produces nothing usable.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Set, Tuple

import config
from . import safety
from .registry import ModelUnavailable, get_device, registry


def _load() -> Dict[str, Any]:
    from transformers import AutoTokenizer, BioGptForCausalLM

    device = get_device()
    tok = AutoTokenizer.from_pretrained(config.GENERATOR_MODEL)
    model = BioGptForCausalLM.from_pretrained(config.GENERATOR_MODEL).to(device).eval()
    return {"tok": tok, "model": model, "device": device}


def _sentences(text: str) -> List[str]:
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]


def model_remedies(symptoms: List[str], blocked: Set[str], max_sentences: int = 2) -> List[str]:
    primary = symptoms[0] if symptoms else "mild illness"
    prefix = f"Safe over-the-counter and home care measures for {primary} include"
    bundle = registry.get("biogpt", _load, label=f"BioGPT ({config.GENERATOR_MODEL})")
    import torch

    tok, model = bundle["tok"], bundle["model"]
    enc = tok(prefix, return_tensors="pt").to(bundle["device"])
    with torch.inference_mode():
        out = model.generate(**enc, num_beams=5, max_new_tokens=110, no_repeat_ngram_size=3,
                             early_stopping=True)
    text = tok.decode(out[0], skip_special_tokens=True)
    continuation = text[len(prefix):].strip() if text.startswith(prefix) else text
    # the first sentence completes the prefix; make it a standalone sentence
    sents = _sentences(prefix + " " + continuation)
    kept = [s for s in sents if safety.sentence_is_safe(s, blocked)]
    return kept[:max_sentences]


def generate_remedies(symptoms: List[str], allergies: List[str]) -> Tuple[List[str], Dict[str, Any]]:
    """Return (remedy sentences, info). info.model_used / info.model_sentences / info.degraded."""
    blocked = safety.expand_allergens(allergies)
    remedies = safety.curated_remedies(symptoms, blocked)
    info: Dict[str, Any] = {"model": config.GENERATOR_MODEL, "model_sentences": 0, "degraded": None}
    try:
        extra = model_remedies(symptoms, blocked)
        have = {r.lower() for r in remedies}
        for s in extra:
            if s.lower() not in have:
                remedies.append(s)
                info["model_sentences"] += 1
        if not extra:
            info["degraded"] = "biogpt-no-safe-output"
    except ModelUnavailable as exc:
        info["degraded"] = f"biogpt-unavailable: {exc}"
    return remedies, info
