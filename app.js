const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('sd_' + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('sd_' + k, JSON.stringify(v)); } catch {} },
};

const today = SD.ymd(new Date());
const state = { date: today, filter: 'all', q: '', items: [], loading: false, errors: [] };
let watch = store.get('watch', {});      // { 'tv-1': {title, poster} }
let notified = store.get('notified', {});
const range = () => ({ from: SD.addDays(today, -3), to: SD.addDays(today, 14) });

const FILTERS = [['all', 'All'], ['watch', '★ Watchlist'], ['movie', 'Movies'], ['series', 'Series'], ['anime', 'Anime'],
  ...SD.PLATFORMS.map(p => [p[0], p[1]])];
const matches = (i, f) => f === 'all' || (f === 'watch' ? !!watch[i.follow] : i.type === f || i.platforms.includes(f));

async function load(force) {
  const key = store.get('key', '');
  const cache = store.get('cache', null);
  const stamp = `${today}|${!!key}|${store.get('region', 'IN')}`;
  if (!force && cache && cache.stamp === stamp && Date.now() - cache.at < 3 * 3600e3) {
    state.items = cache.items; render(); checkAlerts(); return;
  }
  state.loading = true; state.errors = []; render();
  const jobs = [SD.loadAnime(range()).then(add, e => fail('Anime (AniList)', e))];
  if (key) jobs.push(SD.loadTMDB(key, { ...range(), region: store.get('region', 'IN'), follows: Object.keys(watch) })
    .then(add, e => fail('TMDB', e)));
  const fresh = [];
  function add(items) { fresh.push(...items); state.items = [...fresh]; render(); }
  function fail(src, e) {
    state.errors.push(e.message === 'BAD_KEY' ? 'TMDB key galat hai. Settings me dobara daalo.'
      : e.message === 'NETWORK' && src === 'TMDB' ? 'TMDB connect nahi ho raha. Kuch Indian ISP ise block karte hain: DNS 1.1.1.1 ya VPN try karo.'
      : `${src} load nahi hua (${e.message}). Thodi der baad Refresh karo.`);
  }
  await Promise.all(jobs);
  state.loading = false;
  if (!state.errors.length) store.set('cache', { stamp, at: Date.now(), items: fresh });
  render(); checkAlerts();
}

function dayLabel(d) {
  if (d === today) return 'Today';
  if (d === SD.addDays(today, 1)) return 'Tomorrow';
  if (d === SD.addDays(today, -1)) return 'Yesterday';
  return new Date(d + 'T12:00').toLocaleDateString('en-IN', { weekday: 'short' });
}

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

function card(i) {
  const on = !!watch[i.follow];
  const names = i.platforms.map(p => SD.PLATFORMS.find(x => x[0] === p)[1]);
  return `<article class="card">
    <a href="${esc(i.link)}" target="_blank" rel="noopener" class="poster">
      ${i.poster ? `<img src="${esc(i.poster)}" alt="" loading="lazy">` : '<span>No poster</span>'}
      <b class="tag ${i.type}">${i.type}</b></a>
    <div class="info">
      <h3 title="${esc(i.overview)}">${esc(i.title)}</h3>
      <p>${esc(i.sub)}${i.rating ? ` · ★ ${i.rating.toFixed(1)}` : ''}</p>
      <p class="plat">${esc(names.join(', ') || i.provider || 'Platform TBA')}</p>
      <p class="count" data-uid="${esc(i.uid)}">${countdown(i)}</p>
      <div class="row">
        <button class="${on ? 'on' : ''}" data-follow="${esc(i.follow)}">${on ? '✓ Following' : '🔔 Notify me'}</button>
        <button data-cal="${esc(i.uid)}" title="Phone calendar me add karo">📅</button>
      </div>
    </div></article>`;
}

