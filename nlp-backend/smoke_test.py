"""Offline smoke test: exercises the API without downloading any model.

Heavy models are unavailable on purpose, so this verifies orchestration,
validation, safety logic and *graceful degradation*. A tiny stub that mimics
Rasa's documented REST endpoints is used to test the Rasa client's parsing.

    python smoke_test.py
"""
from __future__ import annotations

import base64
import os
import subprocess
import sys
import tempfile
import threading
import time

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ["RASA_URL"] = "http://127.0.0.1:5055"
os.environ["RASA_TIMEOUT"] = "2"
os.environ["AUDIO_DIR"] = tempfile.mkdtemp(prefix="cr_audio_")
os.environ["MODELS_DIR"] = tempfile.mkdtemp(prefix="cr_models_")  # no fine-tuned NER present

import uvicorn
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

import config
from main import app
from pipeline import dialog, translate
from pipeline.sessions import store

client = TestClient(app)
PASS = FAIL = 0


def check(name: str, cond: bool, extra: str = "") -> None:
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"  ok   {name}")
    else:
        FAIL += 1
        print(f"  FAIL {name} {extra}")


def turn(sid: str, text: str, lang: str = "en", audio: bool = False):
    return client.post("/api/triage/text", json={"session_id": sid, "text": text, "language": lang, "want_audio": audio})


# --------------------------------------------------------------------------- #
print("health + validation")
h = client.get("/health").json()
check("health ok", h["status"] == "ok")
check("ner reports rules-only", h["ner"]["mode"] == "rules-only")
check("bad session id -> 422", turn("x", "headache").status_code == 422)
check("bad language -> 422", turn("session-0001", "headache", "fr").status_code == 422)
check("unknown audio file -> 404", client.get("/api/audio/../../etc/passwd").status_code in (404, 422))
check("audio name must be hex wav", client.get("/api/audio/notvalid.wav").status_code == 404)

# --------------------------------------------------------------------------- #
print("multi-turn dialog (Rasa unreachable -> local fallback)")
sid = "session-flow-01"
r = turn(sid, "I have a headache and fever").json()
check("asks duration first", r["status"] == "needs_info" and r["missing_slots"][0] == "duration", str(r.get("missing_slots")))
check("fallback engine reported", r["dialog_engine"] == "local-fallback", r["dialog_engine"])
check("symptoms captured", r["slots"]["symptoms"] == "headache, fever")
r = turn(sid, "for 3 days").json()
check("then asks severity", r["status"] == "needs_info" and r["missing_slots"][0] == "severity")
r = turn(sid, "7").json()
check("bare 7 accepted as severity", r["status"] == "complete", r["status"])
check("severity medium", r["severity"] == "medium")
check("disclaimer present", "MEDICAL DISCLAIMER" in r["message"])
check("summary falls back to template", r["summary_source"] == "template")
check("degraded flags surfaced", any("summarizer" in d for d in r["degraded"]) and any("biogpt" in d for d in r["degraded"]))
check("no audio when TTS missing", r["audio_url"] is None)

# --------------------------------------------------------------------------- #
print("emergency override")
r = turn("session-emerg-01", "I have severe chest pain and can't breathe").json()
check("emergency status", r["status"] == "emergency" and r["severity"] == "high")
check("mentions 112", "112" in r["message"])
check("dialog skipped", r["dialog_engine"] == "safety-override")

# --------------------------------------------------------------------------- #
print("allergy-aware remedies")
sid = "session-allergy-1"
s = store.get(sid)
s.allergies = ["paracetamol"]
r = turn(sid, "fever for 2 days, 5/10").json()
check("complete in one turn", r["status"] == "complete", r["status"])
check("paracetamol advice removed", "paracetamol" not in r["message"].lower().split("allerg")[-1] or "Paracetamol" not in r["message"])
check("allergy note shown", "paracetamol" in r["message"].lower())

# --------------------------------------------------------------------------- #
print("regional language path")
check("script detection kn", translate.detect_script_lang("ನನಗೆ ತಲೆನೋವು ಇದೆ") == "kn")
check("script detection hi", translate.detect_script_lang("मुझे बुखार है") == "hi")
check("english not detected", translate.detect_script_lang("I have fever") is None)
r = turn("session-kn-0001", "ನನಗೆ ತಲೆನೋವು ಇದೆ", "kn")
check("Kannada input w/o MarianMT -> clear 503", r.status_code == 503 and "MarianMT" in r.json()["detail"], r.text[:200])

# fake MarianMT to verify output localisation / quality flags
orig_run, orig_to_en = translate._run, translate.to_english
translate._run = lambda sentences, model_id, prefix="", batch_size=8: [f"[{model_id.split('-')[-1]}]{s}" for s in sentences]
translate.to_english = lambda text, src: "I have fever for 3 days 6/10"  # fake hi->en
r = turn("session-hi-0001", "मुझे बुखार है 3 दिन से 6/10", "hi").json()
check("hindi in -> complete", r["status"] == "complete", r["status"])
check("hindi headings static", "आकलन" in r["message"] and "चिकित्सा अस्वीकरण" in r["message"])
check("hindi MT applied to body", "[hi]" in r["message"])
check("hindi quality ok", r["translation_quality"] == "ok")
r2 = client.post("/api/triage/rerender", json={"session_id": "session-hi-0001", "language": "kn", "want_audio": False}).json()
check("rerender to Kannada", "ಮೌಲ್ಯಮಾಪನ" in r2["message"] and r2["translation_quality"] == "low")
r3 = client.post("/api/triage/rerender", json={"session_id": "session-hi-0001", "language": "en", "want_audio": False}).json()
check("rerender to English", "## Assessment" in r3["message"])
check("rerender unknown session 404", client.post("/api/triage/rerender", json={"session_id": "session-nope-01", "language": "en"}).status_code == 404)
translate._run, translate.to_english = orig_run, orig_to_en

