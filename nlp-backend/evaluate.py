"""Evaluation for the CureRoute NLP pipeline.

NER            : entity-level Precision / Recall / F1 (seqeval) + per-type report
Translation    : corpus BLEU (sacreBLEU), chrF++, ROUGE-L
Summarisation  : ROUGE-1 / ROUGE-2 / ROUGE-L, BLEU

Examples
--------
python evaluate.py ner --data data/ner_eval_sample.jsonl
python evaluate.py translation --direction hi-en --data data/mt_eval_sample_hi_en.jsonl
python evaluate.py summarization --data data/summ_eval_sample.jsonl
# score pre-computed outputs without loading any model:
python evaluate.py translation --direction hi-en --data ref.jsonl --predictions preds.jsonl
python evaluate.py ner --data gold.jsonl --predictions pred_labels.jsonl
python evaluate.py all --json results.json

File formats (JSON lines)
  ner            : {"tokens": [...], "labels": [...]}            predictions: {"labels": [...]}
  translation    : {"source": "...", "reference": "..."}         predictions: {"prediction": "..."}
  summarization  : {"symptoms": [...], "duration": "...", "severity": "...", "turns": ["..."],
                    "allergies": [], "reference": "..."}         predictions: {"prediction": "..."}

The bundled data/*_sample.jsonl files are tiny demos so the commands run end to end.
Their scores are NOT meaningful; evaluate on a real held-out, hand-annotated test set.
For NER, never reuse the synthetic dev split from train_ner.py as your only test set: it
shares templates with the training data and gives inflated scores.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

import config


def read_jsonl(path: Path) -> List[Dict[str, Any]]:
    with open(path, "r", encoding="utf-8") as fh:
        return [json.loads(line) for line in fh if line.strip()]


# --------------------------------------------------------------------------- #
# Metrics
# --------------------------------------------------------------------------- #
def ner_metrics(gold: List[List[str]], pred: List[List[str]]) -> Dict[str, Any]:
    from seqeval.metrics import classification_report, f1_score, precision_score, recall_score

    return {
        "precision": round(precision_score(gold, pred), 4),
        "recall": round(recall_score(gold, pred), 4),
        "f1": round(f1_score(gold, pred), 4),
        "per_type": classification_report(gold, pred, digits=3, output_dict=True, zero_division=0),
        "n_sentences": len(gold),
    }


class _WhitespaceTokenizer:
    """rouge-score's default tokenizer deletes every non [a-z0-9] character, which
    would erase Hindi/Kannada/Tamil/Telugu text entirely. Use whitespace tokens."""

    def tokenize(self, text: str) -> List[str]:
        return [t for t in text.lower().split() if t]


def rouge_scores(preds: List[str], refs: List[str], english: bool) -> Dict[str, float]:
    from rouge_score import rouge_scorer

    scorer = (rouge_scorer.RougeScorer(["rouge1", "rouge2", "rougeL"], use_stemmer=True) if english
              else rouge_scorer.RougeScorer(["rouge1", "rouge2", "rougeL"], tokenizer=_WhitespaceTokenizer()))
    totals = {"rouge1": 0.0, "rouge2": 0.0, "rougeL": 0.0}
    for p, r in zip(preds, refs):
        s = scorer.score(r, p)
        for k in totals:
            totals[k] += s[k].fmeasure
    n = max(len(preds), 1)
    return {k: round(v / n, 4) for k, v in totals.items()}


def bleu_chrf(preds: List[str], refs: List[str]) -> Dict[str, float]:
    import sacrebleu

    bleu = sacrebleu.corpus_bleu(preds, [refs])
    chrf = sacrebleu.corpus_chrf(preds, [refs], word_order=2)  # chrF++
    return {"bleu": round(bleu.score, 2), "chrf++": round(chrf.score, 2)}


# --------------------------------------------------------------------------- #
# Tasks
# --------------------------------------------------------------------------- #
def run_ner(data: Path, predictions: Optional[Path]) -> Dict[str, Any]:
    gold_rows = read_jsonl(data)
    gold = [r["labels"] for r in gold_rows]
    if predictions:
        pred = [r["labels"] for r in read_jsonl(predictions)]
        source = f"predictions file {predictions}"
    else:
        pred = _predict_ner(gold_rows)
        source = f"fine-tuned ClinicalBERT at {config.NER_MODEL_DIR}"
    if len(pred) != len(gold) or any(len(a) != len(b) for a, b in zip(gold, pred)):
        raise SystemExit("Prediction/gold length mismatch (labels must align with tokens).")
    return {"task": "ner", "source": source, **ner_metrics(gold, pred)}


def _predict_ner(rows: List[Dict[str, Any]]) -> List[List[str]]:
    import torch
    from transformers import AutoModelForTokenClassification, AutoTokenizer

    if not (config.NER_MODEL_DIR / "config.json").exists():
        raise SystemExit(f"No fine-tuned NER checkpoint at {config.NER_MODEL_DIR}. Run train_ner.py first.")
    tok = AutoTokenizer.from_pretrained(str(config.NER_MODEL_DIR))
    model = AutoModelForTokenClassification.from_pretrained(str(config.NER_MODEL_DIR)).eval()
    id2label = model.config.id2label
    out: List[List[str]] = []
    for r in rows:
        enc = tok(r["tokens"], is_split_into_words=True, truncation=True, max_length=256, return_tensors="pt")
        with torch.inference_mode():
            ids = model(**enc).logits.argmax(-1)[0].tolist()
        labels, seen = ["O"] * len(r["tokens"]), set()
        for pos, wid in enumerate(enc.word_ids()):
            if wid is not None and wid not in seen:
                labels[wid] = id2label[ids[pos]]
                seen.add(wid)
        out.append(labels)
    return out


def run_translation(direction: str, data: Path, predictions: Optional[Path]) -> Dict[str, Any]:
    src, tgt = direction.split("-")
    rows = read_jsonl(data)
    refs = [r["reference"] for r in rows]
    if predictions:
        preds = [r["prediction"] for r in read_jsonl(predictions)]
        source = f"predictions file {predictions}"
    else:
        from pipeline import translate

        sources = [r["source"] for r in rows]
        preds = [translate.to_english(s, src) if tgt == "en" else translate.from_english(s, tgt) for s in sources]
        source = "MarianMT " + (config.MT_TO_EN[src][0] if tgt == "en" else config.MT_FROM_EN[tgt][0])
    if len(preds) != len(refs):
        raise SystemExit("Prediction/reference count mismatch.")
    return {"task": f"translation {direction}", "source": source, "n": len(refs),
            **bleu_chrf(preds, refs), "rougeL": rouge_scores(preds, refs, tgt == "en")["rougeL"]}


def run_summarization(data: Path, predictions: Optional[Path]) -> Dict[str, Any]:
    rows = read_jsonl(data)
    refs = [r["reference"] for r in rows]
    if predictions:
        preds = [r["prediction"] for r in read_jsonl(predictions)]
        source = f"predictions file {predictions}"
    else:
        from pipeline import summarize

        preds, srcs = [], set()
        for r in rows:
            text, name = summarize.summarize(r.get("symptoms", []), r.get("duration"), r.get("severity"),
                                             r.get("turns", []), r.get("allergies", []))
            preds.append(text)
            srcs.add(name)
        source = "summariser: " + ",".join(sorted(srcs))
        if srcs == {"template"}:
            print("WARNING: only the deterministic template fallback ran (no T5 model loaded); "
                  "these scores do not describe ClinicalT5.", file=sys.stderr)
    return {"task": "summarization", "source": source, "n": len(refs),
            **rouge_scores(preds, refs, True), **bleu_chrf(preds, refs)}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    n = sub.add_parser("ner"); n.add_argument("--data", type=Path, default=config.DATA_DIR / "ner_eval_sample.jsonl"); n.add_argument("--predictions", type=Path)
    t = sub.add_parser("translation"); t.add_argument("--direction", required=True, help="e.g. hi-en, kn-en, en-hi, en-kn")
    t.add_argument("--data", type=Path, required=True); t.add_argument("--predictions", type=Path)
    s = sub.add_parser("summarization"); s.add_argument("--data", type=Path, default=config.DATA_DIR / "summ_eval_sample.jsonl"); s.add_argument("--predictions", type=Path)
    a = sub.add_parser("all"); a.add_argument("--json", type=Path)
    args = ap.parse_args()

    results: List[Dict[str, Any]] = []
    if args.cmd == "ner":
        results.append(run_ner(args.data, args.predictions))
    elif args.cmd == "translation":
        results.append(run_translation(args.direction, args.data, args.predictions))
    elif args.cmd == "summarization":
        results.append(run_summarization(args.data, args.predictions))
    else:
        results.append(run_ner(config.DATA_DIR / "ner_eval_sample.jsonl", None))
        results.append(run_translation("hi-en", config.DATA_DIR / "mt_eval_sample_hi_en.jsonl", None))
        results.append(run_summarization(config.DATA_DIR / "summ_eval_sample.jsonl", None))
        if args.json:
            args.json.write_text(json.dumps(results, indent=2, ensure_ascii=False), encoding="utf-8")
    for r in results:
        print(json.dumps({k: v for k, v in r.items() if k != "per_type"}, indent=2, ensure_ascii=False))
        if "per_type" in r:
            for label, m in r["per_type"].items():
                if isinstance(m, dict):
                    print(f"  {label:10s} P={m['precision']:.3f} R={m['recall']:.3f} F1={m['f1-score']:.3f} support={int(m['support'])}")


if __name__ == "__main__":
    main()
