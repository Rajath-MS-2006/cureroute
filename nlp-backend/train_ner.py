"""Fine-tune Bio_ClinicalBERT for [SYMPTOM] / [DURATION] / [SEVERITY] token classification.

    python train_ner.py                       # synthetic bootstrap data, 4 epochs
    python train_ner.py --data my_ner.jsonl   # your own annotated data
    python train_ner.py --epochs 6 --batch-size 16 --out models/clinicalbert-triage-ner

Data format (JSON lines): {"tokens": ["I","have","fever","for","3","days"],
                           "labels": ["O","O","B-SYMPTOM","B-DURATION","I-DURATION","I-DURATION"]}

IMPORTANT: no public dataset with exactly these three labels exists, so by default
this script generates a TEMPLATE-BASED SYNTHETIC corpus. A model trained only on it
learns the templates; it is a bootstrap, not a clinical-grade NER. Replace/augment it
with real, hand-annotated patient utterances before relying on the metrics.
Uses a plain PyTorch loop (no Trainer) so it is stable across transformers versions.
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path
from typing import Dict, List, Tuple

import config

LABELS = config.NER_LABELS
L2I = {l: i for i, l in enumerate(LABELS)}

SYMPTOMS = ["headache", "fever", "cough", "dry cough", "sore throat", "runny nose", "stomach pain", "nausea",
            "vomiting", "diarrhea", "loose motions", "back pain", "body ache", "joint pain", "muscle pain",
            "dizziness", "rash", "itching", "fatigue", "cold", "congestion", "earache", "toothache",
            "acidity", "chills", "neck pain", "knee pain", "chest tightness", "sneezing", "weakness"]
DURATIONS = ["for 2 days", "for 3 days", "for a week", "for two weeks", "for about 5 days", "for 4 hours",
             "for a month", "since yesterday", "since morning", "since last night", "since monday",
             "for the past 3 days", "for a few days", "for 10 days", "from 2 days", "for one week",
             "for 6 hours", "since last week", "for several days", "for a couple of days"]
SEVERITIES = ["mild", "moderate", "severe", "very bad", "unbearable", "slight", "terrible", "intense",
              "7 out of 10", "8/10", "3/10", "5/10", "9 out of 10", "2/10"]
TEMPLATES: List[str] = [
    "I have {S} {D}", "I have had {S} {D}", "I have been having {SEV} {S} {D}", "I am suffering from {S} {D}",
    "my {S} is {SEV}", "{SEV} {S} {D}", "I feel {SEV} {S}", "I have {S} and {S2} {D}",
    "there is a {SEV} {S} and also {S2}", "{S} {D} and the pain is {SEV}", "I got {S} and {S2}, it is {SEV}",
    "doctor I have {SEV} {S} {D}", "since I woke up I have {S}", "{D} I am having {S}",
    "I am having {S}", "I have {S}", "my child has {S2} and {S}", "the {S} is getting {SEV}",
    "it hurts, {S} {D}, about {SEV}", "I think I have {S} and it is {SEV}", "had {S} {D}, now {SEV}",
]


def _tok(phrase: str, label: str) -> Tuple[List[str], List[str]]:
    words = phrase.split()
    labs = [f"B-{label}" if i == 0 else f"I-{label}" for i in range(len(words))] if label != "O" else ["O"] * len(words)
    return words, labs


def make_example(rng: random.Random) -> Dict[str, List[str]]:
    template = rng.choice(TEMPLATES)
    s, s2 = rng.sample(SYMPTOMS, 2)
    mapping = {"{S2}": (s2, "SYMPTOM"), "{S}": (s, "SYMPTOM"), "{SEV}": (rng.choice(SEVERITIES), "SEVERITY"),
               "{D}": (rng.choice(DURATIONS), "DURATION")}
    tokens: List[str] = []
    labels: List[str] = []
    for piece in template.split(" "):
        stripped = piece.rstrip(",")
        comma = "," if piece.endswith(",") else ""
        key = next((k for k in mapping if stripped == k), None)
        if key:
            w, l = _tok(mapping[key][0], mapping[key][1])
            tokens += w
            labels += l
            if comma:
                tokens.append(","); labels.append("O")
        else:
            tokens.append(piece); labels.append("O")
    if rng.random() < 0.3:
        tokens = [t.lower() for t in tokens]
    return {"tokens": tokens, "labels": labels}


def generate(n: int, seed: int) -> List[Dict[str, List[str]]]:
    rng = random.Random(seed)
    return [make_example(rng) for _ in range(n)]


def write_jsonl(path: Path, rows) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")


def read_jsonl(path: Path):
    with open(path, "r", encoding="utf-8") as fh:
        return [json.loads(l) for l in fh if l.strip()]


def encode(rows, tok, max_len=128):
    enc = []
    for r in rows:
        e = tok(r["tokens"], is_split_into_words=True, truncation=True, max_length=max_len)
        prev, lab = None, []
        for wid in e.word_ids():
            lab.append(-100 if wid is None or wid == prev else L2I[r["labels"][wid]])
            prev = wid
        enc.append({"input_ids": e["input_ids"], "attention_mask": e["attention_mask"], "labels": lab})
    return enc


def evaluate(model, loader, device, torch):
    from seqeval.metrics import classification_report, f1_score, precision_score, recall_score

    model.eval()
    y_true, y_pred = [], []
    with torch.inference_mode():
        for batch in loader:
            batch = {k: v.to(device) for k, v in batch.items()}
            pred = model(input_ids=batch["input_ids"], attention_mask=batch["attention_mask"]).logits.argmax(-1)
            for p, l in zip(pred.cpu().tolist(), batch["labels"].cpu().tolist()):
                y_true.append([LABELS[x] for x in l if x != -100])
                y_pred.append([LABELS[q] for q, x in zip(p, l) if x != -100])
    return {"precision": precision_score(y_true, y_pred), "recall": recall_score(y_true, y_pred),
            "f1": f1_score(y_true, y_pred), "report": classification_report(y_true, y_pred, digits=3)}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", type=Path, help="jsonl with tokens/labels (default: synthetic)")
    ap.add_argument("--n-synthetic", type=int, default=4000)
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--batch-size", type=int, default=16)
    ap.add_argument("--lr", type=float, default=3e-5)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", type=Path, default=config.NER_MODEL_DIR)
    args = ap.parse_args()

    import torch
    from torch.utils.data import DataLoader
    from transformers import AutoModelForTokenClassification, AutoTokenizer, DataCollatorForTokenClassification, get_linear_schedule_with_warmup

    rows = read_jsonl(args.data) if args.data else generate(args.n_synthetic, args.seed)
    random.Random(args.seed).shuffle(rows)
    cut = int(len(rows) * 0.9)
    train_rows, dev_rows = rows[:cut], rows[cut:]
    if not args.data:
        write_jsonl(config.DATA_DIR / "ner_train_synthetic.jsonl", train_rows)
        write_jsonl(config.DATA_DIR / "ner_dev_synthetic.jsonl", dev_rows)
    print(f"train={len(train_rows)} dev={len(dev_rows)} base={config.NER_BASE_MODEL}")

    device = "cuda" if torch.cuda.is_available() else "cpu"
    tok = AutoTokenizer.from_pretrained(config.NER_BASE_MODEL)
    model = AutoModelForTokenClassification.from_pretrained(
        config.NER_BASE_MODEL, num_labels=len(LABELS), id2label=dict(enumerate(LABELS)), label2id=L2I).to(device)
    coll = DataCollatorForTokenClassification(tok)
    tr = DataLoader(encode(train_rows, tok), batch_size=args.batch_size, shuffle=True, collate_fn=coll)
    dv = DataLoader(encode(dev_rows, tok), batch_size=args.batch_size, collate_fn=coll)

    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=0.01)
    total = len(tr) * args.epochs
    sched = get_linear_schedule_with_warmup(opt, int(0.1 * total), total)
    for ep in range(1, args.epochs + 1):
        model.train()
        running = 0.0
        for i, batch in enumerate(tr, 1):
            batch = {k: v.to(device) for k, v in batch.items()}
            loss = model(**batch).loss
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step(); sched.step(); opt.zero_grad()
            running += loss.item()
        m = evaluate(model, dv, device, torch)
        print(f"epoch {ep}: loss={running / len(tr):.4f}  dev P={m['precision']:.3f} R={m['recall']:.3f} F1={m['f1']:.3f}")
    print(m["report"])
    args.out.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(args.out)
    tok.save_pretrained(args.out)
    print(f"Saved fine-tuned ClinicalBERT NER to {args.out}")


if __name__ == "__main__":
    main()
