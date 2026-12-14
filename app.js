const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('sd_' + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('sd_' + k, JSON.stringify(v)); } catch {} },
};

const today = SD.ymd(new Date());
const thisYear = Number(today.slice(0, 4));
const MIN = '2000-01-01', MAX = `${thisYear + 2}-12-31`;
const state = { date: today, filter: 'all', platform: '', view: 'ep', langs: store.get('langs', {}), loadedLang: '', q: '', items: [], loading: false, errors: [] };
let watch = store.get('watch', {});   // { 'tv-1': {title, poster, events: {uid: item}} }
let notified = store.get('notified', {});

const LANGS = [['', 'All languages'], ['hi', 'Hindi'], ['en', 'English'], ['ta', 'Tamil'], ['te', 'Telugu'], ['ml', 'Malayalam'],
  ['kn', 'Kannada'], ['bn', 'Bengali'], ['mr', 'Marathi'], ['pa', 'Punjabi']];
const langName = c => LANGS.find(l => l[0] === c)?.[1] || (c || '').toUpperCase();
const FILTERS = [['all', 'All'], ...SD.SECTIONS, ['watch', 'Watchlist']];
const SERIES = ['series', 'as', 'kd']; // inme episode drop / naye series / ongoing alag tabs hain
const VIEWS = [['ep', 'Episode drop'], ['new', 'Naye series / season'], ['ongoing', 'Ongoing']];
const view = () => SERIES.includes(state.filter) ? state.view : 'date';
const inView = i => view() === 'ep' ? !i.premiere : view() === 'new' ? !!i.premiere : true;
// anime me sirf Hindi dub (default) ya sab; K-drama/K-movie me language filter nahi
const langsFor = f => f === 'as' || f === 'am' ? [['hi', 'Hindi dubbed'], ['', 'All anime']]
  : f === 'kd' || f === 'km' ? [['', 'All languages']] : LANGS;
const lang = () => {
  const s = state.langs[state.filter], opts = langsFor(state.filter);
  return opts.some(o => o[0] === s) ? s : opts[0][0];
};
// TMDB se language ke hisaab se zyada titles sirf normal/All section ke liye mangte hain
const queryLang = () => ['all', 'movie', 'series'].includes(state.filter) ? lang() : '';

// Hindi dub: hindi.json + user ke apne changes
let listed = () => false;
let myHindi = store.get('hindi', {}); // { 'anime-1': true/false }
const isHindi = i => myHindi[i.follow] ?? listed(i);
const inSection = i => state.filter === 'all' || SD.section(i) === state.filter;
const visible = i => inSection(i) && (!state.platform || i.platforms.includes(state.platform)) && (!lang() || (SD.isAnime(i) ? isHindi(i) : i.lang === lang()));
const upcoming = i => i.at ? i.at > Date.now() : i.date > today;
const hasNext = i => !!i.next && upcoming(i.next);
const LABEL = { movie: 'movie', series: 'series', as: 'anime series', am: 'anime movie', kd: 'k-drama', km: 'k-movie' };
const fmt = (d, o) => new Date(d + 'T12:00').toLocaleDateString('en-IN', o);
const saved = () => Object.values(watch).flatMap(w => Object.values(w.events || {}));

/* ---------- data: ek baar me ek month ---------- */
function monthRange(date) {
  const [y, m] = date.split('-').map(Number);
  const from = SD.ymd(new Date(y, m - 1, 1)), end = SD.ymd(new Date(y, m, 0));
  return { from, end, to: SD.addDays(end, 1) }; // +1 din taaki "kal release" alert month end pe bhi aaye
}

const memory = new Map();
let seq = 0;

function remember(items) {
  let changed = false;
  for (const i of items) {
    const w = watch[i.follow];
    if (!w) continue;
    w.events ||= {};
    if (i.date >= today) { w.events[i.uid] = i; changed = true; }
    // agla episode is month ke bahar ho tab bhi alert mile
    if (i.next && i.next.date >= today) { w.events[i.next.uid] = { ...i, at: undefined, ...i.next, next: null }; changed = true; }
  }
  if (changed) store.set('watch', watch);
}

