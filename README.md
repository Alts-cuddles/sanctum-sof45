# Sanctum SOF-45

Solo of Fortune 2045 (Interface RED Volume 5) support for **Cyberpunk RED** on Foundry VTT v12 (CPR system 0.92.4).

## What's in it
- **SOF-45 - Items** compendium: SOF 2045 ammo, drugs, weapons, upgrades, gear, armor and ACPAs.
- **SOF-45 - DV Tables** compendium: the expanded single-shot DV tables plus the Machine Gun, Machine Pistol, SMG and Assault Rifle Autofire tables.
- **Ammo**
  - High Precision: +1 to hit on a single shot, +2 on an Aimed Shot. Needs Solo (Combat Awareness) or weapon skill 7+.
  - Tracer: +1 on Autofire.
  - Explosive: -2 to hit and can't make Aimed Shots. 5s count as 6s for Critical Injuries.
  - Chat reminders for Burrowing, High Velocity, Hyper Expansive, Hollow Point / Serrated, Arrowhypo and Airburst. They use the ammo loaded in the weapon, so they work even though CPR's roll cards don't show the ammo name.
- **Rounds per shot**: each weapon can have its own rounds used per shot, the same feature (and the same weapon flags) as Sanctum CPR Hooks 1.7.x, so data is shared between the two. As a GM, open a weapon's settings tab: under "Autofire Maximum Multiplier" there are **Rounds per Single Shot** (also used for Aimed Shots, `bulletsSingle`, empty = CPR's 1), **Rounds per Autofire Attack** (`bulletsAutofire`, empty = CPR's 10; Suppressive Fire spends the same number) and, on weapons with Has Tech Rebuild, **Rounds per Charged Shot** (`bulletsCharged`, used while the weapon's Charged toggle is on, empty = the single-shot number). The same number is used for CPR's "not enough bullets" check and for the magazine decrement. The Charged toggle (`isTechWeapon` + `isCharged`) is set by Sanctum Tech Power in CPR Hooks; this module only reads it.
  - **Shotgun Automatic Control Group**: a shotgun with the Control Group installed and slugs or shells loaded spends 4 rounds on an Autofire attack instead of 10 (SOF 2045 pg. 115), and Suppressive Fire spends the same as that weapon's Autofire. Single shots and Aimed Shots are unchanged. Precedence for Autofire and Suppressive Fire: the weapon's own Rounds per Autofire Attack, else the Control Group's 4, else 10.
  - **With Sanctum CPR Hooks 1.7.x on too**: CPR Hooks applies the flag numbers and this module only adds the Control Group's 4 (where no Rounds per Autofire Attack is set), so nothing is counted twice and the weapon sheet only shows the fields once.
- **ACPAs**: each ACPA in the Items compendium carries a plain Active Effect named "ACPA" (no stat changes; it transfers to the pilot while the armor is worn, like the ACPA's own stat effect). Sanctum Armor Changes (1.0.6+) reads it: ACPAs never have their SP halved by martial arts, and can't suffer Critical Injuries. Copies already on actors or in the world don't get it automatically, so add the effect by hand (a GM macro that does it for actors, tokens, world items and compendia is available separately).
- **Autofire DV**: an "Autofire DV Table" picker on weapons that can Autofire. It works with Diwako's DV display and posts a fallback hit/miss card.
- **Drugs**: Humanity loss rolls for Red Lace (skipped if the character has an active Red Lace Addiction), plus the Red Lace melee crit (5s count as 6s), and for White Lace and Black Lace.

## Setup
To have the SOF-45 Autofire tables used for weapon DV lookups, set **Cyberpunk RED > DV Roll Table Compendium** to `SOF-45 - DV Tables`. Otherwise, import the tables into the world.

This module is a standalone version of part of sanctum-cpr-hooks. Its code includes fixes that the original doesn't have, so it isn't byte-identical. If both are enabled, they skip or replace each other's hooks instead of running twice.

## Credits
- Code by Alts-cuddles.
- Compendium data and icons are based on *Cyberpunk RED - Solo of Fortune 2045* by Schism (schism_989), https://github.com/Schism989/cpred-solo-of-fortune-2045.
- Cyberpunk RED and Solo of Fortune 2045 are © R. Talsorian Games. This is unofficial content, made under the R. Talsorian Homebrew Content Policy.
