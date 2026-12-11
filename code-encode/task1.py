import unicodedata
from collections import Counter

from pypdf import PdfReader

FILE = "А. Грибоедов Горе от ума.pdf"
START_PAGE = 6  # для «Горя от ума» текст начинается с 6-й стр.

ALPHABET = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ .,-"

if FILE.lower().endswith(".pdf"):
    reader = PdfReader(FILE)
    text = "\n".join(p.extract_text() or "" for p in reader.pages[START_PAGE - 1 :])
# else:
#     with open(FILE, encoding="utf-8") as f:
#         text = f.read()

text = unicodedata.normalize("NFC", text).upper()
text = text.translate(str.maketrans({"—": "-", "–": "-", "−": "-", "\u00a0": " "}))
counts = Counter(text)

for ch in ALPHABET:
    print(ch, counts[ch])
