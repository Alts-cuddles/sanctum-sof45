// ============================================
// Sanctum SOF-45 - rounds spent per shot (single, Aimed, Autofire, Suppressive Fire, Tech charged)
// ============================================
// The same feature as Sanctum CPR Hooks 1.7.x "Rounds per shot", with the same weapon flags, so data is shared:
//   world.bulletsSingle    rounds per single / Aimed shot                  (unset = CPR: 1)
//   world.bulletsAutofire  rounds per Autofire attack (Suppressive Fire    (unset = CPR: 10, or 4 with the
//                          uses the same number)                            Shotgun Automatic Control Group)
//   world.bulletsCharged   rounds per Tech charged shot                    (unset = the single-shot number)
// A shot is "charged" when the weapon has the Tech rebuild flag (world.isTechWeapon) and its Charged toggle
// (world.isCharged) is on, exactly as CPR Hooks reads Sanctum Tech Power. Invalid values count as unset.
//
// Plus the SOF 2045 rule, source pg. 115, "Shotgun Automatic Control Group":
//   "While loaded with slugs ... This weapon consumes 4 slugs when fired in Autofire mode."
//   "While loaded with shells, when using the Shotgun Shell alternate firing mode the user can choose
//    to consume 4 shotgun shells instead of 1 and attack using the Autofire Skill instead of the
//    Shoulder Arms Skill."
// In CPR 0.92.4 both of those are the Autofire attack, so a weapon with the Control Group installed and slugs or
// shells loaded spends 4 rounds on Autofire instead of CPR's 10. Suppressive Fire spends whatever the same
// weapon's Autofire would. Precedence for Autofire / Suppressive Fire: the weapon's own bulletsAutofire flag,
// else the Control Group's 4, else CPR's 10.
//
// CPR spends ammo through one method, `item.bulletConsumption(cprRoll)` (Loadable mixin): 10 for Autofire and
// Suppressive Fire, 1 for everything else. Both `dischargeItem()` (the real magazine decrement) and `hasAmmo()`
// (the out-of-ammo check) call it, so changing only that number keeps CPR's whole ammo flow. The mixin methods are
// assigned onto each item instance every time it prepares data (CPRItem.prepareDerivedData -> loadMixins), so the
// wrap goes on loadMixins.
//
// Next to Sanctum CPR Hooks (1.7.x): when Hooks' own bulletConsumption wrap is on the weapon, Hooks owns the
// flag numbers (single / Autofire / charged) and this module does NOT apply them, so nothing is counted twice,
// in either install order. It only adds the Control Group's 4, and only where no bulletsAutofire flag is set.
// Without CPR Hooks this module applies the flags itself.

import { patchDamage } from "./chargeddamage.js";

export const FLAG_SCOPE = "world";
export const AUTOFIRE_FLAG = "bulletsAutofire";
export const FLAG = { single: "bulletsSingle", autofire: "bulletsAutofire", charged: "bulletsCharged" };
export const CPR_SINGLE_ROUNDS = 1;
export const CPR_AUTOFIRE_ROUNDS = 10;
export const GROUP_ROUNDS = 4;
// Sanctum CPR Hooks 1.7.x marks its own bulletConsumption wrap with this property (scripts/bulletspershot.js).
const HOOKS_MARK = "__sanctumBullets";
const GROUP_KEY = "shotgunautomaticcontrolgroup";
const SHOTGUN_AMMO = new Set(["shotgunslug", "shotgunshell"]);

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/** A whole number >= 1, or null (empty / invalid means "use CPR's number"). Same as CPR Hooks' parseCount. */
export function parseCount(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? n : null;
}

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

/** The per-weapon "bulletsAutofire" flag (world scope): a whole number >= 1, or null if unset / invalid. */
export function explicitAutofireAmount(item) {
  if (typeof item?.getFlag !== "function") return null;
  return parseCount(item.getFlag(FLAG_SCOPE, AUTOFIRE_FLAG));
}

/** Weapon has the Shotgun Automatic Control Group installed and slugs or shells loaded. */
export function hasControlGroupWithShotgunAmmo(item) {
  const list = installed(item);
  const group = list.some((i) => i.type === "itemUpgrade" && norm(i.name).includes(GROUP_KEY));
  if (!group) return false;
  return list.some((i) => i.type === "ammo" && SHOTGUN_AMMO.has(norm(i.system?.variety)));
}

/**
 * True when Sanctum CPR Hooks' own rounds-per-shot wrap is on this weapon's bulletConsumption (anywhere in the
 * wrap chain, so it works whichever module installed first). Hooks marks its wrap `__sanctumBullets` and keeps the
 * function it wraps in `__sanctumOriginal`; this module's wrap keeps its inner function in `__sanctumSof45Original`.
 */
export function hooksRoundsActive(item) {
  let fn = item?.bulletConsumption;
  for (let guard = 0; typeof fn === "function" && guard < 16; guard += 1) {
    if (fn[HOOKS_MARK]) return true;
    fn = fn.__sanctumOriginal ?? fn.__sanctumSof45Original;
  }
  return false;
}

