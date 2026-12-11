import math
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal, getcontext

from openpyxl import load_workbook

getcontext().prec = 80
getcontext().rounding = ROUND_HALF_UP

INPUT_FILE = "Gore_ot_uma.xlsx"
BITS_COUNT = 48
DEFAULT_TEXT = "ДЛИННОЕ С."

SPECIAL_CHARS = {
    "Пробел ( )": " ",
    "Точка (.)": ".",
    "Запятая (,)": ",",
    "Дефис (-)": "-",
}


@dataclass
class SymbolRange:
    char: str
    name: str
    count: int
    prob: Decimal
    low: Decimal
    high: Decimal


@dataclass
class EncodingResult:
    bits: str
    low: Decimal
    high: Decimal
    chosen_value: Decimal
    theoretical_bits: float


def load_model(filepath: str) -> list[SymbolRange]:
    """Читает частоты из Excel и делит отрезок [0, 1) на подотрезки [low, high)."""
    wb = load_workbook(filepath, data_only=True)
    ws = wb.active

    rows: list[tuple[str, int]] = []
    for symbol, count in ws.iter_rows(min_row=2, max_col=2, values_only=True):
        if symbol is None or count is None:
            break
        rows.append((str(symbol), int(float(str(count).replace(",", ".")))))

    total_count = sum(cnt for _, cnt in rows)
    total_dec = Decimal(total_count)

    ranges: list[SymbolRange] = []
    current_low = Decimal(0)

    for i, (name, cnt) in enumerate(rows):
        ch = SPECIAL_CHARS.get(name, name.upper())
        prob = Decimal(cnt) / total_dec
        # Для последнего символа ставим ровно 1, чтобы не было дыр из-за округления
        current_high = Decimal(1) if i == len(rows) - 1 else current_low + prob
        ranges.append(SymbolRange(ch, name, cnt, prob, current_low, current_high))
        current_low = current_high

    return ranges


def normalize_char(ch: str) -> str:
    """Приводит символ к верхнему регистру и единому формату дефиса и пробела."""
    ch = ch.upper()
    if ch in ("—", "–", "−"):
        return "-"
    if ch == "\u00a0":
        return " "
    return ch


def encode(text: str, ranges: list[SymbolRange], bits_count: int) -> EncodingResult:
    """Кодирует текст сужением интервала [low, high) и переводит середину в биты."""
    char_map = {r.char: r for r in ranges}

    low = Decimal(0)
    high = Decimal(1)
    theoretical_bits = 0.0

    for i, raw in enumerate(text):
        c = normalize_char(raw)
        if c not in char_map:
            raise ValueError(
                f"Символ '{raw}' (позиция {i + 1}) отсутствует в алфавите!"
            )

        r = char_map[c]
        width = high - low
        new_low = low + width * r.low
        new_high = low + width * r.high
        low, high = new_low, new_high

        theoretical_bits += -math.log2(float(r.prob))

    chosen_value = (low + high) / Decimal(2)

    # Переводим из [0, 1) в двоичную запись
    bits = []
    current = chosen_value
    for _ in range(bits_count):
        current *= Decimal(2)
        if current >= Decimal(1):
            bits.append("1")
            current -= Decimal(1)
        else:
            bits.append("0")

    return EncodingResult("".join(bits), low, high, chosen_value, theoretical_bits)


def decode(bits: str, text_length: int, ranges: list[SymbolRange]) -> str:
    """Восстанавливает текст заданной длины по двоичной строке."""
    value = Decimal(0)
    weight = Decimal(1) / Decimal(2)
    for bit in bits:
        if bit == "1":
            value += weight
        weight /= Decimal(2)

    decoded: list[str] = []
    low = Decimal(0)
    high = Decimal(1)

    for _ in range(text_length):
        width = high - low
        target = (value - low) / width

        matched = None
        for i, r in enumerate(ranges):
            ge_low = target >= r.low
            lt_high = target <= r.high if i == len(ranges) - 1 else target < r.high
            if ge_low and lt_high:
                matched = r
                break

        if matched is None:
            matched = ranges[-1] if target >= Decimal(1) else ranges[0]

        decoded.append(matched.char)

        new_low = low + width * matched.low
        new_high = low + width * matched.high
        low, high = new_low, new_high

    return "".join(decoded)


def main() -> None:
    ranges = load_model(INPUT_FILE)
    print(f"Загружено символов: {len(ranges)}\n")

    normalized_input = "".join(normalize_char(c) for c in DEFAULT_TEXT)

    print("\n----------------- КОДИРОВАНИЕ -----------------")
    print(f'Исходный текст: "{DEFAULT_TEXT}" (длина: {len(DEFAULT_TEXT)} симв.)')

    result = encode(DEFAULT_TEXT, ranges, BITS_COUNT)

    print(f"Теоретическая энтропия сообщения: {result.theoretical_bits:.2f} бит")
    print("Итоговый диапазон [L, H):")
    print(f"  L = {result.low}")
    print(f"  H = {result.high}")
    print(f"Ширина интервала (H - L) = {result.high - result.low}")
    print(f"Выбранное число (середина): {result.chosen_value}\n")
    print(f"{BITS_COUNT}-битный двоичный код:")
    print(f">>> {result.bits} <<<")
    print(f"Длина кода: {len(result.bits)} бит")

    print("\n---------------- ДЕКОДИРОВАНИЕ ----------------")
    decoded_text = decode(result.bits, len(DEFAULT_TEXT), ranges)
    print(f'Раскодированный текст: "{decoded_text}"')

    if decoded_text == normalized_input:
        print("Текст восстановлен точно")
    else:
        print(f"Расхождение из-за ограничения в {BITS_COUNT} бит.")
        print(
            f"(Для текста длиной {len(DEFAULT_TEXT)} симв. требовалось минимум ~{math.ceil(result.theoretical_bits)} бит)"
        )


if __name__ == "__main__":
    main()
