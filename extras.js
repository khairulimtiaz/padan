/* Things that look outside the phone, or draw pictures to send. Nothing here sends her wardrobe or photos anywhere. */
const Weather = (() => {
  'use strict';
  const words = c => c === 0 ? 'clear' : c <= 3 ? 'cloudy' : c <= 48 ? 'foggy' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : c >= 95 ? 'storms' : 'rain';
  async function ask(url) { const c = new AbortController(), t = setTimeout(() => c.abort(), 6000); try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); } }
  const find = async name => ((await ask('https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&name=' + encodeURIComponent(name))).results || []).map(p => ({ name: p.name, area: [p.admin1, p.country].filter(Boolean).join(', '), lat: +p.latitude.toFixed(2), lon: +p.longitude.toFixed(2) }));
  // The rest of today, up to 10pm: how it feels on average, and whether it will be wet.
  function read(h, hour) {
    const from = Math.min(hour, 20), pick = a => a.slice(from, 23).filter(v => v !== null && v !== undefined), feel = pick(h.apparent_temperature), wet = pick(h.precipitation_probability), codes = pick(h.weather_code);
    if (!feel.length) throw new Error('no forecast');
    const mean = feel.reduce((a, b) => a + b, 0) / feel.length, bad = codes.filter(c => c > 48), rain = Math.max(0, ...wet) >= 50 && (bad.length > 0 || Math.max(0, ...wet) >= 70);
    return { feel: Math.round(mean), rain, word: rain ? words(bad.length ? Math.max(...bad) : 61) : words(Math.min(48, codes.slice().sort((a, b) => a - b)[codes.length >> 1] || 0)), cold: mean <= 12, jacket: mean <= 17 ? true : mean >= 23 ? false : null };
  }
  const today = async p => read((await ask(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&hourly=apparent_temperature,precipitation_probability,weather_code&forecast_days=1&timezone=auto`)).hourly, new Date().getHours());
  return { find, today, read };
})();

const Shops = (() => {
  'use strict';
  const NAMES = { 'www.aabcollection.com': 'Aab', 'www.podur.co.uk': 'Podur', 'amsons.co.uk': 'Amsons', 'www.hautehijab.com': 'Haute Hijab', 'www.nobodyschild.com': 'Nobody’s Child', 'www.albaray.co.uk': 'Albaray', 'lucyandyak.com': 'Lucy & Yak' };
  const WHERE = { tudung: ['www.aabcollection.com', 'www.podur.co.uk', 'amsons.co.uk', 'www.hautehijab.com'], top: ['www.nobodyschild.com', 'lucyandyak.com', 'www.albaray.co.uk', 'www.aabcollection.com'], bottom: ['www.nobodyschild.com', 'www.albaray.co.uk', 'lucyandyak.com'], dress: ['www.aabcollection.com', 'www.nobodyschild.com', 'www.albaray.co.uk'], shoes: ['www.nobodyschild.com'] };
  const ASK = { tudung: c => [`${c} hijab`, `${c} chiffon hijab`], top: c => [`${c} long sleeve top`, `${c} blouse`], bottom: c => [`${c} wide leg trousers`, `${c} maxi skirt`], dress: c => [`${c} maxi dress`], shoes: () => ['ballet flats', 'loafers'] };
  const SHADE = { cream: 'cream|ivory|ecru|vanilla|pearl|off.?white', beige: 'beige|sand|stone|camel|oat|taupe|mushroom|almond|nude|tan', navy: 'navy|midnight', black: 'black|ebony', white: 'white', grey: 'gr[ea]y|charcoal|graphite|slate', pink: 'pink|blush|rose|mauve', brown: 'brown|chocolate|chestnut|mocha|coffee', maroon: 'maroon|burgundy|wine|plum|port', lightblue: '(light|sky|baby|pale|powder|ice) ?blue', butter: 'butter|lemon|yellow' };
  const NO = /\b(mini|shorts?|crop(ped)?|sleeveless|cami|camisole|vest|halter|strap(py|less)?|backless|girls?|kids?|bab(y|ies)|sheer|mesh|lace|scoop|shoulder|check(ed)?|floral|flower|print(ed)?|stripe[ds]?|spots?|polka|gingham|houndstooth|animal|leopard|embroider(ed|y)|embellished|beaded|gift|cap|bonnet|undercap|pack|set|lounge|bandana|pinafore|slip|bodysuit|corset|bralette|pinstripe|plaid|tartan|men'?s|mens|magnets?|pins?|abaya)\b/i;
  const NEED = { tudung: /hijab|shawl|scarf/i, top: /long.?sleeve|jumper|shirt|blouse|roll.?neck|funnel|cardigan|polo|knit|top/i, bottom: /trouser|skirt|jean|culotte/i, dress: /maxi|long.?sleeve|abaya|midi/i, shoes: /flat|loafer|trainer|boot|shoe|ballet/i };
  const Q = 'query($q:String!)@inContext(country:GB){search(first:16,query:$q,types:PRODUCT,unavailableProducts:HIDE){nodes{...on Product{title onlineStoreUrl featuredImage{url(transform:{maxWidth:400})} priceRange{minVariantPrice{amount currencyCode}}}}}}';
  const word = c => c === 'lightblue' ? 'light blue' : c === 'butter' ? 'yellow' : c;
  function tidy(nodes, type, colour) {
    const shade = colour && new RegExp('\\b(' + SHADE[colour] + ')', 'i');
    return nodes.filter(p => p && p.title && p.onlineStoreUrl && /^https:\/\//.test(p.onlineStoreUrl) && p.featuredImage && /^https:\/\/cdn\.shopify\.com\//.test(p.featuredImage.url) && NEED[type].test(p.title) && !NO.test(p.title.replace(/baby blue/i, 'light blue')) && (!shade || shade.test(p.title)));
  }
  async function find(type, colour) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
    const per = await Promise.all(WHERE[type].map(async host => {
      try {
        const got = await Promise.all(ASK[type](word(colour || '')).map(q => fetch(`https://${host}/api/2026-07/graphql.json`, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: Q, variables: { q } }), signal: c.signal }).then(r => r.json()).then(j => (j.data && j.data.search && j.data.search.nodes) || [])));
        const seen = new Set(); return tidy(got.flat(), type, colour).filter(p => { const k = p.title.toLowerCase().replace(/\W/g, ''); return !seen.has(k) && seen.add(k); }).slice(0, 4).map(p => ({ title: p.title, url: p.onlineStoreUrl, img: p.featuredImage.url, shop: NAMES[host], price: new Intl.NumberFormat('en-GB', { style: 'currency', currency: p.priceRange.minVariantPrice.currencyCode }).format(p.priceRange.minVariantPrice.amount) }));
      } catch (e) { return null; }
    })); clearTimeout(t);
    if (per.every(x => x === null)) throw new Error('offline');
    const out = []; for (let i = 0; i < 4; i++) for (const l of per) if (l && l[i]) out.push(l[i]); return out.slice(0, 8);
  }
  const more = (type, colour) => 'https://www.google.co.uk/search?tbm=shop&q=' + encodeURIComponent(`plain ${colour ? word(colour) : ''} ${{ tudung: 'chiffon hijab shawl', top: 'long sleeve top women', bottom: 'wide leg trousers women', dress: 'long sleeve maxi dress', shoes: 'flat shoes women' }[type]}`.replace(/\s+/g, ' '));
  return { find, more, tidy };
})();

