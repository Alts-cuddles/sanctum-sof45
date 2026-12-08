// Node simulation of CPR 0.92.4's ammo spend with the SOF-45 Shotgun Automatic Control Group rule installed.
// bulletConsumption / hasAmmo (Loadable mixin) and dischargeItem (Attackable mixin) are extracted verbatim from the
// 0.92.4 source and attached the way CPRItem.loadMixins does it (onto each instance, on every prepare).
// Run: node tests/rounds-test.mjs   (CPR_SRC=<.../src/modules> to point at the CPR source)
// If a Sanctum CPR Hooks checkout exists (HOOKS_SRC), the composition tests run with its real bulletspershot.js, both install orders.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { install, roundsFor, isAutofireRoll, hasControlGroupWithShotgunAmmo } from "../scripts/roundspershot.js";

const CPR_SRC = process.env.CPR_SRC || "/workspace/cpr-study/fvtt-cpr-core-v0.92.4/src/modules";
const HOOKS_SRC = process.env.HOOKS_SRC || "/workspace/sanctum-cpr-hooks-work/scripts/bulletspershot.js";
function extract(src, signature) {
  const start = src.indexOf(signature);
  if (start < 0) throw new Error(`not found: ${signature}`);
  const re = /\)\s*\{/g; re.lastIndex = start;
  const m = re.exec(src);
  let i = m.index + m[0].length - 1, depth = 0;
  for (; i < src.length; i += 1) { if (src[i] === "{") depth += 1; else if (src[i] === "}") { depth -= 1; if (depth === 0) break; } }
  return src.slice(start, i + 1) + ";";
}
const loadableSrc = fs.readFileSync(path.join(CPR_SRC, "item/mixins/cpr-loadable.js"), "utf8");
const attackableSrc = fs.readFileSync(path.join(CPR_SRC, "item/mixins/cpr-attackable.js"), "utf8");
const rollsSrc = fs.readFileSync(path.join(CPR_SRC, "rolls/cpr-rolls.js"), "utf8");
const bulletSrc = extract(loadableSrc, "this.bulletConsumption = function bulletConsumption(");
const hasAmmoSrc = extract(loadableSrc, "this.hasAmmo = function hasAmmo(");
const dischargeSrc = extract(attackableSrc, "this.dischargeItem = function dischargeItem(");
assert.match(bulletSrc, /bulletCount = 10/, "CPR autofire = 10");
// the real roll cards CPR gives its autofire / suppressive / attack rolls
assert.match(rollsSrc, /cpr-autofire-rollcard\.hbs/);
assert.match(rollsSrc, /cpr-suppressive-fire-rollcard\.hbs/);
assert.match(rollsSrc, /cpr-attack-rollcard\.hbs/);

const SYSID = "cyberpunk-red-core";
// Roll classes with mangled names on purpose: the rule must not depend on class names.
class a1 {}
class b2 extends a1 { constructor() { super(); this.rollCard = `systems/${SYSID}/templates/chat/cpr-attack-rollcard.hbs`; } }
class c3 extends b2 { constructor() { super(); this.rollCard = `systems/${SYSID}/templates/chat/cpr-aimed-attack-rollcard.hbs`; } }
class d4 extends b2 { constructor() { super(); this.rollCard = `systems/${SYSID}/templates/chat/cpr-autofire-rollcard.hbs`; } }
class e5 extends b2 { constructor() { super(); this.rollCard = `systems/${SYSID}/templates/chat/cpr-suppressive-fire-rollcard.hbs`; } }
const Single = b2, Aimed = c3, Autofire = d4, Suppressive = e5;
// CPR's bulletConsumption is written against CPRRolls.CPRAutofireRoll / CPRSuppressiveFireRoll
const CPRRolls = { CPRAutofireRoll: Autofire, CPRSuppressiveFireRoll: Suppressive };
const LOGGER = { debug() {} };
const attach = new Function("CPRRolls", "LOGGER", `return function loadMixins() { ${bulletSrc}\n${hasAmmoSrc}\n${dischargeSrc} };`)(CPRRolls, LOGGER);

