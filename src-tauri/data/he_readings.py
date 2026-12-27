#!/usr/bin/env python3
"""`he_readings.tsv.gz` üretir: İbranice sözcük (ve 0-9999) -> espeak-ng `he` fonemleri. Kaynak ve lisans: WIKTIONARY-COPYING.

Sözlük biçimi Wiktionary'nin çağdaş İbranice yazı çevriminden, çekimler noktalamadan (nikud) okunur.
Eş yazımlılarda hangisinin yazılacağını sıklık listesi seçer; listeden çıktıya veri geçmez.
Kaynak: https://kaikki.org/dictionary/Hebrew/ (JSONL), https://github.com/hermitdave/FrequencyWords (he_50k.txt)
Kullanım: python3 -I he_readings.py <kaikki.org-dictionary-Hebrew.jsonl> <he_50k.txt> he_readings.tsv.gz
"""
import collections, gzip, json, pathlib, re, subprocess, sys, unicodedata

SHVA, HATAF_O, HIRIQ, TSERE, SEGOL, PATAH, QAMATS, HOLAM, QUBUTS, DAGESH, SIN = "\u05b0\u05b3\u05b4\u05b5\u05b6\u05b7\u05b8\u05b9\u05bb\u05bc\u05c2"
VOWEL = {"\u05b1": "e", "\u05b2": "a", HATAF_O: "o", HIRIQ: "i", TSERE: "e", SEGOL: "e", PATAH: "a", QAMATS: "a",
         HOLAM: "o", "\u05ba": "o", QUBUTS: "u", "\u05c7": "o", "O": "o", "U": "u"}
MARKS = "\u05b0-\u05bc\u05bf\u05c1\u05c2\u05c7"
LETTER = dict(zip("אבגדהוזחטיךכלםמןנסעףפץצקרשת", "? v g d h v z X t j X X l m m n n s ? f f ts ts k R S t".split()))
HARD = {"ב": "b", "ך": "k", "כ": "k", "ף": "p", "פ": "p"}
GERESH = {"ג": "dZ", "ז": "Z", "צ": "tS", "ץ": "tS"}
VERB = {"past", "future", "imperative"}
ROMAN = [("tsh", "tS"), ("sh", "S"), ("kh", "X"), ("ch", "X"), ("ts", "ts"), ("tz", "ts"), ("zh", "Z"), ("ḥ", "X"), ("y", "j"),
         ("c", "k"), ("q", "k"), ("w", "v"), ("j", "dZ"), ("r", "R"), ("x", "ks"), ("’", "'")]


