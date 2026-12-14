# 🎬 StreamDrop — OTT, Movie & Anime Release Calendar

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![HTML5](https://img.shields.io/badge/HTML5-E34F26?logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)

**StreamDrop** is a lightweight, zero-backend web application to track daily **Movie releases**, **Ongoing Web Series episode drops** (Netflix, JioHotstar, Prime Video, etc.), and **Weekly Anime episodes** with live countdown timers and browser notifications.

---

## ✨ Features

* **📅 Date-Wise Release Schedule:** Browse releases for Today, Tomorrow, and upcoming days in an interactive date strip.
* **📺 Ongoing Series & Movies (TMDB API):** Automatically fetches exact episode drops (`S01 E05`), new seasons, and theatrical/OTT movie releases.
* **⛩️ Live Anime Countdowns (AniList API):** Built-in GraphQL integration for ongoing anime schedules with real-time countdown timers (`In 3h 20m`) — works out of the box without an API key.
* **🎯 Platform Filtering:** Filter releases by **All**, **Movies**, **Netflix**, **JioHotstar**, **Prime Video**, and **Anime**.
* **🔔 Browser Notifications ("Notify Me"):** Bookmark upcoming episodes or movies to save them in your watchlist (`localStorage`) and receive browser alerts on release day.
* **🔒 Privacy-First:** Your TMDB API key and watchlist stay 100% locally in your browser's `localStorage`. No backend server or database required.

---

## 🚀 Quick Start & Setup

1. **Clone or Download the Repository:**
   ```bash
   git clone [https://github.com/YOUR_USERNAME/streamdrop-calendar.git](https://github.com/YOUR_USERNAME/streamdrop-calendar.git)
   cd streamdrop-calendar