class StubItem {
  constructor({ type = "weapon", name = "Shotgun", magazine = 20, flags = {}, installedItems = [], actor } = {}) {
    this.type = type; this.name = name; this.flags = flags;
    this.system = { magazine: { value: magazine, max: 40 }, installedItems: { list: installedItems.map((i) => i.id) } };
    this.id = `i${Math.random()}`;
    this.actor = actor ?? { items: new Map(), updateEmbeddedDocuments: async (_t, list) => { this.lastUpdate = list; } };
    for (const i of installedItems) this.actor.items.set(i.id, i);
    this.prepareDerivedData();
  }
  prepareDerivedData() { this.loadMixins(); }
  loadMixins() { attach.call(this); }
  getFlag(s, k) { return this.flags[s]?.[k]; }
}
const upgrade = (name = "Shotgun Automatic Control Group") => ({ id: `u${Math.random()}`, type: "itemUpgrade", name });
const ammo = (name, variety) => ({ id: `a${Math.random()}`, type: "ammo", name, system: { variety } });
const slug = () => ammo("Shotgun Slug (Basic)", "shotgunSlug");
const shell = () => ammo("Shotgun Shell (Basic)", "shotgunShell");
const mk = (extra = {}) => new StubItem(extra);

const results = [];
async function test(name, fn) { try { await fn(); results.push([true, name]); } catch (e) { results.push([false, name, e]); if (process.env.DEBUG) console.error(e); } }

const preExisting = mk({ installedItems: [upgrade(), slug()] });
const handle = install({ itemProto: StubItem.prototype, existingItems: [preExisting], log: { warn() {} } });

