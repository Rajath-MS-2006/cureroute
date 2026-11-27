"""Pre-download / cache every Hugging Face model used by the backend.

    python download_models.py                 # everything (LLaVA alone is ~14 GB)
    python download_models.py --skip llava    # skip the biggest model
    python download_models.py --only mt,ner-base
    python download_models.py --langs hi,kn   # only the ASR / MT models for these languages

Groups: asr, mt, ner-base, summarizer, biogpt, llava

Models land in the normal Hugging Face cache (HF_HOME, default ~/.cache/huggingface).
Afterwards you can run fully offline with  HF_HUB_OFFLINE=1.
FastSpeech2 is NOT on the Hub in a loadable form: clone it with git (see SETUP_CHECKLIST.md).
"""
from __future__ import annotations

import argparse
import sys
from typing import Callable, Dict, List

import config


def _snap(repo: str, **kw) -> str:
    from huggingface_hub import snapshot_download

    print(f"  -> {repo}")
    return snapshot_download(repo_id=repo, **kw)


def asr(langs: List[str]) -> None:
    done = set()
    for lang in langs:
        model = config.ASR_MODELS[lang]
        if model in done or model.startswith("/"):
            continue
        done.add(model)
        if "mms" in model.lower():
            adapters = [f"adapter.{config.MMS_ADAPTERS[l]}.safetensors" for l in langs if l in config.MMS_ADAPTERS]
            _snap(model, allow_patterns=["*.json", "model*.safetensors", "*.txt", *adapters])
        else:
            _snap(model)


def mt(langs: List[str]) -> None:
    ids = set()
    for lang in langs:
        if lang in config.MT_TO_EN:
            ids.add(config.MT_TO_EN[lang][0])
            ids.add(config.MT_FROM_EN[lang][0])
    for i in sorted(ids):
        _snap(i)


def ner_base(_: List[str]) -> None:
    _snap(config.NER_BASE_MODEL)
    print("  (this is only the base encoder; run `python train_ner.py` to create the fine-tuned NER model)")


def summarizer(_: List[str]) -> None:
    _snap(config.SUMMARIZER_FALLBACK)
    try:
        _snap(config.SUMMARIZER_MODEL)
        print("  converting ClinicalT5 Flax weights -> PyTorch (one-off; needs `pip install jax flax`) ...")
        from transformers import AutoTokenizer, T5ForConditionalGeneration

        model = T5ForConditionalGeneration.from_pretrained(config.SUMMARIZER_MODEL, from_flax=True)
        model.save_pretrained(config.SUMMARIZER_LOCAL_DIR)
        AutoTokenizer.from_pretrained(config.SUMMARIZER_MODEL).save_pretrained(config.SUMMARIZER_LOCAL_DIR)
        print(f"  saved PyTorch ClinicalT5 to {config.SUMMARIZER_LOCAL_DIR}")
    except Exception as exc:  # noqa: BLE001
        print(f"  !! ClinicalT5 conversion skipped: {type(exc).__name__}: {exc}\n"
              "     -> install jax+flax (transformers<5) and rerun `--only summarizer`; "
              "until then the API falls back to t5-base.")


def biogpt(_: List[str]) -> None:
    _snap(config.GENERATOR_MODEL)


def llava(_: List[str]) -> None:
    _snap(config.LLAVA_MODEL)


GROUPS: Dict[str, Callable[[List[str]], None]] = {
    "asr": asr, "mt": mt, "ner-base": ner_base, "summarizer": summarizer, "biogpt": biogpt, "llava": llava,
}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--skip", default="")
    ap.add_argument("--langs", default=",".join(l for l in config.SUPPORTED_LANGS))
    args = ap.parse_args()
    langs = [l for l in args.langs.split(",") if l in config.SUPPORTED_LANGS]
    only = [g for g in args.only.split(",") if g]
    skip = {g for g in args.skip.split(",") if g}
    failures = []
    for name, fn in GROUPS.items():
        if (only and name not in only) or name in skip:
            continue
        print(f"[{name}]")
        try:
            fn(langs)
        except Exception as exc:  # noqa: BLE001
            failures.append(name)
            print(f"  !! {name} failed: {type(exc).__name__}: {exc}")
    if failures:
        print("\nFailed groups:", ", ".join(failures))
        sys.exit(1)
    print("\nDone.")


if __name__ == "__main__":
    main()
