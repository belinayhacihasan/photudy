import type { UiLang } from "../../lib/i18n";

export type MoodId = "tired" | "overwhelmed" | "procrastinating" | "exam_stress" | "unfocused";

export interface MoodReply {
  action: string;
  text: string;
  micro: string;
}

export interface Mood {
  id: MoodId;
  label: string;
  icon: string;
  replies: MoodReply[];
}

const trMoods: Mood[] = [
  {
    id: "tired",
    label: "Yorgunum",
    icon: "😴",
    replies: [
      { action: "Yanına bir yastık gibi çöker.", text: "En düşük enerji seviyesi de kararlı bir seviyedir. Bugün zirve değil, küçük bir kuantum yeter.", micro: "Bir bardak su iç, sonra dünkü notunun tek bir sayfasına göz at." },
      { action: "Kanadıyla ışığı biraz kısar.", text: "Yorgun beyin suçlu değil, sinyal veriyor. Dinlenmek de deneyin bir parçası.", micro: "2 dakika gözlerini kapat ve yavaş nefes al; sonra tek bir flashcard çevir." },
      { action: "Termosundan soğuk balık çayı koyar.", text: "Feynman bile bazen yalnızca tabak seyretti. Hafif iş de iştir.", micro: "Ayağa kalk, pencereyi aç, yarın başlayacağın ilk soruyu bir kâğıda yaz." },
    ],
  },
  {
    id: "overwhelmed",
    label: "Bunaldım",
    icon: "🌀",
    replies: [
      { action: "Masadaki kâğıtları tek bir yığın yapar.", text: "Entropi yükselmiş, normal. Hepsini birden düzenlemeyeceğiz; tek bir parçacığı seçeceğiz.", micro: "Aklındaki her şeyi 2 dakikada listele, sonra yalnızca birini daire içine al." },
      { action: "Tahtayı silip tek bir nokta koyar.", text: "Çok cisim problemi analitik çözülmez. İki cisim alalım: sen ve sıradaki küçük iş.", micro: "En kısa işi seç ve yalnızca dosyasını ya da sayfasını aç." },
      { action: "Yavaşça yanına oturur.", text: "Sistem dengesizken önce termal dengeye gelelim. Acele yok.", micro: "4 saniye nefes al, 6 saniyede ver; 6 kez tekrarla. Sonra bir başlık oku." },
    ],
  },
  {
    id: "procrastinating",
    label: "Erteliyorum",
    icon: "🐢",
    replies: [
      { action: "Paletiyle sandalyeni hafifçe iter.", text: "Bu tembellik değil, statik sürtünme. En zor kısım ilk milimetre.", micro: "Kitabı aç ve yalnızca ilk paragrafı oku. Sonra bırakabilirsin." },
      { action: "Kronometreyi eline tutuşturur.", text: "Klasik fizikte duvarı aşamazsın; kuantumda küçük bir tünelleme olasılığı var. Duvarı inceltelim.", micro: "2 dakikalık sayaç kur ve sadece problemin verilenlerini yaz." },
      { action: "Gözlerini kısarak gülümser.", text: "Gelecekteki sen de aynı penguenle konuşacak. Ona küçük bir hediye bırak.", micro: "Ödevin başlığını ve ilk üç maddesini yaz; çözmek zorunda değilsin." },
    ],
  },
  {
    id: "exam_stress",
    label: "Sınav Stresi",
    icon: "📝",
    replies: [
      { action: "Kuantum Fiziği kitabının yanında dik durur.", text: "Heyecan, sistemine verilen enerji. Yönünü problemlere çevirirsek iş yapar.", micro: "Bildiğin 3 şeyi bakmadan yaz. Hazır olduğun bir zemin var." },
      { action: "Sana bir kalem uzatır.", text: "Belirsizlik ilkesi sınav sonucu için de geçerli gibi: şu an ölçemezsin. Ama hazırlığı ölçebilirsin.", micro: "Eski sorulardan yalnızca birini oku ve ilk adımını yaz." },
      { action: "Takvimi işaret eder.", text: "Kalan her günün bir bütçesi var. Hepsini bugün harcamak enerji korunumuna aykırı.", micro: "Sınav konularını 3 kutuya ayır: biliyorum, emin değilim, bilmiyorum." },
    ],
  },
  {
    id: "unfocused",
    label: "Odaklanamıyorum",
    icon: "🔭",
    replies: [
      { action: "Merceğin tozunu üfler.", text: "Işık dağınık. Lazer yapmak için tek frekans lazım: tek sekme, tek iş.", micro: "Telefonu başka odaya koy ve gereksiz sekmeleri kapat." },
      { action: "Masanın üstünü kanadıyla süpürür.", text: "Her uyaran bir ölçüm gibi dalga fonksiyonunu çökertiyor. Ölçüm sayısını azaltalım.", micro: "Aklını çelen şeyi bir “sonra” kâğıdına yaz, sonra tek bir soruya bak." },
      { action: "Sessizce sayacı gösterir.", text: "Dikkat dağılması arıza değil. Fark edip geri dönmek antrenmanın kendisi.", micro: "2 dakika boyunca bir paragrafı parmağınla takip ederek oku." },
    ],
  },
];

