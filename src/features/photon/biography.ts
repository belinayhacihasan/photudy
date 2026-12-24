// Dr. Pengino Po Photon'un tamamen kurgusal biyografisi. Gerçek bilim insanlarıyla anılar hayal ürünüdür.
import type { UiLang } from "../../lib/i18n";

const trBio = {
  name: "Dr. Pengino Po Photon",
  title: "Ph.D. — Teorik Fizik & Foton Mekaniği",
  badges: ["ETH Zürich B.Sc.", "Caltech Ph.D.", "QED & Foton Mekaniği"],
  timeline: [
    {
      stage: "Lisans (B.Sc.)",
      place: "ETH Zürich — Teorik Fizik ve Matematik",
      story: "Einstein'ın eski koridorlarında karnının üstünde kayarak dolaştı. İlk makalesini buzulların termodinamiği üzerine yazdı.",
    },
    {
      stage: "Doktora (Ph.D.)",
      place: "Caltech (California Institute of Technology) — Kuantum Elektrodinamiği (QED) & Foton Momentum Dinamiği",
      story: "Tez: “Küçük Kanatlarla Büyük Kuantum Sıçramaları: Öğrenme Entropisi Üzerine”.",
    },
    {
      stage: "Bugün",
      place: "Photudy Çalışma Odası",
      story: "Rafının önünde oturur; tıkanan öğrencilere momentum, sıcak çay ve 2 dakikalık mikro görev verir.",
    },
  ],
  friends: [
    {
      who: "Richard Feynman ile yılları",
      story: "Caltech'te aynı koridorda ofis komşusuydular. Akşamları Richard bongo çalarken peçetelere Feynman diyagramları çizdiler.",
      quoteIntro: "Birlikte şakayla teste soktukları söz:",
      quote: "Bir konuyu 5 yaşındaki bir penguene anlatamıyorsan gerçekten anlamamışsındır!",
    },
    {
      who: "Albert Einstein ile dostluğu",
      story: "Princeton ziyaretlerinde saatlerce sıcak çay eşliğinde izafiyet, zaman algısı ve sınav haftası zaman genişlemesi üzerine sohbet ettiler.",
      quoteIntro: "O sohbetlerden aklında kalan:",
      quote: "Zaman görecelidir ama ödev teslim tarihi sabittir!",
    },
  ],
  shelf: [
    { side: "Solunda", books: ["Kuantum Fiziği I", "Kuantum Fiziği II"] },
    { side: "Sağında", books: ["Ali Nesin — Önermeler Mantığı", "Ali Nesin — Sezgisel Kümeler Kuramı"] },
  ],
  interests: ["Foton momentumu", "Entropi yönetimi", "Kuantum tünelleme ile erteleme bariyerini aşma", "Balık krakeri", "Soğuk havada sıcak çay"],
  motto: "Statik sürtünme kinetikten büyüktür — sadece ilk 2 dakikayı aş, gerisini momentum halleder!",
  note: "Dr. Pengino Po Photon kurgusal bir karakterdir. Diplomaları, anıları ve Feynman & Einstein ile dostlukları hayal ürünüdür; gerçek biyografik bilgi değildir.",
};

type Biography = typeof trBio;

