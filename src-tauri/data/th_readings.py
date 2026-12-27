#!/usr/bin/env python3
"""`th_readings.tsv.gz` üretir: Tayca sözcük (ve 0-9999) -> espeak-ng `th` fonemleri. Kaynak ve lisans: WIKTIONARY-COPYING.

Kaynak: https://kaikki.org/dictionary/Thai/ (JSONL). espeak-ng PATH'te olmalı (fonemler ona doğrulatılır).
Kullanım: python3 -I th_readings.py <kaikki.org-dictionary-Thai.jsonl> th_readings.tsv.gz
"""
import gzip, json, pathlib, re, subprocess, sys

ONSET = {"p": "p", "pʰ": "p_h", "b": "b", "t": "t", "tʰ": "t_h", "d": "d", "k": "k", "kʰ": "k_h", "t͡ɕ": "c", "t͡ɕʰ": "tS;",
         "f": "f", "s": "s", "h": "h", "m": "m", "n": "n", "ŋ": "N", "l": "l", "r": "r", "j": "j", "w": "w", "ʔ": "?"}
CODA = {"p̚": "p", "t̚": "t", "k̚": "k", **{c: ONSET[c] for c in ("m", "n", "ŋ", "l", "s", "f", "ʔ", "t͡ɕʰ")}}
VOWEL = {"a": "a", "e": "e", "i": "i", "o": "o", "u": "u", "ɯ": "W", "ɛ": "E", "ɔ": "O", "ɤ": "@"}
# espeak'te birleşik ünlü olanlar; kalanı ünlü + j/w.
GLIDE = {"aj": "ai", "aːj": "a:i", "aw": "au", "aːw": "a:u", "uj": "ui", "oːj": "oi", "ɔj": "Oi", "ɔːj": "Oi", "ɤj": "@i", "ɤːj": "@i",
         "iw": "iu", "ew": "eu", "eːw": "eu", "ɛw": "Eu", "ɛːw": "Eu"}
# IPA tonu -> (tek ünlü, ia/ɯa/ua'nın ilk yarısı, ikinci yarısı); espeak Şan tonları ölçülerek eşlendi.
TONE = {"˧": "333", "˨˩": "222", "˥˩": "545", "˦˥": "444", "˩˩˦": "121"}
SYLLABLE = re.compile("((?:t͡ɕʰ?|[ptk]ʰ|[pbtdkfshmnŋlrjwʔ])+)([aeiouɯɛɔɤ])(ː|a̯)?([jw]?)((?:t͡ɕʰ|[ptk]̚|[mnŋlsfʔ])*)([˥˦˧˨˩]+)")
SOUND = re.compile("t͡ɕʰ?|[ptk][ʰ̚]?|.")


def phonemes(ipa):
    out = ""
    for syllable in re.split(r"[.\s]+", ipa.strip("/. ")):
        m = SYLLABLE.fullmatch(syllable)
        if not m:
            return None
        onset, vowel, length, glide, coda, tone = m.groups()
        one, first, second = TONE[tone]
        out += "".join(ONSET[c] for c in SOUND.findall(onset))
        if length == "a̯":
            out += VOWEL[vowel] + first + {"": "a", "j": "ai", "w": "au"}[glide] + second
        elif vowel + (length or "") + glide in GLIDE:
            out += GLIDE[vowel + (length or "") + glide] + one
        else:
            out += VOWEL[vowel] + (":" if length else "") + one + glide
        out += "".join(CODA[c] for c in SOUND.findall(coda))
    return out


words = {}
with open(sys.argv[1], encoding="utf-8") as f:
    for entry in map(json.loads, f):
        word = entry["word"].replace("\u0e4d\u0e32", "\u0e33")
        if not re.fullmatch(r"[\u0e01-\u0e4e.]+", word) or len(word) > 40:
            continue
        for sound in entry.get("sounds", []):
            # Etiketli olanlar Bangkok dışı ağızdır; sonu noktalı olan yalnız birleşik sözcükte duyulur.
            if "ipa" in sound and not sound.get("tags") and not sound["ipa"].endswith("./"):
                reading = phonemes(sound["ipa"])
                if reading:
                    words.setdefault(word, reading)

# Kaynakta harf adı önce gelir.
words["ณ"] = phonemes("na˦˥")

DIGITS = [words[w] for w in "ศูนย์ หนึ่ง สอง สาม สี่ ห้า หก เจ็ด แปด เก้า".split()]


def number(n):
    if n < 10:
        return DIGITS[n]
    out = ""
    for value, unit in ((1000, "พัน"), (100, "ร้อย"), (10, "สิบ")):
        digit, n = divmod(n, value)
        if digit:
            out += ("" if (value, digit) == (10, 1) else words["ยี่"] if (value, digit) == (10, 2) else DIGITS[digit]) + words[unit]
    return out + (words["เอ็ด"] if n == 1 else DIGITS[n] if n else "")


words.update((str(n), number(n)) for n in range(10000))

# espeak bilmediği fonemi sessizce atlar: her birini tek tek söylet.
for ph in {*ONSET.values(), *CODA.values()} - {"?"} | {v + t for v in (*VOWEL.values(), *GLIDE.values()) for t in "12345"}:
    said = subprocess.run(["espeak-ng", "-v", "th", "-q", "-x", f"[[{ph}]]"], capture_output=True, text=True).stdout.strip()
    assert said.replace("'", "") == ph, (ph, said)

text = "".join(f"{word}\t{words[word]}\n" for word in sorted(words))
pathlib.Path(sys.argv[2]).write_bytes(gzip.compress(text.encode(), 9, mtime=0))
print(len(words), "sözcük", len(text.encode()), "bayt")
