import { LOG_PREFIX, logError } from "./shared.js";
import { install, collectExistingItems } from "./roundspershot.js";

const SYS = "cyberpunk-red-core";

async function setup() {
  if (game.system.id !== SYS || globalThis._sanctumSof45RoundsInstalled) return;
  try {
    let CPRItem = null;
    try {
      const mod = await import(foundry.utils.getRoute(`systems/${SYS}/modules/item/cpr-item.js`));
      CPRItem = mod?.default ?? null;
    } catch (err) {
      console.warn(`${LOG_PREFIX} could not import CPR cpr-item.js`, err);
    }
    // Patch what live items really use: the owner of loadMixins found on every existing item, plus the
    // imported class and CONFIG.Item.documentClass (items created later).
    const handle = install({
      itemProto: CPRItem?.prototype,
      itemProtos: [CONFIG.Item?.documentClass?.prototype],
      existingItems: collectExistingItems(game)
    });
    globalThis._sanctumSof45RoundsInstalled = true;
    console.log(`${LOG_PREFIX} Shotgun Automatic Control Group rounds active (${handle.protos.length} item prototype(s) patched)`);
  } catch (err) {
    logError("Shotgun Automatic Control Group rounds setup (it is off)", err);
  }
}

if (game.ready) setup();
else Hooks.once("ready", setup);
