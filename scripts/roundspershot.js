// ============================================
// Sanctum SOF-45 - rounds spent by an Autofire or Suppressive Fire attack with the Shotgun Automatic Control Group
// ============================================
// Source: Solo of Fortune 2045 (Interface RED Vol. 5) pg. 115, "Shotgun Automatic Control Group":
//   "While loaded with slugs ... This weapon consumes 4 slugs when fired in Autofire mode."
//   "While loaded with shells, when using the Shotgun Shell alternate firing mode the user can choose
//    to consume 4 shotgun shells instead of 1 and attack using the Autofire Skill instead of the
//    Shoulder Arms Skill."
// In CPR 0.92.4 both of those are the Autofire attack, so: a weapon with the Shotgun Automatic Control
// Group installed and slugs or shells loaded spends 4 rounds on an Autofire attack instead of CPR's 10.
// Suppressive Fire spends whatever the same weapon's Autofire would consume: an explicit per-weapon
// "bulletsAutofire" flag, else the Control Group rule's 4, else CPR's 10.
//
// CPR spends ammo through one method, `item.bulletConsumption(cprRoll)` (Loadable mixin); both
// `dischargeItem()` (the real decrement) and `hasAmmo()` (the out-of-ammo check) call it, so changing only
// that number keeps CPR's whole ammo flow. The mixin methods are assigned onto each item instance every
// time it prepares data (CPRItem.prepareDerivedData -> loadMixins), so the wrap goes on loadMixins.
//
// Works on its own or next to Sanctum CPR Hooks' rounds per shot: a per-weapon "bulletsAutofire" flag
// (world scope), if set, is an explicit number for that weapon and always wins over this rule. Only CPR's
// own autofire figure (10) is replaced; any other number (another module already changed it) is left alone.

export const FLAG_SCOPE = "world";
export const AUTOFIRE_FLAG = "bulletsAutofire";
export const CPR_AUTOFIRE_ROUNDS = 10;
export const GROUP_ROUNDS = 4;
const GROUP_KEY = "shotgunautomaticcontrolgroup";
const SHOTGUN_AMMO = new Set(["shotgunslug", "shotgunshell"]);

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");

function installed(item) {
  const ids = item?.system?.installedItems?.list;
  const items = item?.actor?.items;
  if (!Array.isArray(ids) || !items?.get) return [];
  return ids.map((id) => items.get(id)).filter(Boolean);
}

/** True for CPR's Autofire or Suppressive Fire attack roll. Uses the roll card template, not class names. */
export function isAutofireRoll(cprRoll) {
  const card = String(cprRoll?.rollCard ?? "").toLowerCase();
  return card.includes("autofire-rollcard") || card.includes("suppressive-fire-rollcard");
}

/** The per-weapon Sanctum CPR Hooks "bulletsAutofire" flag (world scope): a whole number >= 1, or null if unset / invalid. */
export function explicitAutofireAmount(item) {
  if (typeof item?.getFlag !== "function") return null;
  const v = item.getFlag(FLAG_SCOPE, AUTOFIRE_FLAG);
  if (v === undefined || v === null || v === "") return null;
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 ? n : null;
}

/** Weapon has the Shotgun Automatic Control Group installed and slugs or shells loaded. */
export function hasControlGroupWithShotgunAmmo(item) {
  const list = installed(item);
  const group = list.some((i) => i.type === "itemUpgrade" && norm(i.name).includes(GROUP_KEY));
  if (!group) return false;
  return list.some((i) => i.type === "ammo" && SHOTGUN_AMMO.has(norm(i.system?.variety)));
}

/**
 * Rounds to spend, given the number CPR (and anything wrapped before us) returned for this roll.
 * Only CPR's own figure (10) is touched. Suppressive Fire uses whatever the same weapon's Autofire would
 * consume: an explicit "bulletsAutofire" flag, else the Control Group rule's 4, else CPR's 10.
 */
export function roundsFor(item, base, cprRoll) {
  if (base !== CPR_AUTOFIRE_ROUNDS || item?.type !== "weapon") return base;
  if (!isAutofireRoll(cprRoll)) return base;
  const explicit = explicitAutofireAmount(item);
  if (explicit !== null) {
    // An explicit per-weapon "bulletsAutofire" flag wins for Autofire and Suppressive Fire alike. If CPR Hooks
    // is installed it applies the same value, so the number is not changed again.
    return explicit;
  }
  return hasControlGroupWithShotgunAmmo(item) ? GROUP_ROUNDS : base;
}

