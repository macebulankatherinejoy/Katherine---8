import { initializeApp } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js";
import { getDatabase, ref, onValue, set } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-database.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-auth.js";

// KATHERINE JOY MACEBULAN - ACTIVITY 8
const firebaseConfig = {
  apiKey: "AIzaSyD4fQBHqGxOXbtpXe-BxHpEON9iOalgi3Y",
  authDomain: "kath-aca01.firebaseapp.com",
  databaseURL: "https://kath-aca01-default-rtdb.firebaseio.com",
  projectId: "kath-aca01",
  storageBucket: "kath-aca01.firebasestorage.app",
  messagingSenderId: "146367280763",
  appId: "1:146367280763:web:e6429e4874f629aeb714de",
  measurementId: "G-VZDHV4SN16"
};

const app = initializeApp(firebaseConfig);
const database = getDatabase(app);
const auth = getAuth(app);

const sensorRef = ref(database, "ESP32_Data");
const led1ControlRef = ref(database, "LED_Control/LED1");
const led2ControlRef = ref(database, "LED_Control/LED2");
const led1StatusRef = ref(database, "LED_Status/LED1");
const led2StatusRef = ref(database, "LED_Status/LED2");
const motionRef = ref(database, "Motion_Status/detected");
const emailSettingsRef = ref(database, "emailSettings");

const $ = id => document.getElementById(id);
let allReadings = [];
let sensorChart = null;
let manualLedStates = { 1: false, 2: false };
let actualLedStates = { 1: false, 2: false };
let authReady = false;
let monitoringInitialized = false;
let settingsLoaded = false;

function setFirebaseStatus(message, connected = false) {
  const el = $("firebaseStatus");
  el.textContent = `Firebase Status: ${message}`;
  el.className = `status ${connected ? "status-connected" : "status-error"}`;
}

onAuthStateChanged(auth, user => {
  if (user) {
    authReady = true;
    setFirebaseStatus("Connected", true);
    initializeMonitoring();
  } else {
    authReady = false;
    signInAnonymously(auth).catch(error => {
      console.error("[Firebase Auth Error]", error);
      setFirebaseStatus("Authentication failed");
    });
  }
});

function initializeMonitoring() {
  if (monitoringInitialized) return;
  monitoringInitialized = true;

  onValue(sensorRef, snapshot => {
    allReadings = flattenReadings(snapshot.val());
    console.log("[SENSOR DATA] Firebase records received:", allReadings.length);
    setFirebaseStatus("Connected", true);

    if (allReadings.length) {
      const latest = allReadings[allReadings.length - 1];
      console.log("[SENSOR DATA] Latest reading:", latest);
      $("currentTemperature").textContent = latest.temperature.toFixed(1);
      $("currentHumidity").textContent = latest.humidity.toFixed(1);
      populateDateFilters();
      renderGraph();
      renderHistory();
    } else {
      $("currentTemperature").textContent = "--";
      $("currentHumidity").textContent = "--";
      $("historyTableBody").innerHTML = '<tr><td colspan="3">No sensor records found.</td></tr>';
      updateRecordCount(0);
    }
  }, error => {
    console.error("[Sensor Firebase Error]", error);
    setFirebaseStatus("Connection error");
  });

  onValue(led1ControlRef, s => { manualLedStates[1] = s.val() === true; updateLedDisplay(1); });
  onValue(led2ControlRef, s => { manualLedStates[2] = s.val() === true; updateLedDisplay(2); });
  onValue(led1StatusRef, s => { actualLedStates[1] = s.val() === true; updateLedDisplay(1); });
  onValue(led2StatusRef, s => { actualLedStates[2] = s.val() === true; updateLedDisplay(2); });

  onValue(motionRef, snapshot => {
    const detected = snapshot.val() === true;
    const status = $("motionStatus");
    const indicator = $("motionIndicator");
    const description = $("motionDescription");
    status.textContent = detected ? "MOTION DETECTED" : "NO MOTION";
    status.className = `motion-status ${detected ? "active" : "inactive"}`;
    indicator.className = `motion-indicator ${detected ? "active" : "inactive"}`;
    description.textContent = detected
      ? "Motion detected! Both LEDs should automatically turn ON."
      : "No motion detected. Each LED follows its saved manual setting.";
  });

  onValue(emailSettingsRef, snapshot => {
    const s = snapshot.val() || {};
    settingsLoaded = true;
    $("emailEnabled").checked = s.emailEnabled === true;
    $("motionAlertEnabled").checked = s.motionAlertEnabled !== false;
    $("recipientEmail").value = s.recipientEmail || "";
    $("temperatureLow").value = s.temperatureLow ?? 20;
    $("temperatureHigh").value = s.temperatureHigh ?? 35;
    $("humidityLow").value = s.humidityLow ?? 30;
    $("humidityHigh").value = s.humidityHigh ?? 80;
    $("emailSettingsStatus").textContent = "Settings loaded from Firebase.";
  }, error => {
    console.error("[Email Settings Error]", error);
    $("emailSettingsStatus").textContent = "Unable to load email settings from Firebase.";
  });
}

