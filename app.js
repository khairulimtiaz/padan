(() => {
'use strict';
const E = Engine, $ = s => document.querySelector(s), view = $('#view'), sheet = $('#sheet'), toastBox = $('#toast');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const TYPE_ONE = { tudung: 'Tudung', top: 'Top', bottom: 'Bottom', dress: 'Dress or set', outer: 'Jacket', shoes: 'Shoes' };
const TYPE_MANY = { tudung: 'Tudung', top: 'Tops', bottom: 'Bottoms', dress: 'Dresses and sets', outer: 'Jackets', shoes: 'Shoes' };
const OUTING = { casual: 'Casual', dinner: 'Dinner or date', formal: 'Formal' };
const COLOUR = { lightblue: 'light blue', butter: 'butter yellow' };
const GOAL = 30;
const word = c => { const o = E.ownColour(c); return o ? o.name : COLOUR[c] || c; };
const hue = c => { const o = E.ownColour(c); return o ? o.hex : Photo.PALETTE[c] || '#999'; };

const S = { items: [], events: [], bans: [], meta: {}, model: null };
const ui = { tab: 'today', outing: 'casual', jacket: true, again: false, anchor: null, styleOuting: 'any', styleSets: {}, swipe: null, swipeLog: [], draft: null, pair: null, seed: Date.now() % 1e9, likedFor: 'all', open: null, seg: 'liked', month: null, trip: null, buy: false, votes: null };
const urls = new Map();

/* ---------- data ---------- */
const item = id => S.items.find(i => i.id === id);
function picture(i) {
  if (i.virtual) return shape(i.type, i.colors[0] ? hue(i.colors[0]) : '#fde8ec');
  const have = urls.get(i.id); if (have && have.src === i.img) return have.url;
  if (have) URL.revokeObjectURL(have.url);
  const [head, body] = i.img.split(','), raw = atob(body), bytes = new Uint8Array(raw.length); for (let k = 0; k < raw.length; k++) bytes[k] = raw.charCodeAt(k);
  const url = URL.createObjectURL(new Blob([bytes], { type: head.slice(5, head.indexOf(';')) })); urls.set(i.id, { src: i.img, url }); return url;
}
const retrain = () => { S.model = E.train(S.items, S.events); };
const today = () => E.dateString();
const swipes = () => S.events.filter(e => e.kind !== 'wear').length;
function setMeta(id, value) { S.meta[id] = value; return save(() => Store.put('meta', { id, value })); }
// Every save goes through here, so a failed save is never silent.
async function save(work) { try { await work(); return true; } catch (e) { console.error(e); toast('That could not be saved. Your phone may be out of space.'); return false; } }
const addEvent = e => { S.events.push(e); retrain(); return save(() => Store.put('events', e)); };
const dropEvent = id => { S.events = S.events.filter(e => e.id !== id); retrain(); return save(() => Store.del('events', id)); };

const sameIds = (a, b) => a.length === b.length && a.every(x => b.includes(x));
const likesOf = ids => S.events.filter(e => e.kind === 'like' && sameIds(e.ids, ids));
async function setLike(ids, on) {
  const drop = S.events.filter(e => (e.kind === 'like' || (on && e.kind === 'dislike')) && sameIds(e.ids, ids)); S.events = S.events.filter(e => !drop.includes(e));
  const add = on ? { id: uid(), kind: 'like', ids: [...ids], outing: 'any', date: today(), t: Date.now() } : null; if (add) S.events.push(add);
  retrain(); return save(async () => { for (const e of drop) await Store.del('events', e.id); if (add) await Store.put('events', add); });
}
function library() { // every outfit she said she would wear, newest first, without doubles
  const seen = new Set(), out = [];
  for (const e of S.events.filter(x => x.kind === 'like').sort((a, b) => b.t - a.t)) { const k = [...e.ids].sort().join(); if (seen.has(k)) continue; seen.add(k); const its = e.ids.map(item); if (its.every(i => i && !i.hidden) && !banned(its)) out.push(e.ids); }
  return out;
}

let toastTimer;
function toast(text, label, fn) {
  toastBox.innerHTML = `<span>${esc(text)}</span>${label ? `<button>${esc(label)}</button>` : ''}`; toastBox.className = 'on';
  if (label) toastBox.querySelector('button').onclick = () => { toastBox.className = ''; fn(); };
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastBox.className = ''; }, label ? 6000 : 4000);
}

/* ---------- suggestions, kept steady until she asks for others ---------- */
const banned = its => its.some((a, i) => its.slice(i + 1).some(b => S.bans.some(x => x.id === E.pairKey(a.id, b.id))));
function valid(entry, outing, anchor) {
  const its = entry.ids.map(item);
  return its.every(i => i && ((anchor && i.id === anchor) || (!i.hidden && (outing === 'any' || i.goodFor.includes(outing))))) && !banned(its);
}
function ask(set, opts) {
  const r = E.suggest({ items: S.items, events: S.events, bans: S.bans, model: S.model, seed: ++ui.seed, today: today(), shown: set.shown, ...opts });
  return r;
}
function fill(set, opts) {
  const before = set.list.length; set.list = set.list.filter(e => valid(e, opts.outing, opts.anchorId));
  if (set.list.length === 3 || (before && set.list.length === before && set.short)) return false;
  const r = ask({ shown: [...set.shown, ...set.list.map(e => e.key)] }, opts);
  for (const o of r.outfits) if (set.list.length < 3 && !set.list.some(e => e.key === o.key)) set.list.push({ ids: o.items.map(i => i.id), key: o.key, fresh: o.fresh, repeat: o.repeat });
  set.short = set.list.length < 3; set.missing = r.missing; set.noShoes = r.noShoes; set.noJacket = r.noJacket; set.needCover = r.needCover; return true;
}
function others(set, opts) {
  set.shown = [...new Set([...set.shown, ...set.list.map(e => e.key)])];
  const r = ask(set, opts);
  if (r.looped) { set.shown = set.list.map(e => e.key); toast('That’s every outfit, so we’re starting again.'); }
  set.list = r.outfits.map(o => ({ ids: o.items.map(i => i.id), key: o.key, fresh: o.fresh, repeat: o.repeat })); set.short = set.list.length < 3;
}
/* The first forecast of the day settles the day, so her outfits do not reshuffle while she is choosing. */
const sky = () => S.meta.sky && S.meta.sky.date === today() ? S.meta.sky : null;
async function checkSky(force) {
  const p = S.meta.place; if (!p || (sky() && !force)) return;
  const w = await Weather.today(p); S.meta.sky = { date: today(), ...w }; Store.put('meta', { id: 'sky', value: S.meta.sky }).catch(() => {});
  if (w.jacket !== null) ui.jacket = w.jacket; if (force) S.meta.today = null;
}
const blank = () => ({ list: [], shown: [], missing: [] });
function todaySet() {
  if (!S.meta.today || S.meta.today.date !== today()) S.meta.today = { date: today(), sets: {} };
  const w = sky(), k = ui.outing + (ui.jacket ? '+j' : '') + (w ? (w.cold ? 'c' : '') + (w.rain ? 'r' : '') : ''), sets = S.meta.today.sets; sets[k] = sets[k] || blank();
  if (fill(sets[k], todayOpts())) setMeta('today', S.meta.today); return sets[k];
}
const todayOpts = () => ({ outing: ui.outing, jacket: ui.jacket, weather: sky() });
const styleOpts = () => ({ outing: ui.styleOuting, jacket: ui.jacket, anchorId: ui.anchor, weather: sky() });
function styleSet() { const k = ui.styleOuting + (ui.jacket ? '+j' : ''); const set = ui.styleSets[k] = ui.styleSets[k] || blank(); fill(set, styleOpts()); return set; }
const currentSet = () => ui.tab === 'style' ? styleSet() : todaySet();

/* ---------- pieces of screen ---------- */
const HEART = 'M12 20.5 4.2 12.9a5 5 0 0 1 7.1-7.1l.7.8.7-.8a5 5 0 0 1 7.1 7.1z';
// Two cherries, after the print on her white top.
const pal = (mood = 'smile') => { const eye = (x, y) => mood === 'happy' ? `<path d="M${x - 5} ${y + 2}q5-8 10 0" fill="none" stroke="#4b1424" stroke-width="3.4" stroke-linecap="round"/>` : `<circle class="blink" cx="${x}" cy="${y}" r="3.8" fill="#4b1424"/>`; const face = (x, y) => `${eye(x - 12, y)}${eye(x + 12, y)}<path d="M${x - 5} ${y + 7}q5 ${mood === 'happy' ? 9 : 6} 10 0" fill="${mood === 'happy' ? '#4b1424' : 'none'}" stroke="#4b1424" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><ellipse cx="${x - 21}" cy="${y + 8}" rx="5.5" ry="3.6" fill="#ff9fae"/><ellipse cx="${x + 21}" cy="${y + 8}" rx="5.5" ry="3.6" fill="#ff9fae"/>`;
  return `<svg class="pal" viewBox="0 0 200 172" aria-hidden="true"><g class="sway"><path d="M104 14C92 44 66 60 58 88M104 14c6 32 30 48 38 84" fill="none" stroke="#4c7a3d" stroke-width="7" stroke-linecap="round"/><path d="M104 15c18-19 48-16 62 4-18 17-46 16-62-4z" fill="#6d9f58"/><path d="M112 17c14 1 28 2 42 2" fill="none" stroke="#4c7a3d" stroke-width="3" stroke-linecap="round"/><circle cx="54" cy="122" r="40" fill="#d8304c"/><circle cx="145" cy="130" r="37" fill="#c4213c"/><path d="M27 106q6-13 18-16M121 114q5-11 15-14" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".75"/>${face(56, 124)}${face(146, 131)}</g></svg>`; };