/* Simple shapes for pieces she does not own yet. */
const shape = (type, colour) => {
  const P = { tudung: 'M28 14c20-6 46-5 66 1 4 30 3 66-2 92-18 6-42 6-62 0-5-28-6-62-2-93zM40 14c-3 30-3 62 1 94M78 13c4 32 4 64-1 95', top: 'M42 18 16 36 4 84l18 6 10-34v52h56V56l10 34 18-6-12-48-26-18c-8 9-28 9-36 0zM42 18c8 9 28 9 36 0', bottom: 'M36 10h48l16 100H68L60 46l-8 64H20zM36 20h48', dress: 'M42 12 20 28 10 66l14 4 10-26-12 68h76L86 44l10 26 14-4-10-38-22-16c-8 8-28 8-36 0zM34 58h52', outer: 'M42 14 16 32 6 88l18 4 6-32v50h60V60l6 32 18-4-10-56-26-18-18 14zM60 28v82', shoes: 'M8 62c18 2 26-8 34-18 10 6 24 14 44 18 18 4 24 8 24 20H8zM8 82v8h102v-8' };
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><path d="${P[type]}" fill="${colour}" stroke="#4b1424" stroke-width="3" stroke-linejoin="round" stroke-dasharray="6 5"/></svg>`);
};

/* "Which one?": a picture of two or three outfits to send someone. */
const Vote = (() => {
  'use strict';
  const load = src => new Promise((y, n) => { const i = new Image(); i.onload = () => y(i); i.onerror = n; i.src = src; });
  function slots(o, s) { // the same arrangement as the app
    const b = { tudung: [4, 4, 35, 40], outer: [2, 46, 46, 31], shoes: [7, 77, 30, 17], top: [36, 4, 61, 42], bottom: [47, 37, 48, 57], dress: [42, 4, 54, 89] };
    if (!s) { b.tudung[3] = 44; b.outer = [2, 52, 48, 40]; } if (!o) { b.tudung = [4, 10, 37, 50]; b.shoes = [7, 66, 36, 26]; } if (!o && !s) b.tudung = [4, 16, 39, 64]; return b;
  }
  const round = (x, a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
  async function draw(outfits, src) {
    await Promise.all(['600 80px DynaPuff', '700 30px Nunito'].map(f => document.fonts.load(f).catch(() => {})));
    const n = outfits.length, W = 1080, cw = 492, ch = 590, H = n === 3 ? 1530 : 960, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.fillStyle = '#fbd3dc'; x.fillRect(0, 0, W, H); x.fillStyle = 'rgba(243,160,179,.22)'; for (let i = 0; i < W; i += 90) x.fillRect(i, 0, 45, H); for (let i = 0; i < H; i += 90) x.fillRect(0, i, W, 45);
    x.fillStyle = '#4b1424'; x.textAlign = 'center'; x.font = '600 92px DynaPuff, sans-serif'; x.fillText('Which one?', W / 2, 142);
    const at = n === 3 ? [[36, 200], [552, 200], [294, 860]] : [[36, 220], [552, 220]];
    for (let k = 0; k < n; k++) {
      const [a, b] = at[k], its = outfits[k], has = t => its.some(i => i.type === t), S = slots(has('outer'), has('shoes'));
      x.fillStyle = '#f4a9ba'; round(x, a, b + 10, cw, ch, 48); x.fill(); x.fillStyle = '#fff3c9'; round(x, a, b, cw, ch, 48); x.fill();
      for (const i of its.slice().sort((p, q) => ['bottom', 'dress', 'shoes', 'tudung', 'top', 'outer'].indexOf(p.type) - ['bottom', 'dress', 'shoes', 'tudung', 'top', 'outer'].indexOf(q.type))) {
        const im = await load(src(i)), s = S[i.type], w = cw * s[2] / 100, h = ch * s[3] / 100, f = Math.min(w / im.naturalWidth, h / im.naturalHeight), iw = im.naturalWidth * f, ih = im.naturalHeight * f, l = a + cw * s[0] / 100 + (w - iw) / 2, t = b + ch * s[1] / 100 + (h - ih) / 2;
        const m = document.createElement('canvas'); m.width = Math.ceil(iw); m.height = Math.ceil(ih); const y = m.getContext('2d'); y.drawImage(im, 0, 0, iw, ih); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#fff'; y.fillRect(0, 0, iw, ih);
        if (i.cut) for (let q = 0; q < 12; q++) x.drawImage(m, l + Math.cos(q * Math.PI / 6) * 5, t + Math.sin(q * Math.PI / 6) * 5); x.drawImage(im, l, t, iw, ih);
      }
      x.fillStyle = '#c4213c'; x.beginPath(); x.arc(a + 52, b + ch - 52, 40, 0, 7); x.fill(); x.fillStyle = '#fff'; x.font = '600 48px DynaPuff, sans-serif'; x.fillText('ABC'[k], a + 52, b + ch - 35);
    }
    return new Promise((y, no) => c.toBlob(v => v ? y(v) : no(new Error('blank')), 'image/jpeg', 0.92));
  }
  return { draw };
})();
