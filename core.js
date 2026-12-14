/* StreamDrop core: data fetching, browser aur Node (GitHub Actions) dono me chalta hai */
(function (g) {
  const TMDB = 'https://api.themoviedb.org/3';
  const ANILIST = 'https://graphql.anilist.co';
  const IMG = 'https://image.tmdb.org/t/p/w342';

  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };

  const PLATFORMS = [
    ['netflix', 'Netflix', /netflix/i],
    ['hotstar', 'JioHotstar', /hotstar/i],
    ['prime', 'Prime Video', /prime video|^amazon/i],
    ['sony', 'SonyLIV', /sony ?liv/i],
    ['zee', 'ZEE5', /zee5/i],
    ['apple', 'Apple TV+', /apple tv/i],
    ['crunchy', 'Crunchyroll', /crunchyroll/i],
  ];
  const platformsOf = names => PLATFORMS.filter(p => names.some(n => p[2].test(n))).map(p => p[0]);

  async function getJSON(url, opts, tries = 3) {
    for (let i = 0; ; i++) {
      let res;
      try { res = await fetch(url, opts); }
      catch (e) { if (i >= tries - 1) throw new Error('NETWORK'); await sleep(1000 * (i + 1)); continue; }
      if (res.ok) return res.json();
      if (res.status === 401) throw new Error('BAD_KEY');
      if (res.status === 429 && url === ANILIST && i < 4) { await sleep(1000 * (Number(res.headers.get('retry-after')) || 20)); continue; }
      if ((res.status === 429 || res.status >= 500) && i < tries - 1) {
        await sleep(1000 * (Number(res.headers.get('retry-after')) || 2 * (i + 1))); continue;
      }
      throw new Error('HTTP ' + res.status);
    }
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  function tmdb(key, path, params = {}) {
    const u = new URL(TMDB + path);
    Object.entries(params).forEach(([k, v]) => v !== undefined && u.searchParams.set(k, v));
    const opts = {};
    if (key.length > 40) opts.headers = { Authorization: 'Bearer ' + key }; // v4 token
    else u.searchParams.set('api_key', key);
    return getJSON(u.toString(), opts);
  }

  async function pool(list, fn, size = 6) {
    const out = []; let i = 0;
    await Promise.all(Array.from({ length: size }, async () => {
      while (i < list.length) {
        const n = i++;
        try { out[n] = await fn(list[n]); }
        catch (e) { if (e.message === 'BAD_KEY') throw e; out[n] = null; }
      }
    }));
    return out.filter(Boolean);
  }

  async function providerIds(key, type, region) {
    const r = await tmdb(key, `/watch/providers/${type}`, { watch_region: region });
    return r.results.filter(p => platformsOf([p.provider_name]).length).map(p => p.provider_id).join('|');
  }

  async function discover(key, path, params, pages) {
    const all = [];
    for (let page = 1; page <= pages; page++) {
      const r = await tmdb(key, path, { ...params, page });
      all.push(...r.results);
      if (page >= r.total_pages) break;
    }
    return all;
  }

  const providerNames = (d, region) => {
    const p = d['watch/providers']?.results?.[region] || {};
    return [...(p.flatrate || []), ...(p.free || []), ...(p.ads || [])].map(x => x.provider_name);
  };

  async function showEpisodes(key, id, from, to, region) {
    const d = await tmdb(key, `/tv/${id}`, { append_to_response: 'watch/providers' });
    const dated = (d.seasons || []).filter(x => x.season_number > 0 && x.air_date).sort((a, b) => a.air_date.localeCompare(b.air_date));
    const seasons = [...new Set([
      ...dated.filter((x, n) => x.air_date <= to && (!dated[n + 1] || dated[n + 1].air_date > from)).map(x => x.season_number),
      ...[d.last_episode_to_air, d.next_episode_to_air].filter(e => e && e.air_date >= from && e.air_date <= to).map(e => e.season_number),
    ])];
    const names = [...providerNames(d, region), ...(d.networks || []).map(n => n.name)];
    const n = d.next_episode_to_air;
    const next = n?.air_date ? { uid: `tv-${id}-${n.season_number}-${n.episode_number}`, date: n.air_date,
      sub: `S${pad(n.season_number)} E${pad(n.episode_number)}` } : null;
    const items = [];
    for (const s of seasons) {
      const season = await tmdb(key, `/tv/${id}/season/${s}`);
      const byDate = {};
      (season.episodes || []).forEach(e => {
        if (e.air_date >= from && e.air_date <= to) (byDate[e.air_date] ||= []).push(e);
      });
      Object.entries(byDate).forEach(([date, eps]) => {
        const code = n => `E${pad(n)}`;
        const first = eps[0].episode_number, last = eps[eps.length - 1].episode_number;
        items.push({
          uid: `tv-${id}-${s}-${first}`, lang: d.original_language, next, premiere: first === 1, follow: `tv-${id}`, type: 'series', date, title: d.name,
          sub: `S${pad(s)} ${code(first)}${eps.length > 1 ? '–' + code(last) : ''}` + (first === 1 ? ' · New season' : ''),
          poster: d.poster_path ? IMG + d.poster_path : '', rating: d.vote_average, pop: d.popularity,
          platforms: platformsOf(names), provider: names[0] || '', overview: eps[0].overview || d.overview,
          link: `https://www.themoviedb.org/tv/${id}`,
        });
      });
    }
    return items;
  }

  async function movieItem(key, id, from, to, region) {
    const d = await tmdb(key, `/movie/${id}`, { append_to_response: 'release_dates,watch/providers' });
    const list = d.release_dates?.results?.find(r => r.iso_3166_1 === region)?.release_dates || [];
    const kinds = { 2: 'Theatre (limited)', 3: 'Theatre', 4: 'OTT / Digital', 6: 'TV' };
    let rel = list.map(r => ({ date: r.release_date.slice(0, 10), type: r.type }))
      .filter(r => kinds[r.type] && r.date >= from && r.date <= to);
    if (!list.length && d.release_date >= from && d.release_date <= to) rel = [{ date: d.release_date, type: 0 }]; // India date nahi mili to original date
    const names = providerNames(d, region);
    return rel.map(r => ({
      uid: `movie-${id}-${r.date}`, lang: d.original_language,
      anime: d.original_language === 'ja' && !!d.genres?.some(x => x.id === 16), follow: `movie-${id}`, type: 'movie', date: r.date, title: d.title,
      sub: kinds[r.type] || 'Original release', poster: d.poster_path ? IMG + d.poster_path : '',
      rating: d.vote_average, pop: d.popularity, platforms: platformsOf(names), provider: names[0] || '',
      overview: d.overview, link: `https://www.themoviedb.org/movie/${id}`,
    }));
  }

  /* TMDB: movies + series. follows = ['tv-123', 'movie-456'] hamesha include hote hain */
  async function loadTMDB(key, { from, to, region = 'IN', follows = [], pages = 2, lang = '' }) {
    const [tvProv, mvProv] = await Promise.all([providerIds(key, 'tv', region), providerIds(key, 'movie', region)]);
    const air = { 'air_date.gte': from, 'air_date.lte': to, sort_by: 'popularity.desc', without_genres: '10763,10764,10766,10767', with_original_language: lang || undefined };
    const rel = { region, 'release_date.gte': from, 'release_date.lte': to, sort_by: 'popularity.desc', with_original_language: lang || undefined };
    const [tvOtt, tvLocal, mvTheatre, mvOtt] = await Promise.all([
      discover(key, '/discover/tv', { ...air, watch_region: region, with_watch_providers: tvProv }, pages + 1),
      discover(key, '/discover/tv', { ...air, with_original_language: lang || 'hi|bn|ta|te|ml|kn|ko|en' }, pages),
      discover(key, '/discover/movie', { ...rel, with_release_type: '2|3' }, pages + 1),
      discover(key, '/discover/movie', { ...rel, with_release_type: '4|6' }, pages + 1),
    ]);
    const primary = { 'primary_release_date.gte': from, 'primary_release_date.lte': to, sort_by: 'popularity.desc' };
    const [kTv, kMovie, animeMovie] = await Promise.all([
      discover(key, '/discover/tv', { ...air, with_original_language: 'ko' }, pages),
      discover(key, '/discover/movie', { ...primary, with_original_language: 'ko' }, pages),
      discover(key, '/discover/movie', { ...primary, with_original_language: 'ja', with_genres: 16 }, pages),
    ]);
    const followed = t => follows.filter(f => f.startsWith(t + '-')).map(f => Number(f.split('-')[1]));
    const isAnime = x => x.genre_ids?.includes(16) && x.original_language === 'ja';
    const ids = (lists, t) => [...new Set([...followed(t), ...lists.flat().filter(x => t === 'movie' || !isAnime(x)).map(x => x.id)])];
    const [tv, movies] = await Promise.all([
      pool(ids([tvOtt, tvLocal, kTv], 'tv'), id => showEpisodes(key, id, from, to, region)),
      pool(ids([mvTheatre, mvOtt, kMovie, animeMovie], 'movie'), id => movieItem(key, id, from, to, region)),
    ]);
    return [...tv.flat(), ...movies.flat()];
  }

  /* AniList: anime airing schedule, key ki zarurat nahi */
  async function loadAnime({ from, to }, onPart) {
    const query = `query($p:Int,$a:Int,$b:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage}
      airingSchedules(airingAt_greater:$a,airingAt_lesser:$b,sort:TIME){episode airingAt
      media{id format countryOfOrigin nextAiringEpisode{airingAt episode} title{english romaji} coverImage{large} siteUrl popularity averageScore isAdult description(asHtml:false)
      externalLinks{site type}}}}}`;
    const a = Math.floor(new Date(from + 'T00:00:00') / 1000) - 1;
    const b = Math.floor(new Date(to + 'T23:59:59') / 1000) + 1;
    const items = [];
    for (let p = 1; p <= 26; p++) {
      const r = await getJSON(ANILIST, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables: { p, a, b } }),
      });
      for (const s of r.data.Page.airingSchedules) {
        const m = s.media;
        if (!m || m.isAdult || m.popularity < 1500) continue;
        const names = (m.externalLinks || []).filter(l => l.type === 'STREAMING').map(l => l.site);
        items.push({
          uid: `anime-${m.id}-${s.episode}`, lang: { CN: 'zh', KR: 'ko', TW: 'zh' }[m.countryOfOrigin] || 'ja',
          movie: m.format === 'MOVIE', premiere: s.episode === 1 && m.format !== 'MOVIE', next: m.nextAiringEpisode && m.format !== 'MOVIE' ? {
            uid: `anime-${m.id}-${m.nextAiringEpisode.episode}`, sub: `Episode ${m.nextAiringEpisode.episode}`,
            at: m.nextAiringEpisode.airingAt * 1000, date: ymd(new Date(m.nextAiringEpisode.airingAt * 1000)) } : null, follow: `anime-${m.id}`, type: 'anime', date: ymd(new Date(s.airingAt * 1000)),
          at: s.airingAt * 1000, title: m.title.english || m.title.romaji, alt: m.title.romaji, sub: m.format === 'MOVIE' ? 'Movie premiere' : `Episode ${s.episode}`,
          poster: m.coverImage.large, rating: (m.averageScore || 0) / 10, pop: m.popularity / 500,
          platforms: platformsOf(names), provider: names[0] || '',
          overview: (m.description || '').replace(/<[^>]*>/g, ''), link: m.siteUrl,
        });
      }
      onPart?.([...items]);
      if (!r.data.Page.pageInfo.hasNextPage) break;
    }
    return items;
  }

  const isAnime = i => i.type === 'anime' || !!i.anime;
  const isMovie = i => i.type === 'movie' || !!i.movie;
  const section = i => isAnime(i) ? (isMovie(i) ? 'am' : 'as') : i.lang === 'ko' ? (isMovie(i) ? 'km' : 'kd') : isMovie(i) ? 'movie' : 'series';
  const SECTIONS = [['movie', 'Movies'], ['series', 'Series'], ['as', 'Anime Series'], ['am', 'Anime Movies'], ['kd', 'K-Drama'], ['km', 'K-Movies']];

  // Hindi dub list se title match: "Jujutsu Kaisen Season 3" bhi "Jujutsu Kaisen" se match hota hai
  const norm = s => ` ${String(s || '').normalize('NFD').toLowerCase().replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()} `;
  function hindiMatcher(list) {
    const names = list.map(norm);
    return i => [i.title, i.alt].some(t => t && names.some(n => norm(t).startsWith(n)));
  }

  g.SD = { isMovie, isAnime, hindiMatcher, section, SECTIONS, PLATFORMS, ymd, addDays, tmdb, loadTMDB, loadAnime };
})(globalThis);
