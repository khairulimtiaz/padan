(() => {
'use strict';
const E = Engine, $ = s => document.querySelector(s), view = $('#view'), sheet = $('#sheet'), toastBox = $('#toast');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const TYPE_ONE = { tudung: 'Tudung', top: 'Top', bottom: 'Bottom', dress: 'Dress or set', outer: 'Jacket', shoes: 'Shoes' };
const TYPE_MANY = { tudung: 'Tudung', top: 'Tops', bottom: 'Bottoms', dress: 'Dresses and sets', outer: 'Jackets', shoes: 'Shoes' };
const OUTING = { casual: 'Casual', dinner: 'Dinner or date', formal: 'Formal' };
const COLOUR = { lightblue: 'light blue' };
const GOAL = 30;

const S = { items: [], events: [], bans: [], meta: {}, model: null };
const ui = { tab: 'today', outing: 'casual', jacket: true, again: false, anchor: null, styleOuting: 'any', styleSets: {}, swipe: null, swipeLog: [], draft: null, pair: null, seed: Date.now() % 1e9 };
const urls = new Map();

/* ---------- data ---------- */
const item = id => S.items.find(i => i.id === id);
function picture(i) {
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
  set.short = set.list.length < 3; set.missing = r.missing; set.noShoes = r.noShoes; set.noJacket = r.noJacket; return true;
}
function others(set, opts) {
  set.shown = [...new Set([...set.shown, ...set.list.map(e => e.key)])];
  const r = ask(set, opts);
  if (r.looped) { set.shown = set.list.map(e => e.key); toast('That’s every outfit, so we’re starting again.'); }
  set.list = r.outfits.map(o => ({ ids: o.items.map(i => i.id), key: o.key, fresh: o.fresh, repeat: o.repeat })); set.short = set.list.length < 3;
}
const blank = () => ({ list: [], shown: [], missing: [] });
function todaySet() {
  if (!S.meta.today || S.meta.today.date !== today()) S.meta.today = { date: today(), sets: {} };
  const k = ui.outing + (ui.jacket ? '+j' : ''), sets = S.meta.today.sets; sets[k] = sets[k] || blank();
  if (fill(sets[k], todayOpts())) setMeta('today', S.meta.today); return sets[k];
}
const todayOpts = () => ({ outing: ui.outing, jacket: ui.jacket });
const styleOpts = () => ({ outing: ui.styleOuting, jacket: ui.jacket, anchorId: ui.anchor });
function styleSet() { const k = ui.styleOuting + (ui.jacket ? '+j' : ''); const set = ui.styleSets[k] = ui.styleSets[k] || blank(); fill(set, styleOpts()); return set; }
const currentSet = () => ui.tab === 'style' ? styleSet() : todaySet();

/* ---------- pieces of screen ---------- */
const img = (i, cls = '') => `<img class="${cls}${i.cut ? '' : ' raw'}" src="${picture(i)}" alt="${esc(i.name)}" draggable="false">`;
function board(its, tag = '') {
  const has = t => its.some(i => i.type === t);
  return `<div class="board ${has('outer') ? '' : 'noouter'} ${has('shoes') ? '' : 'noshoes'}">${its.map(i => img(i, 's-' + i.type)).join('')}${tag}</div>`;
}
const names = its => esc(its.map(i => i.name).join(', '));
const notes = its => its.filter(i => i.note).map(i => `<p class="note">${esc(i.note)}</p>`).join('');
function pager(set) {
  return `<div class="pager ${set.list.length > 1 ? 'many' : ''}" tabindex="0" aria-label="Outfits, swipe sideways">${set.list.map((e, n) => {
    const its = e.ids.map(item), tag = e.fresh ? '<span class="tag new">Something new</span>' : e.repeat ? '<span class="tag">Worn recently</span>' : '';
    return `<article class="card" aria-label="Outfit ${n + 1} of ${set.list.length}">${board(its, tag)}<div class="info"><div class="stack" style="gap:8px"><p class="names">${names(its)}</p>${notes(its)}</div><div class="acts"><button class="btn" data-act="wear" data-n="${n}">Wear this</button><button class="btn alt" data-act="pair" data-n="${n}" style="background:#f3ecd2;flex:0 0 auto;padding:0 14px">Never pair…</button></div></div></article>`;
  }).join('')}</div>`;
}
const chips = (all, on, act) => `<div class="chips">${all.map(([k, l]) => `<button class="chip" data-act="${act}" data-v="${k}" aria-pressed="${on === k}">${l}</button>`).join('')}</div>`;
const jacketChip = () => S.items.some(i => i.type === 'outer' && !i.hidden) ? `<button class="chip" data-act="jacket" aria-pressed="${ui.jacket}" aria-label="With a jacket">Jacket</button>` : '';
function results(set, opts) {
  if (set.missing.length || !set.list.length) {
    const where = opts.outing === 'any' ? '' : ` marked for ${OUTING[opts.outing].toLowerCase()}`;
    const why = set.missing.length ? `You still need ${set.missing.join(' and ')}${where}.` : 'Every possible outfit here is ruled out by your “never pair” choices.';
    return `<div class="in"><div class="panel"><h2>No complete outfit yet</h2><p>${esc(why)}</p><button class="btn" data-act="tab" data-tab="wardrobe">Open wardrobe</button></div></div>`;
  }
  const anyShoes = S.items.some(i => i.type === 'shoes' && !i.hidden);
  return pager(set) + `<div class="in stack"><button class="btn alt wide" data-act="others">Show me others</button>${set.noShoes ? `<p class="small soft">${anyShoes ? 'None of your shoes are marked for this kind of outing.' : 'Add your shoes in Wardrobe and outfits will include them.'}</p>` : ''}${set.noJacket ? '<p class="small soft">None of your jackets are marked for this kind of outing.</p>' : ''}</div>`;
}

/* ---------- screens ---------- */
function welcome() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (ios && !installed && !ui.anyway) return `<div class="in stack" style="gap:20px;padding-top:8vh"><h1>Put Padan on your home screen first</h1><p>Your wardrobe is saved inside the app, so set it up in the place you’ll open it from.</p><ol class="stack" style="gap:8px"><li>Tap the Share button in Safari.</li><li>Choose “Add to Home Screen”.</li><li>Open Padan from its new icon.</li></ol><button class="link" data-act="anyway">Carry on in the browser instead</button></div>`;
  return `<div class="in stack" style="gap:20px;padding-top:8vh"><h1>Your clothes, already matched</h1><p>Padan picks complete outfits from what you own and learns from what you choose. Your photos stay on this phone.</p><button class="btn wide" data-act="load">Load my wardrobe file</button><button class="btn alt wide" data-act="add">Add clothes one by one</button></div>`;
}
function todayScreen() {
  const head = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const worn = S.events.filter(e => e.kind === 'wear' && e.date === today()).sort((a, b) => a.t - b.t).pop();
  const its = worn && worn.ids.map(item);
  if (worn && its.every(Boolean) && !ui.again) return `<div class="stack"><div class="in"><p class="soft">${head}</p><h1>You’re wearing this</h1></div><div class="in"><article class="card">${board(its)}<div class="info"><p class="names">${names(its)}</p>${notes(its)}<div class="acts"><button class="btn alt" style="background:#f3ecd2" data-act="unwear" data-id="${esc(worn.id)}">Undo</button><button class="btn" data-act="again">Pick another</button></div></div></article></div></div>`;
  const set = todaySet(), n = swipes();
  return `<div class="stack"><div class="in"><p class="soft">${head}</p><h1>Where are you off to?</h1></div><div class="in">${chips(Object.entries(OUTING), ui.outing, 'outing').replace('</div>', jacketChip() + '</div>')}</div>${results(set, todayOpts())}${n < GOAL && !set.missing.length ? `<div class="in"><button class="banner" data-act="swipes"><span><b>Teach it your taste</b><br><span class="small">${n ? `${n} of ${GOAL} outfits rated` : `Rate ${GOAL} outfits, about 3 minutes`}</span></span><b>Start</b></button></div>` : ''}</div>`;
}
const thumb = (i, act, pressed) => `<button class="thumb ${i.hidden ? 'off' : ''}" data-act="${act}" data-id="${esc(i.id)}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}><span class="pic">${img(i)}</span><span>${esc(i.name)}${i.hidden ? ' (hidden)' : ''}</span></button>`;
const byType = (act, list) => ['tudung', 'top', 'dress', 'bottom', 'outer', 'shoes'].map(t => { const l = list.filter(i => i.type === t); return l.length ? `<section class="stack" style="gap:8px"><h2>${TYPE_MANY[t]}</h2><div class="grid">${l.map(i => thumb(i, act)).join('')}</div></section>` : ''; }).join('');
function styleScreen() {
  const a = ui.anchor && item(ui.anchor);
  if (!a) { ui.anchor = null; return `<div class="in stack" style="gap:20px"><div><h1>Style an item</h1><p class="soft">Pick a piece and see outfits built around it.</p></div>${byType('anchor', S.items.filter(i => !i.hidden))}</div>`; }
  const set = styleSet(), options = [['any', 'Anywhere'], ...E.OUTINGS.filter(o => a.goodFor.includes(o)).map(o => [o, OUTING[o]])];
  return `<div class="stack"><div class="in"><button class="link" style="margin-left:-6px" data-act="unanchor">All items</button><h1>${esc(a.name)}</h1></div><div class="in">${chips(options, ui.styleOuting, 'styleOuting').replace('</div>', (a.type === 'outer' ? '' : jacketChip()) + '</div>')}</div>${results(set, styleOpts())}</div>`;
}
function wardrobeScreen() {
  const recent = S.events.filter(e => e.kind === 'wear').sort((a, b) => b.t - a.t).slice(0, 10), last = S.meta.backup;
  const day = d => { const n = E.daysBetween(d, today()); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  return `<div class="in stack" style="gap:22px"><div class="row between"><h1>Wardrobe</h1><button class="btn" data-act="add">Add item</button></div>${byType('edit', S.items)}
  <section class="panel"><h2>Backup</h2><p>${last ? `Last backed up: ${day(last).toLowerCase()}.` : 'Not backed up yet.'} Everything is saved only on this phone, so keep a copy in Files or send it to someone you trust.</p><button class="btn" data-act="backup">Back up now</button><button class="btn alt" style="background:#f3ecd2" data-act="load">Load a file</button></section>
  <section class="panel"><h2>Your taste</h2><p>${swipes()} outfits rated. ${swipes() < GOAL ? `Around ${GOAL} gives it a good start.` : 'Rate more whenever its picks feel off.'}</p><button class="btn alt" style="background:#f3ecd2" data-act="swipes">Rate outfits</button></section>
  ${recent.length ? `<section class="panel"><h2>Worn recently</h2><div class="list">${recent.map(e => `<div><span class="small"><b>${day(e.date)}</b><br>${esc(e.ids.map(id => (item(id) || { name: 'Deleted item' }).name).join(', '))}</span><button class="link" data-act="unwear" data-id="${esc(e.id)}">Remove</button></div>`).join('')}</div></section>` : ''}
  ${S.bans.length ? `<section class="panel"><h2>Never paired</h2><div class="list">${S.bans.map(b => `<div><span class="small">${esc((item(b.a) || {}).name)} and ${esc((item(b.b) || {}).name)}</span><button class="link" data-act="unban" data-id="${esc(b.id)}">Allow</button></div>`).join('')}</div></section>` : ''}</div>`;
}
function swipeScreen() {
  const n = swipes();
  if (!ui.swipe) ui.swipe = E.nextSwipe({ items: S.items, events: S.events, bans: S.bans, model: S.model, seed: ++ui.seed });
  const done = n >= GOAL && !ui.more;
  const top = `<div class="in stack" style="gap:10px"><div class="row between"><h1>${done ? 'That’s a good start' : 'Would you wear it?'}</h1><button class="chip" data-act="swipeDone">Done</button></div>${done ? '' : `<div class="meter" role="progressbar" aria-valuenow="${Math.min(n, GOAL)}" aria-valuemax="${GOAL}" aria-label="Outfits rated"><i style="width:${Math.min(100, n / GOAL * 100)}%"></i></div>`}</div>`;
  if (done) return `<div class="stack">${top}<div class="in stack"><p>It will keep learning from what you choose to wear.</p><button class="btn wide" data-act="swipeDone">See today’s outfits</button><button class="btn alt wide" data-act="more">Rate some more</button></div></div>`;
  if (!ui.swipe) return `<div class="stack">${top}<div class="in"><div class="panel"><p>${E.missing(S.items, 'any').length ? 'Add a few more clothes first.' : 'You’ve rated every outfit you can make.'}</p></div></div></div>`;
  return `<div class="stack swipe">${top}<div class="in"><article class="card" id="swipeCard">${board(ui.swipe)}<div class="info"><p class="names">${names(ui.swipe)}</p></div></article></div><div class="in stack" style="gap:6px"><div class="acts"><button class="btn alt" data-act="nope">Not for me</button><button class="btn" data-act="like">I’d wear it</button></div>${ui.swipeLog.length ? '<button class="link" data-act="unswipe">Undo last</button>' : ''}</div></div>`;
}
let lastScreen = '';
function render() {
  const where = !S.items.length ? 'welcome' : ui.tab + (ui.tab === 'style' && ui.anchor ? ':' + ui.anchor : '');
  view.innerHTML = (Store.temporary && !window.PADAN_SEED ? '<div class="in" style="padding-bottom:12px"><p class="note">This browser isn’t letting Padan save, so anything you add will be lost when you close it. Turn off private browsing, or open it from your home screen.</p></div>' : '') +
    (where === 'welcome' ? welcome() : ui.tab === 'today' ? todayScreen() : ui.tab === 'style' ? styleScreen() : ui.tab === 'swipes' ? swipeScreen() : wardrobeScreen());
  $('#tabs').hidden = where === 'welcome' || ui.tab === 'swipes';
  document.querySelectorAll('#tabs button').forEach(b => b.dataset.tab === ui.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (where !== lastScreen) { scrollTo(0, 0); lastScreen = where; }
  if (ui.tab === 'swipes') bindSwipe();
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
  c.onpointermove = e => { if (x0 === null) return; dx = e.clientX - x0; c.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`; };
  const back = () => { x0 = null; c.style.transition = 'transform .15s'; c.style.transform = ''; };
  c.onpointerup = () => { if (x0 === null) return; x0 = null; Math.abs(dx) > 80 ? rate(dx > 0 ? 'like' : 'dislike') : back(); };
  c.onpointercancel = back;
}

/* ---------- sheets ---------- */
function openSheet(html) { sheet.innerHTML = `<div class="sheet">${html}</div>`; if (!sheet.open) sheet.showModal(); }
function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener('close', () => { sheet.innerHTML = ''; ui.draft = null; ui.pair = null; });
sheet.addEventListener('click', e => { if (e.target === sheet && !ui.draft) closeSheet(); });
function pairSheet() {
  const p = ui.pair, two = p.sel.length === 2;
  openSheet(`<h2>Which two should never go together?</h2><div class="grid">${p.ids.map(id => thumb(item(id), 'pairPick', p.sel.includes(id))).join('')}</div><button class="btn wide" data-act="ban" ${two ? '' : 'disabled'}>${two ? 'Never pair these two' : 'Tap two pieces'}</button><button class="btn alt wide" data-act="close">Cancel</button>`);
}
function confirmSheet(title, text, buttons) { openSheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p>${buttons.map(([l, a, c]) => `<button class="btn wide ${c || ''}" data-act="${a}">${esc(l)}</button>`).join('')}<button class="btn alt wide" data-act="close">Cancel</button>`); }

const toggles = (all, on, act) => `<div class="chips">${all.map(([k, l]) => `<button class="chip" data-act="${act}" data-v="${k}" aria-pressed="${on(k)}">${l}</button>`).join('')}</div>`;
function itemSheet() {
  const d = ui.draft, y = sheet.scrollTop;
  openSheet(`<h2>${d.isNew ? 'New item' : 'Edit item'}</h2><div class="preview"><img src="${d.img}" alt="Preview"></div>
  ${d.source ? `<div class="chips"><button class="chip" data-act="turn">Turn</button><button class="chip" data-act="cut" aria-pressed="${d.cut}"${d.already ? ' disabled' : ''}>Remove background</button></div>${d.cut && !d.already ? `<label class="field"><span>How much to remove</span><input type="range" id="strength" min="8" max="60" value="${d.strength}"></label>` : ''}<p class="small soft">If the background won’t come off cleanly, press and hold the item in your Photos app, save the cut-out, and pick that picture instead.</p>` : ''}
  <button class="btn alt" data-act="photo">${d.isNew ? 'Choose a different photo' : 'Change photo'}</button>
  <label class="field"><span>Name</span><input type="text" id="dName" maxlength="60" value="${esc(d.name)}" placeholder="Like “Black pleated skirt”" autocomplete="off"></label>
  <fieldset><legend>Type</legend>${toggles(Object.entries(TYPE_ONE), k => d.type === k, 'dType')}</fieldset>
  <fieldset><legend>Colours, main one first (up to 3)</legend><div class="sw">${Object.entries(Photo.PALETTE).map(([k, c]) => { const n = d.colors.indexOf(k); return `<button data-act="dColour" data-v="${k}" aria-pressed="${n >= 0}"><i style="background:${c}">${n >= 0 ? n + 1 : ''}</i>${COLOUR[k] || k}</button>`; }).join('')}</div></fieldset>
  <fieldset><legend>Pattern</legend>${toggles([['0', 'Plain'], ['1', 'Patterned']], k => d.patterned === (k === '1'), 'dPattern')}</fieldset>
  <fieldset><legend>Good for</legend>${toggles(Object.entries(OUTING), k => d.goodFor.includes(k), 'dFor')}</fieldset>
  <label class="field"><span>Reminder (optional)</span><input type="text" id="dNote" maxlength="80" value="${esc(d.note)}" placeholder="Like “Needs an inner”" autocomplete="off"></label>
  <button class="btn wide" data-act="saveItem">Save</button><button class="btn alt wide" data-act="close">Cancel</button>
  ${d.isNew ? '' : `<div class="row between"><button class="link" data-act="hide">${d.hidden ? 'Use it again' : 'Hide from outfits'}</button><button class="link" style="color:var(--red)" data-act="askDelete">Delete</button></div>`}`);
  sheet.scrollTop = y;
}
function keepText() { if (ui.draft && $('#dName')) { ui.draft.name = $('#dName').value; ui.draft.note = $('#dNote').value; } }
function redoPhoto(d) {
  let c = d.source, cut = d.already;
  if (d.cut && !d.already) { const r = Photo.cutOut(d.source, d.strength); d.kept = r.kept; if (r.kept > 0.02) { c = r.canvas; cut = true; } }
  d.img = Photo.toData(c, cut); d.isCut = cut; return c;
}
$('#pickPhoto').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const src = await Photo.read(f), d = ui.draft || { isNew: true, id: uid(), name: '', type: 'top', colors: [], patterned: false, goodFor: ['casual'], note: '', hidden: false };
    keepText(); ui.draft = d; d.source = src; d.already = Photo.hasHoles(src); d.cut = true; d.strength = 26;
    let c = redoPhoto(d); if (!d.already && (d.kept < 0.06 || d.kept > 0.92)) { d.cut = false; c = redoPhoto(d); }
    if (!d.colors.length) d.colors = [Photo.mainColour(c)]; itemSheet();
  } catch (err) { console.error(err); toast(err.message || 'That picture could not be opened.'); }
});
let strengthTimer;
sheet.addEventListener('input', e => { if (e.target.id !== 'strength') return; const d = ui.draft; d.strength = +e.target.value; clearTimeout(strengthTimer); strengthTimer = setTimeout(() => { if (ui.draft !== d) return; redoPhoto(d); const p = sheet.querySelector('.preview img'); if (p) p.src = d.img; }, 120); });

