import "./ammo.js";
import "./autofiredv.js";
import "./redlace.js";
import "./drugs.js";

Hooks.once("ready", () => {
  ui.notifications.info("Sanctum SOF-45 loaded", { permanent: false });
  console.log("Sanctum SOF-45 | Fully loaded");
});