# Elle denetlenip düzeltilen sık sözcükler ve harf adları.
FIXED = dict(x.split("=") for x in """
א='alef ב=b'et ג=g'imel ד=d'alet ה=h'ej ו=v'av ז=z'ajin ח=X'et ט=t'et י=j'ud כ=k'af ך=k'af ל=l'amed מ=m'em ם=m'em נ=n'un ן=n'un
ס=s'ameX ע='ajin פ=p'ej ף=p'ej צ=ts'adi ץ=ts'adi ק=k'uf ר=R'ejS ש=S'in ת=t'av
היי=h'ej אוקיי=ok'ej אה='a נראה=niR?'e שאת=Se?'at אדוני=adon'i בן=b'en בזה=baz'e מזה=miz'e הזו=haz'o תן=t'en תהיה=tihj'e עליך=al'eXa
אליך=el'eXa מתי=mat'aj מקווה=mekav'e לבד=lev'ad לבדו=levad'o לבדך=levadX'a עלינו=al'enu ערב='eRev כסף=k'esef קשר=k'eSeR ולא=vel'o
אוהב=oh'ev הבאה=haba?'a ממנה=mim'ena שנינו=Sn'ejnu נמצאת=nimts'et חבל=Xav'al בעל=b'a?al שמו=Sm'o פני=pn'ej נשבע=niSb'a גר=g'aR שבע=S'eva
שבעה=Siv?'a עשרים=esR'im תדבר=tedab'eR צדק=ts'edek עתה=at'a לבין=lev'ejn שבת=Sab'at חופש=X'ofeS שמים=Sam'ajim נורה=nuR'a איי='aj
כולל=kol'el אתו=it'o מחלקת=maXl'eket אושר='oSeR גדל=gad'al לאחר=le?aX'aR מאחר=me?aX'aR אין='ejn בין=b'ejn בלי=bl'i מלאה=mele?'a
אחלה=aXl'a אמנות=oman'ut עצמה=atsm'a דלק=d'elek תורה=toR'a מאי=m'aj מלח=m'elaX לחם=l'eXem חיפה=Xejf'a כיפה=kip'a יכולתי=jaX'olti
יומיום=jomj'om שהם=Seh'em שבו=Seb'o באמצעות=be?emtsa?'ut יהוה=adon'aj
סיימתי=sij'amti סיימנו=sij'amnu סיימת=sij'amta הסתיימה=histajm'a מסוגלת=mesug'elet מחבב=meXab'ev מחבבת=meXab'evet מיוחדת=mejuX'edet
מיוחדים=mejuXad'im מסוימת=mesuj'emet מסוימים=mesujam'im מצוינת=metsuj'enet מדויק=meduj'ak אחריו=aXaR'av אחריי=aXaR'aj אחריך=aXaR'eXa
אחרייך=aXaR'ajiX אחריה=aXaR'eha אחרינו=aXaR'ejnu אחריהם=aXaRejh'em עיניי=ejn'aj בעיניי=be?ejn'aj בעינייך=be?ejn'ajiX בגללך=biglalX'a
מסתבר=mistab'eR להתרחק=lehitRaX'ek להתעסק=lehit?as'ek מתעסק=mit?as'ek להעיד=leha?'id להבחין=lehavX'in להטריד=lehatR'id לסגת=las'eget
יכולנו=jaX'olnu נאלץ=ne?el'ats נאלצתי=ne?el'atsti עוסק=os'ek גוסס=gos'es תוכניות=toXnij'ot קריירה=kaRj'eRa ציוד=tsij'ud
פירות=pejR'ot צעדים=tse?ad'im סיגריות=sigaRj'ot קורבנות=koRban'ot חודשיים=XodS'ajim טביעות=tvi?'ot יריות=jeRij'ot חבורת=XavuR'at
אשתי=iSt'i אישתי=iSt'i אישתו=iSt'o אישתך=iStX'a הוריי=hoR'aj חבריי=XaveR'aj רבותיי=Rabot'aj גבירותיי=gviRot'aj ברכותיי=biRXot'aj
עזרתך=ezRatX'a טובת=tov'at מבחינתי=mibXinat'i מתישהו=mat'ajSehu איזשהו=ezeSeh'u אודות=od'ot לפתע=lef'eta בבירור=beveR'uR איזור=ez'oR
עייפה=ajef'a נקייה=nekij'a יפהפייה=jefejfij'a מטופש=metup'aS מסריח=masR'iaX עצבנית=atsban'it מרושע=meRuS'a מרתק=meRat'ek
נואש=no?'aS רשאי=RaS'aj מבוסס=mevus'as מוזמן=muzm'an מוכרחה=muXRaX'a מקצועי=miktso?'i נוכחי=noXeX'i אחורית=aXoR'it טכנית=t'eXnit
רפואית=Refu?'it חוקית=Xuk'it מיידית=mijad'it חופשיים=XofSij'im מניע=men'ia ערובה=aRub'a סקס=s'eks דייט=d'ejt פארק=p'aRk
טרמפ=tR'emp עיוות=iv'ut אכזריות=aXzaRij'ut כמות=kam'ut כרוב=kR'uv מספר=misp'aR עז='ez חמור=Xam'oR מפרק=mifR'ak קולג'=k'oledZ ניו=nj'u יורק=j'oRk התברר=hitbaR'eR לחלק=leXal'ek מתה=met'a מהנה=mehan'e שים=s'im שמי=Sm'i
שאל=Sa?'al יחידי=jeXid'i לכי=leX'i לחוות=laXav'ot לחוצה=leXuts'a לידי=lejad'i לגדול=ligd'ol לנקום=link'om לייצר=lejats'eR להלחם=lehilaX'em
לאנס=le?en'es לעצבן=le?atsb'en עצמנו=atsm'enu כדאי=ked'aj אוכל='oXel שאוכל=Se?uX'al כשאת=kSe?'at האלה=ha?'ele האלו=ha?'elu הסופרת=hasof'eRet משם=miS'am לשם=leS'am ששם=SeS'am סמל=s'emel שריף=SeR'if תקרה=tikR'a תעלה=te?al'a""".split())
FIXED["כל כך"] = "k'ol k'aX"