/* ---------- files ---------- */
let incoming = null;
$('#pickFile').addEventListener('change', async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { incoming = E.readBackup(await f.text()); } catch (err) { return toast(err.message); }
  if (!incoming.items.length) return toast('That file has no clothes in it.');
  if (!S.items.length) return finishLoad(true);
  confirmSheet(`Load ${incoming.items.length} items?`, 'Add them to your wardrobe, or replace everything on this phone with what’s in the file. Items you already have are updated from the file.', [['Add to my wardrobe', 'mergeFile'], ['Replace everything', 'replaceFile', 'red']]);
});
async function finishLoad(replace) {
  const d = incoming; if (!d) return; incoming = null;
  if (!await save(() => Store.write(d, replace))) return;
  if (replace) { Object.assign(S, { items: [], events: [], bans: [], meta: {} }); }
  for (const n of ['items', 'events', 'bans']) { const m = new Map(S[n].map(r => [r.id, r])); d[n].forEach(r => m.set(r.id, r)); S[n] = [...m.values()]; }
  S.items.sort((a, b) => a.added - b.added); ui.anchor = null; ui.styleSets = {}; ui.swipe = null; retrain(); closeSheet(); ui.tab = 'today'; render(); toast(`${d.items.length} items loaded.`);
}
async function backup() {
  const text = JSON.stringify({ app: 'padan', version: 1, saved: new Date().toISOString(), items: S.items, events: S.events, bans: S.bans }), name = `padan-backup-${today()}.json`;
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
  anyway() { ui.anyway = true; render(); }, load() { $('#pickFile').click(); }, add() { ui.draft = null; $('#pickPhoto').click(); }, photo() { keepText(); $('#pickPhoto').click(); }, backup, close: closeSheet,
  tab(b) { ui.tab = b.dataset.tab; if (b.dataset.tab === 'style') { ui.anchor = null; ui.styleSets = {}; } if (ui.tab === 'today') ui.again = false; lastScreen = ''; render(); },
  outing(b) { ui.outing = b.dataset.v; setMeta('ui', { outing: ui.outing, jacket: ui.jacket }); render(); }, styleOuting(b) { ui.styleOuting = b.dataset.v; render(); },
  jacket() { ui.jacket = !ui.jacket; setMeta('ui', { outing: ui.outing, jacket: ui.jacket }); render(); },
  others() { const set = currentSet(); others(set, ui.tab === 'style' ? styleOpts() : todayOpts()); if (ui.tab === 'today') setMeta('today', S.meta.today); render(); const p = $('.pager'); if (p) p.scrollIntoView({ block: 'nearest' }); },
  async wear(b) {
    const e = currentSet().list[+b.dataset.n]; if (!e) return; const id = uid();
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
  turn() { keepText(); const d = ui.draft; d.source = Photo.rotate(d.source); redoPhoto(d); itemSheet(); }, cut() { keepText(); const d = ui.draft; d.cut = !d.cut; redoPhoto(d); itemSheet(); },
  dType(b) { keepText(); ui.draft.type = b.dataset.v; itemSheet(); }, dPattern(b) { keepText(); ui.draft.patterned = b.dataset.v === '1'; itemSheet(); }, dFor(b) { keepText(); ui.draft.goodFor = flip(ui.draft.goodFor, b.dataset.v); itemSheet(); },
  dColour(b) { keepText(); const d = ui.draft; if (d.colors.length === 3 && !d.colors.includes(b.dataset.v)) return toast('Three colours at most. Tap one to take it off.'); d.colors = flip(d.colors, b.dataset.v); itemSheet(); },
  async saveItem() {
    keepText(); const d = ui.draft; if (!d.colors.length) return toast('Pick at least one colour.'); if (!d.goodFor.length) return toast('Pick at least one kind of outing.');
    const row = { id: d.id, name: d.name.trim() || `${COLOUR[d.colors[0]] || d.colors[0]} ${TYPE_ONE[d.type].toLowerCase()}`.replace(/^./, c => c.toUpperCase()), type: d.type, colors: d.colors, patterned: d.patterned, goodFor: E.OUTINGS.filter(o => d.goodFor.includes(o)), hidden: !!d.hidden, note: d.note.trim(), cut: !!d.isCut, img: d.img, added: d.added || Date.now() };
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
document.addEventListener('keydown', e => { if (ui.tab !== 'swipes' || sheet.open) return; if (e.key === 'ArrowRight') rate('like'); if (e.key === 'ArrowLeft') rate('dislike'); });

/* ---------- start ---------- */
let openedOn = today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && openedOn !== today()) { openedOn = today(); ui.again = false; if (!sheet.open && S.model) render(); } });
(async () => {
  const d = await Store.load(!!window.PADAN_SEED);
  S.items = d.items.sort((a, b) => a.added - b.added); S.events = d.events; S.bans = d.bans; d.meta.forEach(m => { S.meta[m.id] = m.value; });
  if (window.PADAN_SEED) Object.assign(S, E.readBackup(JSON.stringify(window.PADAN_SEED)));
  if (S.meta.ui) { ui.outing = E.OUTINGS.includes(S.meta.ui.outing) ? S.meta.ui.outing : 'casual'; ui.jacket = S.meta.ui.jacket !== false; }
  retrain(); render();
  if ('serviceWorker' in navigator && !window.PADAN_SEED && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
})();
