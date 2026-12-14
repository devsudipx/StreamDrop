# StreamDrop — Movie, OTT aur Anime Release Calendar

## Website live karna (free)
1. Is folder ko GitHub repo me upload karo (`.github` folder bhi).
2. vercel.com > Add New > Project > repo import > Deploy. Build command kuch nahi.
3. Site kholo > Settings > TMDB key daalo (themoviedb.org/settings/api).

## Telegram notification (site band ho tab bhi)
1. @BotFather se bot banao, token lo. Bot ko ek baar /start bhejo.
2. Apna chat id `https://api.telegram.org/bot<TOKEN>/getUpdates` me `chat.id` se lo.
3. GitHub repo > Settings > Secrets and variables > Actions: `TMDB_KEY`, `TG_BOT_TOKEN`, `TG_CHAT_ID`.
4. Actions tab > Daily release alert > Run workflow (test).
5. Roz subah lagbhag 8 baje message aayega (GitHub cron kabhi late ho sakta hai).

Watchlist alerts Telegram pe chahiye: site > Settings > Export watchlist, phir repo ka `watchlist.json` replace karo.

Note: public repo me 60 din tak koi activity na ho to GitHub schedule band kar deta hai.

## Anime Hindi dub list
`hindi.json` me anime ke naam hain (source: animemirchi.com aur anilumi.in ki lists, Dec 2026). Naya dub aaye to naam jod do. Site pe "+ Hindi dub mark karo" sirf tumhare browser me save hota hai.

## Limits
- Browser notification tabhi aata hai jab site/tab khula ho.
- TMDB me OTT release date aur platform ka data kabhi missing ya late hota hai.
- TMDB API sirf non-commercial use ke liye free hai (ads/paid site ke liye license chahiye).
