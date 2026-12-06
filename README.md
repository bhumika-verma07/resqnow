# ResQNow – Smart Accident Detection & Emergency Alert System

B.Tech (Information Technology) mini project, 2026-27
Galgotias College of Engineering & Technology, Greater Noida

**Made by:** Bhumika Verma (2500970130047) and Luxmi (2500970130074)
**Guide:** [Dr. Javed Miya]

## About the project

After a road accident, the victim often cannot call for help, and the delay in informing someone can cost lives. ResQNow detects a probable accident and alerts an emergency contact automatically.

How it works:
1. The driver page receives three values: impact (g), speed before and speed after the event.
2. An event is treated as a probable accident only if the impact is strong, the vehicle was moving, and its speed dropped suddenly. This avoids false alarms from potholes, speed breakers and dropped phones.
3. A 10-second countdown lets the driver cancel a false alarm.
4. If it is not cancelled, the server saves the accident in a database, rates it Minor, Moderate or Severe, finds the nearest hospitals and police stations from OpenStreetMap, and sends a Telegram alert with a Google Maps link.
5. A responder dashboard shows all incidents on a map, colour-coded by severity.

**Important:** this is a prototype. The sensor input is simulated (buttons and sliders), and the locations are random test points near Delhi. It has not been tested on real vehicles and is not a certified safety system.

## Live demo

- App: [https://resqnow-37sj.onrender.com]
- Dashboard: [https://resqnow-37sj.onrender.com/dashboard.html]

The app runs on a free hosting plan that sleeps when idle, so the first load can take about a minute. Click "Severe crash", wait for the 10-second countdown, and see the alert, the event log and the dashboard. Saved data may be cleared when the free server restarts.

## Run it on your computer

1. Install Node.js (LTS) from https://nodejs.org
2. Download or clone this repository and open a terminal in its folder
3. Run `npm install`
4. For Telegram alerts: copy `.env.example` to `.env` and put in your own bot token and chat ID (create a bot with @BotFather)
5. Run `npm start`
6. Open http://localhost:3000

Without a `.env` file the app still runs, but the log will say the Telegram alert could not be sent.

## Technologies used

HTML, CSS, JavaScript, Node.js, Express, SQLite (better-sqlite3), Leaflet, OpenStreetMap (Nominatim and Overpass), Telegram Bot API, hosted on Render.

## Project structure

- `public/index.html`, `public/app.js`, `public/style.css` – driver page: detection, countdown, cancel and event log
- `public/dashboard.html` – responder dashboard with a map
- `server.js` – server, REST API, SQLite database, nearby search and Telegram alert
- `.env.example` – shows the settings needed (the real `.env` is not uploaded)

## Limitations

- Simulated sensor input and test locations
- Detection thresholds are not calibrated on real driving data
- Nearby results depend on free public map services
- No login; one emergency contact; needs internet
- It does not replace calling the emergency number 112