/**
 * Rounds to spend, given the number CPR (and anything wrapped before us) returned for this roll.
 * Only CPR's own figures are replaced: 10 for an Autofire / Suppressive Fire roll, 1 for any other roll.
 * Any other number (another module already changed it) is returned unchanged.
 * @param {object} [opts]
 * @param {boolean} [opts.hooks] force "CPR Hooks owns the flag numbers" on/off (default: detect from the item)
 */
export function roundsFor(item, base, cprRoll, opts = {}) {
  if (item?.type !== "weapon" || typeof item?.getFlag !== "function") return base;
  const hooks = opts.hooks ?? hooksRoundsActive(item);
  const read = (key) => parseCount(item.getFlag(FLAG_SCOPE, key));

  if (base === CPR_AUTOFIRE_ROUNDS) {
    // Autofire / Suppressive Fire (CPR returns 10 only for those two).
    const explicit = read(FLAG.autofire);
    // An explicit bulletsAutofire flag wins over the Control Group's 4 and over CPR's 10, for Autofire and
    // Suppressive Fire alike. With CPR Hooks on it applies that number itself, so it is not changed again here.
    if (explicit !== null) return hooks ? base : explicit;
    if (!isAutofireRoll(cprRoll)) return base;
    return hasControlGroupWithShotgunAmmo(item) ? GROUP_ROUNDS : base;
  }

  if (base === CPR_SINGLE_ROUNDS && !hooks && !isAutofireRoll(cprRoll)) {
    // Single and Aimed shots. A charged Tech shot uses bulletsCharged if set, else the single-shot number.
    const charged = !!item.getFlag(FLAG_SCOPE, "isTechWeapon") && !!item.getFlag(FLAG_SCOPE, "isCharged");
    return (charged ? read(FLAG.charged) : null) ?? read(FLAG.single) ?? base;
  }
  return base;
}

const WRAP_MARK = "__sanctumSof45Rounds";

function unwrap(fn) {
  while (fn && fn[WRAP_MARK] && typeof fn.__sanctumSof45Original === "function") fn = fn.__sanctumSof45Original;
  return fn;
}

function patchItem(item, log) {
  // Charged damage for Tech weapons rides on the same loadMixins patch (scripts/chargeddamage.js).
  try { patchDamage(item, log); } catch (e) { log.warn?.("Sanctum SOF-45 | charged damage patch failed", e); }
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

// When libWrapper is active, loadMixins is wrapped through it instead of being replaced directly.
// Replacing it directly after another module (e.g. Pneuma's Combat Tools) wrapped it with libWrapper makes
// libWrapper report "non-libWrapper wrapping" and can drop the other module's wrapper.
const LIBWRAPPER_MODULE = "sanctum-sof45";
const libWrapped = new WeakSet();   // prototypes this module wrapped through libWrapper
const libTargets = new WeakMap();   // prototype -> key under globalThis._sanctumSof45RoundsTargets.targets

// libWrapper registers by a global path string, so the prototype is exposed on a global object (same approach
// Pneuma's Combat Tools uses). If that prototype already carries a libWrapper wrapper registered under another
// path, libWrapper finds it on the property itself and adds to the same chain.
function libWrapperTargetPath(proto) {
  const ns = (globalThis._sanctumSof45RoundsTargets ??= { targets: {} });
  let key = libTargets.get(proto);
  if (!key) {
    key = `t${Object.keys(ns.targets).length}`;
    ns.targets[key] = proto;
    libTargets.set(proto, key);
  }
  return `_sanctumSof45RoundsTargets.targets.${key}.loadMixins`;
}

function wrapLoadMixins(proto, log) {
  const origLoad = proto.loadMixins;
  if (typeof origLoad !== "function" || origLoad[WRAP_MARK] || libWrapped.has(proto)) return null;

  const patch = function (result) {
    try { patchItem(this, log); } catch (e) { log.warn?.("Sanctum SOF-45 | rounds patch failed", e); }
    return result;
  };

  const lw = globalThis.libWrapper;
  if (typeof lw?.register === "function") {
    try {
      const id = lw.register(LIBWRAPPER_MODULE, libWrapperTargetPath(proto), function sanctumSof45LoadMixins(wrapped, ...args) {
        const result = wrapped.apply(this, args);
        return patch.call(this, result);
      }, lw.WRAPPER ?? "WRAPPER");
      libWrapped.add(proto);
      return () => {
        libWrapped.delete(proto);
        try { lw.unregister(LIBWRAPPER_MODULE, id); } catch (e) { log.warn?.("Sanctum SOF-45 | could not unregister rounds wrapper", e); }
      };
    } catch (e) {
      log.warn?.("Sanctum SOF-45 | libWrapper registration failed, wrapping loadMixins directly", e);
    }
  }

  const wrappedLoad = function sanctumSof45LoadMixins(...args) {
    const result = origLoad.apply(this, args);
    return patch.call(this, result);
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
