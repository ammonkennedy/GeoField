import { addProtocol } from "maplibre-gl";
import { registerSatelliteProtocol } from "./lib/satellite-map";
import { initializeAppNavigation } from "./lib/app-navigation";
import { createRoot } from "react-dom/client";
import { Capacitor } from "@capacitor/core";
import App from "./App";
import "./index.css";

if (Capacitor.isNativePlatform()) {
  document.documentElement.classList.add("native-app", `native-${Capacitor.getPlatform()}`);
}

registerSatelliteProtocol({ addProtocol });
initializeAppNavigation();

createRoot(document.getElementById("root")!).render(<App />);