await test("stock CPR with nothing special: single 1, aimed 1, autofire 10, suppressive 10", () => {
  const w = mk();
  assert.equal(w.bulletConsumption(new Single()), 1);
  assert.equal(w.bulletConsumption(new Aimed()), 1);
  assert.equal(w.bulletConsumption(new Autofire()), 10);
  assert.equal(w.bulletConsumption(new Suppressive()), 10);
});
await test("Control Group + slugs, no flag: Autofire and Suppressive Fire spend 4; single and aimed are unchanged", () => {
  const w = mk({ installedItems: [upgrade(), slug()] });
  assert.equal(w.bulletConsumption(new Autofire()), 4);
  assert.equal(w.bulletConsumption(new Single()), 1);
  assert.equal(w.bulletConsumption(new Aimed()), 1);
  assert.equal(w.bulletConsumption(new Suppressive()), 4);
});
await test("Control Group + shells, no flag: Autofire and Suppressive Fire spend 4", () => {
  const w = mk({ installedItems: [upgrade(), shell()] });
  assert.equal(w.bulletConsumption(new Autofire()), 4);
  assert.equal(w.bulletConsumption(new Suppressive()), 4);
});
await test("no Control Group, no flag (neither): Autofire and Suppressive Fire stay CPR's 10", () => {
  for (const inst of [[], [slug()], [shell()], [upgrade()]]) {
    const w = mk({ installedItems: inst });
    assert.equal(w.bulletConsumption(new Autofire()), 10);
    assert.equal(w.bulletConsumption(new Suppressive()), 10);
  }
});
await test("flag set, no Control Group: Autofire and Suppressive Fire both use the flag (4, 6, 20)", () => {
  for (const n of [4, 6, 20]) {
    const w = mk({ flags: { world: { bulletsAutofire: n } } });
    assert.equal(w.bulletConsumption(new Autofire()), n, `autofire ${n}`);
    assert.equal(w.bulletConsumption(new Suppressive()), n, `suppressive ${n}`);
    assert.equal(w.bulletConsumption(new Single()), 1);
  }
});
await test("flag plus Control Group: the flag wins for Autofire and Suppressive Fire (4, 6, 20)", () => {
  for (const n of [4, 6, 20]) for (const a of [slug, shell]) {
    const w = mk({ installedItems: [upgrade(), a()], flags: { world: { bulletsAutofire: n } } });
    assert.equal(w.bulletConsumption(new Autofire()), n, `autofire ${n}`);
    assert.equal(w.bulletConsumption(new Suppressive()), n, `suppressive ${n}`);
  }
});
await test("Suppressive Fire equals Autofire for every combination (property check)", () => {
  for (const inst of [[], [slug()], [upgrade()], [upgrade(), slug()], [upgrade(), shell()]]) {
    for (const flag of [undefined, 4, 6, 20, 10, "x", ""]) {
      const w = mk({ installedItems: inst, flags: flag === undefined ? {} : { world: { bulletsAutofire: flag } } });
      assert.equal(w.bulletConsumption(new Suppressive()), w.bulletConsumption(new Autofire()), `${inst.length} ${flag}`);
    }
  }
});
await test("Control Group + shells: Autofire (the Autofire-skill shell mode) spends 4", () => {
  const w = mk({ installedItems: [upgrade(), shell()] });
  assert.equal(w.bulletConsumption(new Autofire()), 4);
  assert.equal(w.bulletConsumption(new Single()), 1);
});
await test("items that existed before install are wrapped too", () => {
  assert.equal(preExisting.bulletConsumption(new Autofire()), 4);
});
await test("no Control Group installed: slugs/shells alone change nothing", () => {
  assert.equal(mk({ installedItems: [slug()] }).bulletConsumption(new Autofire()), 10);
  assert.equal(mk({ installedItems: [shell()] }).bulletConsumption(new Autofire()), 10);
});
await test("Control Group but no shotgun ammo loaded (nothing, or other ammo): unchanged", () => {
  assert.equal(mk({ installedItems: [upgrade()] }).bulletConsumption(new Autofire()), 10);
  assert.equal(mk({ installedItems: [upgrade(), ammo("Rifle (Tracer)", "rifle")] }).bulletConsumption(new Autofire()), 10);
});
await test("Control Group name matches loosely (case / punctuation / copy suffix)", () => {
  for (const n of ["shotgun automatic control group", "Shotgun Automatic Control Group (copy)", "SHOTGUN-AUTOMATIC CONTROL GROUP"]) {
    assert.equal(mk({ installedItems: [upgrade(n), slug()] }).bulletConsumption(new Autofire()), 4, n);
  }
  assert.equal(mk({ installedItems: [upgrade("Pistol Autosear"), slug()] }).bulletConsumption(new Autofire()), 10);
});
await test("an uninstalled upgrade (not in installedItems.list) does not count", () => {
  const w = mk({ installedItems: [slug()] });
  w.actor.items.set("loose", upgrade());
  assert.equal(w.bulletConsumption(new Autofire()), 10);
});
await test("hasAmmo uses the 4: 4 rounds left can Autofire, 3 cannot (CPR's own out-of-ammo check)", () => {
  assert.equal(mk({ installedItems: [upgrade(), slug()], magazine: 4 }).hasAmmo(new Autofire()), true);
  assert.equal(mk({ installedItems: [upgrade(), slug()], magazine: 3 }).hasAmmo(new Autofire()), false);
  assert.equal(mk({ magazine: 9 }).hasAmmo(new Autofire()), false, "stock weapon still needs 10");
});
await test("dischargeItem spends 4 from the magazine on Autofire and clamps at 0", async () => {
  const w = mk({ installedItems: [upgrade(), slug()], magazine: 10 });
  await w.dischargeItem(new Autofire());
  assert.equal(w.system.magazine.value, 6);
  await w.dischargeItem(new Autofire()); await w.dischargeItem(new Autofire());
  assert.equal(w.system.magazine.value, 0);
});
await test("invalid bulletsAutofire flag values count as unset (Control Group rule then applies)", () => {
  for (const bad of ["x", "", null, 0, -3]) {
    const w = mk({ installedItems: [upgrade(), slug()], flags: { world: { bulletsAutofire: bad } } });
    assert.equal(w.bulletConsumption(new Autofire()), 4, String(bad));
    assert.equal(w.bulletConsumption(new Suppressive()), 4, String(bad));
  }
  const x = mk({ installedItems: [upgrade(), slug()], flags: { world: { bulletsAutofire: 10 } } });
  assert.equal(x.bulletConsumption(new Autofire()), 10, "an explicit 10 is respected");
  assert.equal(x.bulletConsumption(new Suppressive()), 10);
});
await test("a number other than CPR's 10 (another module changed it) is left alone", () => {
  const w = mk({ installedItems: [upgrade(), slug()] });
  assert.equal(roundsFor(w, 7, new Autofire()), 7);
  assert.equal(roundsFor(w, 1, new Autofire()), 1);
  assert.equal(roundsFor(w, 4, new Autofire()), 4);
});
await test("Autofire is recognised from the roll card, not class names (class names here are a1..e5)", () => {
  assert.equal(isAutofireRoll(new Autofire()), true);
  assert.equal(isAutofireRoll(new Suppressive()), true);
  assert.equal(isAutofireRoll(new Single()), false);
  assert.equal(isAutofireRoll({}), false);
  assert.equal(isAutofireRoll(null), false);
});
await test("non-weapons and unknown rolls are untouched", () => {
  const up = mk({ type: "itemUpgrade", installedItems: [upgrade(), slug()] });
  assert.equal(up.bulletConsumption.__sanctumSof45Rounds, undefined);
  assert.equal(roundsFor({ type: "armor" }, 10, new Autofire()), 10);
  const w = mk({ installedItems: [upgrade(), slug()] });
  assert.equal(roundsFor(w, 10, undefined), 10, "no roll object -> CPR's number");
});
await test("re-preparing the item (CPR does this on every update) neither double-wraps nor loses the wrap", () => {
  const w = mk({ installedItems: [upgrade(), slug()] });
  const first = w.bulletConsumption;
  w.prepareDerivedData(); w.prepareDerivedData();
  assert.notEqual(w.bulletConsumption, first, "CPR re-assigned a fresh method");
  assert.equal(w.bulletConsumption.__sanctumSof45Rounds, true);
  assert.equal(w.bulletConsumption(new Autofire()), 4);
});
await test("loading / unloading ammo and removing the group take effect live (no cache)", () => {
  const w = mk({ installedItems: [upgrade(), slug()] });
  assert.equal(w.bulletConsumption(new Autofire()), 4);
  const ammoId = w.system.installedItems.list[1];
  w.system.installedItems.list.splice(1, 1);
  assert.equal(w.bulletConsumption(new Autofire()), 10);
  w.system.installedItems.list.push(ammoId);
  assert.equal(w.bulletConsumption(new Autofire()), 4);
  w.system.installedItems.list.splice(0, 1);
  assert.equal(w.bulletConsumption(new Autofire()), 10);
});
await test("a throwing item lookup falls back to the previous amount", () => {
  const w = mk({ installedItems: [upgrade(), slug()] });
  w.actor.items = { get() { throw new Error("nope"); } };
  assert.equal(w.bulletConsumption(new Autofire()), 10);
});
await test("hasControlGroupWithShotgunAmmo helper", () => {
  assert.equal(hasControlGroupWithShotgunAmmo(mk({ installedItems: [upgrade(), slug()] })), true);
  assert.equal(hasControlGroupWithShotgunAmmo(mk({ installedItems: [slug()] })), false);
  assert.equal(hasControlGroupWithShotgunAmmo({}), false);
});

