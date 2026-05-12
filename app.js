/* ============================================================
   CONFIGURATION
   These values come from your hardware technician.
   deviceId  — unique MAC-style ID of your ESP8266 module
   broker    — WebSocket address of the MQTT broker
   subTopic  — topic the ESP publishes energy data TO (we subscribe)
   pubTopic  — topic we publish relay commands TO (ESP subscribes)
============================================================ */
const deviceId  = "600194429A29";
const broker    = "ws://portals.sake.org.ng:8083";
const subTopic  = `${deviceId}/ds/600194429A29`;   // Device → Server
const pubTopic  = `${deviceId}/sd/600194429A29`;   // Server → Device

/* Show device ID in footer */
document.getElementById('dev-id').textContent = deviceId;

/* Track how many relays are currently ON */
let activeCount = 0;


/* ============================================================
   MQTT CONNECTION
   mqtt.connect() opens a WebSocket to the broker.
   The 'connect' event fires once the handshake is complete.
============================================================ */
const client = mqtt.connect(broker);

const statusDot  = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');

client.on('connect', () => {
    /* Update UI badge to "connected" */
    statusText.textContent = 'CONNECTED';
    statusDot.classList.add('live');       /* starts pulsing green */

    /* Subscribe to the energy-data topic from the device */
    client.subscribe(subTopic);
});

client.on('error', (err) => {
    /* Show connection error in the badge */
    statusText.textContent = 'ERROR';
    statusDot.classList.remove('live');
    console.error('MQTT error:', err);
});

client.on('close', () => {
    statusText.textContent = 'DISCONNECTED';
    statusDot.classList.remove('live');
});


/* ============================================================
   INCOMING DATA HANDLER
   Fires every time the device publishes energy telemetry.
   Expected payload format: "240.1,4.25,935.6"  (CSV: V, A, W)
   If your device sends JSON instead, swap in JSON.parse() below.
============================================================ */
client.on('message', (topic, message) => {
    const raw = message.toString();
    console.log('↓ Received:', raw);

    try {
        const vals = raw.split(',');

        if (vals.length >= 3) {
            /* Update each stat card and play the flash animation */
            updateStat('volt', parseFloat(vals[0]).toFixed(1));
            updateStat('curr', parseFloat(vals[1]).toFixed(2));
            updateStat('pwr',  parseFloat(vals[2]).toFixed(1));
        }
    } catch (e) {
        console.error('Parse error:', e);
    }
});

/* Helper: update a stat value and trigger the flash animation */
function updateStat(id, value) {
    const el = document.getElementById(id);
    el.textContent = value;
    el.classList.remove('flash');
    /* Force reflow so re-adding the class retriggers the animation */
    void el.offsetWidth;
    el.classList.add('flash');
}


/* ============================================================
   BUILD THE RELAY GRID
   Creates 32 buttons (CH 1 – CH 32) dynamically and appends them
   to the #button-grid div. Each button tracks its own ON/OFF state.
============================================================ */
const grid = document.getElementById('button-grid');

for (let i = 1; i <= 32; i++) {
    const btn = document.createElement('button');
    btn.className = 'relay-btn off';
    btn.dataset.relay = i;   /* store channel number on the element */

    /* Inner layout: channel number + label + status dot */
    btn.innerHTML = `
        <span class="ch-num">CH</span>
        <span class="ch-label">${String(i).padStart(2, '0')}</span>
        <span class="indicator"></span>
    `;

    btn.addEventListener('click', () => toggleRelay(i, btn));
    grid.appendChild(btn);
}


/* ============================================================
   TOGGLE RELAY
   Determines current state, builds the MQTT command payload,
   publishes it, then flips the button's visual state.
============================================================ */
function toggleRelay(num, element) {
    const turningOn = element.classList.contains('off');
    const action    = turningOn ? 'ON' : 'OFF';

    /* Build JSON command — format expected by the ESP firmware */
    const payload = JSON.stringify({ relay: num, action: action });

    /* Publish to the Server → Device topic */
    client.publish(pubTopic, payload);
    console.log('↑ Published:', payload);

    /* Flip button visual state */
    element.classList.toggle('on');
    element.classList.toggle('off');

    /* Update the active-channel counter in the footer */
    activeCount += turningOn ? 1 : -1;
    refreshCounter();
}


/* ============================================================
   ALL ON / ALL OFF
   Quick-control buttons that send individual commands for every
   relay channel in sequence (the ESP expects one relay per message).
============================================================ */
function setAll(turnOn) {
    const buttons = document.querySelectorAll('.relay-btn');

    buttons.forEach((btn, idx) => {
        const num = idx + 1;

        /* Only send/toggle if the state actually changes */
        const alreadyOn  = btn.classList.contains('on');
        const alreadyOff = btn.classList.contains('off');

        if (turnOn && alreadyOff) {
            client.publish(pubTopic, JSON.stringify({ relay: num, action: 'ON' }));
            btn.classList.replace('off', 'on');
        } else if (!turnOn && alreadyOn) {
            client.publish(pubTopic, JSON.stringify({ relay: num, action: 'OFF' }));
            btn.classList.replace('on', 'off');
        }
    });

    /* Recount from scratch after bulk operation */
    activeCount = turnOn ? 32 : 0;
    refreshCounter();
}


/* ============================================================
   UPDATE ACTIVE-CHANNEL COUNTER (footer badge)
============================================================ */
function refreshCounter() {
    document.getElementById('active-count').textContent =
        `${activeCount} / 32 ON`;
}
