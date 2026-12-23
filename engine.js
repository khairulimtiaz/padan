/* Outfit picking and taste learning. No DOM, no storage: everything comes in as arguments. */
(function (root) {
'use strict';
const TYPES = ['tudung', 'top', 'dress', 'bottom', 'outer', 'shoes'];
const OUTINGS = ['casual', 'dinner', 'formal'];
const LOOK_DAYS = 14;    // the same look stays away for two weeks
const GARMENT_DAYS = 3;  // the same top or dress stays away for three days
const NEUTRAL = new Set(['black', 'white', 'cream', 'grey', 'beige', 'brown', 'navy', 'denim']);
const GROUP = { lightblue: 'blue', maroon: 'red', denim: 'navy', butter: 'yellow' };
const group = c => GROUP[c] || c;
const CLASH = new Set(['pink|red', 'orange|pink', 'green|red', 'green|purple', 'orange|purple']);

// Starting opinions, before she has told the app anything. Learning moves them.
const PRIOR = { 'r:manycolours': -0.9, 'r:pattern2': -0.7, 'r:pattern3': -1.6, 'r:calm': 0.4, 'r:denim2': -0.5, 'r:clash': -0.4,
  // Tudung against each garment. The top matters most because they sit side by side.
  'r:top-echo': 1.0, 'r:top-clash': -1.6, 'r:top-busy': -1.3, 'r:bottom-echo': 0.4, 'r:bottom-clash': -0.6, 'r:outer-echo': 0.4, 'r:outer-clash': -0.7 };
// Colours that sit comfortably together without being the same.
const NEAR = new Set(['blue|purple', 'orange|yellow', 'orange|red', 'pink|purple', 'pink|red']);

const pairKey = (a, b) => a < b ? a + '|' + b : b + '|' + a;
const dayNumber = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const daysBetween = (a, b) => dayNumber(b) - dayNumber(a);
const dateString = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const order = items => items.slice().sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
// A "look" is the clothes and tudung. Swapping only the jacket or shoes still counts as the same look.
const lookKey = items => items.filter(i => i.type !== 'outer' && i.type !== 'shoes').map(i => i.id).sort().join('+');
const mainKey = items => items.filter(i => i.type === 'top' || i.type === 'bottom' || i.type === 'dress').map(i => i.id).sort().join('+');

function features(items) {
  const f = [], garments = items.filter(i => i.type !== 'tudung' && i.type !== 'shoes');
  const tudung = items.find(i => i.type === 'tudung');
  const colour = i => (i.colors && i.colors[0]) || 'grey';
  for (const i of items) { f.push('i:' + i.id); f.push('k:' + i.type + ':' + colour(i)); }
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
    const [x, y] = [items[a], items[b]];
    f.push('p:' + pairKey(x.id, y.id));
    f.push('c:' + [x.type + '-' + colour(x), y.type + '-' + colour(y)].sort().join('|'));
  }
  const worn = items.filter(i => i.type !== 'shoes');
  const strong = new Set(worn.map(colour).filter(c => !NEUTRAL.has(c)).map(group));
  if (strong.size >= 3) f.push('r:manycolours');
  const patterns = worn.filter(i => i.patterned).length;
  if (patterns === 2) f.push('r:pattern2');
  if (patterns >= 3) f.push('r:pattern3');
  if (tudung) {
    const own = (tudung.colors || []).map(group), t = new Set(own), bold = own.filter(c => !NEUTRAL.has(c));
    if (tudung.patterned && garments.some(g => g.patterned && (g.type === 'top' || g.type === 'dress'))) f.push('r:top-busy');
    for (const g of garments) {
      const c = group(colour(g)), part = g.type === 'dress' ? 'top' : g.type;
      if (t.has(c)) f.push('r:' + part + '-echo');
      else if (colour(g) === 'butter' && own.some(o => o === 'cream' || o === 'beige' || o === 'brown')) continue; // pale yellow sits easily with warm neutrals
      else if (!NEUTRAL.has(c) && bold.length && !bold.some(b => NEAR.has(pairKey(b, c)))) f.push('r:' + part + '-clash');
          }
    if (tudung.patterned && !garments.some(g => g.patterned)) f.push('r:calm');
  }
  if (garments.filter(g => colour(g) === 'denim').length >= 2) f.push('r:denim2');
  const s = [...strong].sort();
  if (s.some((a, i) => s.slice(i + 1).some(b => CLASH.has(a + '|' + b)))) f.push('r:clash');
  return f;
}

// Logistic regression, pulled back towards PRIOR so a few taps cannot swing it wildly.
function train(items, events) {
  const byId = new Map(items.map(i => [i.id, i])), w = Object.assign(Object.create(null), PRIOR);
  let bias = 0; const rows = [];
  for (const e of events) {
    if (!['wear', 'like', 'dislike'].includes(e.kind)) continue;
    const its = e.ids.map(id => byId.get(id)); if (its.some(i => !i)) continue;
    rows.push({ f: features(order(its)), y: e.kind === 'dislike' ? 0 : 1, k: e.kind === 'wear' ? 2 : 1 });
  }
  const r = rng(7);
  for (let ep = 0; rows.length && ep < 40; ep++) {
    const lr = 0.12 / (1 + ep * 0.06);
    for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
    for (const { f, y, k } of rows) {
      let z = bias; for (const n of f) z += w[n] || 0;
      const g = lr * k * (y - 1 / (1 + Math.exp(-z)));
      bias += g;
      for (const n of f) { const v = w[n] || 0; w[n] = v + g - lr * 0.03 * (v - (PRIOR[n] || 0)); }
    }
  }
  return { w, bias, n: rows.length };
}
const score = (model, items) => { let z = 0; for (const n of features(items)) z += model.w[n] || 0; return z; };

const fits = (i, outing) => outing === 'any' || i.goodFor.includes(outing);
const shareOuting = its => OUTINGS.some(o => its.every(i => i.goodFor.includes(o)));

function missing(items, outing, anchor) {
  const has = t => (anchor && anchor.type === t) || items.some(i => !i.hidden && i.type === t && fits(i, outing));
  const out = [];
  if (!has('tudung')) out.push('a tudung');
  if (anchor && anchor.type === 'top') { if (!has('bottom')) out.push('a bottom'); }
  else if (anchor && anchor.type === 'bottom') { if (!has('top')) out.push('a top'); }
  else if (!has('dress') && !(has('top') && has('bottom'))) {
    if (!has('top') && !has('bottom')) out.push('a dress, or a top and a bottom');
    else out.push(has('top') ? 'a bottom' : 'a top');
  }
  return out;
}

/* Returns { outfits:[{items, fresh, repeat}], missing:[], looped, noShoes, noJacket } */
function suggest(o) {
  const { items, events, bans, model, outing = 'any', jacket = true, today = dateString(), seed = 1, count = 3 } = o;
  const shown = new Set(o.shown || []), rand = rng(seed);
  const anchor = o.anchorId ? items.find(i => i.id === o.anchorId) : null;
  const res = { outfits: [], missing: missing(items, outing, anchor), looped: false, noShoes: false, noJacket: false, total: 0 };
  if (res.missing.length) return res;
  const pool = t => anchor && anchor.type === t ? [anchor] : items.filter(i => !i.hidden && i.type === t && fits(i, outing));
  const banned = new Set(bans.map(b => pairKey(b.a, b.b)));
  const clean = its => { for (let a = 0; a < its.length; a++) for (let b = a + 1; b < its.length; b++) if (banned.has(pairKey(its[a].id, its[b].id))) return false; return true; };
  const ok = its => clean(its) && (outing !== 'any' || shareOuting(its));

  const byId = new Map(items.map(i => [i.id, i])), lookAge = new Map(), garmentAge = new Map(), wornMain = new Set();
  for (const e of events) if (e.kind === 'wear') {
    const age = daysBetween(e.date, today); if (age < 0) continue;
    const its = e.ids.map(id => byId.get(id)).filter(Boolean);
    const lk = lookKey(its); lookAge.set(lk, Math.min(age, lookAge.has(lk) ? lookAge.get(lk) : 1e9)); wornMain.add(mainKey(its));
    for (const i of its) if (i.type === 'top' || i.type === 'dress') garmentAge.set(i.id, Math.min(age, garmentAge.has(i.id) ? garmentAge.get(i.id) : 1e9));
  }
  const repeatLevel = its => {
    const a = lookAge.get(lookKey(its)); if (a !== undefined && a <= LOOK_DAYS) return 2;
    return its.some(i => (!anchor || i.id !== anchor.id) && garmentAge.has(i.id) && garmentAge.get(i.id) <= GARMENT_DAYS) ? 1 : 0;
  };

  const mains = [];
  if (!anchor || anchor.type !== 'dress') { if (!(anchor && anchor.type === 'dress')) for (const t of pool('top')) for (const b of pool('bottom')) mains.push([t, b]); }
  if (!anchor || (anchor.type !== 'top' && anchor.type !== 'bottom')) for (const d of pool('dress')) mains.push([d]);
  const outers = jacket || (anchor && anchor.type === 'outer') ? pool('outer') : [], shoes = pool('shoes');
  res.noJacket = jacket && !outers.length;
  res.noShoes = !shoes.length;

  let cores = [];
  for (const m of mains) for (const t of pool('tudung')) { const its = [t, ...m]; if (ok(its)) cores.push(its); }
  if (cores.length > 15000) { const p = 15000 / cores.length; cores = cores.filter(() => rand() < p); }
  // Dress the core with the best-scoring jacket and shoes that are allowed with it.
  const finish = core => {
    let best = null, bs = -1e9;
    for (const c of outers.length ? outers : [null]) for (const s of shoes.length ? shoes : [null]) {
      const its = order([...core, c, s].filter(Boolean)); if (!ok(its)) continue;
      const v = score(model, its) + rand() * 0.5; if (v > bs) { bs = v; best = its; }
    }
    return best;
  };
  // With only patterned tudung to choose from, a patterned top cannot help being busy, so do not bury it.
  const plain = pool('tudung').some(t => !t.patterned), ease = its => !plain && its.some(i => i.patterned && (i.type === 'top' || i.type === 'dress')) ? 1.5 : 0;
  let cand = cores.map(its => { const level = repeatLevel(its); return { its, key: lookKey(its), level, s: score(model, its) + ease(its) + rand() * 0.35 - level * 50 }; });
  res.total = cand.length;
  let left = cand.filter(c => !shown.has(c.key));
  if (left.length < Math.min(count, cand.length)) { if (shown.size) res.looped = true; left = cand; }
  left.sort((a, b) => b.s - a.s);

  const picks = [];
  const overlap = c => { let p = 0; for (const q of picks) for (const i of c.its) if ((!anchor || i.id !== anchor.id) && q.its.includes(i)) p += i.type === 'bottom' ? 0.7 : 1.1; return p; };
  const take = (list, fresh) => {
    const ranked = list.filter(c => !picks.some(p => p.key === c.key)).map(c => ({ c, v: c.s - overlap(c) })).sort((a, b) => b.v - a.v);
    for (const { c } of ranked) { const full = finish(c.its); if (full) { picks.push(c); res.outfits.push({ items: full, key: c.key, fresh, repeat: c.level > 0 }); return true; } }
    return false;
  };
  for (let n = 0; n < count - 1; n++) take(left, false);
  // The last one is a stretch: something never worn, from the better half, chosen by chance rather than by score.
  let untried = left.filter(c => c.level === 0 && !wornMain.has(mainKey(c.its)));
  // Once every top-and-bottom pair has been worn, a tudung she has not tried with them counts as new.
  if (!untried.length) untried = left.filter(c => c.level === 0 && !lookAge.has(c.key));
  // New should not mean mismatched: leave out clashing tudung and top while there are others to offer.
  const kind = untried.filter(c => { const f = features(c.its); return !f.includes('r:top-clash') && !(plain && f.includes('r:top-busy')); });
  if (kind.length >= 3) untried = kind;
  const half = untried.slice(0, Math.max(3, Math.ceil(untried.length / 2))).map(c => Object.assign({}, c, { s: rand() * 2 }));
  if (picks.length < count) take(half, true) || take(left, false);
  return res;
}

/* Every tudung that can go with these clothes, best match first. */
function tudungsFor(o) {
  const { items, bans, model, ids, outing = 'any' } = o, banned = new Set(bans.map(b => pairKey(b.a, b.b)));
  const rest = ids.map(id => items.find(i => i.id === id)).filter(i => i && i.type !== 'tudung');
  return items.filter(t => t.type === 'tudung' && !t.hidden && fits(t, outing) && !rest.some(r => banned.has(pairKey(r.id, t.id))) && (outing !== 'any' || shareOuting([t, ...rest])))
    .map(t => ({ t, s: score(model, order([t, ...rest])) })).sort((a, b) => b.s - a.s).map(x => x.t);
}

/* Next outfit for the taste swipes: one that shows pieces and pairs she has rated least. */
function nextSwipe(o) {
  const { items, events, bans, model, seed } = o, r = rng(seed), seen = {}, rated = new Set();
  const byId = new Map(items.map(i => [i.id, i]));
  for (const e of events) { for (const id of e.ids) seen[id] = (seen[id] || 0) + 1; rated.add(lookKey(e.ids.map(id => byId.get(id)).filter(Boolean))); }
  let best = null, bs = -1;
  const pick = t => { const p = items.filter(i => !i.hidden && i.type === t); return p.length ? p[Math.floor(r() * p.length)] : null; };
  const banned = new Set(bans.map(b => pairKey(b.a, b.b)));
  for (let n = 0; n < 250; n++) {
    const tud = pick('tudung'), dress = pick('dress'), top = pick('top'), bottom = pick('bottom');
    const useDress = dress && (!(top && bottom) || r() < 0.3), main = useDress ? [dress] : [top, bottom];
    if (!tud || main.some(x => !x)) continue;
    const its = order([tud, ...main, r() < 0.5 ? pick('outer') : null, pick('shoes')].filter(Boolean));
    if (!shareOuting(its) || rated.has(lookKey(its))) continue;
    if (its.some((a, i) => its.slice(i + 1).some(b => banned.has(pairKey(a.id, b.id))))) continue;
    const v = its.reduce((s, i) => s + 1 / (1 + (seen[i.id] || 0)), 0) / its.length + 0.25 / (1 + Math.abs(score(model, its) + model.bias)) + r() * 0.1;
    if (v > bs) { bs = v; best = its; }
  }
  return best;
}

/* A photo update: new pictures for items she already has. Names and colours change only where she has not edited them. */
function applyPatch(mine, items) {
  const same = (a, b) => a.name === b.name && a.colors.join() === b.colors.join();
  return mine.filter(m => items.some(i => i.id === m.id)).map(m => { const n = items.find(i => i.id === m.id), keep = !n.was || !same(m, n.was); return Object.assign({}, m, { img: n.img, cut: n.cut }, keep ? {} : { name: n.name, colors: n.colors }); });
}

/* Checks a wardrobe or backup file. Throws a message a person can read. */
function readBackup(text) {
  let d; try { d = JSON.parse(text); } catch (e) { throw new Error('That file is not a Padan wardrobe file.'); }
  if (!d || d.app !== 'padan' || !Array.isArray(d.items)) throw new Error('That file is not a Padan wardrobe file.');
  if (d.version > 1) throw new Error('That file was made by a newer version of the app.');
  const ids = new Set();
  const items = d.items.map(i => {
    if (!i || typeof i.id !== 'string' || ids.has(i.id) || !TYPES.includes(i.type) || typeof i.img !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(i.img)) throw new Error('That file is damaged, so nothing was changed.');
    ids.add(i.id);
    return { id: i.id, name: String(i.name || 'Item').slice(0, 60), type: i.type, colors: (Array.isArray(i.colors) ? i.colors : []).map(String).slice(0, 4), patterned: !!i.patterned, goodFor: OUTINGS.filter(o => (i.goodFor || []).includes(o)), hidden: !!i.hidden, note: String(i.note || '').slice(0, 80), cut: !!i.cut, img: i.img, added: Number(i.added) || 0, was: i.was && typeof i.was.name === 'string' && Array.isArray(i.was.colors) ? { name: i.was.name, colors: i.was.colors.map(String) } : undefined };
  });
  const events = (Array.isArray(d.events) ? d.events : []).filter(e => e && typeof e.id === 'string' && ['wear', 'like', 'dislike'].includes(e.kind) && Array.isArray(e.ids) && /^\d{4}-\d\d-\d\d$/.test(e.date)).map(e => ({ id: e.id, kind: e.kind, ids: e.ids.map(String), outing: OUTINGS.includes(e.outing) ? e.outing : 'any', date: e.date, t: Number(e.t) || 0 }));
  const bans = (Array.isArray(d.bans) ? d.bans : []).filter(b => b && typeof b.a === 'string' && typeof b.b === 'string').map(b => ({ id: pairKey(b.a, b.b), a: b.a, b: b.b }));
  return { items, events, bans, patch: d.patch === true };
}

const api = { TYPES, OUTINGS, LOOK_DAYS, GARMENT_DAYS, NEUTRAL, pairKey, daysBetween, dateString, rng, order, lookKey, mainKey, features, train, score, suggest, nextSwipe, missing, readBackup, tudungsFor, applyPatch };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);