def letters(word):
    """[harf, noktalar]; ünlü yerine geçen vav önceki harfin ünlüsü olur ("O", "U")."""
    out = []
    for m in re.findall(f"[א-ת][{MARKS}']*", word):
        if m[0] == "ו" and not out and DAGESH in m and not set(m) & {*VOWEL, SHVA}:
            out.append(["א", "U"])
            continue
        bare = out and not set(out[-1][1]) & {*VOWEL, SHVA}
        if m[0] == "ו" and bare and HOLAM in m:
            out[-1][1] += "O"
        elif m[0] == "ו" and bare and DAGESH in m and not set(m) & {*VOWEL, SHVA}:
            out[-1][1] += "U"
        else:
            out.append([m[0], m[1:]])
    return out


def pointed(word, tags=frozenset(), weak=False, short=False):
    """Noktalı biçim -> fonemler. weak: üçüncü kökü he olan eylem (kanú, kámu değil); short: kapalı hecede kamats "o" (khodshí)."""
    word = letters(word)
    out, before = [], ""  # [fonem, ünlü işareti], önceki harfin ünlüsü
    for i, (c, marks) in enumerate(word):
        vowel = next((m for m in marks if m in VOWEL), "")
        following, after = word[i + 1] if i + 1 < len(word) else ("", "")
        sound = GERESH.get(c, LETTER[c]) if "'" in marks else HARD[c] if DAGESH in marks and c in HARD else "s" if SIN in marks else LETTER[c]
        if not vowel and SHVA not in marks and (c in "אה" or c == "י" and not DAGESH in marks and (
                before in (HIRIQ, SEGOL) or before == QAMATS and following == "ו")):
            continue
        if not following and vowel == PATAH and c in "חעה" and out:  # çalınmış patah: rúakh
            out += [["a", ""]] + [["X", ""]] * (c == "ח")
            continue
        if vowel == "\u05b1" and c == "ח" and i == 1 and word[0][0] in "הנ":
            vowel = ""  # hekhlít, nekhnák
        if vowel:
            if sound != "?" or out:
                out.append([sound, ""])
            out.append(["o" if vowel == QAMATS and (HATAF_O in after or short and SHVA in after) else VOWEL[vowel], vowel])
        elif sound != "?":
            out.append([sound, ""])
            if SHVA in marks and following:
                loan = not tags & VERB and following in "רל" and c in "בגדטכפקת"
                spoken = following in "אעה" or c in "ילמנרו" or c == "ת" and "future" in tags if i == 0 else before == SHVA and not loan
                if spoken or following == c:
                    out.append(["e", SHVA])
        before = vowel or (SHVA if SHVA in marks else "")
    vowels = [k for k, (_, mark) in enumerate(out) if mark]
    if not vowels:
        return None
    stress = vowels[-1]
    if len(vowels) > 1:
        (c, marks), (c1, marks1) = word[-1], word[-2]
        last, prev = out[stress][1], out[vowels[-2]][1]
        full = prev not in (SHVA, "\u05b1", "\u05b2", HATAF_O) and stress - vowels[-2] <= 2
        closed = stress < len(out) - 1 or c in "עא"
        guttural = {c, c1} & set("חעה")
        if (full and closed and (
                last == SEGOL and (prev in (SEGOL, TSERE, HOLAM, *"OU" * (c == "ת")) or prev == QAMATS and c1 == "ו")  # kélev, bóker, -éret, mávet
                or last == PATAH and guttural and prev in (PATAH, SEGOL, TSERE, HOLAM, *"OU" * (c == "ת")) and not tags & VERB  # náar, tsémakh
                or last == HIRIQ and prev == PATAH and c1 == "י" and HIRIQ in marks1)  # báyit
                or c == "ך" and QAMATS in marks and c1 == "י" and not marks1  # -ékha
                or c == "ה" and QAMATS in marks and c1 == "י" and not marks1  # -éha
                or "first-person" in tags and ("past" in tags or c == "נ" and "U" in marks)  # -ti, -nu
                or {"past", "second-person", "singular", "masculine"} <= tags  # -ta
                or tags & VERB and "plural" in tags and c1 == "נ" and c == "ה"  # -na
                or tags & VERB and tags & {"plural", "feminine"} and full and not weak and stress == len(out) - 1
                and (last in ("U", HIRIQ) or last == QAMATS and c == "ה")):  # kámu, hizmínu
            stress = vowels[-2]
    return "".join("'" * (k == stress) + sound for k, (sound, _) in enumerate(out))


