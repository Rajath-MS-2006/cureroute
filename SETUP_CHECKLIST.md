# CureRoute — Manual Setup Checklist (local Hugging Face NLP pipeline)

Do these **in order**. Tick each box before moving on. Commands assume Linux/macOS (on Windows use WSL2).
Three terminals will end up running: **Rasa** (:5005), **FastAPI** (:8000), **Next.js** (:3000).

Hardware reality check: CPU-only works for everything **except LLaVA** (7B) and is slow for MMS-1B ASR.
Recommended: NVIDIA GPU with ≥ 16 GB VRAM (or ≥ 8 GB with `LLAVA_4BIT=1`) and ≥ 40 GB free disk.

---

## 0. Security — do this first
- [ ] The zip you uploaded contained a live-looking OpenRouter key (`sk-or-…`) in `.env.local`. It has been removed from this refactor, but **revoke/rotate it** at https://openrouter.ai/keys.

## 1. System dependencies
- [ ] Python **3.10–3.12** (backend) **and** Python **3.10** specifically (Rasa) — e.g. via `conda`/`pyenv`
- [ ] Node.js **≥ 20** and npm
- [ ] **ffmpeg** (decodes browser `webm/mp4` recordings) — required for `/api/triage/audio`
- [ ] git and **git-lfs** (FastSpeech2 weights are stored in LFS)
- [ ] libsndfile + build tools
- [ ] Miniconda/Anaconda (the FastSpeech2 repo ships a `conda` environment)

```bash
# Ubuntu / Debian
sudo apt update && sudo apt install -y ffmpeg git git-lfs build-essential libsndfile1
git lfs install
ffmpeg -version | head -1        # must print a version
# macOS:  brew install ffmpeg git git-lfs libsndfile && git lfs install
```

