"""Central configuration for the CureRoute NLP backend.

Everything is overridable through environment variables (see .env.example),
so model IDs / paths can be changed without touching code.
"""
from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent


def env(name: str, default: str = "") -> str:
    value = os.getenv(name)
    return value if value not in (None, "") else default


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value in (None, ""):
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_int(name: str, default: int) -> int:
    try:
        return int(env(name, str(default)))
    except ValueError:
        return default


# --------------------------------------------------------------------------- #
# Paths
# --------------------------------------------------------------------------- #
MODELS_DIR = Path(env("MODELS_DIR", str(BASE_DIR / "models")))
AUDIO_DIR = Path(env("AUDIO_DIR", str(BASE_DIR / "tmp_audio")))
DATA_DIR = BASE_DIR / "data"
RASA_DOMAIN_PATH = BASE_DIR / "rasa_bot" / "domain.yml"

# --------------------------------------------------------------------------- #
# Languages  (UI languages of the Next.js app)
# --------------------------------------------------------------------------- #
SUPPORTED_LANGS = ("en", "hi", "kn", "ta", "te")
LANG_NAMES = {"en": "English", "hi": "Hindi", "kn": "Kannada", "ta": "Tamil", "te": "Telugu"}
# Languages whose MarianMT models are weak (Tatoeba BLEU < 16). Used to warn the UI.
LOW_QUALITY_MT_LANGS = {"kn", "ta", "te"}

# --------------------------------------------------------------------------- #
# 1. ASR  (IndicWav2Vec where a loadable HF checkpoint exists)
# --------------------------------------------------------------------------- #
# * hi : ai4bharat/indicwav2vec-hindi is a real, loadable IndicWav2Vec HF model.
# * kn : AI4Bharat has NOT published a Kannada IndicWav2Vec fine-tune.
# * ta/te : the ai4bharat/indicwav2vec_v1_* repos are fairseq-only / empty on the Hub.
#   -> kn/ta/te default to the wav2vec2-family MMS checkpoint with per-language
#      adapters. To use a self-converted IndicWav2Vec checkpoint instead, set
#      ASR_MODEL_KN=/path/to/converted_model (no adapter is applied unless the id
#      contains "mms").
ASR_MODELS = {
    "en": env("ASR_MODEL_EN", "facebook/wav2vec2-base-960h"),
    "hi": env("ASR_MODEL_HI", "ai4bharat/indicwav2vec-hindi"),
    "kn": env("ASR_MODEL_KN", "facebook/mms-1b-all"),
    "ta": env("ASR_MODEL_TA", "facebook/mms-1b-all"),
    "te": env("ASR_MODEL_TE", "facebook/mms-1b-all"),
}
MMS_ADAPTERS = {"kn": "kan", "ta": "tam", "te": "tel"}
ASR_MAX_SECONDS = env_int("ASR_MAX_SECONDS", 45)
MAX_AUDIO_BYTES = env_int("MAX_AUDIO_BYTES", 15 * 1024 * 1024)

# --------------------------------------------------------------------------- #
# 2/8. MarianMT  (Helsinki-NLP / OPUS-MT)
# --------------------------------------------------------------------------- #
# Dravidian languages have no dedicated *-en / en-* Marian checkpoints that are
# verified on the Hub, so the Dravidian-group models are used; en->dra needs a
# sentence-initial target token (>>kan<<, >>tam<<, >>tel<<).
MT_TO_EN = {
    "hi": ("Helsinki-NLP/opus-mt-hi-en", ""),
    "kn": ("Helsinki-NLP/opus-mt-dra-en", ""),
    "ta": ("Helsinki-NLP/opus-mt-dra-en", ""),
    "te": ("Helsinki-NLP/opus-mt-dra-en", ""),
}
MT_FROM_EN = {
    "hi": ("Helsinki-NLP/opus-mt-en-hi", ""),
    "kn": ("Helsinki-NLP/opus-mt-en-dra", ">>kan<<"),
    "ta": ("Helsinki-NLP/opus-mt-en-dra", ">>tam<<"),
    "te": ("Helsinki-NLP/opus-mt-en-dra", ">>tel<<"),
}

