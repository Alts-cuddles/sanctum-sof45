// Charged damage for Tech weapons: mock CPR items whose loadMixins assigns _createDamageRoll / bulletConsumption
// like CPR 0.92.4 / 0.93, installed through SOF-45's rounds install().
// Run: node tests/charged-damage-test.mjs
import assert from "node:assert/strict";
import { install } from "../scripts/roundspershot.js";
import { chargedDamageFor, parseFormula } from "../scripts/chargeddamage.js";

let n = 0;
const check = (c, m) => { assert.ok(c, m); n += 1; };

class CPRItem {
  constructor(type, flags = {}, damage = "4d6") { this.type = type; this.flags = { world: { ...flags } }; this.system = { damage }; this.seen = []; }
  getFlag(s, k) { return this.flags[s]?.[k]; }
  loadMixins() {
    if (this.type !== "weapon") return;
    this.bulletConsumption = () => 1;
    this._createDamageRoll = function (type) {
      // record the damage CPR sees, and that the formula is restored afterwards
      const roll = { type, damage: this.system.damage };
      if (type === "autofire") roll.damage = "2d6";
      return roll;
    };
  }
  prepare() { this.loadMixins(); }
}
const mk = (flags, damage) => { const i = new CPRItem("weapon", flags, damage); i.prepare(); return i; };

const h = install({ itemProto: CPRItem.prototype });
const TECH = { isTechWeapon: true };

let w = mk({ ...TECH, isCharged: true, damageCharged: "6d6" });
check(w._createDamageRoll("attack").damage === "6d6", "charged Tech shot uses charged damage");
check(w.system.damage === "4d6", "weapon's normal damage restored after the roll");
check(w._createDamageRoll("aimed").damage === "6d6", "charged Aimed shot uses charged damage");
check(w._createDamageRoll("damage").damage === "6d6", "plain damage type uses charged damage");
check(w._createDamageRoll("autofire").damage === "2d6", "autofire damage left to CPR");

w = mk({ ...TECH, isCharged: false, damageCharged: "6d6" });
check(w._createDamageRoll("attack").damage === "4d6", "uncharged uses normal damage");
w = mk({ ...TECH, isCharged: true });
check(w._createDamageRoll("attack").damage === "4d6", "blank charged damage = normal damage");
w = mk({ ...TECH, isCharged: true, damageCharged: "   " });
check(w._createDamageRoll("attack").damage === "4d6", "whitespace charged damage = normal damage");
w = mk({ isCharged: true, damageCharged: "6d6" });
check(w._createDamageRoll("attack").damage === "4d6", "non-Tech weapon ignores charged damage");
w = mk({ ...TECH, isCharged: true, damageCharged: " 5d6+1 " });
check(w._createDamageRoll("attack").damage === "5d6+1", "formula trimmed");

// toggling Charged between rolls is read live
w = mk({ ...TECH, isCharged: true, damageCharged: "6d6" });
check(w._createDamageRoll("attack").damage === "6d6", "charged");
w.flags.world.isCharged = false;
check(w._createDamageRoll("attack").damage === "4d6", "uncharged after toggle");

// re-prepare (CPR re-runs loadMixins on every data prep): still wrapped exactly once
w.flags.world.isCharged = true;
w.prepare(); w.prepare();
check(w._createDamageRoll("attack").damage === "6d6", "still charged damage after re-prepare");
check(w._createDamageRoll.__sanctumSof45DamageOriginal.__sanctumSof45DamageOriginal === undefined, "no double wrap");

w = mk({ ...TECH, isCharged: true, damageCharged: "6d6" });

// rounds wrap still applied
w = mk({ ...TECH });
check(typeof w.bulletConsumption === "function", "rounds wrap still present");

// non-weapon untouched
const a = new CPRItem("armor"); a.prepare();
check(a._createDamageRoll === undefined, "non-weapons untouched");

check(parseFormula("") === null && parseFormula(undefined) === null && parseFormula("3d6") === "3d6", "parseFormula");
check(chargedDamageFor(null) === null, "null item safe");

h.uninstall();
console.log(`charged damage: ${n}/${n} passed`);
