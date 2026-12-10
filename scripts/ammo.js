import { FLAG_SCOPE, logError, resolveActor, resolveSpeakerActor, findWeaponsByTitle, isDamageRollCard, toJQuery, readD6Results } from "./shared.js";

console.log("Sanctum Ammo Hooks 2.2 | Loading...");

const ammoHookList = [
  "_explosiveDamageHookId",
  "_explosiveCritHookId",
  "_explosiveUpdateHookId",
  "_highPrecisionHookId",
  "_ammoReminderHookId"
];

ammoHookList.forEach(id => {
  if (window[id]) {
    Hooks.off("renderCPRRollDialog", window[id]);
    Hooks.off("createChatMessage", window[id]);
    Hooks.off("updateActor", window[id]);
    delete window[id];
  }
});

if (!window._ammoHookProcessed) window._ammoHookProcessed = new WeakMap();
if (!window._sanctumProcessed) window._sanctumProcessed = new Set();
if (!window._explosiveProcessed) window._explosiveProcessed = new Set();

function getDiceValues(content, message) {
  const values = [];
  const regex = /d6_(\d)(_preem)?\.svg/g;
  let match;
  while ((match = regex.exec(content)) !== null) {
    values.push(parseInt(match[1]));
  }
  // CPR 0.93 (V13): no dice images; the native roll is on the message
  if (values.length === 0 && message?.rolls?.length) values.push(...readD6Results(message, ""));
  if (values.length === 0) {
    const numbers = [...content.matchAll(/>([1-6])</g)].map(m => parseInt(m[1]));
    if (numbers.length >= 3) values.push(...numbers.slice(0, 6));
  }
  return values;
}

function alreadyProcessed(id) {
  if (window._sanctumProcessed.has(id)) return true;
  window._sanctumProcessed.add(id);
  if (window._sanctumProcessed.size > 100) {
    const first = window._sanctumProcessed.values().next().value;
    window._sanctumProcessed.delete(first);
  }
  return false;
}

// ------------------------------------------------------------
// SOF-45 ammo detection. CPR 0.92.4's ammo "type" is a fixed list with no SOF
// values, so the loaded ammo item's NAME is the key (legacy type values still count).
// ------------------------------------------------------------
const AMMO_KINDS = [
  ["highprecision", /high.?precision/i],
  ["tracer", /tracer/i],
  ["explosive", /explosive/i],
  ["burrowing", /burrowing/i],
  ["highvelocity", /high.?velocity/i],
  ["hyperexpansive", /hyper.?expansive/i],
  ["hollowpoint", /hollow.?point|serrated/i],
  ["arrowhypo", /arrowhypo|airhypo/i],
  ["airburst", /airburst/i]
];

function ammoKindsOf(ammoItem) {
  const kinds = new Set();
  if (!ammoItem) return kinds;
  const name = ammoItem.name || "";
  const type = String(ammoItem.system?.type || "").toLowerCase();
  for (const [kind, re] of AMMO_KINDS) if (re.test(name) || type === kind) kinds.add(kind);
  return kinds;
}

function loadedAmmo(actor, weapon) {
  const installed = weapon?.system?.installedItems?.list || [];
  return installed.map(id => actor?.items?.get(id)).filter(a => a?.type === "ammo");
}

function weaponAmmoKinds(actor, weapon) {
  const kinds = new Set();
  for (const a of loadedAmmo(actor, weapon)) for (const k of ammoKindsOf(a)) kinds.add(k);
  return kinds;
}

function getSelectedFireMode(itemId) {
  if (!itemId) return null;
  const checkboxes = document.querySelectorAll(`a.fire-checkbox[data-item-id="${itemId}"]`);
  for (const a of checkboxes) {
    const icon = a.querySelector("i");
    if (icon && icon.classList.contains("fa-circle-dot")) {
      return a.dataset.fireMode;
    }
  }
  return null;
}