const enMoods: Mood[] = [
  {
    "id": "tired",
    "label": "I'm tired",
    "icon": "😴",
    "replies": [
      {
        "action": "Flops down next to you like a pillow.",
        "text": "The lowest energy level is a stable level too. No summit today, one small quantum is enough.",
        "micro": "Drink a glass of water, then glance at a single page of yesterday's notes."
      },
      {
        "action": "Dims the light a little with his wing.",
        "text": "A tired brain isn't guilty, it's sending a signal. Resting is part of the experiment.",
        "micro": "Close your eyes for 2 minutes and breathe slowly; then flip a single flashcard."
      },
      {
        "action": "Pours cold fish tea from his thermos.",
        "text": "Even Feynman sometimes just watched plates. Light work is still work.",
        "micro": "Stand up, open the window, write tomorrow's first question on a piece of paper."
      }
    ]
  },
  {
    "id": "overwhelmed",
    "label": "I'm overwhelmed",
    "icon": "🌀",
    "replies": [
      {
        "action": "Gathers the papers on the desk into a single pile.",
        "text": "Entropy is up, that's normal. We won't tidy everything at once; we'll pick one particle.",
        "micro": "List everything on your mind in 2 minutes, then circle just one."
      },
      {
        "action": "Wipes the board and draws a single dot.",
        "text": "The many-body problem has no analytic solution. Let's take two bodies: you and the next small job.",
        "micro": "Pick the shortest job and only open its file or page."
      },
      {
        "action": "Slowly sits down beside you.",
        "text": "When a system is out of balance, we reach thermal equilibrium first. No rush.",
        "micro": "Breathe in for 4 seconds, out for 6; repeat 6 times. Then read one heading."
      }
    ]
  },
  {
    "id": "procrastinating",
    "label": "I'm procrastinating",
    "icon": "🐢",
    "replies": [
      {
        "action": "Gives your chair a gentle push with his flipper.",
        "text": "This isn't laziness, it's static friction. The hardest part is the first millimetre.",
        "micro": "Open the book and read only the first paragraph. Then you may stop."
      },
      {
        "action": "Presses the stopwatch into your hand.",
        "text": "In classical physics you can't pass a wall; in quantum physics there's a small chance of tunnelling. Let's make the wall thinner.",
        "micro": "Set a 2-minute timer and just write down what the problem gives you."
      },
      {
        "action": "Smiles with narrowed eyes.",
        "text": "Future you will be talking to this same penguin. Leave them a small present.",
        "micro": "Write the title and first three points of your homework; you don't have to solve it."
      }
    ]
  },
  {
    "id": "exam_stress",
    "label": "Exam stress",
    "icon": "📝",
    "replies": [
      {
        "action": "Stands tall beside the Quantum Physics book.",
        "text": "Nerves are energy fed into your system. If we point it at problems, it does work.",
        "micro": "Write 3 things you know without looking. You have ground to stand on."
      },
      {
        "action": "Hands you a pencil.",
        "text": "The uncertainty principle seems to apply to exam results too: you can't measure them now. But you can measure your preparation.",
        "micro": "Read just one past question and write the first step."
      },
      {
        "action": "Points at the calendar.",
        "text": "Each remaining day has a budget. Spending it all today violates energy conservation.",
        "micro": "Sort the exam topics into 3 boxes: know it, not sure, don't know."
      }
    ]
  },
  {
    "id": "unfocused",
    "label": "I can't focus",
    "icon": "🔭",
    "replies": [
      {
        "action": "Blows the dust off the lens.",
        "text": "The light is scattered. A laser needs one frequency: one tab, one job.",
        "micro": "Put your phone in another room and close unneeded tabs."
      },
      {
        "action": "Sweeps the desk with his wing.",
        "text": "Every stimulus is a measurement that collapses the wave function. Let's reduce the number of measurements.",
        "micro": "Write the distraction on a “later” note, then look at a single question."
      },
      {
        "action": "Quietly points at the timer.",
        "text": "Getting distracted isn't a fault. Noticing and coming back is the training itself.",
        "micro": "Read one paragraph for 2 minutes, following it with your finger."
      }
    ]
  }
];

