import json
import unicodedata
from pathlib import Path

from pypdf import PdfReader

PDF_FILE = "А. Грибоедов Горе от ума.pdf"
START_PAGE = 6  # В Горя от ума текст начинается с 6-й страницы
CODES_FILE = "huffman_codes.json"
ENCODED_FILE = "encoded.bin"
DECODED_FILE = "decoded.txt"


def load_codes_from_json(path: str) -> dict[str, str]:
    codes_path = Path(path)
    if not codes_path.exists():
        raise SystemExit(f"Файл {path} не найден.")
    with codes_path.open("r", encoding="utf-8") as f:
        return json.load(f)


def extract_book_text(pdf_path: str, start_page: int, alphabet: set[str]) -> str:
    """Извлекает текст книги из PDF, нормализует его и оставляет только символы алфавита"""
    reader = PdfReader(pdf_path)
    text = "\n".join(p.extract_text() or "" for p in reader.pages[start_page - 1 :])
    text = unicodedata.normalize("NFC", text).upper()
    text = text.translate(str.maketrans({"—": "-", "–": "-", "−": "-", "\u00a0": " "}))
    return "".join(ch for ch in text if ch in alphabet)


def encode_to_bin(text: str, codes: dict[str, str], out_path: str):
    """Кодирует текст в биты по словарю Хаффмана и сохраняет в бинарный файл."""
    bits = "".join(codes[ch] for ch in text)

    padding = (8 - len(bits) % 8) % 8
    padded_bits = bits + "0" * padding

    # Первый байт файла хранит количество добавленных в конец нулей (0..7)
    data = bytearray([padding])
    for i in range(0, len(padded_bits), 8):
        data.append(int(padded_bits[i : i + 8], 2))

    with open(out_path, "wb") as f:
        f.write(data)


def decode_from_bin(bin_path: str, codes: dict[str, str]) -> str:
    """Читает бинарный файл и восстанавливает исходный текст по префиксным кодам."""
    with open(bin_path, "rb") as f:
        raw = f.read()

    if not raw:
        return ""

    padding = raw[0]
    bits = "".join(f"{b:08b}" for b in raw[1:])
    if padding > 0:
        bits = bits[:-padding]

    # Строим обратный словарь, пример: было а-001 стало 001-а
    code_to_char = {code: ch for ch, code in codes.items()}

    decoded_chars = []
    buf = ""
    for bit in bits:
        buf += bit
        if buf in code_to_char:
            decoded_chars.append(code_to_char[buf])
            buf = ""

    if buf != "":
        raise ValueError(f"Остались неразобранные биты в конце файла: {buf}")

    return "".join(decoded_chars)


def main() -> None:
    codes = load_codes_from_json(CODES_FILE)
    text = extract_book_text(PDF_FILE, START_PAGE, set(codes.keys()))

    encode_to_bin(text, codes, ENCODED_FILE)
    decoded_text = decode_from_bin(ENCODED_FILE, codes)

    with open(DECODED_FILE, "w", encoding="utf-8") as f:
        f.write(decoded_text)


if __name__ == "__main__":
    main()
