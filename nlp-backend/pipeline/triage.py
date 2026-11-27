"""Orchestrates one conversational turn through the whole NLP pipeline.

text -> [MarianMT in] -> red-flag check -> [ClinicalBERT NER] -> [Rasa state check]
     -> follow-up question                                    (slots missing)
     -> [ClinicalT5] -> [BioGPT + safety] -> [MarianMT out] -> [FastSpeech2]  (slots full)
"""
from __future__ import annotations

import logging
import re
from typing import Any, Dict, List, Optional, Tuple

import config
from . import dialog, generate, ner, phrasebook, safety, summarize, translate, tts
from .phrases import phrase, phrase_list, question_for
from .registry import ModelUnavailable
from .sessions import Session

logger = logging.getLogger("cureroute.triage")

_GREETING = re.compile(r"^\s*(hi|hello|hey|namaste|namaskara|vanakkam|good\s+(morning|afternoon|evening))\b[\s!.,]*$", re.I)


class NoPreviousResult(LookupError):
    pass


# --------------------------------------------------------------------------- #
# Rendering
# --------------------------------------------------------------------------- #
def build_markdown(lang: str, parts: Dict[str, Any], assessment: str, remedies: List[str]) -> str:
    if parts["kind"] == "emergency":
        return f"{phrase(lang, 'emergency')}\n\n{phrase(lang, 'disclaimer')}"
    lines = [f"## {phrase(lang, 'h_assessment')}", assessment, phrase(lang, "not_diagnosis")]
    if parts.get("allergies"):
        lines.append(phrase(lang, "allergy_note").format(x=", ".join(parts["allergies"])))
    lines += ["", f"## {phrase(lang, 'h_remedies')}"] + [f"- {r}" for r in remedies]
    lines += ["", f"## {phrase(lang, 'h_doctor')}"] + [f"- {i}" for i in phrase_list(lang, "doctor_items")]
    lines += ["", phrase(lang, "disclaimer")]
    return "\n".join(lines)


def speech_text(lang: str, parts: Dict[str, Any], assessment: str, remedies: List[str]) -> str:
    if parts["kind"] == "emergency":
        return f"{phrase(lang, 'emergency')} {phrase(lang, 'disclaimer')}"
    # Keep the disclaimer at the END and make sure it survives TTS truncation.
    return " ".join([assessment, *remedies[:2], phrase(lang, "disclaimer")])


def _localise(parts: Dict[str, Any], lang: str, degraded: List[str]) -> Tuple[str, str, str]:
    """Return (markdown, speech_text, response_language)."""
    assessment, remedies = parts.get("assessment", ""), list(parts.get("remedies", []))
    resp_lang = lang
    if parts["kind"] == "complete" and lang != "en":
        try:
            translated = translate.from_english_many([assessment, *remedies], lang)
            assessment, remedies = translated[0], translated[1:]
        except ModelUnavailable as exc:
            pb_remedies = phrasebook.remedies(remedies, lang) if phrasebook.covers(lang) else []
            if pb_remedies and parts.get("slots") is not None:
                # No MT model: use the hand-translated phrasebook (all of the lite pipeline's
                # sentences are covered); drop any untranslated model sentence rather than mix languages.
                sl = parts["slots"]
                syms = [x.strip() for x in (sl.get("symptoms") or "").split(",") if x.strip()]
                assessment = phrasebook.summary(syms, sl.get("duration"), sl.get("severity"),
                                                parts.get("allergies", []), lang)
                remedies = pb_remedies
                parts["_phrasebook"] = True
                degraded.append(f"mt-output-unavailable, phrasebook used: {exc}")
            else:
                degraded.append(f"mt-output-unavailable: {exc}")
                resp_lang = "en"  # never mix languages: fall back to a fully English answer
    return (build_markdown(resp_lang, parts, assessment, remedies),
            speech_text(resp_lang, parts, assessment, remedies), resp_lang)


def _audio(text: str, lang: str, want: bool, degraded: List[str]) -> Optional[str]:
    if not want:
        return None
    try:
        name = tts.synthesize(text, lang)
        return f"/api/audio/{name}" if name else None
    except ModelUnavailable as exc:
        degraded.append(f"tts-unavailable: {exc}")
        return None


def _base(session: Session, language: str, ext_mode: str, engine: str) -> Dict[str, Any]:
    return {
        "session_id": session.id,
        "language": language,
        "response_language": language,
        "allergies": list(session.allergies),
        "ner_mode": ext_mode,
        "dialog_engine": engine,
        "entities": [],
        "degraded": [],
        "translation_quality": "ok",
    }


def _finish_render(session: Session, resp: Dict[str, Any], parts: Dict[str, Any], language: str,
                   want_audio: bool) -> Dict[str, Any]:
    degraded: List[str] = resp["degraded"]
    parts.pop("_phrasebook", None)
    md, speech, resp_lang = _localise(parts, language, degraded)
    used_phrasebook = bool(parts.pop("_phrasebook", False))
    md_en = build_markdown("en", parts, parts.get("assessment", ""), list(parts.get("remedies", [])))
    resp.update({
        "message": md,
        "message_en": md_en,
        "response_language": resp_lang,
        "translation_quality": "ok" if used_phrasebook or resp_lang not in config.LOW_QUALITY_MT_LANGS else "low",
        "slots_display": phrasebook.display_slots(parts.get("slots") or resp.get("slots") or {}, language),
        "audio_url": _audio(speech, resp_lang, want_audio, degraded),
    })
    return resp