// ---- composition with Sanctum CPR Hooks' own rounds per shot (real file), both install orders ----
if (fs.existsSync(HOOKS_SRC)) {
  const hooks = await import(HOOKS_SRC);
  handle.uninstall();
  const bothOrders = [["SOF-45 first, then CPR Hooks", ["sof", "hooks"]], ["CPR Hooks first, then SOF-45", ["hooks", "sof"]]];
  for (const [label, order] of bothOrders) {
    class Item2 extends StubItem {}
    const hs = [];
    for (const which of order) {
      hs.push(which === "sof"
        ? install({ itemProto: Item2.prototype, log: { warn() {} } })
        : hooks.install({ itemProto: Item2.prototype, log: { warn() {} } }));
    }
    const mk2 = (extra) => new Item2(extra);
    await test(`[${label}] no weapon flags: Control Group + slugs Autofire = 4, Suppressive Fire = 4, single = 1`, () => {
      const w = mk2({ installedItems: [upgrade(), slug()] });
      assert.equal(w.bulletConsumption(new Autofire()), 4);
      assert.equal(w.bulletConsumption(new Single()), 1);
      assert.equal(w.bulletConsumption(new Suppressive()), 4);
    });
    await test(`[${label}] flag set (4, 6, 20), with and without the Control Group: Autofire = Suppressive Fire = flag`, () => {
      for (const n of [4, 6, 20]) for (const inst of [[], [upgrade(), slug()], [upgrade(), shell()]]) {
        const w = mk2({ installedItems: inst, flags: { world: { bulletsAutofire: n } } });
        assert.equal(w.bulletConsumption(new Autofire()), n, `autofire ${n} ${inst.length}`);
        assert.equal(w.bulletConsumption(new Suppressive()), n, `suppressive ${n} ${inst.length}`);
      }
    });
    await test(`[${label}] neither (no flag, no Control Group): Autofire = Suppressive Fire = 10`, () => {
      const w = mk2({});
      assert.equal(w.bulletConsumption(new Autofire()), 10);
      assert.equal(w.bulletConsumption(new Suppressive()), 10);
    });
    await test(`[${label}] bulletsAutofire=6 flag wins: Autofire = 6, suppressive = 6 (CPR Hooks rule), single unchanged`, () => {
      const w = mk2({ installedItems: [upgrade(), slug()], flags: { world: { bulletsAutofire: 6 } } });
      assert.equal(w.bulletConsumption(new Autofire()), 6);
      assert.equal(w.bulletConsumption(new Suppressive()), 6);
      assert.equal(w.bulletConsumption(new Single()), 1);
    });
    await test(`[${label}] bulletsSingle=3 still applies to single/aimed; Autofire still 4 from the ammo rule`, () => {
      const w = mk2({ installedItems: [upgrade(), shell()], flags: { world: { bulletsSingle: 3 } } });
      assert.equal(w.bulletConsumption(new Single()), 3);
      assert.equal(w.bulletConsumption(new Aimed()), 3);
      assert.equal(w.bulletConsumption(new Autofire()), 4);
    });
    await test(`[${label}] charged Tech weapon flags don't interfere (single/charged path untouched)`, () => {
      const w = mk2({ installedItems: [upgrade(), slug()], flags: { world: { isTechWeapon: true, isCharged: true, bulletsCharged: 5 } } });
      assert.equal(w.bulletConsumption(new Single()), 5);
      assert.equal(w.bulletConsumption(new Autofire()), 4);
    });
    await test(`[${label}] repeated prepares keep the composition stable`, () => {
      const w = mk2({ installedItems: [upgrade(), slug()], flags: { world: { bulletsAutofire: 6 } } });
      for (let i = 0; i < 4; i += 1) w.prepareDerivedData();
      assert.equal(w.bulletConsumption(new Autofire()), 6);
      const x = mk2({ installedItems: [upgrade(), slug()] });
      for (let i = 0; i < 4; i += 1) x.prepareDerivedData();
      assert.equal(x.bulletConsumption(new Autofire()), 4);
    });
    hs.reverse().forEach((h) => h.uninstall());
  }
} else {
  console.log(`(skipped CPR Hooks composition tests: ${HOOKS_SRC} not found)`);
}
await test("uninstall restores CPR's loadMixins", () => {
  class Item3 extends StubItem {}
  const h = install({ itemProto: Item3.prototype, log: { warn() {} } });
  h.uninstall();
  assert.equal(new Item3({ installedItems: [upgrade(), slug()] }).bulletConsumption(new Autofire()), 10);
});

let failed = 0;
for (const [ok, name, err] of results) {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) { failed += 1; console.log(`      ${err?.message?.split("\n").slice(0, 4).join(" | ")}`); }
}
console.log(`\nrounds: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
