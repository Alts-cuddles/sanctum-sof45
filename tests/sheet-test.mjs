// Weapon-sheet block for rounds per shot (fake DOM + Foundry stubs). Also checks it composes with the real
// Sanctum CPR Hooks sheet block (HOOKS_DIR, optional): same rows / flags, added only once, either order.
// Run: node tests/sheet-test.mjs
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const HOOKS_DIR = process.env.HOOKS_DIR || "/workspace/sanctum-cpr-hooks-work/scripts";
globalThis.Hooks = { on: () => 1, once: () => {}, off: () => {} };
globalThis.game = { ready: false, system: { id: "cyberpunk-red-core" }, user: { isGM: true } };
globalThis.HTMLElement = class {};
globalThis.document = {
  createElement() {
    const el = { className: "", _html: "", listeners: {}, children: [] };
    Object.defineProperty(el, "innerHTML", { set(v) { el._html = v; }, get() { return el._html; } });
    el.querySelector = (sel) => {
      if (sel !== "input") return null;
      const m = /data-sanctum-flag="([^"]+)"[^>]*value="([^"]*)"/s.exec(el._html);
      const input = { dataset: { sanctumFlag: m[1] }, value: m[2], disabled: /disabled/.test(el._html),
        addEventListener: (ev, fn) => { input.fire = (v) => { input.value = v; return fn({ stopPropagation() {} }); }; } };
      el._input = input; return input;
    };
    return el;
  },
};
const { injectRounds } = await import("../scripts/roundspershot-sheet.js");

function sheet({ tech = false, flags = {}, hasAnchor = true, type = "weapon" } = {}) {
  const inserted = [];
  const li = { insertAdjacentElement: (_w, n) => { inserted.push(n); li.next = n; n.insertAdjacentElement = li.insertAdjacentElement; } };
  const root = new HTMLElement();
  root.querySelector = (sel) => {
    if (sel === ".sanctum-rounds-per-shot") return inserted[0] ?? null;
    if (sel === ".sanctum-charged-damage") return inserted.find((r) => r.className.includes("sanctum-charged-damage")) ?? null;
    if (sel.includes("system.fireModes.autoFire")) return hasAnchor ? { closest: () => li } : null;
    return null;
  };
  const f = { ...(tech ? { isTechWeapon: true } : {}), ...flags };
  const calls = [];
  const item = { type, getFlag: (s, k) => f[k], setFlag: async (s, k, v) => { calls.push(["set", s, k, v]); f[k] = v; },
    unsetFlag: async (s, k) => { calls.push(["unset", s, k]); delete f[k]; } };
  return { app: { item, element: root, isEditable: true }, root, inserted, calls };
}
const results = [];
async function test(name, fn) { try { await fn(); results.push([true, name]); } catch (e) { results.push([false, name, e]); } }

await test("non-tech weapon: single + autofire rows only", () => {
  const s = sheet(); assert.equal(injectRounds(s.app, s.root), true);
  assert.deepEqual(s.inserted.map((r) => r._input.dataset.sanctumFlag), ["bulletsSingle", "bulletsAutofire"]);
  assert.ok(s.inserted.every((r) => r.className.includes("sanctum-rounds-per-shot")));
});
await test("Tech weapon: charged row added", () => {
  const s = sheet({ tech: true }); injectRounds(s.app, s.root);
  assert.deepEqual(s.inserted.map((r) => r._input.dataset.sanctumFlag), ["bulletsSingle", "bulletsAutofire", "bulletsCharged", "damageCharged"]);
  assert.match(s.inserted[2]._html, /Rounds per Charged Shot/);
});
await test("existing values show; empty shows blank (placeholder = CPR default)", () => {
  const s = sheet({ flags: { bulletsAutofire: 6 } }); injectRounds(s.app, s.root);
  assert.equal(s.inserted[0]._input.value, ""); assert.equal(s.inserted[1]._input.value, "6");
  assert.match(s.inserted[1]._html, /placeholder="10"/); assert.match(s.inserted[0]._html, /placeholder="1"/);
});
await test("typing saves a flag (world scope); clearing removes it; junk removes it", async () => {
  const s = sheet(); injectRounds(s.app, s.root);
  await s.inserted[0]._input.fire("3");
  await s.inserted[0]._input.fire("");
  await s.inserted[1]._input.fire("0");
  assert.deepEqual(s.calls, [["set", "world", "bulletsSingle", 3], ["unset", "world", "bulletsSingle"], ["unset", "world", "bulletsAutofire"]]);
});
await test("players get no block; no anchor (not a ranged weapon sheet) -> nothing, returns false; non-weapons ignored", () => {
  game.user.isGM = false; const p = sheet(); assert.equal(injectRounds(p.app, p.root), false); assert.equal(p.inserted.length, 0);
  game.user.isGM = true; const n = sheet({ hasAnchor: false }); assert.equal(injectRounds(n.app, n.root), false);
  const a = sheet({ type: "armor" }); assert.equal(injectRounds(a.app, a.root), false); assert.equal(a.inserted.length, 0);
});
await test("not injected twice on re-render", () => {
  const s = sheet(); injectRounds(s.app, s.root); const n = s.inserted.length; assert.equal(injectRounds(s.app, s.root), true); assert.equal(s.inserted.length, n);
});

