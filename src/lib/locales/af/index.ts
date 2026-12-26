import type { Locale } from "../en";
import { messages } from "./messages";
import { photon } from "./photon";
import { ui } from "./ui";

const locale: Locale = { ui, photon, messages };
export default locale;
