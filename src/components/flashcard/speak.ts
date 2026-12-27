import { translateMessage } from "../../lib/errors";
import { getLang, translate } from "../../lib/i18n";
import { ipc } from "../../lib/ipc";

let audio: HTMLAudioElement | null = null;
let latest = 0;

export function stopSpeaking() {
  latest++;
  audio?.pause();
  window.speechSynthesis?.cancel();
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const now = window.speechSynthesis.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => resolve(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 700);
  });
}

/** Metni okur. Dönen dize kullanıcıya gösterilecek ipucu/hata (boş = sorun yok). */
export async function speak(text: string, lang: string | null): Promise<string> {
  stopSpeaking();
  const turn = latest;
  try {
    const result = await ipc.synthesizeTts(text, lang ?? "");
    if (turn !== latest) return "";
    if (result.wav_base64) {
      audio = new Audio(`data:audio/wav;base64,${result.wav_base64}`);
      await audio.play();
      return "";
    }
    const hint = translateMessage(result.hint ?? "");
    // Motor var, sözcüğün okunuşu yok (İbranice, Tayca): ipucu tek başına yeter, lokal ses okursa o da gerekmez.
    const unknownWord = result.engine === "espeak";
    const synth = window.speechSynthesis;
    if (!synth) return unknownWord ? hint : `${translate(getLang(), "tts.noEngine")} ${hint}`;
    // Mandarin sesi motora göre "zh-CN" ya da "cmn" adıyla gelir.
    const base = (v: string) => v.toLowerCase().split(/[-_]/)[0].replace("cmn", "zh");
    // Yalnızca lokal sesler: tarayıcıların uzak (ağ) sesleri kullanılmaz.
    const local = (await loadVoices()).filter((v) => v.localService);
    const voice = lang ? (local.find((v) => v.lang.replace("_", "-") === lang) ?? local.find((v) => base(v.lang) === base(lang))) : local[0];
    if (turn !== latest) return "";
    if (!voice) return unknownWord ? hint : `${translate(getLang(), "tts.noVoice", { lang: lang ?? translate(getLang(), "tts.thisLang") })} ${hint}`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    synth.speak(utterance);
    return unknownWord ? "" : hint;
  } catch (e) {
    // Yeni bir okuma başladıysa kesilen `play()` hata sayılmaz.
    return turn === latest ? translateMessage(String(e)) : "";
  }
}