function flattenReadings(data) {
  const readings = [];
  if (!data || typeof data !== "object") return readings;

  Object.entries(data).forEach(([date, times]) => {
    if (!times || typeof times !== "object") return;

    Object.entries(times).forEach(([time, value]) => {
      if (!value || typeof value !== "object") return;

      // Accept both Firebase numbers (28.1) and numeric strings ("28.1").
      const temperature = Number(value.temperature);
      const humidity = Number(value.humidity);

      if (Number.isFinite(temperature) && Number.isFinite(humidity)) {
        readings.push({ date, time, temperature, humidity });
      }
    });
  });

  // Date is YYYY-MM-DD and time is HH:MM:SS, so chronological text sorting works.
  readings.sort((a, b) => (a.date + " " + a.time).localeCompare(b.date + " " + b.time));
  return readings;
}

function populateDateFilters() {
  const dates = [...new Set(allReadings.map(r => r.date))].sort().reverse();
  ["graphDate", "historyDate"].forEach(id => {
    const select = $(id);
    const previous = select.value;
    select.innerHTML = "";
    if (!dates.length) {
      select.innerHTML = '<option value="">No dates available</option>';
      return;
    }
    dates.forEach(date => {
      const option = document.createElement("option");
      option.value = date;
      option.textContent = date;
      select.appendChild(option);
    });
    select.value = dates.includes(previous) ? previous : dates[0];
  });
}

function renderGraph() {
  const date = $("graphDate").value;
  const records = allReadings.filter(item => item.date === date);
  const ctx = $("sensorChart").getContext("2d");
  if (sensorChart) sensorChart.destroy();

  sensorChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: records.map(item => item.time),
      datasets: [
        { label: "Temperature (°C)", data: records.map(item => item.temperature), borderColor: "#7c3aed", backgroundColor: "rgba(124,58,237,.12)", tension: .3 },
        { label: "Humidity (%)", data: records.map(item => item.humidity), borderColor: "#ec4899", backgroundColor: "rgba(236,72,153,.12)", tension: .3 }
      ]
    },
    options: { responsive: true, maintainAspectRatio: false, interaction: { intersect: false, mode: "index" }, scales: { y: { beginAtZero: true } } }
  });
}

function renderHistory() {
  const date = $("historyDate").value;
  const records = allReadings.filter(item => item.date === date);
  updateRecordCount(records.length);
  if (!records.length) {
    $("historyTableBody").innerHTML = '<tr><td colspan="3">No records for this date.</td></tr>';
    return;
  }
  $("historyTableBody").innerHTML = records.slice().reverse().map(item => `
    <tr><td>${escapeHtml(item.time)}</td><td>${item.temperature.toFixed(1)}</td><td>${item.humidity.toFixed(1)}</td></tr>
  `).join("");
}

