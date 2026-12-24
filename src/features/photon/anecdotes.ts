// Penguenli sahneler kurgudur; arka plandaki fizik ve bilinen olaylar gerçektir (arayüzde de belirtilir).
import type { UiLang } from "../../lib/i18n";

export interface Anecdote {
  id: string;
  who: "Feynman" | "Einstein";
  title: string;
  fact: string;
  penguin: string;
  lesson: string;
}

const trAnecdotes: Anecdote[] = [
  {
    id: "plate",
    who: "Feynman",
    title: "Dönen tabak",
    fact: "Cornell yemekhanesinde havaya atılan bir tabağın yalpalamasıyla dönüşü Feynman'ın ilgisini çekti; sırf eğlence için hesapladı. Sonra bu oyunun onu yeniden araştırmaya ısındırdığını anlattı.",
    penguin: "Ben de tabağı tutmaya çalıştım. Yüzgeçle açısal momentum yakalanmıyormuş.",
    lesson: "Tıkandığında konunun merak uyandıran küçük bir köşesiyle oyna.",
  },
  {
    id: "notebook",
    who: "Feynman",
    title: "Bilmediklerim defteri",
    fact: "Princeton'da öğrenciyken Feynman bir defterin başına “bilmediğim şeyler hakkında defter” diye yazdı ve eksiklerini parça parça söküp yeniden kurdu.",
    penguin: "Benim defterimin ilk maddesi “uçmak” idi. Hâlâ açık problem.",
    lesson: "Bilmediklerinin listesi utanç değil, çalışma haritasıdır.",
  },
  {
    id: "oring",
    who: "Feynman",
    title: "Bir bardak buzlu su",
    fact: "1986'da Challenger kazası incelemesinde Feynman, conta lastiğini buzlu suya batırıp soğukta esnekliğini yitirdiğini herkesin önünde gösterdi.",
    penguin: "Buzlu su konusunda danışmanlık verdim: gönüllü olarak içine atladım.",
    lesson: "Karmaşık bir iddiayı en basit deneyle ya da tek bir örnekle sına.",
  },
  {
    id: "seminar",
    who: "Feynman",
    title: "İlk seminer",
    fact: "Genç Feynman ilk seminerini verirken salonda Einstein ve Pauli de vardı. Çok heyecanlıydı; denklemlere dalınca heyecanı geçti.",
    penguin: "Ön sıraya balık getirmiştim. Kimse sunum arasında yemedi, ben hariç.",
    lesson: "Sunum ya da sınavda dikkatini kendinden probleme çevir.",
  },
  {
    id: "compass",
    who: "Einstein",
    title: "Pusula",
    fact: "Einstein küçük yaşta gördüğü pusulayı hiç unutmadı: iğne, hiçbir şey dokunmadan yön buluyordu. Arkasında gizli bir düzen olmalıydı.",
    penguin: "Ona bir pusula da ben hediye ettim. Güney Kutbu'nu gösterince çok duygulandım.",
    lesson: "Derse tek bir “bu neden böyle?” sorusuyla başla; merak iyi bir yakıttır.",
  },
  {
    id: "patent",
    who: "Einstein",
    title: "Patent ofisi",
    fact: "1905'te Einstein Bern patent ofisinde tam gün çalışırken fotoelektrik etki, Brown hareketi ve özel görelilik üzerine makaleler yayımladı.",
    penguin: "Fotoelektrik makalesini okurken gururlandım: E = hν. Soyadımı ondan aldığımı söylerim.",
    lesson: "Sınırlı zaman boş zaman değildir; düzenli küçük bloklar büyük iş çıkarır.",
  },
  {
    id: "violin",
    who: "Einstein",
    title: "Lina",
    fact: "Einstein kemanına “Lina” derdi; düşünürken ve dinlenirken müziğe dönerdi.",
    penguin: "Eşlik etmeyi denedim. Akustik açıdan unutulmaz, müzik açısından tartışmalı bir akşamdı.",
    lesson: "Mola da çalışmanın parçası: zihne başka bir iş ver, çözüm bazen o sırada gelir.",
  },
  {
    id: "thought",
    who: "Einstein",
    title: "Işığın peşinden koşmak",
    fact: "Einstein gençken “bir ışık demetinin yanında koşsam ne görürdüm?” diye düşündü. Bu soru yıllar sonra özel göreliliğe giden yollardan biri oldu.",
    penguin: "Koşmayı ben üstlendim. Paytak yürüyüşle c'ye yaklaşamadım; kütlem izin vermedi.",
    lesson: "Formülden önce zihninde bir sahne kur; sezgi sonra denkleme dönüşür.",
  },
];

