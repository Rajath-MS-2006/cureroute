"""Generate two FICTIONAL sample prescriptions for testing CureRoute's attachment reader.

    python test-samples/make_samples.py

Writes, next to this script:
  sample-prescription-typed.png / .pdf   - printed clinic letterhead style
  sample-prescription-handwritten.png    - handwriting-style font on ruled pad paper

Every name here is invented and each page is marked "SAMPLE - NOT A REAL PRESCRIPTION".
"""
from __future__ import annotations

import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent
FONTS = Path("C:/Windows/Fonts")


def font(name: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONTS / name), size)


# --------------------------------------------------------------------------- #
# Typed
# --------------------------------------------------------------------------- #
def typed() -> None:
    W, H = 1240, 1754  # A4 at 150 dpi
    img = Image.new("RGB", (W, H), "white")
    d = ImageDraw.Draw(img)
    teal, ink, grey = (8, 112, 108), (20, 24, 30), (110, 118, 128)

    # Letterhead
    d.rectangle([0, 0, W, 190], fill=(232, 245, 244))
    d.text((70, 45), "Greenleaf Family Clinic", font=font("arialbd.ttf", 54), fill=teal)
    d.text((70, 115), "Dr. Asha Verma, MBBS, MD (General Medicine)  ·  Reg. No. SAMPLE-0000", font=font("arial.ttf", 26), fill=ink)
    d.text((70, 150), "12, Example Road, Sample Nagar, Bengaluru 560000  ·  Ph: 080-0000-0000", font=font("arial.ttf", 22), fill=grey)
    d.line([70, 210, W - 70, 210], fill=teal, width=3)

    f, fb = font("arial.ttf", 30), font("arialbd.ttf", 30)
    y = 245
    d.text((70, y), "Date: 02/12/2026", font=f, fill=ink)
    d.text((780, y), "OPD No: TEST-1042", font=f, fill=ink)
    y += 60
    d.text((70, y), "Patient: Ravi Kumar (fictional)", font=fb, fill=ink)
    d.text((780, y), "Age/Sex: 38 / M", font=f, fill=ink)
    y += 55
    d.text((70, y), "Complaints: Fever and sore throat for 2 days, body ache", font=f, fill=ink)
    y += 50
    d.text((70, y), "Vitals: Temp 100.8 F  ·  BP 122/80  ·  Pulse 92/min", font=f, fill=ink)
    y += 70

    # Allergy box
    d.rounded_rectangle([60, y - 10, W - 60, y + 60], radius=10, outline=(200, 60, 60), width=3, fill=(253, 240, 240))
    d.text((80, y + 5), "Allergies: Penicillin, Sulfa drugs", font=font("arialbd.ttf", 32), fill=(170, 30, 30))
    y += 110

    d.text((70, y), "Rx", font=font("arialbd.ttf", 64), fill=teal)
    y += 95
    meds = [
        ("1. Tab Paracetamol 650 mg", "1 - 0 - 1   after food   x 3 days"),
        ("2. Tab Cetirizine 10 mg", "0 - 0 - 1   at night   x 5 days"),
        ("3. Cap Pantoprazole 40 mg", "1 - 0 - 0   before breakfast   x 5 days"),
        ("4. Syp Benadryl 5 ml", "1 - 1 - 1   if cough   x 5 days"),
        ("5. ORS sachet", "1 sachet in 1 litre water, sip through the day"),
    ]
    for name, how in meds:
        d.text((90, y), name, font=fb, fill=ink)
        d.text((160, y + 42), how, font=font("arial.ttf", 26), fill=grey)
        y += 100

    y += 20
    d.text((70, y), "Advice: Warm salt-water gargles, plenty of fluids, rest.", font=f, fill=ink)
    y += 48
    d.text((70, y), "Review after 3 days or earlier if breathing difficulty or high fever.", font=f, fill=ink)

    d.text((W - 420, H - 300), "Dr. Asha Verma", font=font("segoesc.ttf", 40), fill=(30, 60, 140))
    d.line([W - 440, H - 245, W - 90, H - 245], fill=grey, width=2)
    d.text((W - 400, H - 235), "Signature (sample)", font=font("arial.ttf", 22), fill=grey)

    _watermark(img)
    d.text((70, H - 80), "SAMPLE — NOT A REAL PRESCRIPTION. Fictional clinic, doctor and patient, for software testing only.",
           font=font("arial.ttf", 22), fill=(170, 30, 30))
    img.save(OUT / "sample-prescription-typed.png")
    img.save(OUT / "sample-prescription-typed.pdf", resolution=150)