function updateRecordCount(count) {
  $("recordCount").textContent = `${count} record${count === 1 ? "" : "s"}`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

$("graphDate").addEventListener("change", renderGraph);
$("historyDate").addEventListener("change", renderHistory);

$("toggleHistory").addEventListener("click", () => {
  const content = $("historyContent");
  const hidden = content.classList.toggle("hidden");
  $("toggleHistory").textContent = hidden ? "Show History" : "Hide History";
});

function updateLedDisplay(n) {
  const actual = actualLedStates[n];
  const manual = manualLedStates[n];
  const status = $(`led${n}Status`);
  const manualStatus = $(`led${n}Manual`);
  const button = $(`led${n}Button`);
  status.textContent = actual ? "ON" : "OFF";
  status.className = `led-status ${actual ? "active" : "inactive"}`;
  manualStatus.textContent = `Manual Setting: ${manual ? "ON" : "OFF"}`;
  button.textContent = manual ? `TURN OFF LED ${n}` : `TURN ON LED ${n}`;
}

async function toggleLed(ledNumber) {
  const message = $("ledMessage");
  if (!authReady) { message.textContent = "Connecting to Firebase. Please wait."; return; }
  if (![1, 2].includes(ledNumber)) return;

  const button = $(`led${ledNumber}Button`);
  button.disabled = true;
  try {
    const nextState = !manualLedStates[ledNumber];
    await set(ref(database, `LED_Control/LED${ledNumber}`), nextState);
    message.textContent = `LED ${ledNumber} manual setting: ${nextState ? "ON" : "OFF"}.`;
  } catch (error) {
    console.error("[LED CONTROL ERROR]", error);
    message.textContent = "Unable to send LED command. Check Firebase connection and rules.";
  } finally {
    button.disabled = false;
  }
}

async function saveEmailSettings() {
  const status = $("emailSettingsStatus");
  const button = $("saveEmailSettings");
  if (!authReady || !settingsLoaded) { status.textContent = "Please wait for Firebase settings to load."; return; }

  const recipientEmail = $("recipientEmail").value.trim();
  const temperatureLow = Number($("temperatureLow").value);
  const temperatureHigh = Number($("temperatureHigh").value);
  const humidityLow = Number($("humidityLow").value);
  const humidityHigh = Number($("humidityHigh").value);

  if (![temperatureLow, temperatureHigh, humidityLow, humidityHigh].every(Number.isFinite)) {
    status.textContent = "Please enter valid threshold numbers."; return;
  }
  if (temperatureLow >= temperatureHigh) {
    status.textContent = "Temperature Low must be lower than Temperature High."; return;
  }
  if (humidityLow < 0 || humidityHigh > 100 || humidityLow >= humidityHigh) {
    status.textContent = "Humidity must be within 0–100, and Low must be lower than High."; return;
  }
  if ($("emailEnabled").checked && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
    status.textContent = "Enter a valid recipient email before enabling email alerts."; return;
  }

  const settings = {
    emailEnabled: $("emailEnabled").checked,
    motionAlertEnabled: $("motionAlertEnabled").checked,
    recipientEmail,
    temperatureLow,
    temperatureHigh,
    humidityLow,
    humidityHigh
  };

  button.disabled = true;
  status.textContent = "Saving settings...";
  try {
    await set(emailSettingsRef, settings);
    status.textContent = "Email settings saved successfully to Firebase.";
  } catch (error) {
    console.error("[SAVE EMAIL SETTINGS ERROR]", error);
    status.textContent = "Unable to save settings. Check Firebase Database Rules.";
  } finally {
    button.disabled = false;
  }
}

$("led1Button").addEventListener("click", () => toggleLed(1));
$("led2Button").addEventListener("click", () => toggleLed(2));
$("saveEmailSettings").addEventListener("click", saveEmailSettings);

console.log("[SYSTEM] Katherine Activity 8 Monitoring System Loaded.");
