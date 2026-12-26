import { messages, type Messages } from "./messages";
import { photon, type Photon } from "./photon";
import { ui, type Ui } from "./ui";

export interface Locale {
  ui: Ui;
  photon: Photon;
  messages: Messages;
}

const locale: Locale = { ui, photon, messages };
export default locale;