# --------------------------------------------------------------------------- #
# 3. NER  (fine-tuned ClinicalBERT)
# --------------------------------------------------------------------------- #
NER_BASE_MODEL = env("NER_BASE_MODEL", "emilyalsentzer/Bio_ClinicalBERT")
NER_MODEL_DIR = Path(env("NER_MODEL_DIR", str(MODELS_DIR / "clinicalbert-triage-ner")))
NER_MIN_SCORE = float(env("NER_MIN_SCORE", "0.50"))
# If True and no fine-tuned checkpoint exists, /api/triage/text fails with 503
# instead of using the regex/lexicon extractor.
NER_REQUIRE_MODEL = env_bool("NER_REQUIRE_MODEL", False)
NER_LABELS = [
    "O",
    "B-SYMPTOM", "I-SYMPTOM",
    "B-DURATION", "I-DURATION",
    "B-SEVERITY", "I-SEVERITY",
]

# --------------------------------------------------------------------------- #
# 4. Dialog management (Rasa)
# --------------------------------------------------------------------------- #
RASA_URL = env("RASA_URL", "http://localhost:5005")
DIALOG_ENGINE = env("DIALOG_ENGINE", "rasa")  # "rasa" | "local"
DIALOG_FALLBACK_LOCAL = env_bool("DIALOG_FALLBACK_LOCAL", True)
RASA_TIMEOUT = float(env("RASA_TIMEOUT", "8"))
REQUIRED_SLOTS = ("symptoms", "duration", "severity")
# After this many unanswered follow-ups for one slot, proceed with "unspecified".
MAX_ASKS_PER_SLOT = env_int("MAX_ASKS_PER_SLOT", 2)

# --------------------------------------------------------------------------- #
# 5. Summarisation (ClinicalT5, falls back to t5-base)
# --------------------------------------------------------------------------- #
SUMMARIZER_MODEL = env("SUMMARIZER_MODEL", "luqh/ClinicalT5-base")
# One-time PyTorch conversion of the Flax-only ClinicalT5 weights (download_models.py).
SUMMARIZER_LOCAL_DIR = Path(env("SUMMARIZER_LOCAL_DIR", str(MODELS_DIR / "clinicalt5-base-pt")))
SUMMARIZER_FALLBACK = env("SUMMARIZER_FALLBACK", "google-t5/t5-base")

# --------------------------------------------------------------------------- #
# 6. Medical generation (BioGPT)
# --------------------------------------------------------------------------- #
GENERATOR_MODEL = env("GENERATOR_MODEL", "microsoft/biogpt")

# --------------------------------------------------------------------------- #
# 7. Vision (LLaVA)
# --------------------------------------------------------------------------- #
LLAVA_MODEL = env("LLAVA_MODEL", "llava-hf/llava-1.5-7b-hf")
LLAVA_4BIT = env_bool("LLAVA_4BIT", False)  # needs CUDA + bitsandbytes
MAX_IMAGE_BYTES = env_int("MAX_IMAGE_BYTES", 10 * 1024 * 1024)

# --------------------------------------------------------------------------- #
# 9. TTS (FastSpeech2 - IIT Madras "Fastspeech2_HS", run as an isolated subprocess)
# --------------------------------------------------------------------------- #
FS2_REPO_DIR = Path(env("FS2_REPO_DIR", str(BASE_DIR / "third_party" / "Fastspeech2_HS")))
FS2_PYTHON = env("FS2_PYTHON", "")  # interpreter of the conda env made for that repo
FS2_GENDER = env("FS2_GENDER", "female")
FS2_TIMEOUT = env_int("FS2_TIMEOUT", 180)
# "english" is listed by the repo's metadata but not verified; failures degrade gracefully.
FS2_LANGUAGES = {"en": "english", "hi": "hindi", "kn": "kannada", "ta": "tamil", "te": "telugu"}
TTS_MAX_CHARS = env_int("TTS_MAX_CHARS", 700)
AUDIO_TTL_SECONDS = env_int("AUDIO_TTL_SECONDS", 3600)

# --------------------------------------------------------------------------- #
# Server
# --------------------------------------------------------------------------- #
CORS_ORIGINS = [
    o.strip()
    for o in env("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",")
    if o.strip()
]
PRELOAD = [p.strip() for p in env("PRELOAD", "").split(",") if p.strip()]
SESSION_TTL_SECONDS = env_int("SESSION_TTL_SECONDS", 3600)
MAX_INPUT_CHARS = env_int("MAX_INPUT_CHARS", 2000)
