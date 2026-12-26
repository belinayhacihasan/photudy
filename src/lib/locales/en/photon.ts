/** Dr. Photon içeriği (kaynak). Kimlik, sıra ve simgeler: src/features/photon/content.ts. Yanıt sırası kayıtlı sohbete bağlı: yenisi SONA eklenir. */
export const photon = {
  "tactics": {
    "feynman": {
      "title": "Feynman Technique",
      "why": "Where you can't explain it is where you don't understand it. Plain language exposes the gaps immediately.",
      "steps": [
        "Write the topic name at the top of a blank page.",
        "Explain it in simple sentences to someone who knows nothing about it (a penguin, say).",
        "Mark where you got stuck or hid behind jargon.",
        "Study only that part from the source, then explain again from the start, shorter."
      ]
    },
    "recall": {
      "title": "Active Recall",
      "why": "Re-reading feels familiar; trying to remember with the book closed is what strengthens memory.",
      "steps": [
        "Read a section and close the book.",
        "Write or say aloud what you remember without looking.",
        "Open the book and fill the gaps in a different colour.",
        "Turn the gaps into 3 questions; answer them first tomorrow."
      ]
    },
    "fsrs": {
      "title": "The Science of FSRS Spaced Repetition",
      "why": "The forgetting curve drops over time. FSRS tracks each card's difficulty and stability and schedules the review near the moment you'd forget.",
      "steps": [
        "Keep cards small: one card, one fact.",
        "Really try to say the answer before you look.",
        "Rate honestly: if you couldn't recall it, “Again” is not a failure, it's data.",
        "Try to clear the due cards every day; short and regular beats long and rare."
      ]
    },
    "math": {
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
    "exam": {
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
    "friction": {
      "title": "Beating Static Friction: the 2-Minute Rule",
      "why": "Getting a resting body moving is harder than keeping it moving. Shrink the start.",
      "steps": [
        "Pick only the first 2-minute step: open the page, write the title, read one question.",
        "Set a 2-minute timer and do only that.",
        "When time is up you are free to stop.",
        "If you want to continue, start a 25-minute Pomodoro."
      ]
    }
  },
  "anecdotes": {
    "plate": {
      "title": "The spinning plate",
      "fact": "In the Cornell cafeteria, the wobble and spin of a plate tossed in the air caught Feynman's eye; he worked it out just for fun. He later said that this play warmed him back up to research.",
      "penguin": "I tried to catch the plate too. Turns out you can't grab angular momentum with a flipper.",
      "lesson": "When you're stuck, play with a small corner of the topic that makes you curious."
    },
    "notebook": {
      "title": "The notebook of things I don't know",
      "fact": "As a student at Princeton, Feynman titled a notebook “notebook of things I don't know about” and took his gaps apart and rebuilt them piece by piece.",
      "penguin": "The first entry in mine was “flying”. Still an open problem.",
      "lesson": "A list of what you don't know isn't shameful, it's your study map."
    },
    "oring": {
      "title": "A glass of ice water",
      "fact": "During the 1986 Challenger investigation, Feynman dipped a piece of O-ring rubber in ice water and showed everyone that it lost its elasticity in the cold.",
      "penguin": "I consulted on the ice water: I volunteered by jumping in.",
      "lesson": "Test a complicated claim with the simplest experiment or a single example."
    },
    "seminar": {
      "title": "The first seminar",
      "fact": "When young Feynman gave his first seminar, Einstein and Pauli were in the room. He was very nervous; once he dove into the equations, the nerves were gone.",
      "penguin": "I brought a fish to the front row. Nobody ate during the talk, except me.",
      "lesson": "In a talk or exam, turn your attention from yourself to the problem."
    },
    "compass": {
      "title": "The compass",
      "fact": "Einstein never forgot the compass he saw as a small child: the needle found its direction without anything touching it. There had to be a hidden order behind it.",
      "penguin": "I gave him a compass too. When it pointed to the South Pole, I got very emotional.",
      "lesson": "Start a lesson with a single “why is it like this?”; curiosity is good fuel."
    },
    "patent": {
      "title": "The patent office",
      "fact": "In 1905, while working full time at the patent office in Bern, Einstein published papers on the photoelectric effect, Brownian motion and special relativity.",
      "penguin": "Reading the photoelectric paper made me proud: E = hν. I tell people that's where I got my surname.",
      "lesson": "Limited time is not no time; regular small blocks add up to big work."
    },
    "violin": {
      "title": "Lina",
      "fact": "Einstein called his violin “Lina”; he turned to music while thinking and resting.",
      "penguin": "I tried to accompany him. Acoustically unforgettable, musically debatable.",
      "lesson": "A break is part of the work: give your mind another job and the solution sometimes arrives meanwhile."
    },
    "thought": {
      "title": "Chasing a light beam",
      "fact": "As a teenager Einstein wondered what he would see if he ran alongside a beam of light. Years later that question became one of the roads to special relativity.",
      "penguin": "I volunteered to do the running. With a waddle I couldn't get close to c; my mass wouldn't allow it.",
      "lesson": "Build a scene in your mind before the formula; intuition later turns into an equation."
    }
  },
  "people": {
    "Feynman": "Feynman",
    "Einstein": "Einstein"
  },
  "moods": {
    "tired": {
      "label": "I'm tired",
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
    "overwhelmed": {
      "label": "I'm overwhelmed",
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
    "procrastinating": {
      "label": "I'm procrastinating",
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
    "exam_stress": {
      "label": "Exam stress",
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
    "unfocused": {
      "label": "I can't focus",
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
  },
  "biography": {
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
  }
} as const;

/** Aynı anahtarlar ve aynı dizi uzunlukları; metin serbest. */
type Shape<T> = T extends string ? string : { readonly [K in keyof T]: Shape<T[K]> };
export type Photon = Shape<typeof photon>;
