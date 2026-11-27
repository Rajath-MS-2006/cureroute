# CureRoute NLP backend

Local Hugging Face / PyTorch pipeline served by FastAPI. Setup steps: `../SETUP_CHECKLIST.md`.

```
voice ─► [IndicWav2Vec ASR] ─► text
text  ─► [MarianMT → en] ─► red-flag check ─► [ClinicalBERT NER] ─► [Rasa slot check]
          ├─ slots missing ─► follow-up question (static, vetted translation)
          └─ slots full ───► [ClinicalT5 summary] ─► [BioGPT + safety filter] ─► [MarianMT ← en]
                              ─► [FastSpeech2 TTS] ─► text + audio URL
prescription image/PDF (base64) ─► [LLaVA] ─► allergies (stored in the session, block remedies)
```

| Endpoint | Purpose |
|---|---|
| `POST /api/triage/audio` | multipart `audio` + `language` → `{transcript}` |
| `POST /api/triage/text` | `{session_id, text, language, want_audio}` → `needs_info` \| `complete` \| `emergency` |
| `POST /api/triage/image` | `{session_id, image_base64}` → `{allergies, medications}` |
| `POST /api/triage/rerender` | re-translate + re-voice the last result |
| `GET /health` | status, never loads a model |

## Design decisions you should know about
- **Lazy, fault-isolated loading.** A model that is missing/fails only affects its own stage; failures are cached for 60 s and surfaced as HTTP 503 or in the response's `degraded` list.
- **Safety is not delegated to a base LM.** BioGPT is not instruction-tuned. Emergencies bypass generation; generated sentences are dropped if they contain doses, prescription drugs, study-abstract language or any allergen; a curated, allergy-filtered baseline is always included; the disclaimer is static text.
- **Static translations for critical text.** Dravidian MarianMT quality is poor (OPUS en→kan BLEU ≈ 4.7), so emergency text, follow-up questions, headings and the disclaimer come from `pipeline/phrases.py` (have a native speaker review them). Only the summary/remedy sentences go through MarianMT, the English original is returned alongside, and `translation_quality: "low"` is flagged for kn/ta/te.
- **Rasa** owns the slot-filling state machine (`rasa_bot/domain.yml` form `triage_form`). FastAPI fills slots with ClinicalBERT, pushes them as tracker events and sends `/request_triage`. Rasa's untrained NLU is bypassed in production.
- **ASR coverage:** see the checklist — IndicWav2Vec is used where an HF checkpoint exists (Hindi); kn/ta/te default to MMS adapters.
- **FastSpeech2** runs in its own conda env via subprocess (per-request model load ⇒ a few seconds of latency).

## Known limitations
Romanised Indic text ("mujhe bukhar hai") is treated as English. Synthetic NER training data. Sessions are in-memory (single process). Not a medical device.

## Hosting on Render (lite, CPU-only)

`render.yaml` (repo root) deploys this API as a Render web service **without the ML models**
(`requirements-render.txt`): English triage works through the rule-based NER, the local dialog
policy, the template summary and curated self-care advice; emergency red flags are screened in all
five languages. Translation, voice (ASR/TTS) and prescription reading (LLaVA) need the full
`requirements.txt` plus a GPU host, and report themselves unavailable via `GET /health` ->
`capabilities`, which the web app uses to disable those controls.

1. Render dashboard -> **New** -> **Blueprint** -> select this repository -> **Apply**.
2. Copy the service URL (e.g. `https://cureroute-api.onrender.com`).
3. In Vercel set `NEXT_PUBLIC_NLP_API_URL` to that URL and redeploy.

Free instances sleep after ~15 minutes idle; the first request then takes up to a minute.
