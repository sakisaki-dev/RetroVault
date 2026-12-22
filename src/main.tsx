import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import CrashScreen from "./components/CrashScreen";
import "./index.css";
import { installPressFeedback } from "./utils/motion";
import { installHero } from "./utils/hero";
import { installScrollPause } from "./utils/scrollPause";
import { prewarmData } from "./utils/dataStore";
import { installFreshBuild } from "./utils/freshBuild";
import { installAppIcon } from "./utils/appIcon";

// The first screen of any tab needs the league sheet, the extras and the sprite looks: they start downloading now, not when
// the first tab chunk has loaded and rendered (dataStore.ts shares the request with the first reader)
// The Collection prices every card from the market file and asks for it only after its first render: start it now.
const collectionOpen = /^#\/?collection/.test(window.location.hash);
const hofOpen = /^#\/?hof/.test(window.location.hash);
prewarmData([
  "data/initial-data.csv",
  "data/player-extras.json",
  "data/sprites.json",
  ...(typeof __PRIVATE_SPRITES__ !== "undefined" && __PRIVATE_SPRITES__ ? ["private-sprites/nfl/index.json"] : []),
  // what every tab's ratings, search and cards read once it mounts: before the lazy hosts these were asked for at boot
  "data/league/content.json",
  "data/league/season_ovr.json",
  "data/legends.json",
  "data/game-exclusions.json",
  ...(collectionOpen ? ["data/market-latest.json"] : []),
  ...(hofOpen ? ["data/league/halloffame.json"] : []),
]);

// Tap feedback for every button, chip, row and card (src/utils/motion.ts)
installPressFeedback();
// Hero transitions: the tapped player's name and sprite fly into the card (utils/hero.ts)
installHero();
installScrollPause();

// The pre-JS vault loader in index.html leaves once React has committed its first screen (a frame later, so it has painted)
const BootDone = () => {
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => (window as unknown as { __rvBootDone?: () => void }).__rvBootDone?.()));
    return () => cancelAnimationFrame(id);
  }, []);
  return null;
};

// A render error shows what broke (and a reload button) instead of a blank page
// An open copy (a Home Screen app kept in memory) moves to the newest build on its next return
installFreshBuild();
// The Home Screen icon colourway picked in Milestones (utils/appIcon.ts)
installAppIcon();

createRoot(document.getElementById("root")!).render(
  <CrashScreen>
    <App />
    <BootDone />
  </CrashScreen>,
);