const titled = (html, mood) => `<div class="titled"><div>${html}</div>${pal(mood)}</div>`;
const img = (i, cls = '') => `<img class="${cls}${i.cut || i.virtual ? '' : ' raw'}" src="${picture(i)}" alt="${esc(i.name || 'New piece')}" draggable="false">`;
function board(its, tag = '') {
  const has = t => its.some(i => i.type === t);
  return `<div class="board ${has('outer') ? '' : 'noouter'} ${has('shoes') ? '' : 'noshoes'}">${its.map(i => img(i, 's-' + i.type)).join('')}${tag}</div>`;
}
const names = its => esc(its.map(i => i.name).join(', '));
const notes = its => its.filter(i => i.note).map(i => `<p class="note">${esc(i.note)}</p>`).join('');
const heart = (ids, attr) => { const on = likesOf(ids).length > 0; return `<button class="btn alt heart" data-act="heart" ${attr} aria-pressed="${on}" aria-label="Like this outfit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg></button>`; };
function pager(set) {
  return `<div class="pager ${set.list.length > 1 ? 'many' : ''}" tabindex="0" aria-label="Outfits, swipe sideways">${set.list.map((e, n) => {
    const its = e.ids.map(item), tag = e.fresh ? '<span class="tag new">Something new</span>' : e.repeat ? '<span class="tag">Worn recently</span>' : '';
    return `<article class="card" aria-label="Outfit ${n + 1} of ${set.list.length}">${board(its, tag)}<div class="info"><div class="stack gap-s"><p class="names">${names(its)}</p>${notes(its)}</div><div class="acts"><button class="btn" data-act="wear" data-n="${n}">Wear this</button>${heart(e.ids, `data-n="${n}"`)}</div><div class="row between more">${ui.tab === 'style' && ui.anchor && item(ui.anchor).type === 'tudung' ? '<span></span>' : `<button class="link" data-act="swap" data-n="${n}">Other tudung</button>`}<button class="link" data-act="pair" data-n="${n}">Never pair…</button></div></div></article>`;
  }).join('')}</div>`;
}
const chips = (all, on, act) => `<div class="chips">${all.map(([k, l]) => `<button class="chip" data-act="${act}" data-v="${k}" aria-pressed="${on === k}">${l}</button>`).join('')}</div>`;
const jacketChip = () => S.items.some(i => i.type === 'outer' && !i.hidden) ? `<button class="chip" data-act="jacket" aria-pressed="${ui.jacket}" aria-label="With a jacket">Jacket</button>` : '';
function results(set, opts) {
  if (set.missing.length || !set.list.length) {
    const where = opts.outing === 'any' ? '' : ` marked for ${OUTING[opts.outing].toLowerCase()}`;
    const why = set.missing.length ? `You still need ${set.missing.join(' and ')}${where}.` : set.needCover ? `Sleeveless pieces need a jacket over them, and none of yours${where ? where.replace(' marked', ' are marked') : ' go with this'}.` : 'Every possible outfit here is ruled out by your “never pair” choices.';
    return `<div class="in"><div class="panel empty">${pal()}<h2>No complete outfit yet</h2><p>${esc(why)}</p><button class="btn" data-act="tab" data-tab="wardrobe">Open wardrobe</button></div></div>`;
  }
  const anyShoes = S.items.some(i => i.type === 'shoes' && !i.hidden);
  return pager(set) + `<div class="in stack"><div class="acts"><button class="btn alt" data-act="others">Show me others</button>${set.list.length > 1 ? '<button class="btn alt" data-act="voteNow">Which one?</button>' : ''}</div>${set.noShoes ? `<p class="small soft">${anyShoes ? 'None of your shoes are marked for this kind of outing.' : 'Add your shoes in Wardrobe and outfits will include them.'}</p>` : ''}${set.noJacket ? '<p class="small soft">None of your jackets are marked for this kind of outing.</p>' : ''}</div>`;
}