## 2. Backend Python environment (FastAPI + ML stack)
- [ ] Create the venv and install PyTorch **first** (pick the build for your hardware: https://pytorch.org/get-started/locally/)

```bash
cd nlp-backend
python3 -m venv .venv && source .venv/bin/activate
pip install -U pip

# CPU only:
pip install torch --index-url https://download.pytorch.org/whl/cpu
# …or NVIDIA CUDA 12.1:
# pip install torch --index-url https://download.pytorch.org/whl/cu121

pip install -r requirements.txt
```

`requirements.txt` installs: `fastapi uvicorn python-multipart pydantic pyyaml requests httpx`, `transformers>=4.46,<5`
(**stay below 5** — v5 dropped Flax, needed once to convert ClinicalT5), `huggingface_hub accelerate sentencepiece sacremoses protobuf numpy soundfile pillow pypdfium2`,
and `sacrebleu rouge-score seqeval` (evaluation / NER training).

- [ ] *(Only for 4-bit LLaVA on an NVIDIA GPU)* `pip install bitsandbytes` and later set `LLAVA_4BIT=1`
- [ ] *(Only to convert ClinicalT5 once)* `pip install "jax[cpu]" flax` — can be removed afterwards

## 3. Download / cache the Hugging Face models
All are public (no token needed). They are cached in `~/.cache/huggingface` (change with `HF_HOME`).

- [ ] Run the downloader (LLaVA alone is ~14 GB — do it separately so a failure doesn't block the rest):

```bash
cd nlp-backend && source .venv/bin/activate
python download_models.py --skip llava       # ASR, MarianMT, ClinicalBERT base, ClinicalT5(+conversion), t5-base, BioGPT
python download_models.py --only llava       # LLaVA
# subset by language:  python download_models.py --langs hi,kn --skip llava
```

| Stage | Model (Hugging Face ID) | Notes |
|---|---|---|
| ASR hi | `ai4bharat/indicwav2vec-hindi` | The one IndicWav2Vec checkpoint with working HF weights |
| ASR kn/ta/te | `facebook/mms-1b-all` (adapters `kan`/`tam`/`tel`) | **AI4Bharat has no Kannada IndicWav2Vec; its `indicwav2vec_v1_tamil` repo has no weights.** MMS is the same wav2vec2 family. Override with `ASR_MODEL_KN=/path/to/converted_indicwav2vec` if you convert one from AI4Bharat's fairseq release |
| ASR en | `facebook/wav2vec2-base-960h` | |
| MT → English | `Helsinki-NLP/opus-mt-hi-en`, `Helsinki-NLP/opus-mt-dra-en` | dra = Kannada/Tamil/Telugu/Malayalam group |
| MT ← English | `Helsinki-NLP/opus-mt-en-hi`, `Helsinki-NLP/opus-mt-en-dra` | Needs `>>kan<<`/`>>tam<<`/`>>tel<<` (handled in code) |
| NER base | `emilyalsentzer/Bio_ClinicalBERT` | Encoder only — **must be fine-tuned (step 4)** |
| Summariser | `luqh/ClinicalT5-base` (Flax → converted to `models/clinicalt5-base-pt`), fallback `google-t5/t5-base` | |
| Generator | `microsoft/biogpt` | |
| Vision | `llava-hf/llava-1.5-7b-hf` | |
| TTS | FastSpeech2 — **not** a Hub model, see step 5 | |

- [ ] Check the converted ClinicalT5 exists: `ls models/clinicalt5-base-pt/config.json` (if missing the API uses `t5-base` and says so in `degraded`)
- [ ] *(Optional, after everything is cached)* run offline: `export HF_HUB_OFFLINE=1`

## 4. Fine-tune ClinicalBERT for `[Symptom] [Duration] [Severity]`
- [ ] Train (≈ minutes on GPU, tens of minutes on CPU):

```bash
python train_ner.py                      # writes models/clinicalbert-triage-ner
ls models/clinicalbert-triage-ner/config.json
```
> The default corpus is **synthetic/template-based**: good for bootstrapping, not clinical-grade.
> For real use, annotate patient utterances and run `python train_ner.py --data your.jsonl`.
> Until this step is done the API runs a regex/lexicon extractor and `/health` reports `"mode": "rules-only"`.

## 5. FastSpeech2 (TTS) — separate environment
AI4Bharat's Indic-TTS is FastPitch; the genuine **FastSpeech2** Indian-language models are IIT Madras's `Fastspeech2_HS`.
It pins old dependencies, so it runs as an isolated subprocess.

- [ ] Clone with LFS and create its conda env (follow that repo's README if its `environment.yml` changed):

```bash
mkdir -p nlp-backend/third_party && cd nlp-backend/third_party
git clone https://github.com/smtiitm/Fastspeech2_HS.git
cd Fastspeech2_HS && git lfs fetch --all && git lfs pull
conda env create -f environment.yml          # creates env "tts-hs-hifigan"
conda activate tts-hs-hifigan
pip install torchaudio && pip install numpy==1.23.0     # as in the repo README
python inference.py --sample_text "ನಮಸ್ಕಾರ, ಹೇಗಿದ್ದೀರಿ?" --language kannada --gender female --output_file test.wav
ls -lh test.wav                               # must exist and be > 10 KB
python -c "import sys; print(sys.executable)" # <- copy this path
conda deactivate
```
- [ ] Put that interpreter path into `FS2_PYTHON` (step 7). Hindi/Kannada/Tamil/Telugu are supported by the repo; `english` is listed but unverified — if it fails, English answers simply come back without audio.

## 6. Rasa (dialog manager) — separate Python 3.10 environment
Rasa 3.6 needs Python ≤ 3.10 and conflicts with the ML stack, so give it its own venv.

- [ ] Install, train, run:

```bash
cd nlp-backend/rasa_bot
python3.10 -m venv .venv-rasa && source .venv-rasa/bin/activate
pip install -U pip && pip install -r ../requirements-rasa.txt     # rasa==3.6.21
rasa train                                                        # writes rasa_bot/models/*.tar.gz
# Terminal A — keep running:
rasa run --enable-api --cors "*" --credentials credentials.yml --endpoints endpoints.yml -p 5005
```
- [ ] Verify: `curl http://localhost:5005/version`
- [ ] *(Optional)* chat in the terminal: `rasa shell`
- If Rasa is not running the API falls back to a local policy that reads the same `domain.yml` and reports `"dialog_engine": "local-fallback"`. Set `DIALOG_FALLBACK_LOCAL=0` to make that an error instead.

## 7. Configure environment variables
- [ ] ```bash
  cd nlp-backend && cp .env.example .env
  ```
- [ ] Edit `.env`: set `FS2_PYTHON` (step 5); uncomment `LLAVA_4BIT=1` if needed.
- [ ] Frontend: `.env.local` already contains `NEXT_PUBLIC_NLP_API_URL=http://localhost:8000` (change if the API runs elsewhere).

## 8. Start the FastAPI server  (Terminal B)
```bash
cd nlp-backend && source .venv/bin/activate
set -a; source .env; set +a
uvicorn main:app --host 0.0.0.0 --port 8000
```
- [ ] `curl http://localhost:8000/health` → check: `"ffmpeg": true`, `"ner": {"mode": "clinicalbert+rules"}`, `"rasa_reachable": true`, `"tts": {"repo_present": true, "python_exists": true}`
- [ ] Models load **on first use** (the first request per model is slow). To warm them at startup: `PRELOAD=ner,mt,summarizer,biogpt uvicorn main:app …`
- [ ] Offline sanity test (no models needed): `python smoke_test.py` → `46 passed, 0 failed`

## 9. Start the Next.js frontend  (Terminal C)
`node_modules` and `.next` are **not** in the zip.
```bash
# from the project root (cureroute/)
npm install
npm run dev          # http://localhost:3000
```
- [ ] Browser microphone access only works on `http://localhost` or **HTTPS** origins.
- [ ] Green dot on the mic button = backend reachable; red = offline (there is no external-API fallback any more).

## 10. End-to-end verification
- [ ] Type: `I have a headache and fever` → follow-up "How long…?" (from Rasa) → `3 days` → "scale of 1 to 10" → `7` → result + audio
- [ ] Switch UI language to Hindi/Kannada → the finished answer is re-translated and re-voiced
- [ ] Record a voice note in Hindi → transcript appears and is submitted automatically
- [ ] Upload a prescription image → "Allergies detected (please verify)" chips appear
- [ ] Type `I have chest pain` → emergency card (112/108), no home remedies

## 11. Evaluation (Precision/Recall/F1, BLEU, ROUGE)
```bash
cd nlp-backend && source .venv/bin/activate
python evaluate.py ner --data data/ner_eval_sample.jsonl
python evaluate.py translation --direction hi-en --data data/mt_eval_sample_hi_en.jsonl
python evaluate.py summarization --data data/summ_eval_sample.jsonl
python evaluate.py all --json results.json
```
The bundled files are 2–6 line demos. Replace them with a real held-out, hand-annotated test set before quoting numbers.

---
### Troubleshooting
| Symptom | Fix |
|---|---|
| `503 … ffmpeg was not found` | Install ffmpeg (step 1) |
| `503 … Fine-tuned ClinicalBERT … not found` | Only if `NER_REQUIRE_MODEL=1`; run step 4 |
| `503 … MarianMT … could not be loaded` on Hindi/Kannada text | Run step 3 / check internet for the first download |
| ClinicalT5 conversion fails | `pip install "jax[cpu]" flax`, keep `transformers<5`, rerun `python download_models.py --only summarizer` |
| CUDA out of memory with LLaVA | `LLAVA_4BIT=1` + `pip install bitsandbytes`, or run on a larger GPU |
| `degraded: ["tts-unavailable: …"]` in responses | Fix steps 5/7; the UI falls back to browser speech meanwhile |
| Rasa: `Could not find a model` | Run `rasa train` inside `rasa_bot/` before `rasa run` |
