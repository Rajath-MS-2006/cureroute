"""Safety layer: red flags, severity, allergy blocking, curated fallbacks.

BioGPT is a base language model (not instruction tuned, not safety tuned), so
its output is never shown raw. Every generated sentence is filtered here, an
emergency check can bypass generation entirely, and a curated baseline of
conservative self-care advice is always available.
"""
from __future__ import annotations

import re
from typing import Dict, Iterable, List, Optional, Sequence, Set, Tuple

# --------------------------------------------------------------------------- #
# Emergency detection
# --------------------------------------------------------------------------- #
RED_FLAGS_EN: Sequence[str] = (
    "chest pain", "chest tightness", "heart attack", "stroke", "can't breathe", "cannot breathe",
    "difficulty breathing", "trouble breathing", "shortness of breath", "unconscious",
    "loss of consciousness", "fainted", "fainting", "seizure", "convulsion", "paralysis",
    "slurred speech", "face drooping", "severe bleeding", "heavy bleeding", "coughing blood",
    "vomiting blood", "blood in stool", "suicidal", "suicide", "overdose", "poisoning",
    "anaphylaxis", "severe allergic reaction", "swollen tongue", "choking", "head injury",
    "broken bone", "fracture", "severe pain", "unbearable pain", "blurred vision",
)

# Machine translation of regional text can miss a red flag, so a small native-script
# lexicon is checked on the ORIGINAL text as well (recall over precision).
RED_FLAGS_NATIVE: Dict[str, Sequence[str]] = {
    "hi": ("सीने में दर्द", "छाती में दर्द", "साँस लेने में तकलीफ", "सांस लेने में तकलीफ", "बेहोश", "दौरा", "लकवा", "ज़हर", "जहर", "खून की उल्टी", "बहुत खून"),
    "kn": ("ಎದೆ ನೋವು", "ಉಸಿರಾಟದ ತೊಂದರೆ", "ಉಸಿರಾಡಲು ಕಷ್ಟ", "ಪ್ರಜ್ಞೆ ತಪ್ಪ", "ಮೂರ್ಛೆ", "ವಿಷ", "ರಕ್ತಸ್ರಾವ", "ರಕ್ತ ವಾಂತಿ"),
    "ta": ("நெஞ்சு வலி", "மூச்சுத் திணறல்", "மூச்சு விட சிரமம்", "மயக்கம்", "வலிப்பு", "விஷம்", "இரத்தப்போக்கு", "இரத்த வாந்தி"),
    "te": ("ఛాతీ నొప్పి", "ఛాతి నొప్పి", "శ్వాస తీసుకోవడం కష్టం", "ఊపిరి ఆడడం లేదు", "స్పృహ తప్పి", "మూర్ఛ", "విషం", "రక్తస్రావం", "రక్తం వాంతి"),
}


def find_red_flags(text_en: str, original_text: str = "", lang: str = "en") -> List[str]:
    hits: List[str] = []
    low = (text_en or "").lower()
    for kw in RED_FLAGS_EN:
        if kw in low:
            hits.append(kw)
    for kw in RED_FLAGS_NATIVE.get(lang, ()):
        if kw in (original_text or ""):
            hits.append(kw)
    return sorted(set(hits))


# --------------------------------------------------------------------------- #
# Severity
# --------------------------------------------------------------------------- #
_WORD_LEVELS = {
    "mild": "low", "slight": "low", "minor": "low",
    "moderate": "medium", "medium": "medium",
    "severe": "high", "very bad": "high", "unbearable": "high", "terrible": "high",
    "intense": "high", "excruciating": "high", "worst": "high", "extreme": "high",
}


def severity_to_level(value: Optional[str]) -> Optional[str]:
    """Map a slot value ('7/10', 'severe', ...) to low | medium | high."""
    if not value:
        return None
    v = value.strip().lower()
    if v in ("unspecified", "unknown"):
        return None
    m = re.search(r"(\d{1,2})\s*(?:/|out of)?\s*(?:10)?", v)
    if m and re.fullmatch(r"\d{1,2}(?:\s*(?:/|out of)\s*10)?", v):
        n = int(m.group(1))
        if n >= 8:
            return "high"
        if n >= 4:
            return "medium"
        return "low"
    for word, level in _WORD_LEVELS.items():
        if word in v:
            return level
    return None


def classify(severity_value: Optional[str], red_flags: Iterable[str]) -> str:
    if list(red_flags):
        return "high"
    return severity_to_level(severity_value) or "medium"