/* ---------- screens ---------- */
function welcome() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (ios && !installed && !ui.anyway) return `<div class="in stack hello">${pal()}<h1>Put Padan on your home screen first</h1><p>Your wardrobe is saved inside the app, so set it up in the place you’ll open it from.</p><ol class="stack gap-s"><li>Tap the Share button in Safari.</li><li>Choose “Add to Home Screen”.</li><li>Open Padan from its new icon.</li></ol><button class="link" data-act="anyway">Carry on in the browser instead</button></div>`;
  return `<div class="in stack hello">${pal("happy")}<h1>Your clothes, already matched</h1><p>Padan picks complete outfits from what you own and learns from what you choose. Your photos stay on this phone.</p><button class="btn wide" data-act="load">Load my wardrobe file</button><button class="btn alt wide" data-act="add">Add clothes one by one</button></div>`;
}
function todayScreen() {
  const w = sky(), day = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const head = `${day} <button class="link sky" data-act="weather">${w ? `${w.feel}°, ${w.word}` : S.meta.place ? esc(S.meta.place.name) : 'Add weather'}</button>`;
  const worn = S.events.filter(e => e.kind === 'wear' && e.date === today()).sort((a, b) => a.t - b.t).pop();
  const its = worn && worn.ids.map(item);
  if (worn && its.every(Boolean) && !ui.again) return `<div class="stack"><div class="in">${titled(`<p class="soft when">${head}</p><h1>You’re wearing this</h1>`, "happy")}</div><div class="in"><article class="card">${board(its)}<div class="info"><p class="names">${names(its)}</p>${notes(its)}<div class="acts"><button class="btn alt" data-act="unwear" data-id="${esc(worn.id)}">Undo</button><button class="btn" data-act="again">Pick another</button></div></div></article></div></div>`;
  const set = todaySet(), n = swipes();
  return `<div class="stack"><div class="in">${titled(`<p class="soft when">${head}</p><h1>Where to today?</h1>`)}</div><div class="in">${chips(Object.entries(OUTING), ui.outing, 'outing').replace('</div>', jacketChip() + '</div>')}</div>${results(set, todayOpts())}${n < GOAL && !set.missing.length ? `<div class="in"><button class="banner" data-act="swipes">${pal()}<span><b>Teach it your taste</b><br><span class="small">${n ? `${n} of ${GOAL} outfits rated` : `Rate ${GOAL} outfits, about 3 minutes`}</span></span><b class="go">${n ? "Go on" : "Start"}</b></button></div>` : ''}</div>`;
}
const thumb = (i, act, pressed) => `<button class="thumb ${i.hidden ? 'off' : ''}" data-act="${act}" data-id="${esc(i.id)}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}><span class="pic">${img(i)}</span><span>${esc(i.name)}${i.hidden ? ' (hidden)' : ''}</span></button>`;
const byType = (act, list) => ['tudung', 'top', 'dress', 'bottom', 'outer', 'shoes'].map(t => { const l = list.filter(i => i.type === t); return l.length ? `<section class="stack gap-s sect"><h2>${TYPE_MANY[t]}</h2><div class="grid">${l.map(i => thumb(i, act)).join('')}</div></section>` : ''; }).join('');
function styleScreen() {
  const a = ui.anchor && item(ui.anchor);
  if (!a) { ui.anchor = null; return `<div class="in stack gap-l"><div><h1>Style an item</h1><p class="soft">Pick a piece and see outfits built around it.</p></div>${byType('anchor', S.items.filter(i => !i.hidden))}</div>`; }
  const set = styleSet(), options = [['any', 'Anywhere'], ...E.OUTINGS.filter(o => a.goodFor.includes(o)).map(o => [o, OUTING[o]])];
  return `<div class="stack"><div class="in"><button class="link back" data-act="unanchor">All items</button><h1>${esc(a.name)}</h1></div><div class="in">${chips(options, ui.styleOuting, 'styleOuting').replace('</div>', (a.type === 'outer' ? '' : jacketChip()) + '</div>')}</div>${results(set, styleOpts())}</div>`;
}
const EMPTY = (title, text, btn = '') => `<div class="panel empty">${pal()}<h2>${title}</h2><p>${text}</p>${btn}</div>`;
function outfitsScreen() {
  if (ui.trip) return tripScreen();
  const seg = [['liked', 'Liked'], ['diary', 'Diary'], ['trips', 'Trips']];
  return `<div class="in stack gap-m"><h1>Outfits</h1><div class="seg" role="group" aria-label="Show">${seg.map(([k, l]) => `<button data-act="seg" data-v="${k}" aria-pressed="${ui.seg === k}">${l}</button>`).join('')}</div>${ui.seg === 'liked' ? likedPart() : ui.seg === 'diary' ? diaryPart() : tripsPart()}</div>`;
}
const mini = (ids, act, extra = '') => { const its = ids.map(item); return `<button class="mini" data-act="${act}" data-ids="${esc(ids.join(' '))}" aria-label="${names(its)}" ${extra}>${board(its)}</button>`; };
function likedPart() {
  const all = library(), f = ui.likedFor, list = f === 'all' ? all : all.filter(ids => ids.every(id => item(id).goodFor.includes(f))), v = ui.votes;
  if (!all.length) return EMPTY('Nothing here yet', 'Outfits you say you’d wear are kept here. Tap the heart on a suggestion, or rate some outfits.', '<button class="btn" data-act="swipes">Rate outfits</button>');
  const picked = ids => v && v.some(x => sameIds(x, ids));
  return `${chips([['all', 'All'], ...Object.entries(OUTING)], f, 'likedFor')}<div class="row between"><p class="soft">${v ? `Pick 2 or 3 to compare` : `${all.length} saved`}</p>${v ? '<button class="link" data-act="voteStop">Cancel</button>' : all.length > 1 ? '<button class="link" data-act="voteStart">Ask “Which one?”</button>' : ''}</div>
  ${list.length ? `<div class="minis">${list.map(ids => mini(ids, v ? 'votePick' : 'openLiked', v ? `aria-pressed="${picked(ids)}"` : '')).join('')}</div>` : '<div class="panel"><p>None of your liked outfits are marked for this kind of outing.</p></div>'}
  ${v ? `<div class="dock"><button class="btn wide" data-act="voteMake" ${v.length > 1 ? '' : 'disabled'}>${v.length > 1 ? `Compare these ${v.length}` : 'Pick at least 2'}</button></div>` : ''}`;
}
/* ---------- diary ---------- */
const wears = () => S.events.filter(e => e.kind === 'wear');
function diaryPart() {
  const all = wears(); if (!all.length) return EMPTY('Your diary starts today', 'Tap “Wear this” on an outfit and it’s written down here.');
  const now = today(), m = ui.month || now.slice(0, 7), [Y, M] = m.split('-').map(Number), first = (new Date(Y, M - 1, 1).getDay() + 6) % 7, days = new Date(Y, M, 0).getDate(), oldest = all.map(e => e.date).sort()[0].slice(0, 7), by = {};
  for (const e of all) (by[e.date] = by[e.date] || []).push(e);
  let cells = '<i></i>'.repeat(first);
  for (let d = 1; d <= days; d++) {
    const k = `${m}-${String(d).padStart(2, '0')}`, l = (by[k] || []).sort((a, b) => a.t - b.t), e = l[l.length - 1];
    if (!e) { cells += `<span class="day${k === now ? ' now' : ''}">${d}</span>`; continue; }
    const main = e.ids.map(item).find(i => i && (i.type === 'top' || i.type === 'dress')) || e.ids.map(item).find(Boolean), src = e.thumb || (main ? picture(main) : '');
    cells += `<button class="day on${e.thumb ? ' me' : ''}${k === now ? ' now' : ''}" data-act="openDay" data-v="${k}" aria-label="${new Date(Y, M - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}">${src ? `<img src="${src}" alt="">` : ''}<b>${d}</b></button>`;
  }
  const count = {}, tint = {}; for (const e of all) for (const id of e.ids) { const i = item(id); if (!i) continue; count[id] = (count[id] || 0) + 1; if (i.type !== 'shoes') tint[i.colors[0]] = (tint[i.colors[0]] || 0) + 1; }
  const top = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, 3), hues = Object.keys(tint).sort((a, b) => tint[b] - tint[a]).slice(0, 5);
  return `<div class="panel cal"><div class="row between"><button class="turn" data-act="month" data-v="-1" aria-label="Earlier month" ${m <= oldest ? 'disabled' : ''}>‹</button><h2>${new Date(Y, M - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2><button class="turn" data-act="month" data-v="1" aria-label="Later month" ${m >= now.slice(0, 7) ? 'disabled' : ''}>›</button></div><div class="week" aria-hidden="true">${'MTWTFSS'.split('').map(x => `<span>${x}</span>`).join('')}</div><div class="days">${cells}</div></div>
  ${all.length >= 5 ? `<div class="panel"><h2>Most worn</h2><div class="grid">${top.map(id => `<div class="most"><span class="pic">${img(item(id))}</span><b>${count[id]} times</b></div>`).join('')}</div><div class="hues"><span>Your colours</span>${hues.map(c => `<i style="background:${hue(c)}" title="${esc(word(c))}"></i>`).join('')}</div></div>` : ''}`;
}
async function daySheet(date) {
  const l = wears().filter(e => e.date === date).sort((a, b) => a.t - b.t); if (!l.length) return closeSheet(); ui.day = date;
  const pics = await Promise.all(l.map(e => e.thumb ? Store.photo(e.id).catch(() => null) : null));
  openSheet(`<h2>${new Date(date + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>${l.map((e, n) => { const its = e.ids.map(item).filter(Boolean); return `<div class="stack">${pics[n] ? `<img class="selfie" src="${pics[n]}" alt="Your photo from that day">` : ''}${its.length ? `<div class="card">${board(its)}</div>` : ''}<p class="names">${names(its)}</p><div class="row between"><button class="link" data-act="selfie" data-id="${esc(e.id)}">${e.thumb ? 'Change photo' : 'Add a mirror photo'}</button>${e.thumb ? `<button class="link" data-act="noSelfie" data-id="${esc(e.id)}">Remove photo</button>` : ''}<button class="link" data-act="unwearDay" data-id="${esc(e.id)}">Not worn</button></div></div>`; }).join('')}<button class="btn alt wide" data-act="close">Close</button>`);
}
/* ---------- trips ---------- */
const trips = () => S.meta.trips || [];
function saveTrips(t) { return setMeta('trips', t); }
function tripsPart() {
  const t = trips(); if (!t.length) return EMPTY('Going somewhere?', 'Say how many outfits you need, and Padan packs the fewest pieces that cover them.', '<button class="btn" data-act="newTrip">Plan a trip</button>');
  return `${t.map(x => { const p = pieces(x), done = p.filter(i => x.packed.includes(i.id)).length; return `<button class="panel tripline" data-act="openTrip" data-id="${esc(x.id)}"><span><b>${esc(x.name)}</b><br><span class="soft small">${x.outfits.length} outfits, ${p.length} pieces</span></span><span class="soft">${done === p.length && p.length ? 'Packed' : `${done} of ${p.length} packed`}</span></button>`; }).join('')}<button class="btn wide" data-act="newTrip">Plan a trip</button>`;
}
const pieces = t => E.order([...new Set(t.outfits.flatMap(o => o.ids))].map(item).filter(Boolean));
function tripScreen() {
  const t = trips().find(x => x.id === ui.trip); if (!t) { ui.trip = null; return outfitsScreen(); }
  const p = pieces(t);
  return `<div class="in stack gap-m"><div><button class="link back" data-act="tripsBack">All trips</button><h1>${esc(t.name)}</h1></div><section class="stack gap-s"><h2>Pack these ${p.length}</h2><p class="soft small">Tap a piece once it’s in the bag.</p><div class="grid pack">${p.map(i => { const on = t.packed.includes(i.id); return `<button class="thumb" data-act="packed" data-id="${esc(i.id)}" aria-pressed="${on}"><span class="pic">${img(i)}</span><span>${esc(i.name)}</span></button>`; }).join('')}</div></section>
  <section class="stack gap-s"><h2>Your ${t.outfits.length} outfits</h2><div class="minis">${t.outfits.filter(o => o.ids.every(item)).map(o => `<div>${mini(o.ids, 'openLiked')}<p class="cap">${OUTING[o.outing]}</p></div>`).join('')}</div></section><div class="acts"><button class="btn alt" data-act="retrip">Try another mix</button><button class="btn alt" data-act="dropTrip">Delete trip</button></div></div>`;
}
function tripSheet() {
  const d = ui.tripDraft, any = Object.values(d.need).some(Boolean);
  openSheet(`<h2>Plan a trip</h2><label class="field"><span>Where to?</span><input type="text" id="tripName" maxlength="40" value="${esc(d.name)}" placeholder="Like “Weekend in Paris”" autocomplete="off"></label><fieldset><legend>Outfits you need</legend><div class="steps">${Object.entries(OUTING).map(([k, l]) => `<div><span>${l}</span><button data-act="less" data-v="${k}" aria-label="Fewer ${l}" ${d.need[k] ? '' : 'disabled'}>−</button><b>${d.need[k]}</b><button data-act="moreOf" data-v="${k}" aria-label="More ${l}" ${d.need[k] < 10 ? '' : 'disabled'}>+</button></div>`).join('')}</div></fieldset><button class="chip" data-act="tripJacket" aria-pressed="${d.jacket}">Bring a jacket</button><button class="btn wide" data-act="makeTrip" ${any ? '' : 'disabled'}>Pack for me</button><button class="btn alt wide" data-act="close">Cancel</button>`); ui.tripDraft = d;
}
function plan(need, jacket, seed) { return E.packTrip({ items: S.items, bans: S.bans, model: S.model, need, jacket, seed }); }
/* ---------- what to add next ---------- */
function buyList() { // shoes if she has none, a tudung because it touches every outfit, then whatever opens up most
  const l = E.toBuy({ items: S.items, events: S.events, model: S.model }), t = l.filter(x => x.item.type === 'tudung'), shoes = S.items.some(i => i.type === 'shoes' && !i.hidden) ? [] : [{ item: { id: 'new-shoes', type: 'shoes', colors: [], virtual: true }, looks: [], count: 0 }];
  return [...shoes, ...t, ...l.filter(x => x.item.type !== 'tudung')].slice(0, 3);
}
const title = x => x.item.type === 'shoes' ? 'Your shoes' : `Plain ${COLOUR[x.item.colors[0]] || x.item.colors[0]} ${{ tudung: 'tudung', top: 'top', bottom: 'trousers or skirt', dress: 'long dress' }[x.item.type]}`;
function buyScreen() {
  const l = ui.buyList = buyList();
  return `<div class="in stack gap-l"><div><button class="link back" data-act="buyBack">Wardrobe</button><h1>What to add next</h1><p class="soft">Pieces that would open up the most outfits in your taste.</p></div>${l.map((x, n) => `<section class="panel"><div class="gap-row"><span class="pic">${img(x.item)}</span><div><h2>${title(x)}</h2><p class="small">${x.item.type === 'shoes' ? 'Every outfit is missing them. If you already have some, just add a photo.' : `${x.count} new outfits you’d probably like.`}</p></div></div>${x.looks.length ? `<div class="minis">${x.looks.slice(0, 2).map(its => `<div class="mini still">${board(its)}</div>`).join('')}</div>` : ''}${x.item.type !== 'tudung' ? `<div class="stack gap-s"><p class="small soft">Look in</p><div class="high">${Shops.high(x.item.type, x.item.colors[0]).map(h => `<a href="${esc(h.url)}" target="_blank" rel="noopener noreferrer">${esc(h.name)}</a>`).join('')}</div></div>` : ui.found && ui.found[x.item.id] ? shopRow(ui.found[x.item.id], x) : `<button class="btn" data-act="shop" data-n="${n}">Show me some</button>`}</section>`).join('') || '<div class="panel empty">' + pal('happy') + '<p>Add a few more clothes and Padan can work out what’s missing.</p></div>'}<p class="small soft">Shops only ever get a colour and a type of clothing, never your wardrobe. Check the length and fit on the shop’s page.</p></div>`;
}
function shopRow(f, x) {
  const link = `<a class="link" href="${esc(Shops.more(x.item.colors[0]))}" target="_blank" rel="noopener noreferrer">See more on Google Shopping</a>`;
  if (f === 'wait') return '<div class="row looking"><span class="tiny">' + pal() + '</span><p>Looking in the shops…</p></div>';
  if (f === 'none') return `<p>The shops didn’t answer. Check your internet and try again.</p><button class="btn" data-act="shop" data-n="${ui.buyList.indexOf(x)}">Try again</button>${link}`;
  if (!f.length) return `<p>Nothing in stock matches in the shops Padan checks.</p>${link}`;
  return `<div class="shop" tabindex="0" aria-label="In the shops, swipe sideways">${f.map(p => `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(p.img)}" alt="" loading="lazy" referrerpolicy="no-referrer"><b>${esc(p.price)}</b><span>${esc(p.title)}</span><i>${esc(p.shop)}</i></a>`).join('')}</div>${link}`;
}
/* ---------- which one? ---------- */
async function voteSheet(list) {
  openSheet(`<div class="busy">${pal('happy')}<h2>Making your picture…</h2></div>`); await paint();
  try {
    const blob = await Vote.draw(list.map(ids => ids.map(item)), picture); if (!sheet.open) return; if (ui.voteUrl) URL.revokeObjectURL(ui.voteUrl);
    ui.voteFile = new File([blob], 'which-one.jpg', { type: 'image/jpeg' }); ui.voteUrl = URL.createObjectURL(blob);
    openSheet(`<h2>Ask someone to pick</h2><img class="votepic" src="${ui.voteUrl}" alt="Which one? Outfits ${list.length === 3 ? 'A, B and C' : 'A and B'}"><button class="btn wide" data-act="sendVote">Send it</button><button class="btn alt wide" data-act="close">Close</button>`);
  } catch (e) { console.error(e); closeSheet(); toast('The picture couldn’t be made. Please try again.'); }
}
function weatherSheet(found) {
  const p = S.meta.place, w = sky();
  openSheet(`<h2>Weather</h2>${w ? `<p>In ${esc(p.name)} it will feel like about ${w.feel}° for the rest of today${w.rain ? `, with ${w.word}` : ''}. ${w.cold && w.rain ? 'Warm jackets come first, and pieces that shouldn’t get wet stay home.' : w.cold ? 'Warm jackets come first.' : w.rain ? 'Pieces that shouldn’t get wet stay home.' : w.jacket === false ? 'No jacket needed.' : ''}</p>` : '<p>Padan can suggest warm jackets when it’s cold and skip long skirts when it’s raining.</p>'}<label class="field"><span>${p ? 'Change city' : 'Your city'}</span><input type="text" id="city" maxlength="60" value="${esc(ui.cityText || '')}" placeholder="Like “London”" autocomplete="off" enterkeyhint="search"></label>${found ? found.length ? `<div class="list">${found.map((c, n) => `<div><span><b>${esc(c.name)}</b><br><span class="small soft">${esc(c.area)}</span></span><button class="link" data-act="setCity" data-n="${n}">Choose</button></div>`).join('')}</div>` : '<p>No city by that name. Check the spelling.</p>' : ''}<button class="btn wide" data-act="findCity">Search</button>${p ? '<button class="btn alt wide" data-act="noWeather">Turn weather off</button>' : ''}<button class="link" data-act="close">Close</button><p class="small soft">Only the city is sent, never your exact location. Forecast by <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>.</p>`);
  ui.cities = found;
}
function likedSheet(ids) {
  const its = ids.map(item), key = E.lookKey(its), last = S.events.filter(e => e.kind === 'wear' && E.lookKey(e.ids.map(item).filter(Boolean)) === key).map(e => e.date).sort().pop(), n = last ? E.daysBetween(last, today()) : -1;
  ui.open = ids; openSheet(`<div class="card">${board(its)}</div><p class="names">${names(its)}</p>${last ? `<p class="small soft">Last worn ${n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`}.</p>` : ''}${notes(its)}<button class="btn wide" data-act="wearLiked">Wear this today</button><div class="row between"><button class="link" data-act="unlike">Remove from liked</button><button class="link" data-act="close">Close</button></div>`);
}
function wardrobeScreen() {
  if (ui.buy) return buyScreen();
  const last = S.meta.backup, day = d => { const n = E.daysBetween(d, today()); return n === 0 ? 'today' : n === 1 ? 'yesterday' : new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  return `<div class="in stack gap-l"><div class="row between"><h1>Wardrobe</h1><button class="btn" data-act="add">Add item</button></div>
  <button class="banner two" data-act="buy"><span><b>What to add next</b><br><span class="small">The pieces that would unlock the most outfits</span></span><b class="go">See</b></button>
  ${byType('edit', S.items)}
  <section class="panel"><h2>Backup</h2><p>${last ? `Last backed up ${day(last)}.` : 'Not backed up yet.'} Everything is saved only on this phone, so keep a copy in Files or send it to someone you trust.</p><button class="btn" data-act="backup">Back up now</button><button class="btn alt" data-act="load">Load a file</button></section>
  <section class="panel"><h2>Your taste</h2><p>${swipes()} outfits rated. ${swipes() < GOAL ? `Around ${GOAL} gives it a good start.` : 'Rate more whenever its picks feel off.'}</p><button class="btn alt" data-act="swipes">Rate outfits</button>${S.bans.length ? `<h2>Never paired</h2><div class="list">${S.bans.map(b => `<div><span class="small">${esc((item(b.a) || {}).name)} and ${esc((item(b.b) || {}).name)}</span><button class="link" data-act="unban" data-id="${esc(b.id)}">Allow</button></div>`).join('')}</div>` : ''}</section></div>`;
}
function swipeScreen() {
  const n = swipes();
  if (!ui.swipe) ui.swipe = E.nextSwipe({ items: S.items, events: S.events, bans: S.bans, model: S.model, seed: ++ui.seed });
  const done = n >= GOAL && !ui.more;
  const top = `<div class="in stack gap-s"><div class="row between"><h1>${done ? 'That’s a good start' : 'Would you wear it?'}</h1><button class="chip" data-act="swipeDone">Done</button></div>${done ? '' : `<div class="meter" role="progressbar" aria-valuenow="${Math.min(n, GOAL)}" aria-valuemax="${GOAL}" aria-label="Outfits rated"><i style="width:${Math.min(100, n / GOAL * 100)}%"></i></div>`}</div>`;
  if (done) return `<div class="stack">${top}<div class="in"><div class="panel empty">${pal("happy")}<p>It will keep learning from what you choose to wear.</p><button class="btn wide" data-act="swipeDone">See today’s outfits</button><button class="btn alt wide" data-act="more">Rate some more</button></div></div></div>`;
  if (!ui.swipe) return `<div class="stack">${top}<div class="in"><div class="panel"><p>${E.missing(S.items, 'any').length ? 'Add a few more clothes first.' : 'You’ve rated every outfit you can make.'}</p></div></div></div>`;
  return `<div class="stack swipe">${top}<div class="in"><article class="card" id="swipeCard"><span class="stamp yes"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg></span><span class="stamp no"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></span>${board(ui.swipe)}<div class="info"><p class="names">${names(ui.swipe)}</p></div></article></div><div class="in stack gap-s"><div class="acts"><button class="btn alt" data-act="nope">Not for me</button><button class="btn" data-act="like">I’d wear it</button></div>${ui.swipeLog.length ? '<button class="link" data-act="unswipe">Undo last</button>' : ''}</div></div>`;
}
let lastScreen = '';
function render() {
  const where = !S.items.length ? 'welcome' : ui.tab + (ui.tab === 'style' && ui.anchor ? ':' + ui.anchor : ui.tab === 'outfits' ? ui.seg + (ui.trip || '') : ui.tab === 'wardrobe' && ui.buy ? ':buy' : '');
  view.innerHTML = (Store.temporary && !window.PADAN_SEED ? '<div class="in" style="padding-bottom:12px"><p class="note">This browser isn’t letting Padan save, so anything you add will be lost when you close it. Turn off private browsing, or open it from your home screen.</p></div>' : '') +
    (where === 'welcome' ? welcome() : ui.tab === 'today' ? todayScreen() : ui.tab === 'style' ? styleScreen() : ui.tab === 'swipes' ? swipeScreen() : ui.tab === 'outfits' ? outfitsScreen() : wardrobeScreen());
  $('#tabs').hidden = where === 'welcome' || ui.tab === 'swipes';
  document.querySelectorAll('#tabs button').forEach(b => b.dataset.tab === ui.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  view.classList.toggle('fresh', where !== lastScreen && ui.tab !== 'swipes'); if (where !== lastScreen) { scrollTo(0, 0); lastScreen = where; }
  if (ui.tab === 'swipes') bindSwipe();
}

// A little burst of hearts from the button she tapped.
function hearts(el, n) {
  if (!el || !el.getBoundingClientRect || matchMedia('(prefers-reduced-motion: reduce)').matches || !document.body.animate) return;
  const r = el.getBoundingClientRect(), box = document.createElement('div'); box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<svg class="bit" viewBox="0 0 24 24"><path d="${HEART}"/></svg>`.repeat(n); document.body.append(box);
  [...box.children].forEach((b, i) => { b.style.left = r.left + r.width / 2 - 13 + 'px'; b.style.top = r.top + r.height / 2 - 13 + 'px'; const a = Math.PI * (1.1 + 0.8 * (i + 0.5) / n), d = 90 + 34 * (i * 7 % 5), x = Math.cos(a) * d, y = Math.sin(a) * d; b.animate([{ transform: 'scale(.2)', opacity: 1 }, { transform: `translate(${x}px,${y}px) scale(1) rotate(${x / 5}deg)`, opacity: 1, offset: 0.55 }, { transform: `translate(${x * 1.15}px,${y + 70}px) scale(.7) rotate(${x / 3}deg)`, opacity: 0 }], { duration: 800, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' }); });
  setTimeout(() => box.remove(), 850);
}

/* ---------- swiping ---------- */
let busy = false;
async function rate(kind) {
  if (busy || !ui.swipe) return; busy = true;
  const card = $('#swipeCard'), e = { id: uid(), kind, ids: ui.swipe.map(i => i.id), outing: 'any', date: today(), t: Date.now() };
  if (card && !matchMedia('(prefers-reduced-motion: reduce)').matches) { card.style.transition = 'transform .18s ease-in'; card.style.transform = `translateX(${kind === 'like' ? 120 : -120}%) rotate(${kind === 'like' ? 8 : -8}deg)`; await new Promise(r => setTimeout(r, 170)); }
  ui.swipeLog.push(e.id); ui.swipe = null; addEvent(e); busy = false; render();
}
function bindSwipe() {
  const c = $('#swipeCard'); if (!c) return; let x0 = null, dx = 0;
  c.onpointerdown = e => { if (busy || !e.isPrimary) return; x0 = e.clientX; dx = 0; c.style.transition = 'none'; try { c.setPointerCapture(e.pointerId); } catch (_) {} };
  c.onpointermove = e => { if (x0 === null) return; dx = e.clientX - x0; c.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`; stamp(dx / 80); };
  const stamp = v => { c.querySelector('.yes').style.opacity = Math.max(0, Math.min(1, v)); c.querySelector('.no').style.opacity = Math.max(0, Math.min(1, -v)); };
  const back = () => { x0 = null; c.style.transition = 'transform .15s'; c.style.transform = ''; stamp(0); };
  c.onpointerup = () => { if (x0 === null) return; x0 = null; Math.abs(dx) > 80 ? rate(dx > 0 ? 'like' : 'dislike') : back(); };
  c.onpointercancel = back;
}

/* ---------- sheets ---------- */
function openSheet(html) { sheet.innerHTML = `<div class="sheet">${html}</div>`; if (!sheet.open) sheet.showModal(); }
function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener('input', e => { if (e.target.id === 'dName' && ui.draft) touch(ui.draft, 'name'); });
sheet.addEventListener('close', () => { sheet.innerHTML = ''; ui.draft = null; ui.pair = null; });
sheet.addEventListener('click', e => { if (e.target === sheet && !ui.draft) closeSheet(); });
function pairSheet() {
  const p = ui.pair, two = p.sel.length === 2;
  openSheet(`<h2>Which two should never go together?</h2><div class="grid">${p.ids.map(id => thumb(item(id), 'pairPick', p.sel.includes(id))).join('')}</div><button class="btn wide" data-act="ban" ${two ? '' : 'disabled'}>${two ? 'Never pair these two' : 'Tap two pieces'}</button><button class="btn alt wide" data-act="close">Cancel</button>`);
}
function confirmSheet(title, text, buttons) { openSheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p>${buttons.map(([l, a, c]) => `<button class="btn wide ${c || ''}" data-act="${a}">${esc(l)}</button>`).join('')}<button class="btn alt wide" data-act="close">Cancel</button>`); }

const toggles = (all, on, act) => `<div class="chips">${all.map(([k, l]) => `<button class="chip" data-act="${act}" data-v="${k}" aria-pressed="${on(k)}">${l}</button>`).join('')}</div>`;
function itemSheet() {
  const d = ui.draft, y = sheet.scrollTop, look = k => d.auto && d.unsure.includes(k) ? ' <em class="look">Please check</em>' : '';
  openSheet(`<h2>${d.isNew ? 'New item' : 'Edit item'}</h2><div class="preview"><img src="${d.img}" alt="Preview"></div>
  ${d.source ? `<div class="chips"><button class="chip" data-act="turn">Turn</button>${d.already ? '' : `<button class="chip" data-act="cut" aria-pressed="${d.cut}">Cut out</button>`}${d.already || d.cut ? `<button class="chip" data-act="lighting" aria-pressed="${d.light}">Fix lighting</button>` : ''}</div>${d.cut && !d.already ? '<button class="btn alt" data-act="touch">Fix the cut-out by tapping</button>' : ''}` : ''}
  <button class="link" data-act="add2">${d.isNew ? 'Use a different photo' : 'Change photo'}</button>
  ${d.auto ? '<p class="note">Filled in from your photo. Have a quick look, then save.</p>' : ''}
  <label class="field"><span>Name</span><input type="text" id="dName" maxlength="60" value="${esc(d.name)}" placeholder="Like “Black pleated skirt”" autocomplete="off"></label>
  <fieldset><legend>Type${d.looking ? ' <em class="look">Checking…</em>' : look('type')}</legend>${toggles(Object.entries(TYPE_ONE), k => d.type === k, 'dType')}${d.auto && !d.looking && d.type === 'top' && d.unsure.includes('type') ? '<p class="small soft">Tops and jackets look alike in a photo, so change it if this is a jacket.</p>' : ''}</fieldset>
  ${d.type === 'top' || d.type === 'dress' ? `<fieldset><legend>Sleeves</legend>${toggles([['long', 'Long'], ['short', 'Short'], ['none', 'Sleeveless']], k => E.sleeveOf(d) === k, 'dSleeve')}${E.sleeveOf(d) === 'none' ? '<p class="small soft">Outfits with this will always include a jacket.</p>' : ''}</fieldset>` : ''}
  <fieldset><legend>Colours, main one first (up to 4)${look('colour')}</legend><div class="sw">${[...Object.keys(Photo.PALETTE), ...myColours(d)].map(k => { const n = d.colors.indexOf(k); return `<button data-act="dColour" data-v="${esc(k)}" aria-pressed="${n >= 0}"><i style="background:${hue(k)}">${n >= 0 ? n + 1 : ''}</i>${esc(word(k))}</button>`; }).join('')}<button data-act="newColour"><i class="plus">+</i>New colour</button></div>${d.colors.filter(E.ownColour).map(k => `<button class="link" data-act="editColour" data-v="${esc(k)}">Edit “${esc(word(k))}”</button>`).join('')}</fieldset>
  <fieldset><legend>Pattern</legend>${toggles([['0', 'Plain'], ['1', 'Patterned']], k => d.patterned === (k === '1'), 'dPattern')}</fieldset>
  <fieldset><legend>Good for</legend>${toggles(Object.entries(OUTING), k => d.goodFor.includes(k), 'dFor')}</fieldset>
  <fieldset><legend>Weather</legend><div class="chips">${d.type === 'outer' ? `<button class="chip" data-act="dWarm" aria-pressed="${E.isWarm(d)}">Warm</button>` : ''}<button class="chip" data-act="dDry" aria-pressed="${E.keepDry(d)}">Keep out of the rain</button></div></fieldset>
  <label class="field"><span>Reminder (optional)</span><input type="text" id="dNote" maxlength="80" value="${esc(d.note)}" placeholder="Like “Needs an inner”" autocomplete="off"></label>
  <button class="btn wide" data-act="saveItem">Save</button><button class="btn alt wide" data-act="close">Cancel</button>
  ${d.isNew ? '' : `<div class="row between"><button class="link" data-act="hide">${d.hidden ? 'Use it again' : 'Hide from outfits'}</button><button class="link" style="color:var(--cherry)" data-act="askDelete">Delete</button></div>`}`);
  sheet.scrollTop = y;
}
// Colours she has made: any still used by a piece, plus those made while filling in this form.
const myColours = d => [...new Set([...S.items.flatMap(i => i.colors), ...d.colors, ...(d.made || [])].filter(E.ownColour))].sort((a, b) => word(a).localeCompare(word(b)));
function colourSheet() {
  const d = ui.draft, m = d.mix, names = Object.keys(Photo.PALETTE);
  openSheet(`<h2>${m.old ? 'Edit colour' : 'New colour'}</h2><p>Tap the colour on your photo${m.old ? '' : ', then give it a name'}.</p><div class="preview tapper mixer"><canvas id="mixer" role="img" aria-label="Your photo"></canvas></div>
  <div class="mix"><label><input type="color" id="mixHex" value="${m.hex}"><span>Adjust the shade</span></label></div>
  <label class="field"><span>Name</span><input type="text" id="mixName" maxlength="24" value="${esc(m.name)}" placeholder="Like “Sage” or “Dusty rose”" autocomplete="off"></label>
  <label class="field"><span>Closest everyday colour</span><select id="mixLike">${names.map(k => `<option value="${k}" ${k === m.like ? 'selected' : ''}>${word(k)[0].toUpperCase() + word(k).slice(1)}</option>`).join('')}</select></label><p class="small soft">Padan matches it with other clothes as if it were this colour.</p>
  <button class="btn wide" data-act="saveColour">${m.old ? 'Save colour' : 'Add colour'}</button><button class="btn alt wide" data-act="backItem">Cancel</button>`); ui.draft = d; sheet.scrollTop = 0;
  const show = hex => { m.hex = hex; $('#mixHex').value = hex; if (!m.chose) { m.like = Photo.nearest(hex); $('#mixLike').value = m.like; } };
  $('#mixHex').oninput = e => show(e.target.value); $('#mixLike').onchange = e => { m.like = e.target.value; m.chose = true; };
  const im = new Image(), c = $('#mixer'); im.onload = () => {
    c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true }), draw = at => { x.clearRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0); if (at) { const r = Math.max(c.width, c.height) * 0.045; for (const [w, s] of [[r * 0.5, '#fff'], [r * 0.18, '#4b1424']]) { x.beginPath(); x.arc(at[0] * c.width, at[1] * c.height, r, 0, 7); x.lineWidth = w; x.strokeStyle = s; x.stroke(); } } };
    draw(); if (!m.old && !m.hexSet) { m.hexSet = true; show(Photo.overall(c) || m.hex); }
    c.onclick = e => { const r = c.getBoundingClientRect(), at = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; draw(); const hex = Photo.sample(c, ...at); if (!hex) return toast('Tap on the item itself.'); show(hex); draw(at); };
  }; im.src = d.img;
}
const autoName = d => d.auto && !d.touched.has('name');
const rename = d => { if (autoName(d)) d.name = Photo.title(d, word); };
const touch = (d, k) => { if (d.touched) { d.touched.add(k); d.unsure = d.unsure.filter(x => x !== k); } };
// Fill in whatever she has not changed herself. Outings follow what she chose for similar pieces.
function prefill(d) {
  const g = Photo.describe(d.source, d.cut && !d.already ? d.mask : null, d.already), t = d.touched, free = k => !t.has(k);
  if (free('type')) { d.type = g.type; d.cutName = g.cutName; } if (free('sleeve')) d.sleeve = g.sleeve || 'long';
  if (free('pattern')) d.patterned = g.patterned; if (free('colour')) d.colors = g.colors;
  d.unsure = g.unsure.filter(free); d.turnBy = g.turn; if (free('for')) d.goodFor = usual(d.type); rename(d);
}
// The outline can't tell a jacket from a top, so a second look follows a moment later. She can carry on, or save, without waiting.
function second(d) {
  const n = d.ask = (d.ask || 0) + 1; if (!d.auto || !d.source || d.touched.has('type')) return; d.looking = true;
  const put = k => { if (d.ask !== n) return; d.looking = false; if (k) { d.kind = k; useKind(d); } if (ui.draft === d && sheet.open) refresh(d); };
  Photo.kind(d.source).then(put, e => { console.warn('Type check skipped:', e.message); put(null); });
}
function useKind(d) {
  const k = d.kind; if (!k || d.touched.has('type')) return; d.type = k.type; d.cutName = k.cutName; d.unsure = d.unsure.filter(x => x !== 'type'); if (!k.sure) d.unsure.push('type');
  if (!d.touched.has('for')) d.goodFor = usual(d.type); if (ui.draft === d && $('#dName') && d.touched.has('name')) d.name = $('#dName').value; rename(d);
}
// Redraw the form once she is not typing in it, so the keyboard never vanishes mid-word.
function refresh(d) {
  if (ui.draft !== d || !$('#dName')) return; const a = document.activeElement;
  if (a && a.matches('#sheet input')) return a.addEventListener('blur', () => setTimeout(() => refresh(d), 400), { once: true });
  const auto = autoName(d) && d.name; keepText(); if (auto) d.name = auto; itemSheet();
}
function usual(type) { const l = S.items.filter(i => i.type === type && !i.hidden), o = E.OUTINGS.filter(k => l.length && l.filter(i => i.goodFor.includes(k)).length >= l.length / 2); return o.length ? o : ['casual', 'dinner']; }
function keepText() { if (ui.draft && $('#dName')) { ui.draft.name = $('#dName').value; ui.draft.note = $('#dNote').value; } }
function quarter(d) { d.source = Photo.rotate(d.source); d.steps = []; if (d.mask) d.mask = { ...d.mask, ...Photo.spin(d.mask) }; }
function redoPhoto(d) {
  const r = Photo.finish(d.source, { mask: d.cut && !d.already ? d.mask : null, already: d.already, light: d.light, patterned: d.patterned });
  d.img = Photo.toData(r.canvas, r.cut); d.isCut = r.cut; return r.canvas;
}
const paint = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
async function usePhoto(file) {
  const d = ui.draft || { isNew: true, id: uid(), name: '', type: 'top', colors: [], patterned: false, goodFor: ['casual'], note: '', hidden: false, auto: true, touched: new Set(), unsure: [] }; keepText();
  openSheet(`<div class="busy">${pal()}<h2>Cutting it out…</h2><p>The first time takes longer, because the app has to fetch about 65 MB. Wi-Fi is best.</p></div>`); ui.draft = d; await paint();
  try {
    const src = await Photo.read(file); if (ui.draft !== d || !sheet.open) return;
    d.source = src; d.already = Photo.hasHoles(src); d.cut = true; d.light = true; d.mask = null;
    if (!d.already) { d.mask = await Photo.findItem(src); if (ui.draft !== d || !sheet.open) return; if (d.mask.kept < 0.03 || d.mask.kept > 0.95) d.cut = false; }
    d.kind = null; if (d.auto) { prefill(d); for (let i = d.turnBy; i > 0; i--) quarter(d); } redoPhoto(d); second(d); itemSheet(); sheet.scrollTop = 0;
    if (d.mask && !d.mask.smart) toast('The better cutter couldn’t load, so this is a rough cut. Try again with internet.');
  } catch (err) { console.error(err); closeSheet(); toast('That picture could not be opened. Try a different one.'); }
}
$('#pickSelfie').addEventListener('change', async e => {
  const f = e.target.files[0], ev = S.events.find(x => x.id === ui.selfieFor); e.target.value = ''; if (!f || !ev) return;
  try { const c = await Photo.read(f), k = Math.max(96 / c.width, 128 / c.height), t = document.createElement('canvas'); t.width = 96; t.height = 128; t.getContext('2d').drawImage(c, (96 - c.width * k) / 2, (128 - c.height * k) / 2, c.width * k, c.height * k); ev.thumb = t.toDataURL('image/jpeg', 0.8); await save(() => Store.setPhoto(ev, c.toDataURL('image/jpeg', 0.82))); render(); daySheet(ev.date); }
  catch (err) { console.error(err); toast('That picture could not be opened. Try a different one.'); }
});
$('#pickPhoto').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) usePhoto(f); });
function addSheet() {
  const paste = !!(navigator.clipboard && navigator.clipboard.read), d = ui.draft;
  openSheet(`<h2>${d && !d.isNew ? 'Change photo' : 'Add an item'}</h2><button class="btn wide" data-act="photo">Take or choose a photo</button><p class="small soft">Lay it flat in daylight. Put pale clothes on something dark, and everything else on a white sheet, which also lets the app correct the colours.</p>${paste ? '<button class="btn alt wide" data-act="paste">Paste a cut-out from Photos</button><p class="small soft">For tricky pieces: open the picture in Photos, press and hold the item until it glows, tap Copy, then come back and paste.</p>' : ''}<button class="link" data-act="${d ? 'backItem' : 'close'}">${d ? 'Back' : 'Cancel'}</button>`); ui.draft = d;
}
/* Tapping on the photo adds or removes parts of the cut-out. */
function touchSheet() {
  const d = ui.draft; openSheet(`<h2>Tap to fix</h2><p>Faded parts are left out. Tap a missing part to add it, or an extra part to remove it.</p><div class="preview tapper"><canvas id="tapper"></canvas></div><div class="acts"><button class="btn alt" data-act="untap" ${d.steps && d.steps.length ? '' : 'disabled'}>Undo tap</button><button class="btn" data-act="touched">Done</button></div>`); ui.draft = d; drawTapper();
  $('#tapper').onclick = e => { const r = e.target.getBoundingClientRect(), m = Photo.tap(d.source, d.mask, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); d.steps = [...(d.steps || []), d.mask].slice(-20); d.mask = m; drawTapper(); sheet.querySelector('[data-act=untap]').disabled = false; };
}
function drawTapper() {
  const d = ui.draft, c = $('#tapper'), m = d.mask; c.width = m.w; c.height = m.h; const x = c.getContext('2d'); x.drawImage(d.source, 0, 0, m.w, m.h); const im = x.getImageData(0, 0, m.w, m.h), p = im.data;
  for (let i = 0; i < m.on.length; i++) { const q = i % m.w, edge = m.on[i] && ((q && !m.on[i - 1]) || (q < m.w - 1 && !m.on[i + 1]) || (i >= m.w && !m.on[i - m.w]) || (i + m.w < m.on.length && !m.on[i + m.w])); if (edge) { p[i * 4] = 36; p[i * 4 + 1] = 56; p[i * 4 + 2] = 201; } else if (!m.on[i]) for (let k = 0; k < 3; k++) p[i * 4 + k] = p[i * 4 + k] * 0.25 + 185; }
  x.putImageData(im, 0, 0);
}

