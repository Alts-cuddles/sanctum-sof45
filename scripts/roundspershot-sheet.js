// ============================================
// Sanctum SOF-45 - weapon sheet fields for rounds per shot
// ============================================
// Same fields, flags, labels and CSS class as Sanctum CPR Hooks 1.7.x (scripts/headshot-and-rounds.js), so the data is
// shared and, when both modules are on, the block is only added once (whichever module renders first adds it;
// the other sees the ".sanctum-rounds-per-shot" rows and skips).
import { FLAG_SCOPE, getElement, logError } from "./shared.js";
import { FLAG, parseCount } from "./roundspershot.js";
import { DAMAGE_CHARGED_FLAG, parseFormula } from "./chargeddamage.js";

const ROWS = [
  { key: FLAG.single, label: "Rounds per Single Shot", hint: "1" },
  { key: FLAG.autofire, label: "Rounds per Autofire Attack", hint: "10" },
  { key: FLAG.charged, label: "Rounds per Charged Shot", hint: "same as single", techOnly: true },
];

// "Damage per Charged Shot": Tech weapons only, GM only, directly under the rounds-per-shot rows. Blank = the
// weapon's normal damage. Its own class, so the rounds block's ".sanctum-rounds-per-shot" check (shared with
// Sanctum CPR Hooks) is not affected.
function injectChargedDamage(el, item, app, anchor) {
  if (!item.getFlag(FLAG_SCOPE, "isTechWeapon")) return;
  if (el.querySelector(".sanctum-charged-damage")) return;
  const rounds = typeof el.querySelectorAll === "function" ? el.querySelectorAll(".sanctum-rounds-per-shot") : [];
  const after = rounds.length ? rounds[rounds.length - 1] : anchor;
  const li = document.createElement("li");
  li.className = "item flexrow sanctum-charged-damage";
  const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  li.innerHTML = `
      <div class="item flexrow setting-name text-nowrap">Damage per Charged Shot</div>
      <div class="item flexrow setting-value text-nowrap item-end">
        <input type="text" data-sanctum-flag="${DAMAGE_CHARGED_FLAG}"
               placeholder="same as normal" value="${esc(parseFormula(item.getFlag(FLAG_SCOPE, DAMAGE_CHARGED_FLAG)) ?? "")}"
               ${app.isEditable === false ? "disabled" : ""}/>
      </div>`;
  const input = li.querySelector("input");
  input.addEventListener("change", async (ev) => {
    ev.stopPropagation();
    try {
      const f = parseFormula(input.value);
      if (f === null) await item.unsetFlag(FLAG_SCOPE, DAMAGE_CHARGED_FLAG);
      else await item.setFlag(FLAG_SCOPE, DAMAGE_CHARGED_FLAG, f);
    } catch (err) {
      logError(`save ${DAMAGE_CHARGED_FLAG}`, err, true);
    }
  });
  after.insertAdjacentElement("afterend", li);
}

export function injectRounds(app, html) {
  const item = app.item ?? app.document;
  if (!item || item.type !== "weapon" || !game.user.isGM) return false;
  const el = getElement(html) ?? getElement(app.element);
  if (!el) return false;
  if (el.querySelector(".sanctum-rounds-per-shot")) { addChargedDamage(el, item, app); return true; }
  // Anchor on CPR's own autofire multiplier input (not on translated text).
  const anchor = el.querySelector('input[name="system.fireModes.autoFire"]')?.closest("li");
  if (!anchor) return false;

  const isTech = !!item.getFlag(FLAG_SCOPE, "isTechWeapon");
  let after = anchor;
  for (const row of ROWS) {
    if (row.techOnly && !isTech) continue;
    const current = item.getFlag(FLAG_SCOPE, row.key);
    const li = document.createElement("li");
    li.className = "item flexrow sanctum-rounds-per-shot";
    li.innerHTML = `
      <div class="item flexrow setting-name text-nowrap">${row.label}</div>
      <div class="item flexrow setting-value text-nowrap item-end">
        <input type="number" min="1" step="1" data-sanctum-flag="${row.key}"
               placeholder="${row.hint}" value="${parseCount(current) ?? ""}"
               ${app.isEditable === false ? "disabled" : ""}/>
      </div>`;
    const input = li.querySelector("input");
    input.addEventListener("change", async (ev) => {
      ev.stopPropagation();
      try {
        const n = parseCount(input.value);
        if (n === null) await item.unsetFlag(FLAG_SCOPE, row.key);
        else await item.setFlag(FLAG_SCOPE, row.key, n);
      } catch (err) {
        logError(`save ${row.key}`, err, true);
      }
    });
    after.insertAdjacentElement("afterend", li);
    after = li;
  }
  injectChargedDamage(el, item, app, anchor);
  return true;
}

// The rounds rows were already there (this module or CPR Hooks added them): put the charged damage row after them.
function addChargedDamage(el, item, app) {
  const anchor = el.querySelector('input[name="system.fireModes.autoFire"]')?.closest("li");
  if (anchor) injectChargedDamage(el, item, app, anchor);
}

export function tryInjectRounds(app, html) {
  if (injectRounds(app, html)) return;
  setTimeout(() => injectRounds(app, getElement(app.element) ?? html), 100);
}