function canUseHighPrecision(actor, item) {
  if (!actor || !item) return false;

  let soloRank = 0;

  const roleInfo = actor.system?.roleInfo;
  if (roleInfo) {
    if (roleInfo.activeRole?.toLowerCase() === "solo") {
      soloRank = roleInfo.rank ?? roleInfo.roleRank ?? roleInfo.value ?? 0;
    }
    if (roleInfo.roles) {
      const solo = Object.values(roleInfo.roles).find(r =>
        (r.name || r.role || "").toLowerCase() === "solo"
      );
      if (solo) soloRank = solo.rank ?? solo.value ?? solo.level ?? 0;
    }
  }

  if (soloRank < 1) {
    const soloItem = actor.items.find(i =>
      i.type === "role" && i.name.toLowerCase() === "solo"
    );
    if (soloItem) {
      soloRank = soloItem.system?.rank ?? soloItem.system?.value ?? soloItem.system?.level ?? 0;
    }
  }

  if (soloRank >= 1) {
    console.log("%c[High Precision] Qualified via Solo role (rank " + soloRank + ")", "color: #7dffa0");
    return true;
  }

  const skillName = item.system?.weaponSkill || item.system?.skill || "";
  if (!skillName) {
    console.log("%c[High Precision] No weapon skill found on item", "color: orange");
    return false;
  }

  const skillItem = actor.items.find(i =>
    i.type === "skill" && i.name.toLowerCase() === skillName.toLowerCase()
  );

  let skillRank = 0;
  if (skillItem) {
    skillRank = skillItem.system?.level ?? skillItem.system?.value ?? skillItem.system?.rank ?? 0;
  } else {
    const skills = actor.system?.skills || {};
    const skillData = skills[skillName] || skills[skillName.toLowerCase()];
    if (skillData) {
      skillRank = skillData.level ?? skillData.value ?? skillData.rank ?? 0;
    }
  }

  if (skillRank >= 7) {
    console.log(`%c[High Precision] Qualified via ${skillName} skill rank: ${skillRank}`, "color: #7dffa0");
    return true;
  }

  console.log("%c[High Precision] NOT qualified", "color: #ff5252", {
    soloRank,
    skillName,
    skillRank
  });
  return false;
}

function weaponHasExplosiveAmmo(actor, weaponName) {
  if (!actor || !weaponName) return false;
  const title = weaponName.toLowerCase().trim();

  const weapons = actor.items.filter(i => i.type === "weapon");
  const hit = weapons.find(i => {
    const n = (i.name || "").toLowerCase();
    return n && (title === n || title.includes(n) || n.includes(title.replace(/\s*\(.*\)\s*$/, "")));
  });

  const checkItem = (item) => {
    if (!item) return false;
    const installed = item.system?.installedItems?.list || [];
    const ammoItems = installed
      .map(id => actor.items.get(id))
      .filter(a => a?.type === "ammo");
    return ammoItems.some(a => a.system?.type === "explosive" || /explosive/i.test(a.name));
  };

  if (checkItem(hit)) return true;

  return weapons.some(w =>
    w.system?.equipped === "equipped" &&
    checkItem(w) &&
    (title.includes((w.name || "").toLowerCase()) || (w.name || "").toLowerCase().includes(title.replace(/\s*\(.*\)\s*$/, "")))
  );
}

function findDamageWeapon(message, actor, title) {
  const src = message.getFlag(FLAG_SCOPE, "damageSource");
  if (src?.itemId) {
    const item = (resolveActor(src) || actor)?.items.get(src.itemId);
    if (item) return item;
  }
  const matches = findWeaponsByTitle(actor, title);
  if (matches.length === 1) return matches[0];
  if (matches.length > 1 && matches.every(i => i.getFlag(FLAG_SCOPE, "isPowerWeapon"))) return matches[0];
  return null;
}