# --------------------------------------------------------------------------- #
# One text turn
# --------------------------------------------------------------------------- #
def run_text_turn(session: Session, text: str, language: str, want_audio: bool = True) -> Dict[str, Any]:
    with session.lock:
        # 1) regional text -> English (MarianMT)
        src = translate.detect_script_lang(text) or "en"
        try:
            text_en = translate.to_english(text, src) if src != "en" else text
        except ModelUnavailable:
            # No MT model: keyword-spot symptoms/duration/severity with the phrasebook.
            # Emergency screening never depends on MT - the native red-flag lexicon runs below.
            text_en = phrasebook.to_english(text, src)
            if not text_en and not safety.find_red_flags("", text, src) and not phrasebook.covers(src):
                raise

        # 2) emergency screening on the English AND the original text
        red_flags = safety.find_red_flags(text_en, text, src)

        # 3) entity extraction (ClinicalBERT)
        ext = ner.extract(text_en, awaiting=session.awaiting)
        session.turns_en.append(text_en)
        for s in ext.symptoms:
            if s not in session.symptoms:
                session.symptoms.append(s)
        if ext.duration:
            session.duration = ext.duration
        if ext.severity:
            session.severity = ext.severity

        words = text_en.split()
        if not session.symptoms and not ext.symptoms and not red_flags and not _GREETING.match(text_en):
            if session.awaiting == "symptoms" or len(words) >= 3:
                session.symptoms.append(text_en.strip()[:100].lower())

        base = _base(session, language, ext.mode, "n/a")
        base["entities"] = [{"label": e.label, "text": e.text, "score": round(e.score, 3), "source": e.source}
                            for e in ext.entities]

        # 4) emergencies skip generation entirely
        if red_flags:
            parts = {"kind": "emergency", "red_flags": red_flags, "slots": session.slots()}
            resp = {**base, "status": "emergency", "severity": "high", "requires_doctor": True,
                    "slots": session.slots(), "missing_slots": [], "summary_en": None,
                    "red_flags": red_flags, "dialog_engine": "safety-override"}
            resp = _finish_render(session, resp, parts, language, want_audio)
            session.last_parts = {**parts, "severity": "high", "requires_doctor": True}
            session.new_round()
            return resp

        # 5) dialog manager (Rasa) decides whether to ask a follow-up
        for slot in ("duration", "severity"):
            if not getattr(session, slot) and session.ask_counts.get(slot, 0) >= config.MAX_ASKS_PER_SLOT:
                setattr(session, slot, "unspecified")
        if not session.symptoms and session.ask_counts.get("symptoms", 0) >= config.MAX_ASKS_PER_SLOT:
            session.symptoms.append(text_en.strip()[:100].lower() or "unspecified symptoms")

        decision = dialog.decide(session)
        base["dialog_engine"] = decision.engine
        if decision.note:
            base["degraded"].append(f"dialog: {decision.note}")

        if not decision.complete:
            slot = decision.missing[0]
            session.awaiting = slot
            session.ask_counts[slot] = session.ask_counts.get(slot, 0) + 1
            question = decision.question_en if (language == "en" and decision.question_en) else question_for(slot, language)
            resp = {**base, "status": "needs_info", "message": question,
                    "message_en": decision.question_en or question_for(slot, "en"),
                    "severity": "low", "requires_doctor": False, "slots": session.slots(),
                    "missing_slots": decision.missing, "summary_en": None, "red_flags": [],
                    "audio_url": _audio(question, language, want_audio, base["degraded"])}
            return resp

        # 6) all slots filled -> summarise (ClinicalT5) -> generate (BioGPT + safety)
        session.awaiting = None
        summary, summary_src = summarize.summarize(session.symptoms, session.duration, session.severity,
                                                   session.turns_en, session.allergies)
        if summary_src == "template":
            base["degraded"].append("summarizer: template summary used (model unavailable or ungrounded output)")
        remedies, ginfo = generate.generate_remedies(session.symptoms, session.allergies)
        if ginfo.get("degraded"):
            base["degraded"].append(str(ginfo["degraded"]))

        severity = safety.classify(session.severity, [])
        parts = {"kind": "complete", "assessment": summary, "remedies": remedies, "slots": session.slots(),
                 "allergies": list(session.allergies), "severity": severity,
                 "requires_doctor": severity != "low"}
        resp = {**base, "status": "complete", "severity": severity, "requires_doctor": severity != "low",
                "slots": session.slots(), "missing_slots": [], "summary_en": summary,
                "summary_source": summary_src, "red_flags": []}
        resp = _finish_render(session, resp, parts, language, want_audio)
        session.last_parts = parts
        session.new_round()
        return resp


def rerender(session: Session, language: str, want_audio: bool = True) -> Dict[str, Any]:
    """Re-translate / re-voice the last finished result into another language."""
    with session.lock:
        parts = session.last_parts
        if not parts:
            raise NoPreviousResult("There is no finished triage result for this session yet.")
        base = _base(session, language, "n/a", "n/a")
        resp = {**base, "status": parts["kind"], "severity": parts.get("severity", "high"),
                "requires_doctor": parts.get("requires_doctor", True), "slots": {}, "missing_slots": [],
                "summary_en": parts.get("assessment"), "red_flags": parts.get("red_flags", [])}
        return _finish_render(session, resp, parts, language, want_audio)