function render() {
  const { from, to } = range();
  const searching = state.q.length > 0;
  let strip = '';
  for (let d = from; d <= to; d = SD.addDays(d, 1)) {
    const n = state.items.filter(i => i.date === d && matches(i, state.filter)).length;
    strip += `<button data-date="${d}" class="${d === state.date ? 'on' : ''}">
      <small>${dayLabel(d)}</small><strong>${new Date(d + 'T12:00').getDate()}</strong><small>${n}</small></button>`;
  }
  $('#dates').innerHTML = strip;
  $('#filters').innerHTML = FILTERS.map(([k, l]) => `<button data-filter="${k}" class="${k === state.filter ? 'on' : ''}">${l}</button>`).join('');

  let list = state.items.filter(i => matches(i, state.filter) &&
    (searching ? i.title.toLowerCase().includes(state.q) : i.date === state.date));
  list.sort((a, b) => (watch[b.follow] ? 1 : 0) - (watch[a.follow] ? 1 : 0) || a.date.localeCompare(b.date) || (a.at || 0) - (b.at || 0) || b.pop - a.pop);
  $('#grid').innerHTML = list.map(card).join('') ||
    `<p class="empty">${state.loading ? 'Load ho raha hai…' : 'Is din / filter me kuch nahi mila.'}</p>`;

  const msgs = [...state.errors];
  if (!store.get('key', '')) msgs.push('Movies aur series ke liye ⚙️ Settings me free TMDB API key daalo. Anime bina key ke chal raha hai.');
  if (state.loading) msgs.push('Data aa raha hai, pehli baar me thoda time lagta hai…');
  $('#status').innerHTML = msgs.map(m => `<div>${esc(m)}</div>`).join('');
}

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
  for (const i of state.items) {
    if (!watch[i.follow]) continue;
    const tomorrow = SD.addDays(today, 1);
    let kind = null;
    if (i.at ? i.at <= Date.now() && i.date === today : i.date === today) kind = 'out';
    else if (i.date === tomorrow) kind = 'soon';
    if (!kind || notified[i.uid + kind]) continue;
    const ok = await notify(i.title, `${i.sub} — ${kind === 'out' ? 'aaj release ho gaya!' : 'kal release hoga'}`, i.poster);
    if (ok) { notified[i.uid + kind] = today; store.set('notified', notified); }
  }
}

function toast(t) { const el = $('#toast'); el.textContent = t; el.className = 'show'; setTimeout(() => el.className = '', 3000); }

async function toggleFollow(id) {
  if (watch[id]) delete watch[id];
  else {
    const i = state.items.find(x => x.follow === id);
    watch[id] = { title: i.title, poster: i.poster };
    if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    toast(window.Notification?.permission === 'granted' ? 'Watchlist me add ho gaya, alert milega' : 'Add ho gaya. Notification permission band hai.');
  }
  store.set('watch', watch); render(); checkAlerts();
}

function addCalendar(uid) {
  const i = state.items.find(x => x.uid === uid);
  const z = d => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const start = i.at || new Date(i.date + 'T09:00').getTime();
  const txt = s => s.replace(/[\;,]/g, '\\$&').replace(/\n/g, ' ');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//StreamDrop//EN', 'BEGIN:VEVENT', `UID:${i.uid}@streamdrop`,
    `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(start)}`, `DTEND:${z(start + 1800e3)}`, `SUMMARY:${txt(i.title + ' · ' + i.sub)}`,
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:${txt(i.title)}`, 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  download(`${i.uid}.ics`, ics, 'text/calendar');
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.date) { state.date = d.date; state.q = ''; $('#search').value = ''; render(); }
  else if (d.filter) { state.filter = d.filter; render(); }
  else if (d.follow) toggleFollow(d.follow);
  else if (d.cal) addCalendar(d.cal);
});
$('#search').addEventListener('input', e => { state.q = e.target.value.trim().toLowerCase(); render(); });
$('#refresh').onclick = () => load(true);
$('#settingsBtn').onclick = () => { $('#key').value = store.get('key', ''); $('#region').value = store.get('region', 'IN'); $('#settings').showModal(); };
$('#save').onclick = () => { store.set('key', $('#key').value.trim()); store.set('region', $('#region').value); $('#settings').close(); load(true); };
$('#export').onclick = () => download('watchlist.json', JSON.stringify(Object.entries(watch).map(([id, v]) => ({ id, title: v.title })), null, 2), 'application/json');

async function background() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  try { await navigator.serviceWorker.register('sw.js'); } catch {}
}
setInterval(() => {
  document.querySelectorAll('.count').forEach(el => { const i = state.items.find(x => x.uid === el.dataset.uid); if (i) el.textContent = countdown(i); });
  checkAlerts();
}, 60000);
setInterval(() => load(), 30 * 60000);
background(); load();
