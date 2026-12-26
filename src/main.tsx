import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { I18nProvider, initI18n } from "./lib/i18n";
import "./index.css";

void initI18n()
  .catch(console.error) // dil dosyası yüklenemezse İngilizce
  .then(() =>
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <I18nProvider>
          <App />
        </I18nProvider>
      </StrictMode>,
    ),
  );
