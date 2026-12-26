import { useI18n } from "./lib/i18n";
import { lazy, Suspense, useEffect, useState } from "react";
import Backdrop from "./components/aero/Backdrop";
import PhotonCornerBubble from "./components/photon/PhotonCornerBubble";
import TopBar from "./components/TopBar";
import { ipc } from "./lib/ipc";
import { useTheme } from "./lib/theme";
import { SECTIONS } from "./sections";
import FlashcardView from "./views/FlashcardView";
import PhotonView from "./views/PhotonView";
import PlannerView from "./views/PlannerView";
import PomodoroView from "./views/PomodoroView";
import SchoolView from "./views/SchoolView";
import SettingsView from "./views/SettingsView";

// PDF.js, TipTap, MathLive ağır: yalnızca Okul Çantası açılınca yüklenir.
const BagView = lazy(() => import("./views/BagView"));

export default function App() {
  const { t } = useI18n();
  const [active, setActive] = useState<string>(SECTIONS[0].id);
  const { theme, choose } = useTheme();
  // Ayar okunana kadar gösterme: kapatan kullanıcıda bir an belirmesin.
  const [bubble, setBubble] = useState(false);
  /** Kitap açık: içerik üst bar altındaki tüm alanı alır, köşe balonu sayfayı kapatmaz. */
  const [reading, setReading] = useState(false);

  useEffect(() => {
    ipc.getSettings().then(
      (s) => setBubble(s.photon_bubble !== "0"),
      () => {},
    );
  }, []);

  const chooseBubble = (on: boolean) => {
    setBubble(on);
    ipc.setSetting("photon_bubble", on ? "1" : "0").catch((e) => console.error(e));
  };
  const showBubble = bubble && active !== "photon" && !reading;

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Backdrop />
      <TopBar active={active} onSelect={setActive} theme={theme} onToggleTheme={() => choose(theme === "dark" ? "light" : "dark")} />
      <main className={`relative z-10 min-h-0 flex-1 ${reading ? "overflow-hidden p-1.5" : `overflow-y-auto p-5 ${showBubble ? "pb-28" : ""}`}`}>
        {active === "calendar" ? (
          <PlannerView />
        ) : active === "bag" ? (
          <Suspense fallback={<p className="text-center text-sm font-bold text-white">{t("common.loading")}</p>}>
            <BagView reading={reading} onReading={setReading} />
          </Suspense>
        ) : active === "flashcard" ? (
          <FlashcardView />
        ) : active === "pomodoro" ? (
          <PomodoroView />
        ) : active === "photon" ? (
          <PhotonView />
        ) : active === "settings" ? (
          <SettingsView theme={theme} onChooseTheme={choose} bubble={bubble} onChooseBubble={chooseBubble} />
        ) : (
          <SchoolView />
        )}
      </main>
      {showBubble && <PhotonCornerBubble section={active} onOpen={() => setActive("photon")} onHide={() => chooseBubble(false)} />}
    </div>
  );
}