const enAnecdotes: Anecdote[] = [
  {
    "id": "plate",
    "who": "Feynman",
    "title": "The spinning plate",
    "fact": "In the Cornell cafeteria, the wobble and spin of a plate tossed in the air caught Feynman's eye; he worked it out just for fun. He later said that this play warmed him back up to research.",
    "penguin": "I tried to catch the plate too. Turns out you can't grab angular momentum with a flipper.",
    "lesson": "When you're stuck, play with a small corner of the topic that makes you curious."
  },
  {
    "id": "notebook",
    "who": "Feynman",
    "title": "The notebook of things I don't know",
    "fact": "As a student at Princeton, Feynman titled a notebook “notebook of things I don't know about” and took his gaps apart and rebuilt them piece by piece.",
    "penguin": "The first entry in mine was “flying”. Still an open problem.",
    "lesson": "A list of what you don't know isn't shameful, it's your study map."
  },
  {
    "id": "oring",
    "who": "Feynman",
    "title": "A glass of ice water",
    "fact": "During the 1986 Challenger investigation, Feynman dipped a piece of O-ring rubber in ice water and showed everyone that it lost its elasticity in the cold.",
    "penguin": "I consulted on the ice water: I volunteered by jumping in.",
    "lesson": "Test a complicated claim with the simplest experiment or a single example."
  },
  {
    "id": "seminar",
    "who": "Feynman",
    "title": "The first seminar",
    "fact": "When young Feynman gave his first seminar, Einstein and Pauli were in the room. He was very nervous; once he dove into the equations, the nerves were gone.",
    "penguin": "I brought a fish to the front row. Nobody ate during the talk, except me.",
    "lesson": "In a talk or exam, turn your attention from yourself to the problem."
  },
  {
    "id": "compass",
    "who": "Einstein",
    "title": "The compass",
    "fact": "Einstein never forgot the compass he saw as a small child: the needle found its direction without anything touching it. There had to be a hidden order behind it.",
    "penguin": "I gave him a compass too. When it pointed to the South Pole, I got very emotional.",
    "lesson": "Start a lesson with a single “why is it like this?”; curiosity is good fuel."
  },
  {
    "id": "patent",
    "who": "Einstein",
    "title": "The patent office",
    "fact": "In 1905, while working full time at the patent office in Bern, Einstein published papers on the photoelectric effect, Brownian motion and special relativity.",
    "penguin": "Reading the photoelectric paper made me proud: E = hν. I tell people that's where I got my surname.",
    "lesson": "Limited time is not no time; regular small blocks add up to big work."
  },
  {
    "id": "violin",
    "who": "Einstein",
    "title": "Lina",
    "fact": "Einstein called his violin “Lina”; he turned to music while thinking and resting.",
    "penguin": "I tried to accompany him. Acoustically unforgettable, musically debatable.",
    "lesson": "A break is part of the work: give your mind another job and the solution sometimes arrives meanwhile."
  },
  {
    "id": "thought",
    "who": "Einstein",
    "title": "Chasing a light beam",
    "fact": "As a teenager Einstein wondered what he would see if he ran alongside a beam of light. Years later that question became one of the roads to special relativity.",
    "penguin": "I volunteered to do the running. With a waddle I couldn't get close to c; my mass wouldn't allow it.",
    "lesson": "Build a scene in your mind before the formula; intuition later turns into an equation."
  }
];