def roman(text, word, pos):
    """Wiktionary yazı çevrimi ("yeladím") -> fonemler; bilimsel (Tiberya) çevrimde None."""
    text = unicodedata.normalize("NFD", text.lower().strip("-.!?")).replace("\u0301", "^")
    text = unicodedata.normalize("NFC", text)
    if re.search("[צץ]['׳]", word):
        text = text.replace("ch", "tsh")
    text = re.sub("|".join(a for a, _ in ROMAN), lambda m: dict(ROMAN)[m[0]], text)
    # Sözcük başı şva: be'ayá, medabér, beséder; ama sfarád, zmán.
    if m := re.match(r"([^aeiou'^]+?)'(?=(.))|[jlmnR](?=[^aeiou'^])", text):
        spoken = m[2] is None or m[2] in "aeiou" or m[1] in list("jlmnRv") or m[1] == "b" and pos in ("adv", "prep", "prep_phrase", "intj")
        text = (m[1] or m[0]) + "e" * spoken + "'" + text[m.end():]
    text = re.sub(r"([^aeiou'^])'(?=\1)", r"\1e", text)  # konenút
    text = re.sub(r"([^aeiou^])\1", r"\1", text)
    text = re.sub(r"([^aeiou'^](?<!t)[^aeiou'^])'(?=[aeiou])", r"\1e'", text)  # yisre'elí
    if not re.fullmatch(r"[abdefghijklmnoprstuvzSXZR'^]+", text) or not re.search("[aeiou]", text):
        return None
    text = re.sub(r"'(?![aeiou])|^'", "", text).replace("'", "?")
    text = re.sub(r"([aeou]\^?)i(?!\^)", r"\1j", text).removesuffix("h")
    if "^" not in text:
        if len(re.findall("[aeiou]", text)) > 1:
            return None
        text = re.sub("([aeiou])", r"\1^", text)
    return re.sub(r"([aeiou])\^", r"'\1", text[:text.rindex("^")].replace("^", "") + text[text.rindex("^"):])


def full_spelling(word):
    """Noktalı biçimin noktasız metindeki tam yazımı: dibér -> דיבר, shulkhán -> שולחן."""
    out, word = "", letters(word)
    for i, (c, marks) in enumerate(word):
        following, after = word[i + 1] if i + 1 < len(word) else ("", "")
        middle = 0 < i < len(word) - 1 and not set(marks) & set("OU") and SHVA not in marks
        out += c * (1 + (c == "ו" and 0 < i < len(word) - 1 or c == "י" and middle and HIRIQ not in marks and not set(word[i - 1][1]) & {HIRIQ, "U", "O"}))
        if set(marks) & {HOLAM, QUBUTS, "O", "U"}:
            out += "ו"
        elif following not in ("", "י") and (HIRIQ in marks and (DAGESH in after or SHVA not in after) or TSERE in marks and QAMATS in after):
            out += "י"
    return out


def weight(tags, pos):
    """Maddenin biçimleri arasında bu biçim ne kadar beklenir."""
    if tags & {"canonical", "infinitive", "error-unrecognized-form"}:  # sonuncusu çekim tablosundaki mastar
        return 0.4 if pos == "verb" and "canonical" in tags else 1
    if tags & {"possessed-form", "pausal", "alternative"} or tags & {"future", "imperative"} and "plural" in tags and not tags & {"masculine"}:
        return 0.03
    return 0.1 if tags & {"construct", "imperative"} or "second-person" in tags and "masculine" not in tags else 0.4


def prior(entry):
    """Eş yazımlı maddeler arasında ön olasılık: işlev sözcükleri önde; özel ad, edilgen, eski, eksik yazım arkada."""
    dated = all(re.search(r"defective spelling|archaic|obsolete|[Mm]isspelling|\brare\b|Biblical", " ".join(s.get("glosses", []) + s.get("tags", [])))
                for s in entry["senses"])
    heads = " ".join(h["name"] + " " + h["expansion"] for h in entry.get("head_templates", []))
    return ((20 if entry["pos"] in ("adv", "prep", "conj", "pron", "det", "particle") else 0.2 if entry["pos"] == "name" else 1)
            * (0.1 if dated else 1)
            * (0.3 if re.search(r"(verb|noun|adj) form|(nif'al|pu'al|huf'al|hof'al) construction", heads) else 1))


bare = lambda word: re.sub(f"[{MARKS}]", "", word)

