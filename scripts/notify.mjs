import { readFileSync } from 'node:fs';
import '../core.js';
import '../hindi.js';

const { TMDB_KEY, TG_BOT_TOKEN, TG_CHAT_ID } = process.env;
const SD = globalThis.SD;
process.env.TZ = 'Asia/Kolkata';
if (!TG_BOT_TOKEN || !TG_CHAT_ID) throw new Error('TG_BOT_TOKEN aur TG_CHAT_ID secrets set karo');

const today = SD.ymd(new Date()), tomorrow = SD.addDays(today, 1);
const watch = JSON.parse(readFileSync(new URL('../watchlist.json', import.meta.url)));
const follows = new Set(watch.map(w => w.id));
const range = { from: today, to: tomorrow };

const results = await Promise.allSettled([
  SD.loadAnime(range),
  TMDB_KEY ? SD.loadTMDB(TMDB_KEY, { ...range, follows: [...follows], pages: 1 }) : [],
]);
const items = results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
const failed = results.filter(r => r.status === 'rejected').map(r => r.reason.message);

const isHindi = SD.hindiMatcher(globalThis.HINDI_LIST);
const line = i => `• ${i.title} — ${i.sub}` + (i.provider ? ` (${i.provider})` : '') +
  (i.at ? ` @ ${new Date(i.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` : '');
const top = list => list.sort((a, b) => b.pop - a.pop).slice(0, 5).map(line);
const section = (title, list) => list.length ? [`\n${title}`, ...list] : [];

const msg = [
  `🎬 StreamDrop · ${today}`,
  ...section('⭐ Tumhari watchlist — aaj', items.filter(i => follows.has(i.follow) && i.date === today).map(line)),
  ...section('⏰ Watchlist — kal', items.filter(i => follows.has(i.follow) && i.date === tomorrow).map(line)),
  ...SD.SECTIONS.flatMap(([k, name]) => {
    const list = items.filter(i => SD.section(i) === k && i.date === today && (!SD.isAnime(i) || isHindi(i)) && (k !== 'series' || i.platforms.length));
    if (!['series', 'as', 'kd'].includes(k)) return section(`${name} aaj`, top(list));
    return [...section(`${name}: naya series / season`, top(list.filter(i => i.premiere))),
      ...section(`${name}: episode drop`, top(list.filter(i => !i.premiere)))];
  }),
  ...(failed.length ? [`\n⚠️ Load error: ${failed.join(', ')}`] : []),
].join('\n').slice(0, 4000);

const res = await fetch(`https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ chat_id: TG_CHAT_ID, text: msg, disable_web_page_preview: true }),
});
if (!res.ok) throw new Error(`Telegram ${res.status}: ${await res.text()}`);
console.log('Sent');
