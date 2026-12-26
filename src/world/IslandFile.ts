import { isIslandGen, isIslandType } from './generator';
import { isHouseStyle } from '../buildings/models';
import { isVillagePriority } from '../ai/VillagePriority';
import { BUILDINGS, DECREES, RESEARCH, TEMPLE, WORLD } from '../config';
import type { SaveData } from './Save';

export const MAX_ISLAND_FILE_BYTES = 8 * 1024 * 1024;

/** A portable snapshot, independent of the sender's browser and later progress. */
export function islandFile(data: SaveData): File {
  const name = (data.name ?? 'island').replace(/[^a-z0-9-]/gi, '-').replace(/-+/g, '-').slice(0, 40);
  return new File([JSON.stringify({ format: 'aztlan-isle', version: 1, save: data })],
    `${name || 'island'}.aztlan.json`, { type: 'application/json' });
}

/** Reject damaged, incompatible or unsafe files before touching the player's save. */
export function parseIslandFile(raw: string): SaveData {
  const fail = (): never => { throw new Error('This is not a compatible Aztlan Isle save file.'); };
  if (raw.length > MAX_ISLAND_FILE_BYTES) return fail();
  const file = JSON.parse(raw, (key, value) => {
    if (['__proto__', 'prototype', 'constructor'].includes(key)) fail();
    if (typeof value === 'number' && !Number.isFinite(value)) fail();
    return value;
  });
  if (file?.format !== 'aztlan-isle' || file.version !== 1) return fail();
  const d = file.save;
  const obj = (x: any) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const number = (x: any) => typeof x === 'number' && Number.isFinite(x);
  const fields = (x: any, keys: string[]) => obj(x) && keys.every(k => number(x[k]));
  const label = (x: any, max = 64) => typeof x === 'string' && x.length <= max && !/[<>"&`]/.test(x);
  const list = (x: any, max: number) => Array.isArray(x) && x.length <= max;
  const bytes = (x: any, length?: number) => {
    if (typeof x !== 'string') return false;
    try { const n = atob(x).length; return length === undefined ? n <= 1000000 && n % 4 === 0 : n === length; }
    catch { return false; }
  };
  if (!obj(d) || d.v !== 1 || d.seed !== WORLD.islandSeed || d.layout !== 1 || !number(d.savedAt)) return fail();
  if (!fields(d.time, ['elapsed', 'day', 't', 'speed']) || !fields(d.camera, ['x', 'z', 'dist', 'yaw'])) return fail();
  if (!fields(d.res, ['wood', 'stone', 'grain', 'fruit', 'meat', 'fish', 'belief']) ||
      !Object.values(d.res).every(number) || !fields(d.stats, ['sculpted', 'marked', 'boats'])) return fail();
  if (!obj(d.weather) || !['clear', 'rain', 'storm'].includes(d.weather.state)) return fail();
  for (const k of ['delay', 'id', 'length']) if (d.weather[k] !== undefined && (!number(d.weather[k]) || d.weather[k] < -1 || d.weather[k] > 1e9)) return fail();
  if (d.research !== undefined && (!fields(d.research, ['done', 'active', 'progress']) || !Number.isInteger(d.research.done) || d.research.done < 0 || d.research.done > RESEARCH.length ||
      !Number.isInteger(d.research.active) || d.research.active < 0 || d.research.active > RESEARCH.length || d.research.progress < 0 || d.research.progress > 10000)) return fail();
  if (d.forecast !== undefined && (!fields(d.forecast, ['storm', 'volcano']) || !Number.isInteger(d.forecast.storm) || !Number.isInteger(d.forecast.volcano))) return fail();
  if (d.villagePriority !== undefined && !isVillagePriority(d.villagePriority)) return fail();
  if (d.islandType !== undefined && !isIslandType(d.islandType)) return fail();
  if (d.gen !== undefined && !isIslandGen(d.gen)) return fail();
  if (d.wildlifeAlerts !== undefined && typeof d.wildlifeAlerts !== 'boolean') return fail();
  if (d.encounters !== undefined) {
    const e = d.encounters;
    if (!fields(e, ['remaining','boatRemaining']) || e.remaining < 60 || e.remaining > 300 || e.boatRemaining < 0 || e.boatRemaining > 900 ||
        (e.lastKind !== undefined && !['dolphin','whale','turtle'].includes(e.lastKind)) ||
        (e.lastBoat !== undefined && !label(e.lastBoat)) ||
        (e.speciesRemaining !== undefined && (!number(e.speciesRemaining) || e.speciesRemaining < 0 || e.speciesRemaining > 600))) return fail();
  }
  if (d.fires !== undefined && (!obj(d.fires) || typeof d.fires.unlocked !== 'boolean' || !number(d.fires.strikeIn) || d.fires.strikeIn < 0 || d.fires.strikeIn > 38)) return fail();
  if (d.name !== undefined && (typeof d.name !== 'string' || d.name.length > 32)) return fail();
  if (!list(d.milestones, 1000) || !d.milestones.every((m: any) => label(m))) return fail();
  if (!obj(d.world) || !['layer', 'sandy', 'forest', 'rocky', 'wear', 'path', 'bridge', 'canal']
      .every(k => bytes(d.world[k], WORLD.size * WORLD.size)) || !bytes(d.plants)) return fail();
  if (!list(d.buildings, 10000) || !list(d.islanders, 10000) || !list(d.schools, 10000) || !d.schools.every(number)) return fail();
  if(d.progression!==undefined && (!obj(d.progression)||!number(d.progression.prayer)||d.progression.prayer<0||d.progression.prayer>300||typeof d.progression.sandbox!=='boolean'))return fail();
  if (d.districts !== undefined && (!list(d.districts, 64) || !d.districts.every((x: any) => fields(x, ['x0', 'z0', 'x1', 'z1']) && isHouseStyle(x.style) && label(x.name, 40)))) return fail();
  const ids = new Set<number>();
  for (const b of d.buildings) {
    if (!fields(b, ['id', 'cx', 'cz', 'rot', 'progress', 'tier', 'growth', 'stock', 'boats', 'bless']) ||
        !Object.hasOwn(BUILDINGS, b.key) || !Number.isInteger(b.id) || ids.has(b.id) ||
        !Number.isInteger(b.cx) || !Number.isInteger(b.cz) || b.cx < 0 || b.cz < 0 || b.cx >= WORLD.size || b.cz >= WORLD.size ||
        !Number.isInteger(b.tier) || b.tier < 1 || b.tier > 10 || b.boats < 0 || b.boats > 100 ||
        typeof b.complete !== 'boolean' || typeof b.upgrading !== 'boolean') return fail();
    for (const k of ['integrity', 'fire', 'repairProgress']) if (b[k] !== undefined && (!number(b[k]) || b[k] < 0 || b[k] > 1)) return fail();
    for (const k of ['ruined', 'repairing', 'fireAlerted']) if (b[k] !== undefined && typeof b[k] !== 'boolean') return fail();
    if ((b.ruined && ((b.integrity ?? 0) !== 0 || (b.fire ?? 0) !== 0)) || ((b.fire ?? 0) > 0 && (!b.complete || b.ruined))) return fail();
    for (const k of ['breed', 'cool', 'guard']) if (b[k] !== undefined && !number(b[k])) return fail();
    if(b.boatBuild!==undefined && (!number(b.boatBuild)||b.boatBuild<0||b.boatBuild>1000))return fail();
    if(b.boatSail!==undefined && typeof b.boatSail!=='boolean')return fail();
    if(b.boatSails!==undefined && (!list(b.boatSails,100)||b.boatSails.length!==b.boats||!b.boatSails.every((x:unknown)=>typeof x==='boolean')))return fail();
    for (const k of ['decree', 'decree2']) if (b[k] !== undefined && !(typeof b[k] === 'string' && b[k] in DECREES)) return fail();
    if (b.style !== undefined && !isHouseStyle(b.style)) return fail();
    if (b.monumentPaid!==undefined && (!Number.isInteger(b.monumentPaid)||b.monumentPaid<1||b.monumentPaid>4)) return fail();
    if (b.belief !== undefined && (!number(b.belief) || b.belief < 0 || b.belief > 1000)) return fail();
    if (b.marketStock !== undefined && (!obj(b.marketStock) || !Object.entries(b.marketStock).every(([key,n]) => ['wood','stone','grain','fruit','meat','fish'].includes(key) && number(n) && (n as number) >= 0 && (n as number) <= 32))) return fail();
    ids.add(b.id);
  }
  const islanderKeys = ['id', 'name', 'gender', 'child', 'age', 'x', 'z', 'hunger', 'rest', 'happy', 'role', 'manualRole', 'workplace', 'home', 'skin', 'cloth', 'cloth2', 'headdress', 'appearance', 'jewel', 'warrior', 'heading', 'condition', 'conditionT', 'greatTemplePrayer',
    'spouse', 'grief', 'skilled', 'teacher', 'taught', 'lifeLeft', 'lastFamilyGather', 'lastHallVisit'];
  ids.clear();
  for (const i of d.islanders) {
    if (!fields(i, ['id', 'age', 'x', 'z', 'hunger', 'rest', 'happy', 'workplace', 'home', 'skin', 'cloth', 'cloth2', 'headdress', 'heading']) ||
        !Number.isInteger(i.id) || ids.has(i.id) || !label(i.name) || !['m', 'f'].includes(i.gender) || typeof i.child !== 'boolean' ||
        typeof i.manualRole !== 'boolean' || typeof i.jewel !== 'boolean' || ![null, 'jaguar', 'eagle'].includes(i.warrior) ||
        !['idle', 'builder', 'woodcutter', 'miner', 'gatherer', 'farmer', 'priest', 'fisher', 'butcher', 'smoker', 'mason', 'merchant', 'firemaker', 'warrior', 'archer'].includes(i.role)) return fail();
    if (i.appearance !== undefined && !['classic','flower','loosehair'].includes(i.appearance)) return fail();
    // Health (optional: older files have none, and the healthy save none).
    if ((i.condition !== undefined && !['well', 'sick', 'mauled'].includes(i.condition)) ||
        (i.conditionT !== undefined && (!number(i.conditionT) || i.conditionT < 0))) return fail();
    if (i.greatTemplePrayer !== undefined && (!number(i.greatTemplePrayer) || i.greatTemplePrayer < 0 || i.greatTemplePrayer >= TEMPLE.greatPrayerSeconds)) return fail();
    // Families and skills (optional: older files have none).
    if ((i.spouse !== undefined && !Number.isInteger(i.spouse)) ||
        (i.grief !== undefined && (!fields(i.grief, ['left']) || i.grief.left < 0 || !label(i.grief.name))) ||
        (i.skilled !== undefined && typeof i.skilled !== 'boolean') || (i.teacher !== undefined && !label(i.teacher)) ||
        ['taught', 'lifeLeft', 'lastFamilyGather', 'lastHallVisit'].some(k => i[k] !== undefined && !number(i[k]))) return fail();
    ids.add(i.id);
    for (const key of Object.keys(i)) if (!islanderKeys.includes(key)) delete i[key];
  }
  if (d.goods !== undefined && (!obj(d.goods) || !Object.values(d.goods).every(number))) return fail();
  if (d.voyage !== undefined && d.voyage !== null && !obj(d.voyage)) return fail();
  if (d.trees !== undefined && (!list(d.trees, 6 * 20000) || d.trees.length % 6 !== 0 || !d.trees.every(number))) return fail();
  if (d.garden !== undefined && (!list(d.garden, 5 * 5000) || d.garden.length % 5 !== 0 || !d.garden.every(number))) return fail();
  // Livestock born in a pen carry a sixth number: which kind they are.
  for (const [rows, min, max] of [[d.animals, 5, 6], [d.dogs, 13, 13]] as const) {
    if (rows !== undefined && (!list(rows, 10000) || !rows.every((r: any) => Array.isArray(r) && r.length >= min && r.length <= max && r.every(number)))) return fail();
  }
  return d as SaveData;
}

export function downloadIsland(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