const hooksFile = path.join(HOOKS_DIR, "headshot-and-rounds.js");
if (fs.existsSync(hooksFile)) {
  const hooksSheet = (await import(hooksFile)).injectRounds;
  await test("CPR Hooks on: same rows and flags as CPR Hooks' own block", () => {
    for (const tech of [false, true]) {
      const a = sheet({ tech }), b = sheet({ tech });
      injectRounds(a.app, a.root); hooksSheet(b.app, b.root);
      assert.deepEqual(a.inserted.filter((r) => !r.className.includes("sanctum-charged-damage")).map((r) => r._input.dataset.sanctumFlag), b.inserted.map((r) => r._input.dataset.sanctumFlag));
      assert.deepEqual(a.inserted.filter((r) => !r.className.includes("sanctum-charged-damage")).map((r) => [r.className, r._html]), b.inserted.map((r) => [r.className, r._html]));
    }
  });
  await test("CPR Hooks on: no duplicate fields whichever module renders first", () => {
    for (const order of [["sof", "hooks"], ["hooks", "sof"]]) {
      const s = sheet({ tech: true });
      for (const w of order) (w === "sof" ? injectRounds : hooksSheet)(s.app, s.root);
      assert.equal(s.inserted.filter((r) => !r.className.includes("sanctum-charged-damage")).length, 3, order.join(","));
      assert.equal(s.inserted.filter((r) => r.className.includes("sanctum-charged-damage")).length, 1, order.join(","));
    }
  });
} else {
  console.log(`(skipped CPR Hooks sheet composition tests: ${hooksFile} not found)`);
}

await test("charged damage row: Tech only, saves / clears world.damageCharged, not duplicated, GM only", async () => {
  const n = sheet(); injectRounds(n.app, n.root);
  assert.equal(n.inserted.filter((r) => r.className.includes("sanctum-charged-damage")).length, 0);
  const s = sheet({ tech: true, flags: { damageCharged: "6d6" } }); injectRounds(s.app, s.root);
  const row = s.inserted.find((r) => r.className.includes("sanctum-charged-damage"));
  assert.match(row._html, /Damage per Charged Shot/); assert.match(row._html, /type="text"/);
  assert.equal(row._input.value, "6d6");
  await row._input.fire(" 5d6+2 "); await row._input.fire("");
  assert.deepEqual(s.calls, [["set", "world", "damageCharged", "5d6+2"], ["unset", "world", "damageCharged"]]);
  injectRounds(s.app, s.root);
  assert.equal(s.inserted.filter((r) => r.className.includes("sanctum-charged-damage")).length, 1);
  game.user.isGM = false; const p = sheet({ tech: true }); injectRounds(p.app, p.root); game.user.isGM = true;
  assert.equal(p.inserted.length, 0);
});

let failed = 0;
for (const [ok, name, err] of results) { console.log(`${ok ? "PASS" : "FAIL"}  ${name}`); if (!ok) { failed += 1; console.log(`      ${err?.message}`); } }
console.log(`\nsheet: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