const WRAP_MARK = "__sanctumSof45Rounds";

function unwrap(fn) {
  while (fn && fn[WRAP_MARK] && typeof fn.__sanctumSof45Original === "function") fn = fn.__sanctumSof45Original;
  return fn;
}

function patchItem(item, log) {
  if (item?.type !== "weapon" || typeof item.bulletConsumption !== "function" || item.bulletConsumption[WRAP_MARK]) return;
  const orig = unwrap(item.bulletConsumption);
  const wrapped = function sanctumSof45BulletConsumption(cprRoll, ...rest) {
    const base = orig.call(this, cprRoll, ...rest);
    try {
      return roundsFor(this, base, cprRoll);
    } catch (e) {
      log.warn?.("Sanctum SOF-45 | rounds: using the previous amount", e);
      return base;
    }
  };
  Object.defineProperty(wrapped, WRAP_MARK, { value: true });
  Object.defineProperty(wrapped, "__sanctumSof45Original", { value: orig });
  item.bulletConsumption = wrapped;
}

/** Every item that exists right now: world items, actor items and token (synthetic) actor items. */
export function collectExistingItems(gameLike) {
  const out = [];
  const addActor = (a) => {
    if (!a?.items) return;
    try { for (const i of a.items) if (i) out.push(i); } catch (e) { /* skip a broken actor */ }
  };
  try { for (const i of gameLike?.items?.contents ?? gameLike?.items ?? []) if (i) out.push(i); } catch (e) { /* ignore */ }
  try { for (const a of gameLike?.actors?.contents ?? gameLike?.actors ?? []) addActor(a); } catch (e) { /* ignore */ }
  try { for (const a of Object.values(gameLike?.actors?.tokens ?? {})) addActor(a); } catch (e) { /* ignore */ }
  return out;
}

function ownerOfLoadMixins(start) {
  for (let p = start; p && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    if (Object.prototype.hasOwnProperty.call(p, "loadMixins")) return p;
  }
  return null;
}

/** The prototype objects that really own `loadMixins` for live items, plus the fallback prototypes given. */
export function findLoadMixinsOwners(items, fallbackProtos = []) {
  const owners = new Set();
  for (const item of items) {
    const p = item && typeof item === "object" ? ownerOfLoadMixins(Object.getPrototypeOf(item)) : null;
    if (p) owners.add(p);
  }
  for (const f of fallbackProtos) {
    const p = f && typeof f.loadMixins === "function" ? ownerOfLoadMixins(f) : null;
    if (p) owners.add(p);
  }
  return [...owners];
}

function wrapLoadMixins(proto, log) {
  const origLoad = proto.loadMixins;
  if (typeof origLoad !== "function" || origLoad[WRAP_MARK]) return null;
  const wrappedLoad = function sanctumSof45LoadMixins(...args) {
    const result = origLoad.apply(this, args);
    try { patchItem(this, log); } catch (e) { log.warn?.("Sanctum SOF-45 | rounds patch failed", e); }
    return result;
  };
  Object.defineProperty(wrappedLoad, WRAP_MARK, { value: true });
  proto.loadMixins = wrappedLoad;
  return () => { if (proto.loadMixins === wrappedLoad) proto.loadMixins = origLoad; };
}

/**
 * @param {object} deps
 * @param {object} [deps.itemProto]   a prototype with loadMixins (CPRItem.prototype or a test class)
 * @param {object[]} [deps.itemProtos] more prototypes to patch (e.g. CONFIG.Item.documentClass.prototype)
 * @param {Iterable} [deps.existingItems] items already prepared (see collectExistingItems)
 */
export function install({ itemProto, itemProtos = [], existingItems = [], log = console }) {
  const items = Array.from(existingItems).filter(Boolean);
  const protos = findLoadMixinsOwners(items, [itemProto, ...itemProtos]);
  if (!protos.length) throw new Error("CPRItem.loadMixins not found");
  const undo = protos.map((p) => wrapLoadMixins(p, log)).filter(Boolean);
  for (const item of items) {
    try { patchItem(item, log); } catch (e) { log.warn?.("Sanctum SOF-45 | rounds: could not wrap an existing item", e); }
  }
  return { protos, uninstall() { undo.forEach((u) => u()); } };
}