function applyExplosiveCritCard(content, bonus = 5) {
  let updated = content;
  const b = String(bonus);

  updated = updated.replace(
    /(<a[^>]*data-action="applyDamage"[^>]*)>/g,
    (full, openTag) => /data-bonus-damage="\d+"/.test(openTag)
      ? openTag.replace(/data-bonus-damage="\d+"/, `data-bonus-damage="${b}"`) + ">"
      : openTag + ` data-bonus-damage="${b}">`
  );

  if (!/Critical Damage:/i.test(updated)) {
    updated = updated.replace(
      /(<div class="d6-data-div">\s*)/,
      `$1<div class="text-normal text-semi">
              Critical Damage:
              ${b}
            </div>
`
    );
  } else {
    updated = updated.replace(/Critical Damage:\s*\+?\d+/gi, `Critical Damage: ${b}`);
  }

  updated = updated.replace(/icons\/dice\/black\/d6_6\.svg/g, "icons/dice/red/d6_6_preem.svg");

  updated = updated.replace(
    /<img([^>]*\bd6_5(?:_preem)?\.svg[^>]*)>/g,
    '<span style="display:inline-block;border:2px solid #ffd700;border-radius:4px;"><img$1></span>'
  );

  return updated;
}

// ============================================================
// EXPLOSIVE AMMO – Red Lace style crit card
// 5s count as 6s. Normal 2+ natural 6s are ignored.
// +5 is written onto the damage card itself.
// ============================================================

window._explosiveCritHookId = Hooks.on("createChatMessage", async (message) => {
  try {
    const authorId = message.author?.id || message.user?.id;
    if (authorId !== game.user.id) return;
    if (window._explosiveProcessed.has(message.id)) return;
    window._explosiveProcessed.add(message.id);
    if (window._explosiveProcessed.size > 80) {
      window._explosiveProcessed.delete(window._explosiveProcessed.values().next().value);
    }

    const content = message.content || "";
    if (!content.includes("d6-rollcard-data")) return;
    if (!/rollcard-subtitle-center[^>]*>\s*Damage\s*</i.test(content)) return;
    if (/damage dealt to/i.test(content)) return;
    if (/Critical Damage:/i.test(content)) return;

    const src = message.getFlag(FLAG_SCOPE, "damageSource");
    const actor = (src && resolveActor(src)) || resolveSpeakerActor(message.speaker);
    if (!actor) return;

    const rawTitle = content.match(/chat-rollTitle-stat[\s\S]*?<div[^>]*>\s*([^<]+?)\s*<\/div>/i)?.[1]?.trim() || "";

    const isExplosiveByText = /explosive/i.test(content) || /explosive/i.test(rawTitle);
    const isExplosiveByItem = weaponHasExplosiveAmmo(actor, rawTitle);

    if (!isExplosiveByText && !isExplosiveByItem) return;

    // CPR 0.92.4: dice images; CPR 0.93: the native roll on the message
    const dice = readD6Results(message, content);
    if (!dice.length) return;

    const sixes = dice.filter(v => v === 6).length;
    const high = dice.filter(v => v === 5 || v === 6).length;

    if (sixes >= 2 || high < 2) return;

    // Power Rebuild: only the weapon that dealt THIS damage (stamped by techpower.js
    // from the rollDamage button's item id), else an exact title match on this actor.
    const dmgWeapon = findDamageWeapon(message, actor, rawTitle);
    const powerItem = dmgWeapon?.getFlag(FLAG_SCOPE, "isPowerWeapon") ? dmgWeapon : null;
    const bonus = powerItem ? 10 : 5;
    const updated = applyExplosiveCritCard(content, bonus);

    const updateData = { content: updated };
    if (powerItem) updateData[`flags.${FLAG_SCOPE}.powerCrit`] = true;
    await message.update(updateData);

    const el = document.querySelector(`li[data-message-id="${message.id}"]`);
    const div = el?.querySelector(".message-content");
    if (div) div.innerHTML = updated;

    console.log("%c[Explosive] Crit card updated (5s as 6s, +5 on apply)", "color: #ff5555; font-weight: bold", {
      actor: actor.name,
      title: rawTitle,
      dice,
      sixes,
      high
    });
  } catch (err) {
    logError("Explosive crit", err);
  }
});

// ============================================================
// TO-HIT MODIFIERS
// ============================================================

