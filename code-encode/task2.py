import heapq
import json

from openpyxl import load_workbook

INPUT_FILE = "Gore_ot_uma.xlsx"
CODES_FILE = "huffman_codes.json"

# Перевод названия спецсимволов из Excel в реальные
SPECIAL_CHARS = {
    "Пробел ( )": " ",
    "Точка (.)": ".",
    "Запятая (,)": ",",
    "Дефис (-)": "-",
}

wb = load_workbook(INPUT_FILE, data_only=True)
ws = wb.active

freqs = []
for symbol, count in ws.iter_rows(min_row=2, max_col=2, values_only=True):
    if symbol is None or count is None:
        break
    freqs.append((str(symbol), float(str(count).replace(",", "."))))

heap = [[freq, [symbol, ""]] for symbol, freq in freqs if freq > 0]
heapq.heapify(heap)

while len(heap) > 1:
    left = heapq.heappop(heap)
    right = heapq.heappop(heap)
    for val in left[1:]:
        val[1] = "0" + val[1]
    for val in right[1:]:
        val[1] = "1" + val[1]
    heapq.heappush(heap, [left[0] + right[0]] + left[1:] + right[1:])

codes = dict(heap[0][1:])

sorted_freqs = sorted(freqs, key=lambda x: x[1], reverse=True)
char_codes = {
    SPECIAL_CHARS.get(sym, sym): codes[sym] for sym, _ in sorted_freqs if sym in codes
}
with open(CODES_FILE, "w", encoding="utf-8") as f:
    json.dump(char_codes, f, ensure_ascii=False, indent=2)
