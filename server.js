require("dotenv").config();
const express = require("express");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

// ---------- Database ----------
const db = new Database("resqnow.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS accidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    created_at TEXT NOT NULL,
    severity TEXT NOT NULL,
    g_force REAL,
    speed_before REAL,
    speed_after REAL,
    lat REAL,
    lng REAL,
    status TEXT NOT NULL DEFAULT 'ALERT_SENT'
  )
`);

// ---------- Middleware ----------
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// ---------- Nearby hospitals and police (OpenStreetMap) ----------
function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Source 1: Nominatim (fast and simple)
async function nominatimSearch(term, lat, lng) {
  const d = 0.1; // about 11 km each way
  const url =
    `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=15&bounded=1` +
    `&q=${encodeURIComponent(term)}` +
    `&viewbox=${lng - d},${lat + d},${lng + d},${lat - d}`;

  const response = await fetch(url, {
    headers: { "User-Agent": "ResQNow-student-project" },
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const data = await response.json();

  return data
    .map((el) => ({
      name: el.name || (el.display_name || "").split(",")[0],
      lat: Number(el.lat),
      lng: Number(el.lon),
      km: distanceKm(lat, lng, Number(el.lat), Number(el.lon))
    }))
    .filter((p) => p.name)
    .sort((a, b) => a.km - b.km);
}

// Source 2: Overpass (backup)
async function overpassSearch(lat, lng) {
  const radius = 10000;
  const query = `[out:json][timeout:15];(
    nwr["amenity"="hospital"](around:${radius},${lat},${lng});
    nwr["amenity"="police"](around:${radius},${lat},${lng});
  );out center 80;`;

  const servers = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter"
  ];

  for (const url of servers) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "ResQNow-student-project"
        },
        body: "data=" + encodeURIComponent(query),
        signal: AbortSignal.timeout(12000)
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const data = await response.json();

      const places = data.elements
        .map((el) => {
          const pLat = el.lat !== undefined ? el.lat : el.center && el.center.lat;
          const pLng = el.lon !== undefined ? el.lon : el.center && el.center.lon;
          return {
            name: el.tags && el.tags.name,
            type: el.tags && el.tags.amenity,
            lat: pLat,
            lng: pLng,
            km: pLat !== undefined ? distanceKm(lat, lng, pLat, pLng) : null
          };
        })
        .filter((p) => p.name && p.km !== null)
        .sort((a, b) => a.km - b.km);

      console.log(`Overpass OK via ${url}`);
      return {
        hospitals: places.filter((p) => p.type === "hospital"),
        police: places.filter((p) => p.type === "police")
      };
    } catch (err) {
      console.log(`Overpass failed on ${url}: ${err.message}`);
    }
  }
  return { hospitals: [], police: [] };
}

async function findNearby(lat, lng) {
  let hospitals = [];
  let police = [];

  try {
    hospitals = await nominatimSearch("hospital", lat, lng);
    await new Promise((r) => setTimeout(r, 1100)); // Nominatim allows 1 request per second
    police = await nominatimSearch("police station", lat, lng);
    console.log(`Nominatim OK: ${hospitals.length} hospitals, ${police.length} police`);
  } catch (err) {
    console.log("Nominatim failed:", err.message);
  }

  if (hospitals.length === 0 && police.length === 0) {
    const backup = await overpassSearch(lat, lng);
    hospitals = backup.hospitals;
    police = backup.police;
  }

  return { hospitals: hospitals.slice(0, 3), police: police.slice(0, 2) };
}

// ---------- Telegram alert ----------
async function sendTelegramAlert(accident, nearby) {
  const token = process.env.TELEGRAM_TOKEN;
  const chatIds = (process.env.TELEGRAM_CHAT_ID || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!token || chatIds.length === 0) {
    console.log("Telegram is not configured (check your .env file)");
    return false;
  }
  console.log("Alert recipients configured:", chatIds.length);

  const mapLink = `https://maps.google.com/?q=${accident.lat},${accident.lng}`;
  const line = (p) => `• ${p.name} (${p.km.toFixed(1)} km) - https://maps.google.com/?q=${p.lat},${p.lng}`;

  let text =
    `🚨 ACCIDENT ALERT - ResQNow\n\n` +
    `Severity: ${accident.severity}\n` +
    `Impact: ${accident.g} g\n` +
    `Speed: ${accident.speedBefore} → ${accident.speedAfter} km/h\n` +
    `Time: ${new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}\n\n` +
    `Location: ${mapLink}\n`;

  if (nearby.hospitals.length) {
    text += `\n🏥 Nearest hospitals:\n` + nearby.hospitals.map(line).join("\n") + "\n";
  }
  if (nearby.police.length) {
    text += `\n🚓 Nearest police stations:\n` + nearby.police.map(line).join("\n") + "\n";
  }
  text += `\nPlease check on the driver and call emergency services (112) if needed.`;

  let anySent = false;
  for (const chatId of chatIds) {
    try {
      const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: text, disable_web_page_preview: true })
      });
      const data = await response.json();
      if (data.ok) { anySent = true; console.log("Telegram delivered to a recipient"); }
      else console.log(`Telegram error for ${chatId}:`, data.description);
    } catch (err) {
      console.log(`Could not reach Telegram for ${chatId}:`, err.message);
    }
  }
  return anySent;
}

// ---------- API ----------
app.post("/api/accidents", async (req, res) => {
  const { severity, g, speedBefore, speedAfter, lat, lng } = req.body;

  if (!severity || typeof lat !== "number" || typeof lng !== "number") {
    return res.status(400).json({ error: "severity, lat and lng are required" });
  }

  const result = db
    .prepare(
      `INSERT INTO accidents (created_at, severity, g_force, speed_before, speed_after, lat, lng)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(new Date().toISOString(), severity, g, speedBefore, speedAfter, lat, lng);

  console.log(`Accident #${result.lastInsertRowid} saved (${severity})`);

  const nearby = await findNearby(lat, lng);
  console.log("NEARBY RESULT:", JSON.stringify(nearby));

  const alertSent = await sendTelegramAlert({ severity, g, speedBefore, speedAfter, lat, lng }, nearby);
  res.json({ id: result.lastInsertRowid, alertSent: alertSent, nearby: nearby });
});

app.get("/api/accidents", (req, res) => {
  const rows = db.prepare("SELECT * FROM accidents ORDER BY id DESC").all();
  res.json(rows);
});

app.listen(PORT, () => {
  console.log(`ResQNow running at http://localhost:${PORT}`);
});
