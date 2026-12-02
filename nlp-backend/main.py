"""CureRoute NLP backend (FastAPI).

Endpoints
---------
GET  /health                    model / dependency status (loads nothing)
POST /api/triage/audio          multipart audio  -> IndicWav2Vec transcript
POST /api/triage/text           JSON text turn   -> MarianMT -> ClinicalBERT -> Rasa
                                                    -> (follow-up | ClinicalT5 -> BioGPT -> MarianMT -> FastSpeech2)
POST /api/triage/image          base64 image/PDF -> LLaVA allergies / medications
POST /api/triage/rerender       re-translate + re-voice the last result in another language
POST /api/triage/reset          forget a session
GET  /api/audio/{file}.wav      synthesized speech

Run:  uvicorn main:app --host 0.0.0.0 --port 8000
"""
from __future__ import annotations

import importlib.util
import logging
import re
import shutil
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Literal, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field, field_validator

import config
from pipeline import asr, dialog, ner, speech, tts, triage, vision
from pipeline.registry import ModelUnavailable, get_device, registry
from pipeline.sessions import SESSION_ID_RE, store

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s")
logger = logging.getLogger("cureroute.api")


# --------------------------------------------------------------------------- #
# Optional preloading (env PRELOAD=asr,mt,ner,summarizer,biogpt,llava)
# --------------------------------------------------------------------------- #
def _preload() -> None:
    from pipeline import generate, summarize, translate

    loaders = {
        "asr": lambda: [registry.get(f"asr:{m}", lambda m=m: asr._load(m), f"ASR {m}")
                        for m in sorted(set(config.ASR_MODELS.values()))],
        "mt": lambda: [registry.get(f"mt:{m}", lambda m=m: translate._load(m), f"MarianMT {m}")
                       for m in sorted({v[0] for v in (*config.MT_TO_EN.values(), *config.MT_FROM_EN.values())})],
        "ner": lambda: registry.get("ner:clinicalbert", ner._load_pipeline, "ClinicalBERT NER"),
        "summarizer": lambda: registry.get("summarizer", summarize._load, "summariser"),
        "biogpt": lambda: registry.get("biogpt", generate._load, "BioGPT"),
        "llava": lambda: registry.get("llava", vision._load, "LLaVA"),
    }
    for name in config.PRELOAD:
        try:
            loaders[name]()
        except KeyError:
            logger.warning("Unknown PRELOAD entry '%s'", name)
        except ModelUnavailable as exc:
            logger.error("Preload of '%s' failed: %s", name, exc)


@asynccontextmanager
async def lifespan(_: FastAPI):
    config.AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    if config.PRELOAD:
        _preload()
    yield


app = FastAPI(title="CureRoute NLP Backend", version="2.0.0", lifespan=lifespan,
              description="Local Hugging Face / PyTorch triage pipeline.")
app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_credentials=False,
                   allow_methods=["*"], allow_headers=["*"])


# --------------------------------------------------------------------------- #
# Schemas
# --------------------------------------------------------------------------- #
def _check_lang(v: str) -> str:
    if v not in config.SUPPORTED_LANGS:
        raise ValueError(f"language must be one of {', '.join(config.SUPPORTED_LANGS)}")
    return v


def _check_sid(v: str) -> str:
    if not SESSION_ID_RE.match(v):
        raise ValueError("session_id must be 8-64 characters: letters, digits, '-' or '_'.")
    return v


class TextRequest(BaseModel):
    session_id: str
    text: str = Field(..., min_length=1)
    language: str = "en"
    want_audio: bool = True

    _l = field_validator("language")(_check_lang)
    _s = field_validator("session_id")(_check_sid)


class ImageRequest(BaseModel):
    session_id: str
    image_base64: str = Field(..., min_length=16)
    _s = field_validator("session_id")(_check_sid)


def _clean_terms(v: List[str]) -> List[str]:
    out: List[str] = []
    for item in v[:20]:
        t = re.sub(r"[^\w\s().+-]", "", str(item), flags=re.UNICODE).strip()[:60]
        if t and t.lower() not in {x.lower() for x in out}:
            out.append(t)
    return out


class AllergiesRequest(BaseModel):
    """Allergies / medicines the browser read from a prescription on the device (no image is sent)."""
    session_id: str
    allergies: List[str] = []
    medications: List[str] = []
    _s = field_validator("session_id")(_check_sid)
    _a = field_validator("allergies", "medications")(_clean_terms)