const deMoods: Mood[] = [
  {
    "id": "tired",
    "label": "Ich bin müde",
    "icon": "😴",
    "replies": [
      {
        "action": "Lässt sich wie ein Kissen neben dich plumpsen.",
        "text": "Auch das niedrigste Energieniveau ist stabil. Heute kein Gipfel, ein kleines Quantum reicht.",
        "micro": "Trink ein Glas Wasser und wirf dann einen Blick auf eine einzige Seite deiner Notizen von gestern."
      },
      {
        "action": "Dimmt mit dem Flügel etwas das Licht.",
        "text": "Ein müdes Gehirn ist nicht schuld, es sendet ein Signal. Ausruhen gehört zum Experiment.",
        "micro": "Schließ 2 Minuten die Augen und atme langsam; dreh dann eine einzige Karteikarte um."
      },
      {
        "action": "Schenkt kalten Fischtee aus der Thermoskanne ein.",
        "text": "Selbst Feynman hat manchmal nur Teller beobachtet. Leichte Arbeit ist auch Arbeit.",
        "micro": "Steh auf, öffne das Fenster, schreib die erste Frage für morgen auf einen Zettel."
      }
    ]
  },
  {
    "id": "overwhelmed",
    "label": "Mir ist alles zu viel",
    "icon": "🌀",
    "replies": [
      {
        "action": "Schiebt die Zettel auf dem Tisch zu einem Stapel zusammen.",
        "text": "Die Entropie ist hoch, das ist normal. Wir räumen nicht alles auf einmal auf; wir wählen ein Teilchen.",
        "micro": "Schreib in 2 Minuten alles auf, was dir im Kopf ist, und kreise nur eines ein."
      },
      {
        "action": "Wischt die Tafel und malt einen einzigen Punkt.",
        "text": "Das Vielteilchenproblem ist nicht analytisch lösbar. Nehmen wir zwei Körper: dich und die nächste kleine Aufgabe.",
        "micro": "Wähle die kürzeste Aufgabe und öffne nur die Datei oder Seite."
      },
      {
        "action": "Setzt sich langsam neben dich.",
        "text": "Ist das System aus dem Gleichgewicht, stellen wir zuerst das thermische wieder her. Keine Eile.",
        "micro": "Atme 4 Sekunden ein, 6 Sekunden aus, 6-mal. Lies dann eine Überschrift."
      }
    ]
  },
  {
    "id": "procrastinating",
    "label": "Ich schiebe auf",
    "icon": "🐢",
    "replies": [
      {
        "action": "Schubst deinen Stuhl sanft mit der Flosse an.",
        "text": "Das ist keine Faulheit, sondern Haftreibung. Am schwersten ist der erste Millimeter.",
        "micro": "Öffne das Buch und lies nur den ersten Absatz. Dann darfst du aufhören."
      },
      {
        "action": "Drückt dir die Stoppuhr in die Hand.",
        "text": "Klassisch kommst du nicht durch die Wand; quantenmechanisch gibt es eine kleine Tunnelwahrscheinlichkeit. Machen wir die Wand dünner.",
        "micro": "Stell 2 Minuten ein und schreib nur auf, was in der Aufgabe gegeben ist."
      },
      {
        "action": "Lächelt mit zusammengekniffenen Augen.",
        "text": "Dein zukünftiges Ich redet mit demselben Pinguin. Hinterlass ihm ein kleines Geschenk.",
        "micro": "Schreib Titel und die ersten drei Punkte deiner Hausaufgabe; lösen musst du sie nicht."
      }
    ]
  },
  {
    "id": "exam_stress",
    "label": "Prüfungsstress",
    "icon": "📝",
    "replies": [
      {
        "action": "Stellt sich aufrecht neben das Quantenphysik-Buch.",
        "text": "Aufregung ist Energie, die in dein System fließt. Richten wir sie auf Aufgaben, verrichtet sie Arbeit.",
        "micro": "Schreib 3 Dinge auf, die du ohne Nachsehen weißt. Du hast festen Boden."
      },
      {
        "action": "Reicht dir einen Stift.",
        "text": "Die Unschärferelation gilt wohl auch für Prüfungsergebnisse: Messen kannst du sie jetzt nicht. Deine Vorbereitung aber schon.",
        "micro": "Lies nur eine alte Aufgabe und schreib den ersten Schritt auf."
      },
      {
        "action": "Zeigt auf den Kalender.",
        "text": "Jeder verbleibende Tag hat ein Budget. Alles heute auszugeben verletzt die Energieerhaltung.",
        "micro": "Sortiere die Prüfungsthemen in 3 Kisten: kann ich, unsicher, kann ich nicht."
      }
    ]
  },
  {
    "id": "unfocused",
    "label": "Ich kann mich nicht konzentrieren",
    "icon": "🔭",
    "replies": [
      {
        "action": "Pustet den Staub von der Linse.",
        "text": "Das Licht ist gestreut. Für einen Laser braucht es eine Frequenz: ein Tab, eine Aufgabe.",
        "micro": "Leg das Handy in ein anderes Zimmer und schließ unnötige Tabs."
      },
      {
        "action": "Fegt den Tisch mit dem Flügel frei.",
        "text": "Jeder Reiz ist eine Messung, die die Wellenfunktion kollabieren lässt. Messen wir seltener.",
        "micro": "Schreib die Ablenkung auf einen „Später“-Zettel und schau dann auf eine einzige Frage."
      },
      {
        "action": "Zeigt wortlos auf den Timer.",
        "text": "Abgelenkt werden ist kein Defekt. Es zu merken und zurückzukommen ist das Training.",
        "micro": "Lies 2 Minuten lang einen Absatz und folge ihm mit dem Finger."
      }
    ]
  }
];

export const MOODS: Record<UiLang, Mood[]> = { en: enMoods, tr: trMoods, de: deMoods };
