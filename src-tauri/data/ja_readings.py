#!/usr/bin/env python3
"""`ja_readings.tsv.gz` üretir: kanji içeren sözcük -> hiragana okunuş (IPADIC'ten; lisans: IPADIC-COPYING).

Kaynak: https://deb.debian.org/debian/pool/main/m/mecab-ipadic/mecab-ipadic_2.7.0-20070801+main.orig.tar.gz
Kullanım: python3 -I ja_readings.py <açılmış-kaynak-dizini> ja_readings.tsv.gz
"""
import csv, gzip, pathlib, re, sys

KANJI = re.compile(r"[\u3005\u3400-\u9fff\uf900-\ufaff]")


def rank(word, pos, sub):
    """Tek başına yazılan sözcükte hangi okunuş: ad (sayılar dahil) < özel ad < ek, tek harflik fiil kökü vb."""
    if sub in ("接尾", "非自立", "接続詞的") or pos == "接頭詞" or (len(word) == 1 and pos != "名詞"):
        return 2
    return 1 if sub == "固有名詞" else 0


best = {}
for path in sorted(pathlib.Path(sys.argv[1]).rglob("*.csv")):
    # Kişi ve kurum adları boyutu büyütür, ders kartında gerekmez.
    if path.name in ("Noun.name.csv", "Noun.org.csv"):
        continue
    with open(path, encoding="euc_jp", newline="") as f:
        for row in csv.reader(f):
            word, cost, pos, sub, reading = row[0], int(row[3]), row[4], row[5], row[11]
            if KANJI.search(word):
                key = (rank(word, pos, sub), cost)
                if word not in best or key < best[word][0]:
                    # Katakana -> hiragana.
                    best[word] = (key, "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in reading))

text = "".join(f"{word}\t{best[word][1]}\n" for word in sorted(best))
pathlib.Path(sys.argv[2]).write_bytes(gzip.compress(text.encode(), 9, mtime=0))
print(len(best), "sözcük", len(text.encode()), "bayt")