async function load(force) {
  const run = ++seq;
  const key = store.get('key', ''), region = store.get('region', 'IN');
  const { from, to } = monthRange(state.date);
  const parts = {};
  state.loadedLang = queryLang();
  state.loading = true; state.errors = []; state.items = []; render();

  const show = (name, items) => {
    parts[name] = items; remember(items);
    if (run === seq) { state.items = Object.values(parts).flat(); render(); }
  };
  async function source(name, id, fn) {
    const hit = memory.get(id) || store.get('c_' + name, null);
    if (!force && hit && hit.id === id && Date.now() - hit.at < 3 * 3600e3) return show(name, hit.items);
    try {
      const items = await fn();
      const entry = { id, at: Date.now(), items };
      memory.set(id, entry); store.set('c_' + name, entry); show(name, items);
    } catch (e) {
      if (run !== seq) return;
      state.errors.push(e.message === 'BAD_KEY' ? 'TMDB key galat hai. Settings me dobara daalo.'
        : e.message === 'NETWORK' && name === 'tmdb' ? 'TMDB connect nahi ho raha. DNS 1.1.1.1 ya VPN try karo.'
        : `${name === 'tmdb' ? 'TMDB' : 'Anime'} poora load nahi hua (${e.message}). Thodi der baad Refresh karo.`);
    }
  }

  const jobs = [source('anime', `anime4|${from}`, () => SD.loadAnime({ from, to }, part => show('anime', part)))];
  if (key) jobs.push(source('tmdb', `tmdb4|${from}|${region}|${queryLang()}`, () =>
    SD.loadTMDB(key, { from, to, region, lang: queryLang(), follows: Object.keys(watch) })));
  await Promise.all(jobs);
  if (run !== seq) return;
  state.loading = false; render(); checkAlerts();
}

function pick(date) {
  if (!date || date < MIN || date > MAX) return render();
  const newMonth = date.slice(0, 7) !== state.date.slice(0, 7);
  if (!newMonth || state.view === 'ongoing') state.view = 'ep';
  state.date = date; state.q = ''; $('#search').value = '';
  if (state.filter === 'watch') state.filter = 'all';
  newMonth ? load() : render();
}

function shiftMonth(year, month) { // month 1-12
  const day = Math.min(Number(state.date.slice(8)), new Date(year, month, 0).getDate());
  pick(SD.ymd(new Date(year, month - 1, day)));
}

