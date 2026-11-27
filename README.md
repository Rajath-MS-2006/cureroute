# CureRoute

An AI Based Local Triage for Medical Symptoms.

Live site: https://cureroute.vercel.app

AI triage + nearby pharmacy map. The NLP pipeline now runs **locally** (Hugging Face + PyTorch behind a FastAPI service);
the OpenRouter/Llama and browser Web Speech integrations were removed. The React-Leaflet / Overpass map code is unchanged.

* `nlp-backend/` — FastAPI + Rasa bot + evaluation/training scripts (see `nlp-backend/README.md`)
* `src/`, `app/` — Next.js frontend
* **`SETUP_CHECKLIST.md` — everything you must do manually before running**

Quick start after finishing the checklist: Rasa (`:5005`), `uvicorn main:app --port 8000` in `nlp-backend/`, `npm run dev`.
