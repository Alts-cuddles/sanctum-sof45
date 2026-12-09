import { LOG_PREFIX, logError } from "./shared.js";
import { install, collectExistingItems } from "./roundspershot.js";
import { tryInjectRounds } from "./roundspershot-sheet.js";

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
    console.log(`${LOG_PREFIX} Rounds per shot active (${handle.protos.length} item prototype(s) patched)`);
  } catch (err) {
    logError("Rounds per shot setup (it is off)", err);
  }
}

// Weapon sheet fields (same block as Sanctum CPR Hooks; added only once if both modules are on).
if (globalThis._sanctumSof45RoundsHooks) for (const [name, id] of globalThis._sanctumSof45RoundsHooks) Hooks.off(name, id);
globalThis._sanctumSof45RoundsHooks = [
  ["renderItemSheet", Hooks.on("renderItemSheet", tryInjectRounds)],
  ["renderItemSheetV2", Hooks.on("renderItemSheetV2", tryInjectRounds)]
];

if (game.ready) setup();
else Hooks.once("ready", setup);