/* ---------- UI ---------- */
function countdown(i) {
  if (i.at) {
    const ms = i.at - Date.now();
    const time = new Date(i.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
    if (ms <= 0) return `Aired · ${time}`;
    const m = Math.ceil(ms / 60000), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
    return `In ${d ? d + 'd ' : ''}${h ? h + 'h ' : ''}${d ? '' : (m % 60) + 'm'} · ${time}`;
  }
  const days = Math.round((new Date(i.date) - new Date(today)) / 864e5);
  return days > 0 ? `In ${days} day${days > 1 ? 's' : ''}` : days === 0 ? 'Aaj release' : 'Released';
}

function langLabel(i) {
  if (SD.isAnime(i)) return isHindi(i) ? ' · Hindi dub' : '';
  return i.lang && !['ja', 'ko', 'zh'].includes(i.lang) ? ' · ' + langName(i.lang) : '';
}

function card(i) {
  const on = !!watch[i.follow], up = upcoming(i), more = hasNext(i);
  const names = i.platforms.map(p => SD.PLATFORMS.find(x => x[0] === p)[1]);
  const where = names.join(', ') || i.provider || (i.sub.startsWith('Theatre') ? 'Cinema hall' : 'Platform TBA');
  const actions = (up || more || on) ? `<div class="actions">
      <button class="btn ${on ? '' : 'primary'}" data-follow="${esc(i.follow)}" data-uid="${esc(i.uid)}">${on ? '✓ Following' : 'Notify me'}</button>
      ${up ? `<button class="btn icon" data-cal="${esc(i.uid)}" title="Phone calendar me add karo" aria-label="Add to calendar">📅</button>` : ''}</div>` : '';
  return `<article class="card">
    <a href="${esc(i.link)}" target="_blank" rel="noopener" class="poster">
      ${i.poster ? `<img src="${esc(i.poster)}" alt="" loading="lazy">` : '<span>No poster</span>'}
      <b class="tag">${LABEL[SD.section(i)]}</b></a>
    <div class="info">
      <h3 title="${esc(i.overview)}">${esc(i.title)}</h3>
      <p>${esc(i.sub)}${i.rating ? ` · ★ ${i.rating.toFixed(1)}` : ''}</p>
      <p>${esc(where)}${esc(langLabel(i))}</p>
      <p class="count ${up ? 'up' : ''}" data-uid="${esc(i.uid)}">${state.filter === 'watch' || state.q ? esc(fmt(i.date, { day: 'numeric', month: 'short' })) + ' · ' : ''}${countdown(i)}</p>
      ${more ? `<p class="next">Naya episode: ${esc(i.next.sub)} · ${esc(fmt(i.next.date, { day: 'numeric', month: 'short' }))}</p>` : ''}
      ${actions}
      ${SD.isAnime(i) ? `<button class="mark" data-hindi="${esc(i.follow)}" data-uid="${esc(i.uid)}">${isHindi(i) ? 'Hindi dub nahi hai? Hatao' : '+ Hindi dub mark karo'}</button>` : ''}
    </div></article>`;
}

function chart() {
  const { from, end } = monthRange(state.date);
  const days = [];
  for (let d = from; d <= end; d = SD.addDays(d, 1)) days.push([d, state.items.filter(i => i.date === d && visible(i) && inView(i)).length]);
  const max = Math.max(1, ...days.map(d => d[1]));
  $('#bars').innerHTML = days.map(([d, n]) => `<button data-date="${d}" class="bar ${d === state.date ? 'on' : ''} ${d === today ? 'today' : ''}"
    title="${fmt(d, { day: 'numeric', month: 'short' })}: ${n}" aria-label="${d}, ${n} releases"><i style="height:${Math.max(3, n / max * 100)}%"></i></button>`).join('');
  $('#axis').innerHTML = [1, 10, 20, days.length].map(n => `<span>${n}</span>`).join('');
  const n = days.find(d => d[0] === state.date)[1];
  $('#big').textContent = n;
  $('#bigText').textContent = `releases on ${fmt(state.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function render() {
  const y = Number(state.date.slice(0, 4)), m = Number(state.date.slice(5, 7));
  const isWatch = state.filter === 'watch';
  $('#year').value = y; $('#month').value = m; $('#date').value = state.date;
  $('#lang').innerHTML = langsFor(state.filter).map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  $('#lang').value = lang(); $('#platform').value = state.platform;
  $('#lang').disabled = $('#platform').disabled = isWatch;
  $('#views').hidden = !SERIES.includes(state.filter);
  $('#views').innerHTML = VIEWS.map(([k, l]) => `<button data-view="${k}" class="chip ${k === state.view ? 'on' : ''}">${l}</button>`).join('');
  $('#filters').innerHTML = FILTERS.map(([k, l]) => `<button data-filter="${k}" class="chip ${k === state.filter ? 'on' : ''}">${l}</button>`).join('');
  chart();

  const q = state.q, v = view(), { end } = monthRange(state.date);
  const match = i => i.title.toLowerCase().includes(q);
  const byTime = (a, b) => a.date.localeCompare(b.date) || (watch[b.follow] ? 1 : 0) - (watch[a.follow] ? 1 : 0) || (a.at || 0) - (b.at || 0) || b.pop - a.pop;
  let list, heading = fmt(state.date, { day: 'numeric', month: 'long', year: 'numeric' });
  if (isWatch) { heading = 'Tumhari watchlist'; list = saved().filter(i => i.date >= today && match(i)).sort(byTime); }
  else if (q) { heading = 'Search result (is month me)'; list = state.items.filter(i => visible(i) && match(i)).sort(byTime); }
  else if (v === 'ongoing') {
    heading = 'Ongoing series: agla episode kab';
    const shows = new Map(); // har series ek baar, latest episode ke saath
    for (const i of [...state.items].sort((a, b) => a.date.localeCompare(b.date)))
      if (visible(i) && hasNext(i) && (!shows.has(i.follow) || i.date <= today)) shows.set(i.follow, i);
    list = [...shows.values()].sort((a, b) => a.next.date.localeCompare(b.next.date));
  } else if (v === 'new') {
    heading = `Naye series / season: ${fmt(state.date, { month: 'long', year: 'numeric' })}`;
    list = state.items.filter(i => visible(i) && inView(i) && i.date <= end).sort(byTime);
  } else list = state.items.filter(i => visible(i) && inView(i) && i.date === state.date).sort(byTime);
  if (v === 'ep' && !q) heading = `Episode drop: ${heading}`;
  $('#heading').textContent = heading;

  // All section me har category alag jagah
  let html;
  if (state.filter === 'all' && !q) {
    const groups = SD.SECTIONS.flatMap(([k, name]) => ['series', 'as', 'kd'].includes(k)
      ? [[`${name}: naya series / season`, i => SD.section(i) === k && i.premiere], [`${name}: episode drop`, i => SD.section(i) === k && !i.premiere]]
      : [[name, i => SD.section(i) === k]]);
    html = groups.map(([title, has]) => { const part = list.filter(has); return part.length ? `<h4 class="group">${title}</h4>` + part.map(card).join('') : ''; }).join('');
  } else html = list.map(card).join('');

  if (!html) {
    const later = ['ep', 'date'].includes(v) && !isWatch && !q &&
      state.items.filter(i => visible(i) && inView(i) && i.date > state.date && i.date <= end).map(i => i.date).sort()[0];
    html = `<div class="empty">${state.loading ? 'Load ho raha hai…'
      : isWatch ? 'Abhi koi upcoming release follow nahi ki. Aage ki date chuno aur Notify me dabao.'
      : `${lang() === 'hi' ? 'Hindi me ' : ''}is din / filter me kuch nahi mila.`}
      ${later ? `<br><button class="btn" data-date="${later}">Agla: ${fmt(later, { day: 'numeric', month: 'short' })} dekho</button>` : ''}</div>`;
  }
  $('#grid').innerHTML = html;

  const msgs = [...state.errors];
  if (!globalThis.HINDI_LIST) msgs.push('hindi.js file nahi mili, isliye Hindi dub anime nahi dikhenge. Use bhi upload karo.');
  if (state.filter === 'as' || state.filter === 'am') msgs.push('Date aur time original (Japan) release ke hain. Hindi dub baad me bhi aa sakta hai.');
  if (!store.get('key', '')) msgs.push('Movies aur series ke liye Settings me free TMDB API key daalo. Anime bina key ke chal raha hai.');
  if (state.loading) msgs.push('Data aa raha hai, poore month me thoda time lagta hai…');
  $('#status').innerHTML = msgs.map(t => `<div>${esc(t)}</div>`).join('');
}

/* ---------- alerts ---------- */
async function notify(title, body, icon) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon });
    else new Notification(title, { body, icon });
    return true;
  } catch { return false; }
}

async function checkAlerts() {
  for (const i of saved()) {
    let kind = null;
    if (i.date === today && (!i.at || i.at <= Date.now())) kind = 'out';
    else if (i.date === SD.addDays(today, 1)) kind = 'soon';
    if (!kind || notified[i.uid + kind]) continue;
    notified[i.uid + kind] = today;
    if (await notify(i.title, `${i.sub} — ${kind === 'out' ? 'aaj release ho gaya!' : 'kal release hoga'}`, i.poster)) store.set('notified', notified);
    else delete notified[i.uid + kind];
  }
}

function toast(t) { const el = $('#toast'); el.textContent = t; el.className = 'show'; setTimeout(() => el.className = '', 3000); }
const find = uid => state.items.find(x => x.uid === uid) || saved().find(x => x.uid === uid);

async function toggleFollow(id, uid) {
  if (watch[id]) delete watch[id];
  else {
    const i = find(uid);
    watch[id] = { title: i.title, poster: i.poster, events: {} };
    remember(state.items);
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    toast(window.Notification?.permission === 'granted' ? 'Watchlist me add ho gaya, alert milega' : 'Add ho gaya. Notification permission band hai.');
  }
  store.set('watch', watch); render(); checkAlerts();
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function addCalendar(uid) {
  const i = find(uid);
  const z = d => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const start = i.at || new Date(i.date + 'T09:00').getTime();
  const txt = s => s.replace(/[\;,]/g, '\\$&').replace(/\n/g, ' ');
  download(`${i.uid}.ics`, ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//StreamDrop//EN', 'BEGIN:VEVENT', `UID:${i.uid}@streamdrop`,
    `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(start)}`, `DTEND:${z(start + 1800e3)}`, `SUMMARY:${txt(i.title + ' · ' + i.sub)}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${txt(i.title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'), 'text/calendar');
}

/* ---------- events ---------- */
$('#year').innerHTML = Array.from({ length: thisYear + 3 - 2000 }, (_, n) => `<option>${thisYear + 2 - n}</option>`).join('');
$('#month').innerHTML = Array.from({ length: 12 }, (_, n) => `<option value="${n + 1}">${new Date(2000, n, 1).toLocaleDateString('en-IN', { month: 'long' })}</option>`).join('');
$('#platform').innerHTML = '<option value="">All platforms</option>' + SD.PLATFORMS.map(p => `<option value="${p[0]}">${p[1]}</option>`).join('');
$('#date').min = MIN; $('#date').max = MAX;

const ym = () => [Number($('#year').value), Number($('#month').value)];
$('#year').onchange = $('#month').onchange = () => shiftMonth(...ym());
$('#date').onchange = e => pick(e.target.value);
$('#prev').onclick = () => pick(SD.addDays(state.date, -1));
$('#next').onclick = () => pick(SD.addDays(state.date, 1));
$('#today').onclick = () => pick(today);
const refreshView = () => queryLang() !== state.loadedLang ? load() : render();
$('#lang').onchange = e => { state.langs[state.filter] = e.target.value; store.set('langs', state.langs); refreshView(); };
$('#platform').onchange = e => { state.platform = e.target.value; render(); };

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.date) pick(d.date);
  else if (d.filter) { state.filter = d.filter; state.platform = ''; state.view = 'ep'; refreshView(); }
  else if (d.view) {
    if (d.view === 'ongoing') { // ongoing hamesha current month se
      if (state.date.slice(0, 7) !== today.slice(0, 7)) pick(today); else state.date = today;
    }
    state.view = d.view; render();
  }
  else if (d.follow) toggleFollow(d.follow, d.uid);
  else if (d.cal) addCalendar(d.cal);
  else if (d.hindi) { myHindi[d.hindi] = !isHindi(find(d.uid)); store.set('hindi', myHindi); render(); }
});
$('#search').addEventListener('input', e => { state.q = e.target.value.trim().toLowerCase(); render(); });
$('#refresh').onclick = () => load(true);
$('#theme').onclick = () => {
  const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = t; store.set('theme', t);
};
document.documentElement.dataset.theme = store.get('theme', 'dark');
$('#settingsBtn').onclick = () => { $('#key').value = store.get('key', ''); $('#region').value = store.get('region', 'IN'); $('#settings').showModal(); };
$('#save').onclick = () => { store.set('key', $('#key').value.trim()); store.set('region', $('#region').value); $('#settings').close(); load(true); };
$('#export').onclick = () => download('watchlist.json', JSON.stringify(Object.entries(watch).map(([id, v]) => ({ id, title: v.title })), null, 2), 'application/json');

// purane events saaf karo
for (const w of Object.values(watch)) for (const [uid, i] of Object.entries(w.events || {})) if (i.date < today) delete w.events[uid];

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
setInterval(() => {
  document.querySelectorAll('.count.up').forEach(el => { const i = find(el.dataset.uid); if (i?.at) el.textContent = countdown(i); });
  checkAlerts();
}, 60000);
listed = SD.hindiMatcher(globalThis.HINDI_LIST || []);
load(); checkAlerts();