# --------------------------------------------------------------------------- #
# Allergies
# --------------------------------------------------------------------------- #
ALLERGEN_ALIASES: Dict[str, Tuple[str, ...]] = {
    "penicillin": ("penicillin", "amoxicillin", "ampicillin", "amoxyclav", "augmentin", "cloxacillin"),
    "sulfa": ("sulfa", "sulpha", "sulfonamide", "sulfamethoxazole", "cotrimoxazole", "co-trimoxazole", "bactrim"),
    "aspirin": ("aspirin", "acetylsalicylic", "ecosprin", "disprin"),
    "nsaid": ("nsaid", "ibuprofen", "diclofenac", "naproxen", "ketorolac", "brufen", "combiflam", "voveran"),
    "ibuprofen": ("ibuprofen", "brufen", "combiflam", "nsaid"),
    "diclofenac": ("diclofenac", "voveran", "nsaid"),
    "paracetamol": ("paracetamol", "acetaminophen", "crocin", "dolo", "tylenol", "calpol", "combiflam"),
    "acetaminophen": ("paracetamol", "acetaminophen", "crocin", "dolo", "tylenol", "calpol"),
    "cephalosporin": ("cephalosporin", "cefixime", "cefuroxime", "ceftriaxone", "cephalexin"),
    "codeine": ("codeine",),
    "latex": ("latex",),
    "honey": ("honey",),
    "ginger": ("ginger",),
    "antihistamine": ("antihistamine", "cetirizine", "loratadine", "chlorpheniramine", "fexofenadine"),
    "cetirizine": ("cetirizine", "antihistamine"),
}


def expand_allergens(allergies: Iterable[str]) -> Set[str]:
    """Return every lowercase term that must not appear in advice."""
    blocked: Set[str] = set()
    for raw in allergies:
        a = (raw or "").strip().lower()
        if not a:
            continue
        blocked.add(a)
        for key, aliases in ALLERGEN_ALIASES.items():
            if key in a or any(al in a for al in aliases):
                blocked.update(aliases)
    return blocked


def mentions_blocked(sentence: str, blocked: Set[str]) -> bool:
    low = sentence.lower()
    return any(term and term in low for term in blocked)


# --------------------------------------------------------------------------- #
# Filtering model-generated sentences
# --------------------------------------------------------------------------- #
_RX_TERMS = (
    "antibiotic", "prescription", "opioid", "morphine", "tramadol", "codeine", "steroid",
    "prednisolone", "prednisone", "dexamethasone", "benzodiazepine", "diazepam", "insulin",
    "warfarin", "chemotherapy", "surgery", "injection", "intravenous", "iv ", "amoxicillin",
    "azithromycin", "ciprofloxacin", "metformin", "statin", "antidepressant",
)
_ABSTRACT_ISMS = re.compile(
    r"\b(patients?|trial|trials|study|studies|we|our|randomi[sz]ed|cohort|participants?|"
    r"respectively|compared with|p\s*[<=]|significantly|et al|in vitro|mice|rats?)\b",
    re.I,
)
_DOSE = re.compile(r"\b\d+(?:\.\d+)?\s*(?:mg|mcg|µg|g|ml|iu|units?|tablets?|capsules?|times|hours)\b", re.I)


def sentence_is_safe(sentence: str, blocked: Set[str]) -> bool:
    s = sentence.strip()
    if len(s) < 25 or len(s) > 260:
        return False
    if _ABSTRACT_ISMS.search(s):
        return False
    low = s.lower()
    if any(t in low for t in _RX_TERMS):
        return False
    if _DOSE.search(s):  # never let a language model invent a dose
        return False
    if mentions_blocked(s, blocked):
        return False
    if not re.search(r"[a-zA-Z]{4,}", s):
        return False
    return True


# --------------------------------------------------------------------------- #
# Curated conservative baseline (always available, allergy filtered)
# --------------------------------------------------------------------------- #
# (text, ingredient terms that an allergy could conflict with)
Remedy = Tuple[str, Tuple[str, ...]]

_REST_FLUIDS: Remedy = ("Rest and drink plenty of fluids such as water, oral rehydration solution, or clear soup.", ())

