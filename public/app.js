// ---------- Settings (you can tune these) ----------
const G_THRESHOLD = 4;        // minimum impact (in g) to suspect a crash
const SPEED_DROP_MIN = 20;    // minimum sudden speed loss (km/h)
const COUNTDOWN_SECONDS = 10; // time the driver gets to cancel
const COOLDOWN_MS = 5000;     // pause after an alert so it does not repeat

let busy = false;
let timer = null;

const $ = (id) => document.getElementById(id);

// ---------- Detection logic ----------
function analyseEvent(g, speedBefore, speedAfter) {
  const drop = Math.max(0, speedBefore - speedAfter);

  if (g < G_THRESHOLD)
    return { crash: false, reason: "Impact too weak - normal driving or a bump." };
  if (speedBefore < 10)
    return { crash: false, reason: "Vehicle was almost stationary - phone was probably dropped." };
  if (drop < SPEED_DROP_MIN)
    return { crash: false, reason: "Strong jolt but no sudden speed loss - likely a pothole or speed breaker." };

  return { crash: true, drop: drop, severity: getSeverity(g, drop) };
}

function getSeverity(g, drop) {
  if (g >= 8 || drop >= 60) return "SEVERE";
  if (g >= 5.5 || drop >= 35) return "MODERATE";
  return "MINOR";
}

// ---------- Running an event ----------
function runEvent(g, before, after) {
  if (busy) { log("System busy - new event ignored."); return; }

  log(`Event: ${g} g, speed ${before} -> ${after} km/h`);
  const result = analyseEvent(g, before, after);

  if (!result.crash) {
    log("No accident: " + result.reason);
    setStatus("ok", "Monitoring - all normal");
    return;
  }

  busy = true;
  result.g = g;
  result.before = before;
  result.after = after;
  log(`Possible accident! Severity: ${result.severity} (speed drop ${result.drop} km/h)`);
  startCountdown(result);
}

function runCustom() {
  runEvent(Number($("g").value), Number($("before").value), Number($("after").value));
}

// ---------- Countdown, cancel, confirm ----------
function startCountdown(result) {
  let left = COUNTDOWN_SECONDS;
  setStatus("warn", `POSSIBLE ACCIDENT - ${result.severity}`);
  $("count").textContent = left;
  $("overlay").classList.remove("hidden");

  timer = setInterval(() => {
    left--;
    $("count").textContent = left;
    if (left <= 0) {
      clearInterval(timer);
      confirmAccident(result);
    }
  }, 1000);
}

function cancelAlert() {
  clearInterval(timer);
  $("overlay").classList.add("hidden");
  log("Alert CANCELLED by the driver. False alarm.");
  setStatus("ok", "Monitoring - all normal");
  setTimeout(() => { busy = false; }, COOLDOWN_MS);
}

async function confirmAccident(result) {
  $("overlay").classList.add("hidden");
  setStatus("alert", `ACCIDENT CONFIRMED - ${result.severity}`);

  // Fixed test location for now. On a later step we use the phone's real GPS.
  const lat = Number((28.6139 + (Math.random() - 0.5) * 0.12).toFixed(5));
const lng = Number((77.2090 + (Math.random() - 0.5) * 0.12).toFixed(5));
  log("No cancellation received. Emergency alert triggered.");
  log(`Location: https://maps.google.com/?q=${lat},${lng}`);

  try {
    const response = await fetch("/api/accidents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        severity: result.severity,
        g: result.g,
        speedBefore: result.before,
        speedAfter: result.after,
        lat: lat,
        lng: lng
      })
    });
    const data = await response.json();
        log(`Saved to server as accident #${data.id}`);
    log(data.alertSent ? "Telegram alert SENT to emergency contact." : "Telegram alert could NOT be sent.");
        if (data.nearby) {
      data.nearby.hospitals.forEach((h) => log(`Hospital: ${h.name} (${h.km.toFixed(1)} km)`));
      data.nearby.police.forEach((p) => log(`Police: ${p.name} (${p.km.toFixed(1)} km)`));
    }
  } catch (err) {
    log("Could not reach the server: " + err.message);
  }

  setTimeout(() => { busy = false; }, COOLDOWN_MS);
}

// ---------- Small helpers ----------
function setStatus(type, text) {
  const el = $("status");
  el.className = "status " + type;
  el.textContent = text;
}

function log(message) {
  const line = document.createElement("div");
  line.textContent = new Date().toLocaleTimeString() + "  " + message;
  $("log").prepend(line);
}

// Show slider values next to their labels
["g", "before", "after"].forEach((id) => {
  $(id).addEventListener("input", () => { $(id + "Val").textContent = $(id).value; });
});