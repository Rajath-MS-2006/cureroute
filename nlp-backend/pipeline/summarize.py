"""Step 5 - Abstractive summary of the multi-turn patient input (ClinicalT5 / t5-base).

ClinicalT5 is a clinical-text pretrained T5, not a summarisation-tuned model, so
its raw output can be off-topic. A grounding check compares the output with the
extracted slots; if it fails, a deterministic template summary is used instead
and `source` says so.
"""
from __future__ import annotations

import re
from typing import Any, Dict, List, Tuple

import config
from .registry import ModelUnavailable, get_device, registry


def _load() -> Dict[str, Any]:
    from transformers import AutoTokenizer, T5ForConditionalGeneration

    errors: List[str] = []
    device = get_device()
    attempts = []
    if config.SUMMARIZER_LOCAL_DIR.exists():
        attempts.append(("clinicalt5", str(config.SUMMARIZER_LOCAL_DIR), {}))
    attempts.append(("clinicalt5", config.SUMMARIZER_MODEL, {"from_flax": True}))
    attempts.append(("t5-base", config.SUMMARIZER_FALLBACK, {}))
    for name, path, kwargs in attempts:
        try:
            tok = AutoTokenizer.from_pretrained(path)
            model = T5ForConditionalGeneration.from_pretrained(path, **kwargs).to(device).eval()
            return {"tok": tok, "model": model, "name": name, "device": device}
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{path}: {type(exc).__name__}: {exc}")
    raise ModelUnavailable("No summariser could be loaded. " + " | ".join(errors))


def _duration_phrase(duration: str) -> str:
    d = duration.strip()
    if re.match(r"^(for|since|over|past|last|from)\b", d, re.I):
        return d  # "for 3 days", "since yesterday"
    if re.search(r"\d|hour|day|week|month|year", d, re.I):
        return f"for {d}"  # "about 10 days" -> "for about 10 days"
    return d  # "yesterday", "this morning"


def template_summary(symptoms: List[str], duration: str | None, severity: str | None, allergies: List[str]) -> str:
    sym = ", ".join(symptoms) if symptoms else "unspecified symptoms"
    parts = [f"Patient reports {sym}"]
    if duration and duration != "unspecified":
        parts.append(_duration_phrase(duration))
    if severity and severity != "unspecified":
        parts.append(f"with severity {severity}" if "/" in severity else f"described as {severity}")
    text = " ".join(parts) + "."
    if allergies:
        text += f" Known allergies: {', '.join(allergies)}."
    return text


def _grounded(summary: str, symptoms: List[str]) -> bool:
    low = summary.lower()
    if len(summary.split()) < 4:
        return False
    return any(any(w in low for w in s.split() if len(w) > 3) for s in symptoms) if symptoms else True


def summarize(symptoms: List[str], duration: str | None, severity: str | None,
              turns_en: List[str], allergies: List[str]) -> Tuple[str, str]:
    """Return (summary, source) where source is clinicalt5 | t5-base | template."""
    fallback = template_summary(symptoms, duration, severity, allergies)
    try:
        bundle = registry.get("summarizer", _load, label="ClinicalT5 / t5-base summariser")
    except ModelUnavailable:
        return fallback, "template"

    import torch

    structured = (f"symptoms: {', '.join(symptoms) or 'unspecified'}; duration: {duration or 'unspecified'}; "
                  f"severity: {severity or 'unspecified'}")
    source_text = "summarize: Patient statements: " + " ".join(turns_en)[:1200] + f" Extracted: {structured}."
    tok, model = bundle["tok"], bundle["model"]
    enc = tok(source_text, return_tensors="pt", truncation=True, max_length=512).to(bundle["device"])
    with torch.inference_mode():
        ids = model.generate(**enc, num_beams=4, max_new_tokens=60, min_length=12,
                             no_repeat_ngram_size=3, early_stopping=True)
    out = tok.decode(ids[0], skip_special_tokens=True).strip()
    if _grounded(out, symptoms):
        if allergies and "allerg" not in out.lower():
            out = out.rstrip(".") + f". Known allergies: {', '.join(allergies)}."
        return out, bundle["name"]
    return fallback, "template"