window._highPrecisionHookId = Hooks.on("renderCPRRollDialog", (app, rawHtml) => {
  // V12: jQuery; V13 (CPR 0.93 CPRRollDialog is an ApplicationV2): HTMLElement
  const html = toJQuery(rawHtml);
  if (!window._ammoHookProcessed) window._ammoHookProcessed = new WeakMap();
  if (window._ammoHookProcessed.has(app)) return;
  window._ammoHookProcessed.set(app, true);

  try {
    const { actor, item } = app;
    if (!item || item.type !== "weapon") return;

    const title = (html.closest(".app")?.find(".window-title").text() || "").toLowerCase();
    const bodyText = html.text().toLowerCase();

    const isDamageDialog =
      title.includes("damage") ||
      title.includes("rolling damage") ||
      bodyText.includes("rolling damage") ||
      bodyText.includes("damage:") ||
      bodyText.includes("damage 5d6") ||
      bodyText.includes("damage 4d6") ||
      bodyText.includes("damage 3d6") ||
      bodyText.includes("damage 2d6") ||
      bodyText.includes("damage 1d6");

    if (isDamageDialog) {
      console.log("%c→ Skipping DAMAGE dialog", "color: orange");
      return;
    }

    const installed = item.system?.installedItems?.list || [];
    const ammoItems = installed
      .map(id => actor.items.get(id))
      .filter(a => a?.type === "ammo");

    const kinds = new Set(ammoItems.flatMap(a => [...ammoKindsOf(a)]));
    const hasTracer = kinds.has("tracer");
    const hasHighPrecision = kinds.has("highprecision");
    const hasExplosive = kinds.has("explosive");

    const selectedMode = getSelectedFireMode(item.id);
    const isSuppressive = selectedMode === "suppressive";
    const isAutofire = selectedMode === "autofire";
    const isAimed = selectedMode === "aimed";

    const precisionAllowed = hasHighPrecision ? canUseHighPrecision(actor, item) : false;

    console.log("%c[Sanctum FireMode]", "color: #00e5ff", {
      selectedMode,
      isAimed,
      isAutofire,
      isSuppressive,
      hasTracer,
      hasHighPrecision,
      precisionAllowed
    });

    const modInput = html.find("input[name='additionalMods']");
    if (!modInput.length) return;

    const applyMods = () => {
      let added = 0;
      const messages = [];

      if (hasHighPrecision && precisionAllowed && !isAutofire && !isSuppressive) {
        if (isAimed) {
          added += 2;
          messages.push("High Precision Ammo: +2 To Hit (Aimed)");
        } else {
          added += 1;
          messages.push("High Precision Ammo: +1 To Hit");
        }
      } else if (hasHighPrecision && !precisionAllowed) {
        messages.push("High Precision Ammo: Requires Solo (any rank) or Weapon Skill 7+");
      }

      if (hasTracer && isAutofire && !isSuppressive) {
        added += 1;
        messages.push("Tracer Ammo: +1 To Hit (Autofire)");
      }

      if (hasExplosive) {
        if (isAimed) {
          added -= 100;
          messages.push("Explosive Ammo: –100 To Hit (Aimed)");
        } else {
          added -= 2;
          messages.push("Explosive Ammo: –2 To Hit");
        }
      }

      console.log("%c[Sanctum Mods]", "color: #ffeb3b", { added, messages });

      html.find("p.sanctum-ammo-msg").remove();

      if (added !== 0 || messages.length) {
        if (added !== 0) {
          modInput.val(added);
          const el = modInput[0];
          el.dispatchEvent(new Event("focus", { bubbles: true }));
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          el.dispatchEvent(new Event("blur", { bubbles: true }));
          modInput.trigger("focus").trigger("input").trigger("change").trigger("blur");
        } else {
          modInput.val(0);
          modInput.trigger("input").trigger("change");
        }

        messages.forEach(msg => {
          const color = msg.includes("Requires") ? "#ff9800" : "#e74c3c";
          modInput.closest(".form-group").after(
            `<p class="sanctum-ammo-msg" style="color:${color};font-weight:bold;margin:6px 0;">${msg}</p>`
          );
        });
      } else {
        modInput.val(0);
        modInput.trigger("input").trigger("change");
      }
    };

    setTimeout(applyMods, 100);

  } catch (err) {
    logError("Ammo to-hit", err);
  }
});

