import type { UiLang } from "../../lib/i18n";

export interface Tactic {
  id: string;
  icon: string;
  title: string;
  why: string;
  steps: string[];
}

const trTactics: Tactic[] = [
  {
    id: "feynman",
    icon: "🧑‍🏫",
    title: "Feynman Tekniği",
    why: "Anlatamadığın yer, anlamadığın yerdir. Sade dil boşlukları hemen ele verir.",
    steps: [
      "Konunun adını boş bir sayfanın tepesine yaz.",
      "Onu hiç bilmeyen birine (bir penguene mesela) sade cümlelerle anlat.",
      "Takıldığın ya da jargonla geçiştirdiğin yeri işaretle.",
      "Yalnızca o yeri kaynaktan çalış, sonra baştan ve daha kısa anlat.",
    ],
  },
  {
    id: "recall",
    icon: "🧠",
    title: "Aktif Hatırlama",
    why: "Tekrar okumak tanıdıklık hissi verir; kapalı kitapla hatırlamaya çalışmak ise belleği güçlendirir.",
    steps: [
      "Bir bölümü oku ve kitabı kapat.",
      "Aklında kalanları bakmadan yaz ya da yüksek sesle söyle.",
      "Kitabı aç, eksikleri farklı renkle tamamla.",
      "Eksiklerden 3 soru üret; yarın önce onları yanıtla.",
    ],
  },
  {
    id: "fsrs",
    icon: "🗓️",
    title: "FSRS Aralıklı Tekrar Bilimi",
    why: "Unutma eğrisi zamanla düşer. FSRS her kartın zorluk ve kalıcılığını izleyip tekrarı unutmaya yakın ana koyar.",
    steps: [
      "Kartı küçük tut: bir kart, tek bilgi.",
      "Cevabı görmeden önce gerçekten söylemeyi dene.",
      "Dürüst puanla: hatırlayamadıysan “Tekrar” bir hata değil, veridir.",
      "Her gün bekleyenleri bitirmeye çalış; kısa ve düzenli, uzun ve seyrekten iyidir.",
    ],
  },
  {
    id: "math",
    icon: "∫",
    title: "Matematik & İntegral Problem Stratejisi",
    why: "Problem çözmek bir arama işidir; sistemli aramak boş bakmaktan hızlıdır.",
    steps: [
      "Verilenleri, isteneni ve tanım kümesini yaz; mümkünse çiz.",
      "İntegralde sırayla dene: sadeleştir, değişken değiştir (u), kısmi integral, basit kesirler, trigonometrik dönüşüm.",
      "Tıkandıysan daha kolay bir özel durumu çöz.",
      "Sonucu denetle: türevini al, sınır değerleri ve birimleri kontrol et.",
      "Çözümü kapatıp ertesi gün baştan yap.",
    ],
  },
  {
    id: "exam",
    icon: "🌡️",
    title: "Sınav Haftası Entropi Kontrolü",
    why: "Plansız hafta kendiliğinden dağılır. Düzeni korumak için küçük ama sürekli iş gerekir.",
    steps: [
      "Sınavları takvime yaz; yakınlığa ve eksiğine göre sırala.",
      "Güne en fazla 3 ana hedef koy.",
      "Konuları karıştırarak çalış ve eski sınav sorularını süreli çöz.",
      "Uykudan kısma: bellek uykuda pekişir.",
      "Son akşam yeni konu açma; hata listeni gözden geçir.",
    ],
  },
  {
    id: "friction",
    icon: "🧊",
    title: "Statik Sürtünmeyi Yenme: 2 Dakika Kuralı",
    why: "Durgun cismi harekete geçirmek, hareket halindekini sürdürmekten zordur. Başlangıcı küçült.",
    steps: [
      "İşin yalnızca 2 dakikalık ilk adımını seç: sayfayı aç, başlığı yaz, bir soruyu oku.",
      "2 dakikalık sayaç kur ve yalnızca onu yap.",
      "Süre bitince bırakmak serbest.",
      "Devam etmek istiyorsan 25 dakikalık bir Pomodoro başlat.",
    ],
  },
];

const enTactics: Tactic[] = [
  {
    "id": "feynman",
    "icon": "🧑‍🏫",
    "title": "Feynman Technique",
    "why": "Where you can't explain it is where you don't understand it. Plain language exposes the gaps immediately.",
    "steps": [
      "Write the topic name at the top of a blank page.",
      "Explain it in simple sentences to someone who knows nothing about it (a penguin, say).",
      "Mark where you got stuck or hid behind jargon.",
      "Study only that part from the source, then explain again from the start, shorter."
    ]
  },
  {
    "id": "recall",
    "icon": "🧠",
    "title": "Active Recall",
    "why": "Re-reading feels familiar; trying to remember with the book closed is what strengthens memory.",
    "steps": [
      "Read a section and close the book.",
      "Write or say aloud what you remember without looking.",
      "Open the book and fill the gaps in a different colour.",
      "Turn the gaps into 3 questions; answer them first tomorrow."
    ]
  },
  {
    "id": "fsrs",
    "icon": "🗓️",
    "title": "The Science of FSRS Spaced Repetition",
    "why": "The forgetting curve drops over time. FSRS tracks each card's difficulty and stability and schedules the review near the moment you'd forget.",
    "steps": [
      "Keep cards small: one card, one fact.",
      "Really try to say the answer before you look.",
      "Rate honestly: if you couldn't recall it, “Again” is not a failure, it's data.",
      "Try to clear the due cards every day; short and regular beats long and rare."
    ]
  },
  {
    "id": "math",
    "icon": "∫",
    "title": "Math & Integral Problem Strategy",
    "why": "Solving a problem is a search; searching systematically is faster than staring.",
    "steps": [
      "Write down what is given, what is asked and the domain; sketch it if you can.",
      "For integrals try in order: simplify, substitution (u), integration by parts, partial fractions, trigonometric substitution.",
      "Stuck? Solve an easier special case.",
      "Check the result: differentiate it, test boundary values and units.",
      "Close the solution and redo it from scratch the next day."
    ]
  },
  {
    "id": "exam",
    "icon": "🌡️",
    "title": "Exam Week Entropy Control",
    "why": "A week without a plan falls apart on its own. Keeping order takes small but continuous work.",
    "steps": [
      "Put the exams in the calendar; sort them by closeness and by your gaps.",
      "Set at most 3 main goals per day.",
      "Interleave topics and solve past exams against the clock.",
      "Don't cut sleep: memory consolidates while you sleep.",
      "Don't open new topics the last evening; go over your mistake list."
    ]
  },
  {
    "id": "friction",
    "icon": "🧊",
    "title": "Beating Static Friction: the 2-Minute Rule",
    "why": "Getting a resting body moving is harder than keeping it moving. Shrink the start.",
    "steps": [
      "Pick only the first 2-minute step: open the page, write the title, read one question.",
      "Set a 2-minute timer and do only that.",
      "When time is up you are free to stop.",
      "If you want to continue, start a 25-minute Pomodoro."
    ]
  }
];

