"""Step 3 - Symptom / Duration / Severity extraction with fine-tuned ClinicalBERT.

The token-classification head must be fine-tuned (python train_ner.py); the raw
`emilyalsentzer/Bio_ClinicalBERT` encoder has no NER head, so it is never used
for inference as-is. If no fine-tuned checkpoint exists the module falls back
to a regex/lexicon extractor and reports `mode="rules-only"` so the caller (and
the UI / /health) can tell. Rules are also used to fill any slot the model left
empty (e.g. a bare "3 days").
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional

import config
from .registry import ModelUnavailable, get_device, registry


@dataclass
class Entity:
    label: str  # SYMPTOM | DURATION | SEVERITY
    text: str
    start: int
    end: int
    score: float
    source: str  # "clinicalbert" | "rules"


@dataclass
class Extraction:
    entities: List[Entity] = field(default_factory=list)
    symptoms: List[str] = field(default_factory=list)
    duration: Optional[str] = None
    severity: Optional[str] = None
    mode: str = "rules-only"

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        return d


# --------------------------------------------------------------------------- #
# Rule / lexicon extractor
# --------------------------------------------------------------------------- #
SYMPTOM_LEXICON = sorted({
    "headache", "migraine", "fever", "high temperature", "chills", "cough", "dry cough", "cold",
    "runny nose", "blocked nose", "stuffy nose", "sneezing", "sore throat", "throat pain", "congestion",
    "stomach pain", "stomach ache", "abdominal pain", "belly pain", "cramps", "nausea", "vomiting",
    "diarrhea", "diarrhoea", "loose motions", "constipation", "acidity", "indigestion", "bloating",
    "back pain", "body ache", "body pain", "muscle pain", "joint pain", "neck pain", "knee pain",
    "chest pain", "chest tightness", "shortness of breath", "breathlessness", "dizziness", "fatigue",
    "weakness", "tiredness", "rash", "itching", "skin rash", "hives", "swelling", "earache", "toothache",
    "eye pain", "red eyes", "watery eyes", "burning urination", "loss of appetite", "sweating",
    "palpitations", "insomnia", "anxiety", "blurred vision", "numbness", "pain",
}, key=len, reverse=True)

_NUM = r"(?:\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|few|couple of|several)"
_UNIT = r"(?:hours?|hrs?|days?|nights?|weeks?|months?|years?)"
_DURATION_PATTERNS = [
    re.compile(rf"\b(?:(?:for|since|over|past|last|about|around|nearly|almost|from)\s+)*{_NUM}\s*(?:-\s*\d+\s*)?{_UNIT}\b", re.I),
    re.compile(r"\bsince\s+(?:yesterday|morning|last\s+\w+|this\s+\w+|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b", re.I),
    re.compile(r"\b(?:yesterday|last night|this morning|since morning|since last night)\b", re.I),
]
_SEV_NUMERIC = re.compile(r"\b(\d{1,2})\s*(?:/|out of)\s*10\b", re.I)
_SEV_WORDS = re.compile(
    r"\b(very bad|unbearable|excruciating|terrible|intense|extreme|worst|severe|moderate|mild|slight|minor)\b", re.I
)
_BARE_NUMBER = re.compile(r"^\s*(\d{1,2})\s*(?:/\s*10)?\s*[.!]?\s*$")


def _mask(text: str, spans: List[tuple]) -> str:
    chars = list(text)
    for a, b in spans:
        for i in range(a, b):
            chars[i] = " "
    return "".join(chars)


def rule_extract(text: str, awaiting: Optional[str] = None) -> List[Entity]:
    ents: List[Entity] = []
    taken: List[tuple] = []

    # Durations first so "10 days" is never read as a severity score.
    for pat in _DURATION_PATTERNS:
        for m in pat.finditer(text):
            if any(not (m.end() <= a or m.start() >= b) for a, b in taken):
                continue
            ents.append(Entity("DURATION", m.group(0).strip(), m.start(), m.end(), 1.0, "rules"))
            taken.append((m.start(), m.end()))

    rest = _mask(text, taken)
    for m in _SEV_NUMERIC.finditer(rest):
        ents.append(Entity("SEVERITY", f"{int(m.group(1))}/10", m.start(), m.end(), 1.0, "rules"))
        taken.append((m.start(), m.end()))
    rest = _mask(text, taken)
    for m in _SEV_WORDS.finditer(rest):
        ents.append(Entity("SEVERITY", m.group(0).lower(), m.start(), m.end(), 1.0, "rules"))
        taken.append((m.start(), m.end()))

    # A bare "7" answers the 1-10 question only if we just asked it.
    if awaiting == "severity":
        m = _BARE_NUMBER.match(text)
        if m and 1 <= int(m.group(1)) <= 10:
            ents.append(Entity("SEVERITY", f"{int(m.group(1))}/10", m.start(1), m.end(1), 1.0, "rules"))

    low = text.lower()
    occupied: List[tuple] = []
    for term in SYMPTOM_LEXICON:
        for m in re.finditer(rf"\b{re.escape(term)}\b", low):
            if any(not (m.end() <= a or m.start() >= b) for a, b in occupied):
                continue
            occupied.append((m.start(), m.end()))
            ents.append(Entity("SYMPTOM", term, m.start(), m.end(), 1.0, "rules"))
    return ents


# --------------------------------------------------------------------------- #
# ClinicalBERT (fine-tuned) extractor
# --------------------------------------------------------------------------- #
def _load_pipeline():
    ckpt = config.NER_MODEL_DIR
    if not (ckpt / "config.json").exists():
        raise ModelUnavailable(
            f"Fine-tuned ClinicalBERT NER checkpoint not found at {ckpt}. Run `python train_ner.py` first."
        )
    from transformers import AutoModelForTokenClassification, AutoTokenizer, pipeline

    tok = AutoTokenizer.from_pretrained(str(ckpt))
    model = AutoModelForTokenClassification.from_pretrained(str(ckpt))
    device = 0 if get_device() == "cuda" else -1
    return pipeline("token-classification", model=model, tokenizer=tok, aggregation_strategy="simple", device=device)


def model_available() -> bool:
    return (config.NER_MODEL_DIR / "config.json").exists()


def _model_extract(text: str) -> List[Entity]:
    pipe = registry.get("ner:clinicalbert", _load_pipeline, label="fine-tuned ClinicalBERT NER")
    out: List[Entity] = []
    for item in pipe(text):
        label = str(item.get("entity_group", "")).upper()
        if label not in {"SYMPTOM", "DURATION", "SEVERITY"} or item["score"] < config.NER_MIN_SCORE:
            continue
        s, e = int(item["start"]), int(item["end"])
        out.append(Entity(label, text[s:e].strip(), s, e, float(item["score"]), "clinicalbert"))
    return out


# --------------------------------------------------------------------------- #
# Public API
# --------------------------------------------------------------------------- #
def _normalise_severity(raw: str) -> str:
    m = re.fullmatch(r"\s*(\d{1,2})\s*(?:/|out of)?\s*(?:10)?\s*", raw.lower())
    if m and 1 <= int(m.group(1)) <= 10:
        return f"{int(m.group(1))}/10"
    return raw.strip().lower()


def extract(text: str, awaiting: Optional[str] = None) -> Extraction:
    """Extract entities from English `text`.

    Order: ClinicalBERT first; rules fill any entity type the model missed.
    """
    mode = "rules-only"
    ents: List[Entity] = []
    if model_available():
        try:
            ents = _model_extract(text)
            mode = "clinicalbert+rules"
        except ModelUnavailable:
            if config.NER_REQUIRE_MODEL:
                raise
    elif config.NER_REQUIRE_MODEL:
        raise ModelUnavailable(f"Fine-tuned ClinicalBERT NER checkpoint not found at {config.NER_MODEL_DIR}.")

    rule_ents = rule_extract(text, awaiting)
    have = {e.label for e in ents}
    for e in rule_ents:
        if e.label not in have or e.label == "SYMPTOM":
            # symptoms accumulate (dedup below); durations/severity only fill gaps
            if e.label == "SYMPTOM" and any(x.label == "SYMPTOM" and x.text.lower() == e.text.lower() for x in ents):
                continue
            ents.append(e)

    symptoms: List[str] = []
    for e in sorted(ents, key=lambda x: x.start):
        if e.label == "SYMPTOM":
            t = e.text.lower().strip()
            if t and t not in symptoms:
                symptoms.append(t)
    # "pain" is redundant when a more specific "x pain" is present
    if len(symptoms) > 1 and "pain" in symptoms:
        symptoms.remove("pain")

    def first(label: str) -> Optional[str]:
        for e in sorted(ents, key=lambda x: (-x.score, x.start)):
            if e.label == label:
                return e.text.strip()
        return None

    duration = first("DURATION")
    severity = first("SEVERITY")
    return Extraction(
        entities=sorted(ents, key=lambda x: x.start),
        symptoms=symptoms,
        duration=duration,
        severity=_normalise_severity(severity) if severity else None,
        mode=mode,
    )
