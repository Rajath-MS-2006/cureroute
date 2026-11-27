"""Step 7 - Prescription image understanding with LLaVA (allergy extraction).

Accepts a base64 image (raw or data-URL). PDFs are rasterised (first page) with
pypdfium2 because LLaVA only reads images. LLaVA can hallucinate, so results are
returned with `needs_verification=True`; wrongly *added* allergies only make the
advice more conservative, while missed ones are why the UI asks the user to verify.
"""
from __future__ import annotations

import base64
import binascii
import io
import re
from typing import Any, Dict, List

import config
from .registry import ModelUnavailable, get_device, registry


class ImageDecodeError(ValueError):
    pass


PROMPT = (
    "USER: <image>\nThis is a medical prescription or medical document. "
    "List every drug allergy or intolerance written on it, and every medicine prescribed. "
    "Answer in exactly this format and nothing else:\n"
    "ALLERGIES: <comma-separated list, or NONE>\n"
    "MEDICATIONS: <comma-separated list, or NONE>\nASSISTANT:"
)


def decode_image(b64: str):
    """Base64 / data-URL -> PIL RGB image (PDF -> first page)."""
    from PIL import Image

    data = b64.strip()
    if data.startswith("data:"):
        data = data.split(",", 1)[-1]
    try:
        raw = base64.b64decode(data, validate=False)
    except (binascii.Error, ValueError) as exc:
        raise ImageDecodeError("image_base64 is not valid base64.") from exc
    if not raw:
        raise ImageDecodeError("The image is empty.")
    if len(raw) > config.MAX_IMAGE_BYTES:
        raise ImageDecodeError(f"Image is larger than {config.MAX_IMAGE_BYTES // (1024 * 1024)} MB.")
    try:
        if raw[:5] == b"%PDF-":
            try:
                import pypdfium2 as pdfium
            except ImportError as exc:
                raise ModelUnavailable("PDF support needs `pip install pypdfium2`.") from exc
            pdf = pdfium.PdfDocument(raw)
            img = pdf[0].render(scale=2).to_pil()
        else:
            img = Image.open(io.BytesIO(raw))
            img.load()
        img = img.convert("RGB")
    except ModelUnavailable:
        raise
    except Exception as exc:  # noqa: BLE001
        raise ImageDecodeError(f"Could not read the image: {exc}") from exc
    img.thumbnail((1344, 1344))
    return img


def _load() -> Dict[str, Any]:
    import torch
    from transformers import AutoProcessor, LlavaForConditionalGeneration

    device = get_device()
    kwargs: Dict[str, Any] = {"low_cpu_mem_usage": True}
    if config.LLAVA_4BIT:
        from transformers import BitsAndBytesConfig

        kwargs["quantization_config"] = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_compute_dtype=torch.float16)
        kwargs["device_map"] = "auto"
    else:
        kwargs["torch_dtype"] = torch.float16 if device == "cuda" else torch.float32
    model = LlavaForConditionalGeneration.from_pretrained(config.LLAVA_MODEL, **kwargs)
    if not config.LLAVA_4BIT:
        model = model.to(device)
    processor = AutoProcessor.from_pretrained(config.LLAVA_MODEL)
    return {"model": model.eval(), "processor": processor, "device": device}


_NONE = {"none", "nil", "n/a", "na", "no", "nkda", "no known drug allergies", "no known allergies", "-", ""}


def _split_list(value: str) -> List[str]:
    items = [re.sub(r"\s+", " ", x).strip(" .\t-*").lower() for x in re.split(r"[,;\n]", value)]
    out: List[str] = []
    for it in items:
        if it in _NONE or len(it) > 60:
            continue
        if it not in out:
            out.append(it)
    return out


def parse_output(text: str) -> Dict[str, List[str]]:
    allergies: List[str] = []
    meds: List[str] = []
    m = re.search(r"allerg(?:y|ies)\s*:\s*(.+?)(?=\n?\s*medications?\s*:|$)", text, re.I | re.S)
    if m:
        allergies = _split_list(m.group(1))
    m = re.search(r"medications?\s*:\s*(.+)$", text, re.I | re.S)
    if m:
        meds = _split_list(m.group(1))
    return {"allergies": allergies, "medications": meds}


def analyse_prescription(image_b64: str) -> Dict[str, Any]:
    img = decode_image(image_b64)
    bundle = registry.get("llava", _load, label=f"LLaVA ({config.LLAVA_MODEL})")
    import torch

    model, processor = bundle["model"], bundle["processor"]
    inputs = processor(images=img, text=PROMPT, return_tensors="pt")
    inputs = {k: (v.to(model.device, dtype=model.dtype) if v.is_floating_point() else v.to(model.device))
              for k, v in inputs.items()}
    with torch.inference_mode():
        out = model.generate(**inputs, max_new_tokens=160, do_sample=False)
    prompt_len = inputs["input_ids"].shape[1]
    text = processor.decode(out[0][prompt_len:], skip_special_tokens=True).strip()
    parsed = parse_output(text)
    return {**parsed, "raw_text": text, "model": config.LLAVA_MODEL, "needs_verification": True}