class RerenderRequest(BaseModel):
    session_id: str
    language: str
    want_audio: bool = True
    _l = field_validator("language")(_check_lang)
    _s = field_validator("session_id")(_check_sid)


class SpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=4000)
    language: str = "en"
    _l = field_validator("language")(_check_lang)


class ResetRequest(BaseModel):
    session_id: str
    _s = field_validator("session_id")(_check_sid)


class TriageResponse(BaseModel):
    session_id: str
    status: Literal["needs_info", "complete", "emergency"]
    language: str
    response_language: str
    message: str
    message_en: str
    severity: Literal["low", "medium", "high"]
    requires_doctor: bool
    audio_url: Optional[str] = None
    slots: Dict[str, Optional[str]] = {}
    slots_display: Dict[str, Optional[str]] = {}
    missing_slots: List[str] = []
    summary_en: Optional[str] = None
    summary_source: Optional[str] = None
    entities: List[Dict[str, Any]] = []
    red_flags: List[str] = []
    allergies: List[str] = []
    dialog_engine: str = "n/a"
    ner_mode: str = "n/a"
    translation_quality: Literal["ok", "low"] = "ok"
    degraded: List[str] = []


def _unavailable(exc: ModelUnavailable) -> HTTPException:
    return HTTPException(status_code=503, detail=str(exc))


# --------------------------------------------------------------------------- #
# Endpoints
# --------------------------------------------------------------------------- #
def _has(*modules: str) -> bool:
    return all(importlib.util.find_spec(m) is not None for m in modules)


def capabilities() -> Dict[str, bool]:
    """What this deployment can do, judged from installed libraries (no model is loaded).

    A lite deployment (requirements-render.txt) has none of the ML libraries: English
    triage still works through the rule-based NER, local dialog policy, template
    summary and curated self-care advice.
    """
    ml = _has("torch", "transformers")
    return {
        "triage": True,
        "translation": ml and _has("sentencepiece"),
        "voice": ml and bool(shutil.which("ffmpeg")),
        "vision": ml and _has("PIL"),
        "tts": (lambda st: st["repo_present"] and st["python_exists"])(tts.tts_status()),
        "speech": speech.available(),
        # Hand-translated phrasebook: hi/kn/ta/te output + keyword understanding without MT.
        "phrasebook": True,
    }


@app.get("/health")
def health() -> Dict[str, Any]:
    """Cheap status check - never loads a model."""
    return {
        "status": "ok",
        "capabilities": capabilities(),
        "device": get_device(),
        "ffmpeg": bool(shutil.which("ffmpeg")),
        "registry": registry.status(),
        "ner": {"fine_tuned_checkpoint_present": ner.model_available(),
                "mode": "clinicalbert+rules" if ner.model_available() else "rules-only"},
        "dialog": {"engine": config.DIALOG_ENGINE, "rasa_url": config.RASA_URL,
                   "rasa_reachable": dialog.rasa_reachable() if config.DIALOG_ENGINE == "rasa" else None,
                   "fallback_local": config.DIALOG_FALLBACK_LOCAL},
        "tts": tts.tts_status(),
        "asr_models": config.ASR_MODELS,
        "sessions": store.count(),
    }


@app.post("/api/triage/audio")
def triage_audio(audio: UploadFile = File(...), language: str = Form("en")) -> Dict[str, Any]:
    """Transcribe a recorded clip with IndicWav2Vec (see config.ASR_MODELS)."""
    if language not in config.SUPPORTED_LANGS:
        raise HTTPException(400, f"language must be one of {', '.join(config.SUPPORTED_LANGS)}")
    raw = audio.file.read(config.MAX_AUDIO_BYTES + 1)
    if not raw:
        raise HTTPException(400, "The uploaded audio file is empty.")
    if len(raw) > config.MAX_AUDIO_BYTES:
        raise HTTPException(413, f"Audio is larger than {config.MAX_AUDIO_BYTES // (1024 * 1024)} MB.")
    try:
        result = asr.transcribe(raw, language)
    except asr.AudioDecodeError as exc:
        raise HTTPException(422, str(exc)) from exc
    except ModelUnavailable as exc:
        raise _unavailable(exc) from exc
    except Exception as exc:  # noqa: BLE001
        logger.exception("ASR inference failed")
        raise HTTPException(500, f"Speech recognition failed: {type(exc).__name__}: {exc}") from exc
    return {"transcript": result["transcript"], "language": language, "model": result["model"],
            "duration_seconds": result["duration_seconds"], "warning": result["warning"]}