const deAnecdotes: Anecdote[] = [
  {
    "id": "plate",
    "who": "Feynman",
    "title": "Der rotierende Teller",
    "fact": "In der Cornell-Mensa fiel Feynman das Taumeln und Drehen eines hochgeworfenen Tellers auf; er rechnete es nur zum Spaß aus. Später erzählte er, dass ihn dieses Spiel wieder für die Forschung erwärmt habe.",
    "penguin": "Ich wollte den Teller auch fangen. Drehimpuls lässt sich mit der Flosse offenbar nicht greifen.",
    "lesson": "Wenn du hängst, spiel mit einer kleinen Ecke des Themas, die dich neugierig macht."
  },
  {
    "id": "notebook",
    "who": "Feynman",
    "title": "Das Heft der Wissenslücken",
    "fact": "Als Student in Princeton schrieb Feynman „Heft über Dinge, die ich nicht weiß“ auf ein Notizbuch und nahm seine Lücken Stück für Stück auseinander und baute sie neu auf.",
    "penguin": "Der erste Eintrag in meinem war „fliegen“. Immer noch ein offenes Problem.",
    "lesson": "Die Liste deiner Lücken ist keine Schande, sondern deine Lernkarte."
  },
  {
    "id": "oring",
    "who": "Feynman",
    "title": "Ein Glas Eiswasser",
    "fact": "Bei der Challenger-Untersuchung 1986 tauchte Feynman Dichtungsgummi in Eiswasser und zeigte vor aller Augen, dass er in der Kälte seine Elastizität verliert.",
    "penguin": "Beim Eiswasser habe ich beraten: Ich bin freiwillig hineingesprungen.",
    "lesson": "Prüfe eine komplizierte Behauptung mit dem einfachsten Experiment oder einem einzigen Beispiel."
  },
  {
    "id": "seminar",
    "who": "Feynman",
    "title": "Das erste Seminar",
    "fact": "Als der junge Feynman sein erstes Seminar hielt, saßen Einstein und Pauli im Saal. Er war sehr aufgeregt; als er in die Gleichungen eintauchte, war die Aufregung weg.",
    "penguin": "Ich hatte Fisch in die erste Reihe mitgebracht. Während des Vortrags aß niemand, außer mir.",
    "lesson": "Lenk in Vortrag oder Prüfung die Aufmerksamkeit von dir auf das Problem."
  },
  {
    "id": "compass",
    "who": "Einstein",
    "title": "Der Kompass",
    "fact": "Einstein vergaß nie den Kompass, den er als kleines Kind sah: Die Nadel fand ihre Richtung, ohne dass etwas sie berührte. Dahinter musste eine verborgene Ordnung stecken.",
    "penguin": "Ich habe ihm auch einen Kompass geschenkt. Als er zum Südpol zeigte, war ich sehr gerührt.",
    "lesson": "Starte den Stoff mit einem einzigen „Warum ist das so?“; Neugier ist guter Treibstoff."
  },
  {
    "id": "patent",
    "who": "Einstein",
    "title": "Das Patentamt",
    "fact": "1905 arbeitete Einstein Vollzeit am Patentamt in Bern und veröffentlichte Arbeiten über den photoelektrischen Effekt, die Brownsche Bewegung und die spezielle Relativitätstheorie.",
    "penguin": "Beim Lesen der Arbeit zum Photoeffekt war ich stolz: E = hν. Ich erzähle, dass ich meinen Nachnamen daher habe.",
    "lesson": "Begrenzte Zeit ist nicht keine Zeit; regelmäßige kleine Blöcke ergeben große Arbeit."
  },
  {
    "id": "violin",
    "who": "Einstein",
    "title": "Lina",
    "fact": "Einstein nannte seine Geige „Lina“; beim Nachdenken und Ausruhen griff er zur Musik.",
    "penguin": "Ich habe versucht, ihn zu begleiten. Akustisch unvergesslich, musikalisch umstritten.",
    "lesson": "Pausen gehören zur Arbeit: Gib dem Kopf eine andere Aufgabe, manchmal kommt die Lösung dabei."
  },
  {
    "id": "thought",
    "who": "Einstein",
    "title": "Dem Lichtstrahl hinterher",
    "fact": "Als Jugendlicher fragte sich Einstein, was er sähe, wenn er neben einem Lichtstrahl herliefe. Jahre später wurde diese Frage einer der Wege zur speziellen Relativitätstheorie.",
    "penguin": "Das Laufen habe ich übernommen. Watschelnd kam ich nicht an c heran; meine Masse ließ es nicht zu.",
    "lesson": "Bau vor der Formel eine Szene im Kopf; die Intuition wird später zur Gleichung."
  }
];

export const ANECDOTES: Record<UiLang, Anecdote[]> = { en: enAnecdotes, tr: trAnecdotes, de: deAnecdotes };
