// ============================================
// Sanctum SOF-45 - charged damage for Tech weapons
// ============================================
// Same idea as "Rounds per Charged Shot" (roundspershot.js / roundspershot-sheet.js):
//   world.damageCharged   damage formula for a Tech charged shot   (unset / blank = the weapon's normal damage)
// A shot is "charged" when the weapon has the Tech rebuild flag (world.isTechWeapon) and its Charged toggle
// (world.isCharged) is on, exactly as the charged rounds number and Sanctum Tech Power read it.
//
// CPR builds every weapon damage roll through the item's `_createDamageRoll(type, actor)` (Attackable mixin):
// the actor sheet's Damage button and the attack card's Damage button both call `item.createRoll("damage", ...)`,
// which calls it. Like bulletConsumption, that method is assigned onto each item instance every time the item
// prepares data (CPRItem.prepareDerivedData -> loadMixins), so the wrap goes on through the same loadMixins
// patch as the rounds-per-shot wrap (roundspershot.js patchItem calls patchDamage).
//
// While charged, the charged formula is put in place of `system.damage` for the duration of that one
// (synchronous) call, so CPR's own damage flow still runs on top of it: loaded ammo damage overrides
// (set / modify / minimum), damage upgrade mods, role and Active Effect damage mods, crits. Afterwards the
// weapon's real damage is put back. Autofire damage is always 2d6 in CPR (setAutofire), so it is left alone,
// just as charged rounds only apply to single / Aimed shots.

export const FLAG_SCOPE = "world";
export const DAMAGE_CHARGED_FLAG = "damageCharged";

const WRAP_MARK = "__sanctumSof45ChargedDamage";

/** The charged damage formula as a non-empty trimmed string, or null (blank = normal damage). */
export function parseFormula(value) {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

/** True when this weapon is a Tech weapon with its Charged toggle on. */
export function isChargedShot(item) {
  if (item?.type !== "weapon" || typeof item?.getFlag !== "function") return false;
  return !!item.getFlag(FLAG_SCOPE, "isTechWeapon") && !!item.getFlag(FLAG_SCOPE, "isCharged");
}

/** The charged damage formula to use for this damage roll, or null to leave CPR's damage alone. */
export function chargedDamageFor(item, type) {
  if (!isChargedShot(item)) return null;
  if (String(type ?? "").toLowerCase() === "autofire") return null;
  return parseFormula(item.getFlag(FLAG_SCOPE, DAMAGE_CHARGED_FLAG));
}

function unwrap(fn) {
  while (fn && fn[WRAP_MARK] && typeof fn.__sanctumSof45DamageOriginal === "function") fn = fn.__sanctumSof45DamageOriginal;
  return fn;
}

/** Wrap one weapon's _createDamageRoll (called from roundspershot.js after loadMixins assigns it). */
export function patchDamage(item, log = console) {
  if (item?.type !== "weapon" || typeof item._createDamageRoll !== "function" || item._createDamageRoll[WRAP_MARK]) return;
  const orig = unwrap(item._createDamageRoll);
  const wrapped = function sanctumSof45CreateDamageRoll(type, ...rest) {
    let formula = null;
    try { formula = chargedDamageFor(this, type); } catch (e) { log.warn?.("Sanctum SOF-45 | charged damage: using normal damage", e); }
    if (formula === null || !this.system) return orig.call(this, type, ...rest);
    const had = Object.prototype.hasOwnProperty.call(this.system, "damage");
    const previous = this.system.damage;
    this.system.damage = formula;
    try {
      return orig.call(this, type, ...rest);
    } finally {
      if (had) this.system.damage = previous;
      else delete this.system.damage;
    }
  };
  Object.defineProperty(wrapped, WRAP_MARK, { value: true });
  Object.defineProperty(wrapped, "__sanctumSof45DamageOriginal", { value: orig });
  item._createDamageRoll = wrapped;
}