/* ---------- files ---------- */
let incoming = null;
$('#pickFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { incoming = E.readBackup(await f.text()); } catch (err) { return toast(err.message); }
  if (!incoming.items.length) return toast('That file has no clothes in it.');
  if (!S.items.length) return finishLoad(true);
  if (incoming.patch) {
    const rows = E.applyPatch(S.items, incoming.items); incoming = null; if (!rows.length) return toast('None of those items are in your wardrobe.');
    if (!await save(() => Store.write({ items: rows, events: [], bans: [] }, false))) return;
    S.items = S.items.map(i => rows.find(r => r.id === i.id) || i); retrain(); render(); return toast(`${rows.length} photos updated. Everything else is as you left it.`);
  }
  confirmSheet(`Load ${incoming.items.length} items?`, 'Add them to your wardrobe, or replace everything on this phone with what’s in the file. Items you already have are updated from the file.', [['Add to my wardrobe', 'mergeFile'], ['Replace everything', 'replaceFile', 'red']]);
});
async function finishLoad(replace) {
  const d = incoming; if (!d) return; incoming = null; d.items.forEach(i => { delete i.was; }); if (!replace) d.trips = [...d.trips, ...trips().filter(t => !d.trips.some(x => x.id === t.id))];
  if (!await save(() => Store.write(d, replace))) return;
  if (replace) { Object.assign(S, { items: [], events: [], bans: [], meta: {} }); } if (d.trips.length) S.meta.trips = d.trips;
  for (const n of ['items', 'events', 'bans']) { const m = new Map(S[n].map(r => [r.id, r])); d[n].forEach(r => m.set(r.id, r)); S[n] = [...m.values()]; }
  S.items.sort((a, b) => a.added - b.added); ui.anchor = null; ui.styleSets = {}; ui.swipe = null; retrain(); closeSheet(); ui.tab = 'today'; render(); toast(`${d.items.length} items loaded.`);
}
async function backup() {
  const photos = await Store.photos().catch(() => []);
  const text = JSON.stringify({ app: 'padan', version: 1, saved: new Date().toISOString(), items: S.items, events: S.events, bans: S.bans, trips: trips(), photos }), name = `padan-backup-${today()}.json`;
  const file = new File([text], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
  } catch (e) { if (e.name !== 'AbortError') toast('The backup didn’t work. Please try again.'); return; }
  await setMeta('backup', today()); if (ui.tab === 'wardrobe') render();
}