@app.post("/api/triage/text", response_model=TriageResponse)
def triage_text(req: TextRequest) -> Dict[str, Any]:
    text = req.text.strip()
    if not text:
        raise HTTPException(400, "Text must not be empty.")
    if len(text) > config.MAX_INPUT_CHARS:
        raise HTTPException(413, f"Text is longer than {config.MAX_INPUT_CHARS} characters.")
    session = store.get(req.session_id)
    try:
        return triage.run_text_turn(session, text, req.language, req.want_audio)
    except ModelUnavailable as exc:
        raise _unavailable(exc) from exc
    except dialog.DialogEngineError as exc:
        raise HTTPException(503, f"Dialog engine unavailable: {exc}") from exc
    except Exception as exc:  # noqa: BLE001
        logger.exception("Text triage failed")
        raise HTTPException(500, f"Triage failed: {type(exc).__name__}: {exc}") from exc


@app.post("/api/triage/allergies")
def triage_allergies(req: AllergiesRequest) -> Dict[str, Any]:
    """Store allergies found on the device so self-care suggestions avoid them."""
    session = store.get(req.session_id)
    with session.lock:
        session.allergies = req.allergies
        session.medications = req.medications
    return {"session_id": req.session_id, "allergies": req.allergies, "medications": req.medications}


@app.post("/api/triage/image")
def triage_image(req: ImageRequest) -> Dict[str, Any]:
    """Extract allergies/medications from a prescription (base64 image or PDF) with LLaVA."""
    try:
        result = vision.analyse_prescription(req.image_base64)
    except vision.ImageDecodeError as exc:
        raise HTTPException(422, str(exc)) from exc
    except ModelUnavailable as exc:
        raise _unavailable(exc) from exc
    except Exception as exc:  # noqa: BLE001
        logger.exception("LLaVA inference failed")
        raise HTTPException(500, f"Image analysis failed: {type(exc).__name__}: {exc}") from exc
    session = store.get(req.session_id)
    with session.lock:
        session.allergies = result["allergies"]
        session.medications = result["medications"]
    return {"session_id": req.session_id, **result}


@app.post("/api/triage/rerender", response_model=TriageResponse)
def triage_rerender(req: RerenderRequest) -> Dict[str, Any]:
    session = store.get(req.session_id, create=False)
    if session is None:
        raise HTTPException(404, "Unknown session.")
    try:
        return triage.rerender(session, req.language, req.want_audio)
    except triage.NoPreviousResult as exc:
        raise HTTPException(404, str(exc)) from exc
    except ModelUnavailable as exc:
        raise _unavailable(exc) from exc
    except Exception as exc:  # noqa: BLE001
        logger.exception("Rerender failed")
        raise HTTPException(500, f"Rerender failed: {type(exc).__name__}: {exc}") from exc


@app.post("/api/triage/reset")
def triage_reset(req: ResetRequest) -> Dict[str, str]:
    store.drop(req.session_id)
    return {"status": "ok"}


@app.post("/api/speak")
async def speak(req: SpeakRequest) -> Response:
    """Speak `text` with the voice for `language` (MP3). Used by the web app's Read-aloud buttons."""
    if not req.text.strip():
        raise HTTPException(400, "Text must not be empty.")
    try:
        audio = await speech.synthesize(req.text, req.language)
    except ModelUnavailable as exc:
        raise _unavailable(exc) from exc
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(502, str(exc)) from exc
    return Response(content=audio, media_type="audio/mpeg", headers={"Cache-Control": "private, max-age=3600"})


_AUDIO_NAME = re.compile(r"^[0-9a-f]{32}\.wav$")


@app.get("/api/audio/{name}")
def get_audio(name: str) -> FileResponse:
    if not _AUDIO_NAME.match(name):
        raise HTTPException(404, "Not found.")
    path = config.AUDIO_DIR / name
    if not path.exists():
        raise HTTPException(404, "Audio expired or not found.")
    return FileResponse(path, media_type="audio/wav", headers={"Cache-Control": "no-store"})


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