# --------------------------------------------------------------------------- #
# Handwritten style
# --------------------------------------------------------------------------- #
def handwritten() -> None:
    rnd = random.Random(7)
    W, H = 1100, 1500
    paper = Image.new("RGB", (W, H), (252, 250, 240))
    d = ImageDraw.Draw(paper)

    # Printed pad header (as on a real pad), then ruled lines
    d.rectangle([0, 0, W, 150], fill=(236, 242, 250))
    d.text((50, 30), "Sunrise Health Clinic", font=font("arialbd.ttf", 44), fill=(30, 70, 150))
    d.text((50, 90), "Dr. K. Menon, MBBS  ·  Sample Pad - fictional", font=font("arial.ttf", 24), fill=(80, 90, 110))
    for yy in range(230, H - 120, 62):
        d.line([40, yy, W - 40, yy], fill=(205, 220, 238), width=2)
    d.line([110, 160, 110, H - 120], fill=(240, 180, 180), width=2)

    ink = (25, 45, 120)
    lines = [
        ("Inkfree.ttf", 40, "Name: Meena S.   Age 52 F      2/12/26"),
        ("Inkfree.ttf", 40, "c/o headache, giddiness x 3 days"),
        ("segoepr.ttf", 38, "BP 150/94   Allergy: Aspirin, Ibuprofen"),
        ("segoesc.ttf", 60, "Rx"),
        ("segoepr.ttf", 38, "1) Tab Amlodipine 5 mg  1-0-0"),
        ("segoepr.ttf", 38, "2) Tab Paracetamol 500 mg  SOS"),
        ("segoepr.ttf", 38, "3) Tab Domperidone 10 mg  1-0-1"),
        ("Inkfree.ttf", 40, "Low salt diet. Review in 1 week"),
    ]
    y = 175
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    for fname, size, text in lines:
        f = font(fname, size + rnd.randint(-2, 3))
        tl = Image.new("RGBA", (W, 110), (0, 0, 0, 0))
        ImageDraw.Draw(tl).text((0, 10), text, font=f, fill=ink + (235,))
        tl = tl.rotate(rnd.uniform(-1.6, 1.6), resample=Image.BICUBIC, expand=False)
        layer.alpha_composite(tl, (140 + rnd.randint(-10, 14), y - 10))
        y += 124 if text == "Rx" else 124 - 62 + rnd.randint(55, 66)
    sig = Image.new("RGBA", (420, 120), (0, 0, 0, 0))
    ImageDraw.Draw(sig).text((0, 10), "K Menon", font=font("segoesc.ttf", 54), fill=ink + (230,))
    layer.alpha_composite(sig.rotate(-6, resample=Image.BICUBIC, expand=False), (W - 470, H - 260))

    paper = Image.alpha_composite(paper.convert("RGBA"), layer.filter(ImageFilter.GaussianBlur(0.6))).convert("RGB")
    # Slight phone-photo look: tiny rotation and soft shading
    photo = Image.new("RGB", (W + 80, H + 80), (60, 64, 70))
    photo.paste(paper.rotate(-1.2, resample=Image.BICUBIC, expand=False, fillcolor=(60, 64, 70)), (40, 40))
    shade = Image.new("L", photo.size, 0)
    sd = ImageDraw.Draw(shade)
    for i in range(0, photo.size[0], 4):
        sd.line([i, 0, i, photo.size[1]], fill=int(22 * (0.5 + 0.5 * math.sin(i / photo.size[0] * math.pi))))
    photo = Image.composite(Image.new("RGB", photo.size, (0, 0, 0)), photo, shade.point(lambda v: v // 3))
    _watermark(photo, alpha=40)
    ImageDraw.Draw(photo).text((60, H + 46), "SAMPLE — NOT A REAL PRESCRIPTION (fictional, for testing)", font=font("arialbd.ttf", 24), fill=(255, 190, 190))
    photo.save(OUT / "sample-prescription-handwritten.png")


def _watermark(img: Image.Image, alpha: int = 28) -> None:
    W, H = img.size
    wm = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(wm).text((W * 0.12, H * 0.42), "SAMPLE", font=font("arialbd.ttf", int(W * 0.2)), fill=(200, 40, 40, alpha))
    wm = wm.rotate(28, resample=Image.BICUBIC)
    img.paste(Image.alpha_composite(img.convert("RGBA"), wm).convert("RGB"))


if __name__ == "__main__":
    typed()
    handwritten()
    for p in sorted(OUT.glob("sample-prescription-*")):
        print(p.name, p.stat().st_size // 1024, "KB")