// ============================================================
// OTHER AMMO REMINDERS
// ============================================================

function reminderCard(title, text) {
  return `<div class="cpr-block" style="padding:10px;background-color:#5c1a1a"><b>${title}</b><br>${text}</div>`;
}

/** The weapon behind an attack card (rollDamage button ids) or a damage card (stamp / title). */
function reminderWeapon(message, content) {
  const div = document.createElement("div");
  div.innerHTML = content;
  const btn = div.querySelector('[data-action="rollDamage"]');
  if (btn?.dataset?.itemId) {
    const actor = resolveActor({ actorId: btn.dataset.actorId, tokenId: btn.dataset.tokenId })
      || resolveSpeakerActor(message.speaker);
    const weapon = actor?.items?.get(btn.dataset.itemId);
    if (weapon) return { actor, weapon };
  }
  const src = message.getFlag?.(FLAG_SCOPE, "damageSource");
  const actor = (src && resolveActor(src)) || resolveSpeakerActor(message.speaker);
  const title = content.match(/chat-rollTitle-stat[\s\S]*?<div[^>]*>\s*([^<]+?)\s*<\/div>/i)?.[1]?.trim() || "";
  return { actor, weapon: actor ? findDamageWeapon(message, actor, title) : null };
}

window._ammoReminderHookId = Hooks.on("createChatMessage", (message) => {
  try {
  const authorId = message.author?.id || message.user?.id;
  if (authorId !== game.user.id) return;
  if (alreadyProcessed(message.id + "-reminder")) return;

  const content = message.content || "";
  const c = content.toLowerCase();
  if (!c.includes("rollcard-data")) return;

  const isDamage = isDamageRollCard(content);
  const isAttack = c.includes('data-action="rolldamage"');

  // Loaded ammo of the weapon that made this roll, plus the old text match as a fallback.
  const { actor, weapon } = reminderWeapon(message, content);
  const kinds = weaponAmmoKinds(actor, weapon);
  if (c.includes("burrowing")) kinds.add("burrowing");
  if (c.includes("high velocity") || c.includes("highvelocity")) kinds.add("highvelocity");
  if (c.includes("hyper expansive")) kinds.add("hyperexpansive");
  if (c.includes("hollow point") || c.includes("serrated")) kinds.add("hollowpoint");

  const dice = getDiceValues(content, message);
  const crit = dice.filter(v => v === 6).length >= 2;
  const post = (title, text) => ChatMessage.create({ speaker: message.speaker, content: reminderCard(title, text) }, { chatBubble: false });

  if (kinds.has("burrowing") && isDamage && crit) {
    post("Burrowing Ammo", "Critical Injuries from this ammo can't be Quick Fixed unless the Quick Fix would remove the Injury's effect permanently. DV to Quick Fix or Treat them is +2.");
  }

  if (kinds.has("highvelocity") && !isDamage) {
    post("High Velocity Ammo", "Target takes –2 to Dodge.");
  }

  if (kinds.has("hyperexpansive") && isDamage && crit) {
    post("Hyper Expansive Ammo", "Extra Critical Injury roll.");
  }

  if (kinds.has("hollowpoint") && isDamage && crit) {
    post("Hollow Point / Serrated", "+1 Base Death Save + possible extra Injury.");
  }

  if (kinds.has("arrowhypo") && isDamage) {
    post("Arrowhypo Ammo", "Deals no damage. Anyone hit is injected with the Street Drug dose it was loaded with (if any). Recoverable like a Basic Arrow.");
  }

  if (kinds.has("airburst") && isDamage) {
    post("Airburst Ammo", "Deals no damage. Anyone hit is gassed with a dose of the Street Drug it was loaded with (needs 3 doses of one drug).");
  }
  } catch (err) {
    logError("Ammo reminders", err);
  }
});

console.log("Sanctum Ammo Hooks 2.2 | Ready – Explosive uses Red Lace crit card");