found = collections.defaultdict(dict)  # yazım -> {(madde, okunuş): ağırlık}
marked = {}  # noktalı biçim -> okunuş
chance = []
entries, known = [], {}  # known: noktalı biçim -> yazı çevriminden okunuş
phrases = {}  # "bet séfer": tamlamada ilk sözcüğün okunuşu değişir
with open(sys.argv[1], encoding="utf-8") as f:
    for entry in map(json.loads, f):
        head = entry["word"].replace("׳", "'").replace("״", '"').strip("־")
        if entry["pos"] in ("character", "symbol", "root", "suffix", "prefix", "punct"):
            continue
        forms = [(unicodedata.normalize("NFC", x["form"]).replace("׳", "'").strip("־"), frozenset(x.get("tags", []))) for x in entry.get("forms", [])]
        romans = [x for x, tags in forms if tags == {"romanization"}]
        if " " in head:
            parts = [roman(x, head, "") for x in romans[0].split()] if romans else []
            if re.fullmatch("[א-ת'\" ]+", head) and all(parts) and len(parts) == len(head.split()):
                phrases.setdefault(head, " ".join(parts))
            continue
        lemma = next((r for x in romans if (r := roman(x, head, entry["pos"]))), None)
        canon = next((x for x, tags in forms if "canonical" in tags), "")
        if lemma and canon.startswith("ה") and not head.startswith("ה"):
            lemma = None  # yalnız belirtme ekli biçim çevrilmiş (hakótev)
        elif lemma and bare(canon) != canon:
            known.setdefault(canon, lemma)
        chance.append(prior(entry))
        entries.append((head, entry["pos"], lemma, forms))

for number, (head, pos, lemma, forms) in enumerate(entries):
    weak, short = head.endswith("ה"), bool(lemma and re.match("[^aeiu]*o", lemma))
    loan = lemma and re.search("'.*[^aeiou']a$", lemma) and head[-1] in "אה"  # televízya
    for word, tags in [(head, frozenset(["canonical"]))] + forms:
        if not re.fullmatch(f"[א-ת][א-ת{MARKS}'\"]*", word) or tags & {"class", "definite", "negative", "romanization"} or len(word) > 40:
            continue
        canonical = "canonical" in tags
        dotted = bare(word) != word
        reading = canonical and lemma or dotted and (known.get(word) or pointed(word, tags, weak, short))
        if not reading:
            continue
        if loan and not canonical:  # vurgu çoğulda yerinde kalır: televízyot
            stem, at, plain = lemma.replace("'", "")[:-1], lemma.index("'"), reading.replace("'", "")
            if plain.startswith(stem):
                reading = plain[:at] + "'" + plain[at:]
        if dotted:
            marked.setdefault(word, reading)
        full = head if canonical else full_spelling(word) if dotted else word
        for spelling in {bare(word), full, full_spelling(word) if dotted else word}:
            # Eksik yazım (דבר = dibér) noktasız metinde seyrektir.
            w = weight(tags, pos) * (1 if spelling == full else 0.05)
            found[spelling][number, reading] = max(found[spelling].get((number, reading), 0), w)

total = collections.Counter()  # maddenin biçim ağırlıkları toplamı
for candidates in found.values():
    for (lexeme, _), w in candidates.items():
        total[lexeme] += w
INFLECTED = {"noun", "adj", "name", "verb"}
for lexeme in total:  # çekim tablosu eksik olan sözcük kayırılmasın
    total[lexeme] = max(total[lexeme], 8)

# Beklenti-büyütme: her maddenin sıklığı, bütün biçimlerinin (ön ekliler dahil) sayımından kestirilir.
PREFIX = {"ה": 0.3, "ו": 0.1, "ב": 0.15, "ל": 0.15, "ש": 0.05, "מ": 0.03, "כ": 0.02}
counts = []
with open(sys.argv[2], encoding="utf-8") as f:
    for word, count in map(str.split, f):
        candidates = [(lexeme, reading, w) for (lexeme, reading), w in found.get(word, {}).items()]
        candidates += [(lexeme, None, w * PREFIX[word[0]]) for (lexeme, _), w in found.get(word[1:], {}).items()
                       if word[0] in PREFIX and len(word) > 2 and entries[lexeme][1] in INFLECTED and (entries[lexeme][1] != "verb" or word[0] in "וש")]
        if candidates:
            counts.append((int(count), word, candidates))