CURATED: Dict[str, List[Remedy]] = {
    "fever": [
        _REST_FLUIDS,
        ("Paracetamol (acetaminophen) may help lower fever or ease aches; follow the dose printed on the package label and do not exceed it.", ("paracetamol", "acetaminophen")),
        ("Wear light clothing and keep the room comfortably cool.", ()),
    ],
    "headache": [
        ("Rest in a quiet, dim room and drink water; dehydration and skipped meals can trigger headaches.", ()),
        ("Paracetamol (acetaminophen) may ease a headache; follow the package label for the dose.", ("paracetamol", "acetaminophen")),
        ("A cool or warm compress on the forehead or neck can help.", ()),
    ],
    "cough": [
        ("Sip warm fluids through the day and use a humidifier or steam inhalation to soothe the airways.", ()),
        ("A teaspoon of honey in warm water may soothe a cough in adults and children over one year old.", ("honey",)),
        ("Avoid smoke, dust and cold drinks while the cough lasts.", ()),
    ],
    "cold": [
        ("Rest, drink warm fluids, and use steam inhalation to ease congestion.", ()),
        ("Saline nasal drops or a saline gargle can relieve a blocked nose or irritated throat.", ()),
        ("Wash hands often and avoid close contact to prevent spreading it.", ()),
    ],
    "throat": [
        ("Gargle with warm salt water a few times a day and sip warm fluids.", ()),
        ("Throat lozenges may soothe soreness in adults; follow the package label.", ()),
        ("Rest your voice and avoid smoke and very cold drinks.", ()),
    ],
    "nausea": [
        ("Take small, frequent sips of water or oral rehydration solution and eat bland foods such as rice or toast.", ()),
        ("Ginger tea may settle the stomach.", ("ginger",)),
        ("Avoid oily, spicy and very sweet foods until you feel better.", ()),
    ],
    "diarrhea": [
        ("Drink oral rehydration solution and plenty of fluids to replace what is lost.", ()),
        ("Eat bland foods such as rice, banana and curd as tolerated; avoid oily and spicy food.", ()),
        ("Wash hands thoroughly and drink only safe, boiled or filtered water.", ()),
    ],
    "stomach": [
        ("Eat small, light meals and avoid spicy, oily and acidic foods and drinks.", ()),
        ("A warm compress on the abdomen may ease cramping.", ()),
        ("Do not lie down right after eating; keep the head raised when resting.", ()),
    ],
    "pain": [
        ("Rest the affected area and apply a warm compress for muscle aches or a cool compress for a fresh strain.", ()),
        ("Gentle stretching and light movement can help stiffness; stop if the pain increases.", ()),
        ("Paracetamol (acetaminophen) may ease mild pain; follow the package label for the dose.", ("paracetamol", "acetaminophen")),
    ],
    "rash": [
        ("Keep the area clean and cool, avoid scratching, and use a fragrance-free moisturiser.", ()),
        ("Avoid new soaps, creams or foods you suspect may have triggered it.", ()),
        ("A cool compress may relieve itching.", ()),
    ],
    "default": [
        _REST_FLUIDS,
        ("Eat light, balanced meals and avoid alcohol and smoking while you recover.", ()),
        ("Keep track of your symptoms and note if anything changes or new symptoms appear.", ()),
    ],
}

_CATEGORY_KEYWORDS: List[Tuple[str, Sequence[str]]] = [
    ("fever", ("fever", "temperature", "chills")),
    ("headache", ("headache", "migraine", "head ache")),
    ("throat", ("sore throat", "throat")),
    ("cough", ("cough",)),
    ("cold", ("cold", "runny nose", "congestion", "sneez", "blocked nose")),
    ("nausea", ("nausea", "vomit", "queasy")),
    ("diarrhea", ("diarrhea", "diarrhoea", "loose motion")),
    ("stomach", ("stomach", "abdomen", "acidity", "indigestion", "gas", "cramp")),
    ("pain", ("pain", "ache", "sprain", "strain", "joint", "muscle", "back")),
    ("rash", ("rash", "itch", "hives", "skin")),
]


def categorize(symptoms: Sequence[str]) -> str:
    joined = " ".join(symptoms).lower()
    for cat, kws in _CATEGORY_KEYWORDS:
        if any(k in joined for k in kws):
            return cat
    return "default"


def curated_remedies(symptoms: Sequence[str], blocked: Set[str], limit: int = 3) -> List[str]:
    out: List[str] = []
    for text, terms in CURATED[categorize(symptoms)]:
        if any(t in blocked for t in terms) or mentions_blocked(text, blocked):
            continue
        out.append(text)
        if len(out) >= limit:
            break
    return out or [_REST_FLUIDS[0]]