const enBio: Biography = {
  "name": "Dr. Pengino Po Photon",
  "title": "Ph.D. — Theoretical Physics & Photon Mechanics",
  "badges": [
    "ETH Zürich B.Sc.",
    "Caltech Ph.D.",
    "QED & Photon Mechanics"
  ],
  "timeline": [
    {
      "stage": "Undergraduate (B.Sc.)",
      "place": "ETH Zürich — Theoretical Physics and Mathematics",
      "story": "He slid on his belly down Einstein's old corridors. His first paper was on the thermodynamics of glaciers."
    },
    {
      "stage": "Doctorate (Ph.D.)",
      "place": "Caltech (California Institute of Technology) — Quantum Electrodynamics (QED) & Photon Momentum Dynamics",
      "story": "Thesis: “Big Quantum Leaps with Small Wings: On Learning Entropy”."
    },
    {
      "stage": "Today",
      "place": "Photudy study room",
      "story": "He sits in front of his shelf and hands stuck students momentum, hot tea and 2-minute micro tasks."
    }
  ],
  "friends": [
    {
      "who": "His years with Richard Feynman",
      "story": "They were office neighbours on the same corridor at Caltech. In the evenings Richard played bongos while they drew Feynman diagrams on napkins.",
      "quoteIntro": "The line they jokingly put to the test together:",
      "quote": "If you can't explain a topic to a 5-year-old penguin, you haven't really understood it!"
    },
    {
      "who": "His friendship with Albert Einstein",
      "story": "On visits to Princeton they talked for hours over hot tea about relativity, the perception of time and exam-week time dilation.",
      "quoteIntro": "What stayed with him from those talks:",
      "quote": "Time is relative, but the homework deadline is fixed!"
    }
  ],
  "shelf": [
    {
      "side": "On his left",
      "books": [
        "Quantum Physics I",
        "Quantum Physics II"
      ]
    },
    {
      "side": "On his right",
      "books": [
        "Ali Nesin — Propositional Logic",
        "Ali Nesin — Naive Set Theory"
      ]
    }
  ],
  "interests": [
    "Photon momentum",
    "Entropy management",
    "Tunnelling through the procrastination barrier",
    "Fish crackers",
    "Hot tea in cold weather"
  ],
  "motto": "Static friction is greater than kinetic — just get past the first 2 minutes, momentum does the rest!",
  "note": "Dr. Pengino Po Photon is a fictional character. His degrees, memories and friendships with Feynman & Einstein are imaginary; this is not real biographical information."
};

const deBio: Biography = {
  "name": "Dr. Pengino Po Photon",
  "title": "Ph.D. — Theoretische Physik & Photonenmechanik",
  "badges": [
    "ETH Zürich B.Sc.",
    "Caltech Ph.D.",
    "QED & Photonenmechanik"
  ],
  "timeline": [
    {
      "stage": "Bachelor (B.Sc.)",
      "place": "ETH Zürich — Theoretische Physik und Mathematik",
      "story": "Er rutschte bäuchlings durch Einsteins alte Flure. Seine erste Arbeit handelte von der Thermodynamik der Gletscher."
    },
    {
      "stage": "Promotion (Ph.D.)",
      "place": "Caltech (California Institute of Technology) — Quantenelektrodynamik (QED) & Photonen-Impulsdynamik",
      "story": "Dissertation: „Große Quantensprünge mit kleinen Flügeln: Über die Lernentropie“."
    },
    {
      "stage": "Heute",
      "place": "Photudy-Lernzimmer",
      "story": "Er sitzt vor seinem Regal und gibt feststeckenden Studierenden Momentum, heißen Tee und 2-Minuten-Aufgaben."
    }
  ],
  "friends": [
    {
      "who": "Die Jahre mit Richard Feynman",
      "story": "Am Caltech waren sie Büronachbarn auf demselben Flur. Abends spielte Richard Bongo, während sie Feynman-Diagramme auf Servietten zeichneten.",
      "quoteIntro": "Der Satz, den sie gemeinsam zum Spaß auf die Probe stellten:",
      "quote": "Wenn du etwas keinem 5-jährigen Pinguin erklären kannst, hast du es nicht wirklich verstanden!"
    },
    {
      "who": "Die Freundschaft mit Albert Einstein",
      "story": "Bei Besuchen in Princeton sprachen sie stundenlang bei heißem Tee über Relativität, Zeitempfinden und die Zeitdilatation in der Prüfungswoche.",
      "quoteIntro": "Was ihm davon im Gedächtnis blieb:",
      "quote": "Zeit ist relativ, aber die Abgabefrist ist fest!"
    }
  ],
  "shelf": [
    {
      "side": "Links von ihm",
      "books": [
        "Quantenphysik I",
        "Quantenphysik II"
      ]
    },
    {
      "side": "Rechts von ihm",
      "books": [
        "Ali Nesin — Aussagenlogik",
        "Ali Nesin — Naive Mengenlehre"
      ]
    }
  ],
  "interests": [
    "Photonenimpuls",
    "Entropiemanagement",
    "Die Aufschiebe-Barriere durchtunneln",
    "Fischcracker",
    "Heißer Tee bei Kälte"
  ],
  "motto": "Haftreibung ist größer als Gleitreibung — schaff nur die ersten 2 Minuten, den Rest erledigt das Momentum!",
  "note": "Dr. Pengino Po Photon ist eine erfundene Figur. Abschlüsse, Erinnerungen und die Freundschaften mit Feynman & Einstein sind Fantasie und keine echten biografischen Angaben."
};

export const BIOGRAPHY: Record<UiLang, Biography> = { en: enBio, tr: trBio, de: deBio };