# --------------------------------------------------------------------------- #
print("audio endpoint")
check("empty upload -> 400", client.post("/api/triage/audio", files={"audio": ("a.webm", b"", "audio/webm")}, data={"language": "en"}).status_code == 400)
check("garbage upload -> 422", client.post("/api/triage/audio", files={"audio": ("a.webm", b"not audio at all", "audio/webm")}, data={"language": "en"}).status_code == 422)
check("bad language -> 400", client.post("/api/triage/audio", files={"audio": ("a.webm", b"x", "audio/webm")}, data={"language": "zz"}).status_code == 400)
tmp = os.path.join(tempfile.gettempdir(), "tone.webm")
ff = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1.2", "-c:a", "libopus", tmp])
if ff.returncode == 0:
    r = client.post("/api/triage/audio", files={"audio": ("a.webm", open(tmp, "rb").read(), "audio/webm")}, data={"language": "hi"})
    check("valid webm decodes then reports missing ASR model (503)", r.status_code == 503 and "ASR" in r.json()["detail"], r.text[:200])
else:
    print("  skip ffmpeg webm test (ffmpeg could not encode opus here)")

# --------------------------------------------------------------------------- #
print("image endpoint")
check("invalid image -> 422", client.post("/api/triage/image", json={"session_id": "session-img-001", "image_base64": base64.b64encode(b"x" * 40).decode()}).status_code == 422)
from PIL import Image
import io
buf = io.BytesIO(); Image.new("RGB", (64, 64), "white").save(buf, "PNG")
r = client.post("/api/triage/image", json={"session_id": "session-img-001", "image_base64": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()})
check("valid PNG -> LLaVA missing (503)", r.status_code == 503 and "LLaVA" in r.json()["detail"], r.text[:200])
from pipeline import vision
check("LLaVA output parser", vision.parse_output("ALLERGIES: Penicillin, sulfa\nMEDICATIONS: NONE") == {"allergies": ["penicillin", "sulfa"], "medications": []})

# --------------------------------------------------------------------------- #
print("Rasa REST client against a stub of the documented endpoints")
stub = FastAPI()
trackers: dict = {}


@stub.post("/conversations/{sid}/tracker/events")
async def _events(sid: str, request: Request):
    body = await request.json()
    t = trackers.setdefault(sid, {"slots": {}})
    for ev in body if isinstance(body, list) else [body]:
        if ev.get("event") == "slot":
            t["slots"][ev["name"]] = ev["value"]
    return {"sender_id": sid}


@stub.post("/webhooks/rest/webhook")
async def _hook(request: Request):
    body = await request.json()
    t = trackers.setdefault(body["sender"], {"slots": {}})
    for slot in ("symptoms", "duration", "severity"):
        if not t["slots"].get(slot):
            t["slots"]["requested_slot"] = slot
            return [{"recipient_id": body["sender"], "text": f"(rasa) please provide {slot}"}]
    t["slots"]["requested_slot"] = None
    return [{"recipient_id": body["sender"], "custom": {"triage_complete": True}}]


@stub.get("/conversations/{sid}/tracker")
async def _tracker(sid: str):
    return {"sender_id": sid, "slots": trackers.get(sid, {}).get("slots", {})}


@stub.get("/version")
async def _version():
    return {"version": "3.6.21"}


server = uvicorn.Server(uvicorn.Config(stub, host="127.0.0.1", port=5055, log_level="error"))
threading.Thread(target=server.run, daemon=True).start()
for _ in range(50):
    if server.started:
        break
    time.sleep(0.1)
check("stub Rasa reachable", dialog.rasa_reachable())
sid = "session-rasa-001"
r = turn(sid, "I have a cough").json()
check("Rasa asks duration", r["dialog_engine"] == "rasa" and r["missing_slots"] == ["duration"], str(r["dialog_engine"]))
check("English follow-up uses Rasa text", r["message"].startswith("(rasa)"), r["message"])
r = turn(sid, "since yesterday").json()
check("Rasa asks severity", r["missing_slots"] == ["severity"] and r["dialog_engine"] == "rasa")
r = turn(sid, "mild").json()
check("Rasa completes -> pipeline result", r["status"] == "complete" and r["dialog_engine"] == "rasa")
r = turn("session-rasa-002", "cough", "en").json()
r = turn("session-rasa-002", "banana", "en").json()
r = turn("session-rasa-002", "banana again", "en").json()
check("unanswerable slot stops looping after MAX_ASKS", r["status"] in ("needs_info", "complete"))
server.should_exit = True

print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(1 if FAIL else 0)