/* ---------- buttons ---------- */
const flip = (l, v) => l.includes(v) ? l.filter(x => x !== v) : [...l, v];
const act = {
  anyway() { ui.anyway = true; render(); }, load() { $('#pickFile').click(); }, add() { ui.draft = null; addSheet(); }, add2() { keepText(); addSheet(); }, backItem() { itemSheet(); }, photo() { keepText(); $('#pickPhoto').click(); }, async paste() {
    try { for (const c of await navigator.clipboard.read()) { const t = ['image/png', ...c.types].find(k => c.types.includes(k) && k.startsWith('image/')); if (t) return usePhoto(await c.getType(t)); } toast('There’s no picture to paste. Copy one in Photos first.'); }
    catch (e) { toast('Nothing was pasted. Copy the item in Photos, then try again.'); }
  }, backup, close: closeSheet,
  weather() { ui.cityText = ''; weatherSheet(); },
  async findCity() { ui.cityText = $('#city').value.trim(); if (!ui.cityText) return toast('Type a city first.'); try { const f = await Weather.find(ui.cityText); if (sheet.open && $('#city')) weatherSheet(f); } catch (e) { toast('The forecast didn’t answer. Check your internet.'); } },
  async setCity(b) { const c = ui.cities[+b.dataset.n]; await setMeta('place', { name: c.name, lat: c.lat, lon: c.lon }); S.meta.sky = null; closeSheet(); try { await checkSky(true); } catch (e) { toast('Saved. The forecast didn’t answer, so it will try again later.'); } render(); },
  async noWeather() { S.meta.sky = null; S.meta.place = null; S.meta.today = null; closeSheet(); await save(async () => { await Store.del('meta', 'place'); await Store.del('meta', 'sky'); }); render(); },
  seg(b) { ui.seg = b.dataset.v; ui.votes = null; render(); },
  month(b) { const [y, m] = (ui.month || today().slice(0, 7)).split('-').map(Number), d = new Date(y, m - 1 + +b.dataset.v, 1); ui.month = E.dateString(d).slice(0, 7); render(); },
  openDay(b) { daySheet(b.dataset.v); }, selfie(b) { ui.selfieFor = b.dataset.id; $('#pickSelfie').click(); },
  async noSelfie(b) { const e = S.events.find(x => x.id === b.dataset.id); delete e.thumb; await save(() => Store.setPhoto(e, null)); render(); daySheet(e.date); },
  async unwearDay(b) { const e = S.events.find(x => x.id === b.dataset.id); closeSheet(); await dropEvent(e.id); render(); toast('Removed from your diary.', 'Undo', async () => { await addEvent(e); render(); }); },
  voteNow() { voteSheet(currentSet().list.map(e => e.ids)); }, voteStart() { ui.votes = []; render(); }, voteStop() { ui.votes = null; render(); },
  votePick(b) { const ids = b.dataset.ids.split(' '), v = ui.votes, y = scrollY; ui.votes = v.some(x => sameIds(x, ids)) ? v.filter(x => !sameIds(x, ids)) : v.length === 3 ? v : [...v, ids]; if (v.length === 3 && ui.votes === v) toast('Three at most.'); render(); scrollTo(0, y); },
  voteMake() { const v = ui.votes; ui.votes = null; render(); voteSheet(v); },
  async sendVote() { const f = ui.voteFile; try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f] }); closeSheet(); } else { const a = document.createElement('a'); a.href = ui.voteUrl; a.download = f.name; document.body.append(a); a.click(); a.remove(); } } catch (e) { if (e.name !== 'AbortError') toast('It couldn’t be sent. Press and hold the picture to save it instead.'); } },
  newTrip() { ui.tripDraft = { name: '', need: { casual: 3, dinner: 1, formal: 0 }, jacket: true }; tripSheet(); },
  less(b) { ui.tripDraft.name = $('#tripName').value; ui.tripDraft.need[b.dataset.v]--; tripSheet(); }, moreOf(b) { ui.tripDraft.name = $('#tripName').value; ui.tripDraft.need[b.dataset.v]++; tripSheet(); }, tripJacket() { ui.tripDraft.name = $('#tripName').value; ui.tripDraft.jacket = !ui.tripDraft.jacket; tripSheet(); },
  async makeTrip() {
    const d = ui.tripDraft, name = $('#tripName').value.trim() || 'My trip', r = plan(d.need, d.jacket, ++ui.seed); if (!r.outfits.length) return toast(`You can’t make a complete outfit for ${OUTING[r.short[0]].toLowerCase()} yet.`);
    const t = { id: uid(), name, outfits: r.outfits.map(o => ({ outing: o.outing, ids: o.items.map(i => i.id) })), packed: [], t: Date.now(), jacket: d.jacket }; closeSheet(); await saveTrips([t, ...trips()]); ui.trip = t.id; render();
    if (r.short.length) toast(`Nothing complete for ${r.short.map(x => OUTING[x].toLowerCase()).join(' or ')}, so that’s left out.`); else if (r.repeats) toast('You’ll need to repeat an outfit. There aren’t enough different ones.');
  },
  openTrip(b) { ui.trip = b.dataset.id; render(); }, tripsBack() { ui.trip = null; render(); },
  async packed(b) { const t = trips().find(x => x.id === ui.trip), y = scrollY; t.packed = flip(t.packed, b.dataset.id); b.setAttribute('aria-pressed', t.packed.includes(b.dataset.id)); if (pieces(t).every(i => t.packed.includes(i.id))) { hearts(b, 12); toast('All packed. Have a lovely time!'); } await saveTrips(trips()); scrollTo(0, y); },
  async retrip() { const t = trips().find(x => x.id === ui.trip), need = {}; for (const o of t.outfits) need[o.outing] = (need[o.outing] || 0) + 1; const r = plan(need, t.outfits.some(o => o.ids.some(id => (item(id) || {}).type === 'outer')), ++ui.seed * 7); if (!r.outfits.length) return; t.outfits = r.outfits.map(o => ({ outing: o.outing, ids: o.items.map(i => i.id) })); const keep = pieces(t).map(i => i.id); t.packed = t.packed.filter(x => keep.includes(x)); await saveTrips(trips()); render(); },
  async dropTrip() { const all = trips(), t = all.find(x => x.id === ui.trip); ui.trip = null; await saveTrips(all.filter(x => x !== t)); render(); toast('Trip deleted.', 'Undo', async () => { await saveTrips(all); render(); }); },
  buy() { ui.buy = true; ui.found = {}; render(); }, buyBack() { ui.buy = false; render(); },
  async shop(b) { const x = ui.buyList[+b.dataset.n], id = x.item.id, y = scrollY, put = v => { ui.found[id] = v; if (ui.tab === 'wardrobe' && ui.buy) { const at = scrollY; render(); scrollTo(0, at); } }; put('wait'); try { put(await Shops.find(x.item.colors[0])); } catch (e) { put('none'); } },
  dWarm() { keepText(); ui.draft.warm = !E.isWarm(ui.draft); itemSheet(); }, dDry() { keepText(); ui.draft.dry = !E.keepDry(ui.draft); itemSheet(); },
  tab(b) { ui.tab = b.dataset.tab; ui.votes = null; ui.trip = null; ui.buy = false; if (ui.tab === 'outfits') { ui.seg = 'liked'; ui.month = null; } if (b.dataset.tab === 'style') { ui.anchor = null; ui.styleSets = {}; } if (ui.tab === 'today') ui.again = false; lastScreen = ''; render(); },
  outing(b) { ui.outing = b.dataset.v; setMeta('ui', { outing: ui.outing, jacket: ui.jacket }); render(); }, styleOuting(b) { ui.styleOuting = b.dataset.v; render(); },
  jacket() { ui.jacket = !ui.jacket; setMeta('ui', { outing: ui.outing, jacket: ui.jacket }); render(); },
  async heart(b) { const e = currentSet().list[+b.dataset.n]; if (!e) return; const on = !likesOf(e.ids).length; b.setAttribute('aria-pressed', on); if (on) hearts(b, 5); await setLike(e.ids, on); toast(on ? 'Saved to Liked.' : 'Removed from Liked.'); },
  swap(b) { // same clothes, next best tudung
    const n = +b.dataset.n, set = currentSet(), e = set.list[n]; if (!e) return; const anchored = ui.tab === 'style', outing = anchored ? ui.styleOuting : ui.outing;
    const list = E.tudungsFor({ items: S.items, bans: S.bans, model: S.model, ids: e.ids, outing }), old = e.ids.find(id => item(id).type === 'tudung');
    e.tried = [...new Set([...(e.tried || []), old])]; let next = list.find(t => !e.tried.includes(t.id)); if (!next) { e.tried = [old]; next = list.find(t => t.id !== old); }
    if (!next) return toast('No other tudung goes with this one.');
    e.ids = e.ids.map(id => id === old ? next.id : id); e.key = E.lookKey(e.ids.map(item)); e.fresh = false; e.repeat = false; if (!anchored) setMeta('today', S.meta.today);
    const p = $('.pager'), x = p.scrollLeft, y = scrollY; render(); $('.pager').scrollLeft = x; scrollTo(0, y);
  },
  likedFor(b) { ui.likedFor = b.dataset.v; render(); }, openLiked(b) { likedSheet(b.dataset.ids.split(' ')); },
  async wearLiked(b) { const ids = ui.open; hearts(b, 12); closeSheet(); await addEvent({ id: uid(), kind: 'wear', ids, outing: 'any', date: today(), t: Date.now() }); ui.tab = 'today'; ui.again = false; lastScreen = ''; render(); },
  async unlike() { const ids = ui.open; closeSheet(); await setLike(ids, false); render(); toast('Removed from Liked.', 'Undo', async () => { await setLike(ids, true); render(); }); },
  others() { const set = currentSet(); others(set, ui.tab === 'style' ? styleOpts() : todayOpts()); if (ui.tab === 'today') setMeta('today', S.meta.today); render(); const p = $('.pager'); if (p) p.scrollIntoView({ block: 'nearest' }); },
  async wear(b) {
    const e = currentSet().list[+b.dataset.n]; if (!e) return; const id = uid(); hearts(b, 12);
    await addEvent({ id, kind: 'wear', ids: e.ids, outing: ui.tab === 'style' ? ui.styleOuting : ui.outing, date: today(), t: Date.now() });
    ui.tab = 'today'; ui.again = false; lastScreen = ''; render(); toast('Saved. It won’t come up again for two weeks.');
  },
  async unwear(b) { const e = S.events.find(x => x.id === b.dataset.id); if (!e) return; await dropEvent(e.id); render(); toast('Removed.', 'Undo', async () => { await addEvent(e); render(); }); },
  again() { ui.again = true; S.meta.today = null; render(); },
  anchor(b) { ui.anchor = b.dataset.id; ui.styleSets = {}; ui.styleOuting = 'any'; render(); }, unanchor() { ui.anchor = null; render(); },
  pair(b) { const e = currentSet().list[+b.dataset.n]; ui.pair = { ids: e.ids, sel: [] }; pairSheet(); },
  pairPick(b) { const p = ui.pair; p.sel = flip(p.sel, b.dataset.id).slice(-2); pairSheet(); },
  async ban() { const [a, b] = ui.pair.sel, row = { id: E.pairKey(a, b), a, b }; S.bans = [...S.bans.filter(x => x.id !== row.id), row]; closeSheet(); await save(() => Store.put('bans', row)); render(); toast('They won’t be paired again.', 'Undo', () => act.unban({ dataset: { id: row.id } })); },
  async unban(b) { S.bans = S.bans.filter(x => x.id !== b.dataset.id); for (const s of Object.values((S.meta.today || { sets: {} }).sets)) s.short = false; await save(() => Store.del('bans', b.dataset.id)); render(); },
  swipes() { ui.tab = 'swipes'; ui.swipe = null; ui.swipeLog = []; ui.more = swipes() >= GOAL; render(); }, more() { ui.more = true; render(); },
  swipeDone() { ui.tab = 'today'; if (ui.swipeLog.length) S.meta.today = null; render(); }, like() { rate('like'); }, nope() { rate('dislike'); },
  async unswipe() { const id = ui.swipeLog.pop(), e = S.events.find(x => x.id === id); if (!e || busy) return; ui.swipe = e.ids.map(item).filter(Boolean); await dropEvent(id); render(); },
  edit(b) { const i = item(b.dataset.id); ui.draft = { ...i, colors: [...i.colors], goodFor: [...i.goodFor], isCut: i.cut }; itemSheet(); sheet.scrollTop = 0; },
  turn() { keepText(); const d = ui.draft; quarter(d); redoPhoto(d); second(d); itemSheet(); },
  cut() { keepText(); const d = ui.draft; d.cut = !d.cut; redoPhoto(d); itemSheet(); }, lighting() { keepText(); const d = ui.draft; d.light = !d.light; redoPhoto(d); itemSheet(); },
  touch() { keepText(); touchSheet(); }, untap() { const d = ui.draft; d.mask = d.steps.pop(); touchSheet(); }, touched() { const d = ui.draft; if (d.auto && d.steps && d.steps.length) { prefill(d); useKind(d); } redoPhoto(d); itemSheet(); sheet.scrollTop = 0; },
  dType(b) { keepText(); const d = ui.draft; d.type = b.dataset.v; touch(d, 'type'); if (d.auto) { if (!d.touched.has('for')) d.goodFor = usual(d.type); rename(d); } itemSheet(); }, dSleeve(b) { keepText(); ui.draft.sleeve = b.dataset.v; touch(ui.draft, 'sleeve'); itemSheet(); }, dPattern(b) { keepText(); const d = ui.draft; d.patterned = b.dataset.v === '1'; touch(d, 'pattern'); rename(d); if (d.source) redoPhoto(d); itemSheet(); }, dFor(b) { keepText(); touch(ui.draft, 'for'); ui.draft.goodFor = flip(ui.draft.goodFor, b.dataset.v); itemSheet(); },
  dColour(b) { keepText(); const d = ui.draft; if (d.colors.length === 4 && !d.colors.includes(b.dataset.v)) return toast('Four colours at most. Tap one to take it off.'); d.colors = flip(d.colors, b.dataset.v); touch(d, 'colour'); if (d.colors.length) rename(d); itemSheet(); },
  newColour() { keepText(); const d = ui.draft; if (d.colors.length === 4) return toast('Four colours at most. Tap one to take it off first.'); d.mix = { old: null, name: '', hex: '#cccccc', like: 'grey' }; colourSheet(); },
  editColour(b) { keepText(); const o = E.ownColour(b.dataset.v); ui.draft.mix = { old: b.dataset.v, ...o, chose: true }; colourSheet(); },
  async saveColour() {
    const d = ui.draft, m = d.mix, name = $('#mixName').value.replace(/[#~|]/g, '').replace(/\s+/g, ' ').trim(), low = name.toLowerCase(); m.name = name; if (!name) return toast('Give it a name first.');
    if ([...Object.keys(Photo.PALETTE), ...myColours(d)].some(k => k !== m.old && word(k).toLowerCase() === low)) return toast('You already have a colour with that name.');
    const key = `${name}${m.hex.toLowerCase()}~${m.like}`; d.made = [...(d.made || []).filter(k => k !== m.old), key];
    if (m.old) { // the same colour on her other pieces changes too
      const swap = l => l.map(k => k === m.old ? key : k), rows = S.items.filter(i => i.colors.includes(m.old)).map(i => ({ ...i, colors: swap(i.colors) }));
      if (rows.length) { if (!await save(() => Store.write({ items: rows }, false))) return; S.items = S.items.map(i => rows.find(r => r.id === i.id) || i); retrain(); } d.colors = swap(d.colors);
    } else { const at = d.colors.indexOf(m.like); if (at >= 0) d.colors = d.colors.map((k, i) => i === at ? key : k); else if (d.auto && !d.touched.has('colour') && !d.patterned) d.colors = [key]; else d.colors = [...d.colors, key]; }
    touch(d, 'colour'); if (d.auto) rename(d); itemSheet(); toast(m.old ? 'Colour changed.' : `${name} added.`);
  },
  async saveItem() {
    keepText(); const d = ui.draft; if (!d.colors.length) return toast('Pick at least one colour.'); if (!d.goodFor.length) return toast('Pick at least one kind of outing.');
    const row = { id: d.id, name: d.name.trim() || `${word(d.colors[0])} ${TYPE_ONE[d.type].toLowerCase()}`.replace(/^./, c => c.toUpperCase()), type: d.type, colors: d.colors, patterned: d.patterned, goodFor: E.OUTINGS.filter(o => d.goodFor.includes(o)), hidden: !!d.hidden, note: d.note.trim(), cut: !!d.isCut, img: d.img, warm: d.warm, dry: d.dry, sleeve: d.type === 'top' || d.type === 'dress' ? E.sleeveOf(d) : undefined, added: d.added || Date.now() };
    if (!await save(() => Store.put('items', row))) return;
    S.items = d.isNew ? [...S.items, row] : S.items.map(i => i.id === row.id ? row : i); S.meta.today = null; ui.swipe = null; retrain(); closeSheet(); if (ui.tab === 'today') ui.tab = 'wardrobe'; render(); toast(d.isNew ? 'Added.' : 'Saved.');
  },
  hide() { ui.draft.hidden = !ui.draft.hidden; act.saveItem(); },
  askDelete() { const d = ui.draft; ui.del = d.id; confirmSheet(`Delete ${d.name}?`, 'This can’t be undone. Hide it instead if she might wear it again.'.replace('she', 'you'), [['Delete', 'doDelete', 'red']]); },
  async doDelete() {
    const id = ui.del, bans = S.bans.filter(b => b.a === id || b.b === id).map(b => b.id); if (!await save(() => Store.removeItem(id, bans))) return;
    S.items = S.items.filter(i => i.id !== id); S.bans = S.bans.filter(b => !bans.includes(b.id)); const u = urls.get(id); if (u) { URL.revokeObjectURL(u.url); urls.delete(id); } ui.swipe = null; retrain(); closeSheet(); render(); toast('Deleted.');
  },
  mergeFile() { finishLoad(false); }, replaceFile() { finishLoad(true); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) { e.preventDefault(); act[b.dataset.act](b); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'city') { e.preventDefault(); return act.findCity(); } if (ui.tab !== 'swipes' || sheet.open) return; if (e.key === 'ArrowRight') rate('like'); if (e.key === 'ArrowLeft') rate('dislike'); });

/* ---------- start ---------- */
let openedOn = today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && openedOn !== today()) { openedOn = today(); ui.again = false; if (S.model) checkSky().catch(() => {}).then(() => { if (!sheet.open) render(); }); } });
(async () => {
  const d = await Store.load(!!window.PADAN_SEED);
  S.items = d.items.sort((a, b) => a.added - b.added); S.events = d.events; S.bans = d.bans; d.meta.forEach(m => { S.meta[m.id] = m.value; });
  if (window.PADAN_SEED) Object.assign(S, E.readBackup(JSON.stringify(window.PADAN_SEED)));
  if (S.meta.ui) { ui.outing = E.OUTINGS.includes(S.meta.ui.outing) ? S.meta.ui.outing : 'casual'; ui.jacket = S.meta.ui.jacket !== false; }
  retrain();
  // Wait a moment for the day's first forecast, but never hold her up.
  if (S.meta.place && !sky()) await Promise.race([checkSky().catch(() => {}), new Promise(r => setTimeout(r, 1800))]);
  render(); Store.prune(new Set(S.events.map(e => e.id))).catch(() => {});
  if ('serviceWorker' in navigator && !window.PADAN_SEED && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
