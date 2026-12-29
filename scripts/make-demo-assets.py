#!/usr/bin/env python3
"""Régénère les fichiers de la conversation de démo dans public/demo/ (Pillow requis)."""

import math
import struct
import wave
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "demo"


def image() -> None:
    img = Image.new("RGB", (960, 600), "#f6f1e7")
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 960, 76), fill="#2a2118")
    d.ellipse((28, 22, 60, 54), fill="#d6a23e")
    d.rounded_rectangle((80, 30, 300, 46), 8, fill="#f6e7c1")
    for i, color in enumerate(("#7c3aed", "#0f766e", "#b45309")):
        x = 40 + i * 300
        d.rounded_rectangle((x, 112, x + 280, 232), 18, fill="#fbf8f1", outline="#e4d9c3", width=2)
        d.rounded_rectangle((x + 22, 136, x + 140, 150), 7, fill="#cbbfa8")
        d.rounded_rectangle((x + 22, 172, x + 180, 208), 10, fill=color)
    d.rounded_rectangle((40, 264, 920, 560), 18, fill="#fbf8f1", outline="#e4d9c3", width=2)
    for i, h in enumerate((90, 130, 110, 170, 150, 210, 190, 240)):
        x = 90 + i * 102
        d.rounded_rectangle((x, 530 - h, x + 56, 530), 10, fill="#7c3aed" if i == 7 else "#c4b5fd")
    img.save(OUT / "maquette.png", optimize=True)


def pdf() -> None:
    text = b"BT /F1 20 Tf 60 760 Td (Brief de demonstration - QG 3D) Tj ET"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(text), text),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (number, body)
    start = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, start)
    (OUT / "brief.pdf").write_bytes(bytes(out))


def note() -> None:
    rate = 8000
    frames = bytearray()
    for start, freq in enumerate((440, 554, 659, 554)):
        for i in range(rate * 3 // 4):
            envelope = math.sin(math.pi * i / (rate * 3 // 4))
            frames += struct.pack("<h", int(5000 * envelope * math.sin(2 * math.pi * freq * i / rate)))
    with wave.open(str(OUT / "note.wav"), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(bytes(frames))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    image()
    pdf()
    note()
    for path in sorted(OUT.iterdir()):
        print(path.name, path.stat().st_size)