const deTactics: Tactic[] = [
  {
    "id": "feynman",
    "icon": "🧑‍🏫",
    "title": "Feynman-Methode",
    "why": "Was du nicht erklären kannst, hast du nicht verstanden. Einfache Sprache deckt die Lücken sofort auf.",
    "steps": [
      "Schreib den Namen des Themas oben auf ein leeres Blatt.",
      "Erkläre es in einfachen Sätzen jemandem, der nichts davon weiß (zum Beispiel einem Pinguin).",
      "Markiere die Stelle, an der du hängst oder dich hinter Fachwörtern versteckst.",
      "Lerne nur diese Stelle aus der Quelle und erkläre dann alles noch einmal, kürzer."
    ]
  },
  {
    "id": "recall",
    "icon": "🧠",
    "title": "Aktives Erinnern",
    "why": "Erneutes Lesen fühlt sich vertraut an; erst das Erinnern bei geschlossenem Buch stärkt das Gedächtnis.",
    "steps": [
      "Lies einen Abschnitt und klapp das Buch zu.",
      "Schreib oder sag laut, was hängen geblieben ist, ohne nachzusehen.",
      "Öffne das Buch und ergänze die Lücken in einer anderen Farbe.",
      "Mach aus den Lücken 3 Fragen und beantworte sie morgen zuerst."
    ]
  },
  {
    "id": "fsrs",
    "icon": "🗓️",
    "title": "Die Wissenschaft hinter FSRS",
    "why": "Die Vergessenskurve sinkt mit der Zeit. FSRS verfolgt Schwierigkeit und Stabilität jeder Karte und legt die Wiederholung kurz vor das Vergessen.",
    "steps": [
      "Halte Karten klein: eine Karte, eine Information.",
      "Versuch wirklich, die Antwort zu sagen, bevor du sie siehst.",
      "Bewerte ehrlich: Wenn du es nicht wusstest, ist „Nochmal“ kein Fehler, sondern Daten.",
      "Arbeite die fälligen Karten täglich ab; kurz und regelmäßig schlägt lang und selten."
    ]
  },
  {
    "id": "math",
    "icon": "∫",
    "title": "Strategie für Mathe- & Integralaufgaben",
    "why": "Eine Aufgabe zu lösen ist eine Suche; systematisch suchen geht schneller als starren.",
    "steps": [
      "Notiere Gegebenes, Gesuchtes und Definitionsbereich; skizziere, wenn möglich.",
      "Bei Integralen der Reihe nach: vereinfachen, substituieren (u), partielle Integration, Partialbrüche, trigonometrische Substitution.",
      "Steckst du fest, löse einen leichteren Spezialfall.",
      "Prüfe das Ergebnis: ableiten, Randwerte und Einheiten testen.",
      "Schließ die Lösung und rechne sie am nächsten Tag neu."
    ]
  },
  {
    "id": "exam",
    "icon": "🌡️",
    "title": "Entropie-Kontrolle in der Prüfungswoche",
    "why": "Eine Woche ohne Plan zerfällt von selbst. Ordnung braucht kleine, aber stetige Arbeit.",
    "steps": [
      "Trag die Prüfungen in den Kalender ein; sortiere nach Nähe und Lücken.",
      "Setz dir höchstens 3 Hauptziele pro Tag.",
      "Mische die Themen und löse alte Klausuren auf Zeit.",
      "Spar nicht am Schlaf: Das Gedächtnis festigt sich im Schlaf.",
      "Am letzten Abend nichts Neues anfangen; geh deine Fehlerliste durch."
    ]
  },
  {
    "id": "friction",
    "icon": "🧊",
    "title": "Haftreibung besiegen: die 2-Minuten-Regel",
    "why": "Einen ruhenden Körper in Bewegung zu setzen ist schwerer, als ihn in Bewegung zu halten. Mach den Anfang kleiner.",
    "steps": [
      "Nimm nur den ersten 2-Minuten-Schritt: Seite öffnen, Überschrift schreiben, eine Frage lesen.",
      "Stell einen 2-Minuten-Timer und tu nur das.",
      "Wenn die Zeit um ist, darfst du aufhören.",
      "Wenn du weitermachen willst, starte einen 25-Minuten-Pomodoro."
    ]
  }
];

export const TACTICS: Record<UiLang, Tactic[]> = { en: enTactics, tr: trTactics, de: deTactics };