frequency = collections.Counter({lexeme: chance[lexeme] for lexeme in total})
score = lambda c: frequency[c[0]] * c[2] / total[c[0]]
for _ in range(10):
    share = collections.Counter({lexeme: chance[lexeme] / 100 for lexeme in total})
    for count, _, candidates in counts:
        scores = [score(c) for c in candidates]
        for c, s in zip(candidates, scores):
            share[c[0]] += count * s / sum(scores)
    frequency = share
frequency = {lexeme: f * chance[lexeme] for lexeme, f in frequency.items()}
prefixed = {word: max((score(c) for c in candidates if c[1] is None), default=0) for _, word, candidates in counts}

words, definite = {}, {}
for spelling, candidates in found.items():
    scores, nominal = collections.Counter(), collections.Counter()
    for (lexeme, reading), w in candidates.items():
        scores[reading] += score((lexeme, reading, w)) * w * (1 if w == 1 else 0.4)  # kartta çoğunlukla yalın biçim yazar
        if entries[lexeme][1] in ("noun", "adj", "num"):
            nominal[reading] += score((lexeme, reading, w)) * w
    reading = scores.most_common(1)[0][0]
    if nominal and reading not in nominal and spelling not in FIXED:  # belirtme eki yalnız ada gelir: im "ile", ama ha'ám "halk"
        noun = nominal.most_common(1)[0][0]
        definite["ה" + spelling] = "ha" + "?" * (noun[0] in "'aeiou") + noun
    if max(score((lexeme, reading, w)) * w for (lexeme, reading), w in candidates.items()) < prefixed.get(spelling, 0):
        continue  # ön ek + sözcük daha olası (הגבר): uygulama kuralla çözer
    words[spelling] = reading
words = definite | words | FIXED
words |= {k: v for k, v in phrases.items() if v != " ".join(words.get(w, "") for w in k.split())}

ONES = "'efes aX'at St'ajim Sal'oS aRb'a Xam'eS S'eS S'eva Sm'one t'eSa 'eseR".split()
TEENS = "'eseR aX'at?esRe St'ejm?esRe Sl'oS?esRe aRb'a?esRe Xam'eS?esRe S'eS?esRe Sv'a?esRe Smon'e?esRe tS'a?esRe".split()
TENS = "_ _ esR'im SloS'im aRba?'im XamiS'im SiS'im Siv?'im Smon'im tiS?'im".split()
CONSTRUCT = "_ _ _ Sl'oSet aRb'a?at Xam'eSet S'eSet Siv?'at Smon'at tiS?'at".split()


def number(n):
    """Dişil sayma sayısı (saat, yıl, tek başına rakam)."""
    parts = []
    if n >= 1000:
        t, n = divmod(n, 1000)
        parts.append(["'elef", "alp'ajim"][t - 1] if t < 3 else CONSTRUCT[t] + " alaf'im")
    if n >= 100:
        h, n = divmod(n, 100)
        parts.append(["me?'a", "mat'ajim"][h - 1] if h < 3 else ONES[h] + " me?'ot")
    if n >= 20:
        parts.append(TENS[n // 10])
        n %= 10
    if n or not parts:
        parts.append(TEENS[n - 10] if n > 9 else ONES[n])
    return " ".join(parts[:-1] + ["ve" + parts[-1]] if len(parts) > 1 else parts)


words |= {str(n): number(n) for n in range(10000)}

# Noktalı yazım yalnız noktasız hâlinden farklı okunuyorsa ayrı satır olur; noktalar uygulamadaki gibi sıralanır.
for word, reading in marked.items():
    if words.get(bare(word)) != reading:
        words[re.sub(f"[{MARKS}]+", lambda m: "".join(sorted(m[0])), word)] = reading

# espeak bilmediği fonemi sessizce atlar: her birini tek tek söylet.
for ph in {*LETTER.values(), *HARD.values(), *GERESH.values()} - {"?"} | set("aeiou"):
    said = subprocess.run(["espeak-ng", "-v", "he", "-q", "-x", f"[[{ph}]]"], capture_output=True, text=True).stdout.strip()
    assert said.replace("'", "") == ph, (ph, said)

text = "".join(f"{word}\t{words[word]}\n" for word in sorted(words))
pathlib.Path(sys.argv[3]).write_bytes(gzip.compress(text.encode(), 9, mtime=0))
print(len(words), "sözcük", len(text.encode()), "bayt")
