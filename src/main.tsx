import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { getLang, I18nProvider, initI18n, translate } from "./lib/i18n";
import "./index.css";

// WebKit boş/hatalı alan uyarısını sistem dilinde yazar: arayüz dilindeki metni ver, her gönderme denemesinde sıfırla.
type Field = HTMLInputElement;
document.addEventListener("invalid", ({ target }) => (target as Field).setCustomValidity(translate(getLang(), (target as Field).validity.valueMissing ? "common.required" : "common.invalid")), true);
document.addEventListener("click", ({ target }) => {
  for (const field of (target as Element).closest("button")?.form?.elements ?? []) (field as Field).setCustomValidity("");
}, true);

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
