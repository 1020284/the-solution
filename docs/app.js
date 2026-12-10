const $ = (selector) => document.querySelector(selector);
const canvas = $("#game");
const ctx = canvas.getContext("2d", { alpha: false });
const radar = $("#radar");
const radarCtx = radar.getContext("2d");
const WORLD = { w: 3200, h: 2200 };
const ROOM_DEFAULT = "arena-prime";
const APP_ID = "nebula-drift-factions";
const TAU = Math.PI * 2;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const rand = (min, max) => min + Math.random() * (max - min);
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const teamColor = (team) => team === "solar" ? "#ffbd52" : "#50e8ff";
const teamHot = (team) => team === "solar" ? "#ff754a" : "#cc74ff";
const safeNumber = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

const ui = {
  mesh: $("#mesh-status"), meshLabel: $("#mesh-label"), peerCount: $("#peer-count"),
  roomName: $("#room-name"), ping: $("#ping-label"), name: $("#pilot-name"),
  team: $("#team-label"), avatar: $("#pilot-avatar"), hp: $("#hp-value"),
  hpMeter: $("#hp-meter"), shield: $("#shield-value"), shieldMeter: $("#shield-meter"),
  energy: $("#energy-value"), kills: $("#kill-value"), deaths: $("#death-value"),
  solarScore: $("#solar-score"), voidScore: $("#void-score"), solarPresence: $("#solar-presence"),
  voidPresence: $("#void-presence"), solarControl: $("#solar-control"), voidControl: $("#void-control"),
  radarCoords: $("#radar-coords"), killFeed: $("#kill-feed"), chat: $("#chat-messages"),
  chatInput: $("#chat-input"), buildMenu: $("#build-menu"), help: $("#help-panel"),
  center: $("#center-message"), shardCount: $("#shard-count"), toast: $("#toast-region"),
  weaponCooldown: $("#weapon-cooldown"), touch: $("#touch-controls"),
};

const state = {
  selfId: `local-${Math.random().toString(36).slice(2, 10)}`,
  name: `DRIFTER-${Math.floor(10 + Math.random() * 90)}`,
  team: null,
  x: WORLD.w / 2, y: WORLD.h / 2, vx: 0, vy: 0, angle: -Math.PI / 2,
  hp: 100, shield: 100, energy: 60, kills: 0, deaths: 0,
  weapon: "blaster", lastShot: 0, lastDash: 0, invulnerableUntil: 0,
  deadUntil: 0, buildMode: null, fireHeld: false,
  score: { solar: 0, void: 0 }, connected: false, roomId: ROOM_DEFAULT,
  room: null, actions: null, gamepadSeen: false, lastPingAt: 0, ping: null,
  lastPeerUpdate: 0,
};

const camera = { x: 0, y: 0, shake: 0, shakeX: 0, shakeY: 0 };
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false };
const players = new Map();
const projectiles = [];
const particles = [];
const floaters = [];
const hitMarkers = [];
const buildings = new Map();
const shards = [];
const zones = [
  { x: WORLD.w * .5, y: WORLD.h * .5, r: 190, name: "CORE" },
  { x: WORLD.w * .22, y: WORLD.h * .29, r: 92, name: "NORTH RELAY" },
  { x: WORLD.w * .78, y: WORLD.h * .71, r: 92, name: "SOUTH RELAY" },
];
const obstacles = [
  { x: 620, y: 500, r: 88 }, { x: 1050, y: 340, r: 54 }, { x: 1460, y: 610, r: 74 },
  { x: 2110, y: 410, r: 100 }, { x: 2640, y: 630, r: 62 }, { x: 800, y: 1240, r: 68 },
  { x: 1430, y: 1570, r: 105 }, { x: 2180, y: 1390, r: 70 }, { x: 2750, y: 1690, r: 90 },
  { x: 980, y: 1910, r: 56 }, { x: 1910, y: 940, r: 48 }, { x: 2400, y: 1050, r: 53 },
];
const stars = Array.from({ length: 420 }, () => ({
  x: Math.random() * WORLD.w, y: Math.random() * WORLD.h,
  r: Math.random() * 1.5 + .2, a: Math.random() * .65 + .15,
  phase: Math.random() * TAU,
}));

let lastFrame = performance.now();
let elapsed = 0;
let lastStateSend = 0;
let lastControlTick = 0;
let solarPresence = 0;
let voidPresence = 0;
let audioContext = null;
let soundOn = true;
let shotCounter = 0;
let eventCounter = 0;
let seenEvents = new Set();
let resizeObserver;

function toast(message, warn = false) {
  const node = document.createElement("div");
  node.className = `toast${warn ? " warn" : ""}`;
  node.textContent = message;
  ui.toast.append(node);
  setTimeout(() => node.remove(), 3300);
}

function setMesh(online, label = online ? "P2P ONLINE" : "OFFLINE") {
  ui.mesh.classList.toggle("offline", !online);
  ui.meshLabel.textContent = label;
}

function setCenter(title, subtitle, visible = true) {
  ui.center.querySelector("b").textContent = title;
  ui.center.querySelector("small").textContent = subtitle;
  ui.center.classList.toggle("visible", visible);
}

function playTone(kind = "laser", frequency = 500) {
  if (!soundOn) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
    const now = audioContext.currentTime;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const filter = audioContext.createBiquadFilter();
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(audioContext.destination);
    filter.type = kind === "explosion" ? "lowpass" : "highpass";
    filter.frequency.setValueAtTime(kind === "explosion" ? 850 : 1800, now);
    oscillator.type = kind === "explosion" ? "sawtooth" : "triangle";
    oscillator.frequency.setValueAtTime(frequency, now);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(55, frequency * (kind === "build" ? 1.65 : .45)), now + (kind === "explosion" ? .26 : .1));
    gain.gain.setValueAtTime(kind === "explosion" ? .07 : .035, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + (kind === "explosion" ? .3 : .14));
    oscillator.start(now);
    oscillator.stop(now + (kind === "explosion" ? .31 : .15));
  } catch (error) {
    console.warn("Audio playback unavailable", error);
  }
}

function safeSend(action, payload, options) {
  if (!action) return;
  try {
    const result = action.send(payload, options);
    if (result?.catch) result.catch((error) => console.warn("P2P send failed", error));
  } catch (error) {
    console.warn("P2P send failed", error);
  }
}

function currentRoomKey() {
  return `nebula-drift-builds:${state.roomId}`;
}

function persistBuildings() {
  try {
    localStorage.setItem(currentRoomKey(), JSON.stringify([...buildings.values()]));
  } catch (error) {
    console.warn("Could not save arena structures", error);
    toast("Local structure save failed; browser storage may be full.", true);
  }
}

function loadBuildings() {
  buildings.clear();
  try {
    const raw = localStorage.getItem(currentRoomKey());
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved)) throw new TypeError("Invalid local structure data");
    for (const structure of saved.slice(0, 100)) {
      if (validStructure(structure)) buildings.set(structure.id, structure);
    }
  } catch (error) {
    console.warn("Could not load saved arena structures", error);
    toast("Saved arena data could not be loaded.", true);
  }
}

function validStructure(value) {
  return value && typeof value.id === "string" && value.id.length < 80
    && ["wall", "turret", "beacon"].includes(value.type)
    && Number.isFinite(value.x) && value.x >= 0 && value.x <= WORLD.w
    && Number.isFinite(value.y) && value.y >= 0 && value.y <= WORLD.h
    && Number.isFinite(value.angle)
    && (value.team === "solar" || value.team === "void")
    && Number.isFinite(value.hp) && value.hp > 0;
}

function applyStructureDamage(id, amount) {
  const structure = buildings.get(id);
  if (!structure) return;
  structure.hp = Math.max(0, structure.hp - clamp(safeNumber(amount), 0, 100));
  if (structure.hp === 0) {
    buildings.delete(id);
    addExplosion(structure.x, structure.y, structure.team, 18);
    playTone("explosion", 150);
  }
  persistBuildings();
}

function announceBuilding(structure) {
  if (!validStructure(structure)) return;
  buildings.set(structure.id, structure);
  persistBuildings();
  safeSend(state.actions?.builds, { op: "upsert", structure });
}

function sendStructureSnapshot(userId) {
  const snapshot = [...buildings.values()].slice(0, 100);
  if (userId) safeSend(state.actions?.builds, { op: "snapshot", structures: snapshot }, { target: userId });
}

function applyStructureMessage(message, userId) {
  if (!message || typeof message !== "object") return;
  if (message.op === "snapshotRequest") {
    sendStructureSnapshot(userId);
  } else if (message.op === "snapshot" && Array.isArray(message.structures)) {
    for (const structure of message.structures.slice(0, 100)) {
      if (validStructure(structure)) buildings.set(structure.id, structure);
    }
    persistBuildings();
  } else if (message.op === "upsert" && validStructure(message.structure)) {
    buildings.set(message.structure.id, message.structure);
    persistBuildings();
  } else if (message.op === "remove" && typeof message.id === "string") {
    buildings.delete(message.id);
    persistBuildings();
  } else if (message.op === "damage" && typeof message.id === "string") {
    applyStructureDamage(message.id, message.damage);
  }
}

function countPeers() {
  if (!state.room) return 0;
  try { return Object.keys(state.room.getPeers()).length; }
  catch (error) { console.warn("Unable to read peer count", error); return 0; }
}

function updatePeerCount() {
  const count = countPeers();
  ui.peerCount.textContent = `${count} ${count === 1 ? "PEER" : "PEERS"}`;
}

function connectRoom(roomId) {
  state.roomId = roomId;
  state.manualTeam = false;
  ui.roomName.textContent = roomId.toUpperCase();
  const url = new URL(location.href);
  url.searchParams.set("room", roomId);
  history.replaceState(null, "", url);
  state.connected = false;
  setMesh(false, "CONNECTING");
  ui.ping.textContent = "-- ms";
  loadBuildings();
  players.clear();
  updatePeerCount();

  const join = async () => {
    try {
      if (!window.trysteroJoinRoom) {
        const module = await import("https://esm.sh/trystero");
        window.trysteroJoinRoom = module.joinRoom;
      }
      if (state.room) {
        await state.room.leave();
        state.room = null;
      }
      const room = window.trysteroJoinRoom({ appId: APP_ID }, roomId);
      state.room = room;
      state.actions = {
        players: room.makeAction("players"),
        combat: room.makeAction("combat"),
        builds: room.makeAction("builds"),
        chat: room.makeAction("chat"),
      };

      state.actions.players.onMessage((data, { userId }) => {
        if (!userId || userId === state.selfId || !data || typeof data !== "object") return;
        const prior = players.get(userId) || {};
        players.set(userId, {
          ...prior,
          id: userId, name: String(data.name || "DRIFTER").slice(0, 18),
          team: data.team === "solar" ? "solar" : "void",
          x: clamp(safeNumber(data.x), 0, WORLD.w), y: clamp(safeNumber(data.y), 0, WORLD.h),
          vx: clamp(safeNumber(data.vx), -1200, 1200), vy: clamp(safeNumber(data.vy), -1200, 1200),
          angle: safeNumber(data.angle), hp: clamp(safeNumber(data.hp, 100), 0, 100),
          shield: clamp(safeNumber(data.shield, 100), 0, 100),
          weapon: ["blaster", "scatter", "rail"].includes(data.weapon) ? data.weapon : "blaster",
          score: clamp(safeNumber(data.score), 0, 9999),
          updated: performance.now(),
        });
      });

      state.actions.combat.onMessage((message, context) => receiveCombat(message, context?.userId));
      state.actions.builds.onMessage((message, context) => applyStructureMessage(message, context?.userId));
      state.actions.chat.onMessage((message, context) => {
        if (!message || typeof message.text !== "string") return;
        if (message.team !== state.team) return;
        addChat(String(message.name || "DRIFTER").slice(0, 18), message.text.slice(0, 100), message.team, context?.userId);
      });

      room.onUserJoin(({ userId }) => {
        updatePeerCount();
        sendStructureSnapshot(userId);
        safeSend(state.actions.combat, { type: "scoreSync", score: state.score }, { target: userId });
        toast("A pilot entered the sector.");
      });
      room.onUserLeave(({ userId }) => {
        players.delete(userId);
        updatePeerCount();
        toast("A pilot left the sector.");
      });
      room.onError((error) => {
        console.warn("Trystero room error", error);
        toast(`Mesh notice: ${error.message || error.code || "connection issue"}`, true);
      });

      const self = await room.getSelf();
      if (state.room !== room) return;
      state.selfId = self.userId;
      state.name = `DRIFTER-${self.userId.slice(-4).toUpperCase()}`;
      ui.name.textContent = state.name;
      state.connected = true;
      setMesh(true);
      setCenter("SECTOR READY", "Hold the core. Build your frontier.", true);
      setTimeout(() => setCenter("", "", false), 2300);
      chooseBalancedTeam();
      updatePeerCount();
      safeSend(state.actions.combat, { type: "scoreRequest" });
      safeSend(state.actions.builds, { op: "snapshotRequest" });
      setTimeout(() => {
        if (state.room !== room) return;
        if (!state.manualTeam) chooseBalancedTeam();
      }, 700);
      setTimeout(() => {
        if (state.room !== room) return;
        if (countPeers() === 0) {
          const saved = [...buildings.values()];
          if (saved.length) {
            safeSend(state.actions.builds, { op: "snapshot", structures: saved });
            toast("Your saved arena was seeded into this empty room.");
          }
        } else {
          sendStructureSnapshot();
        }
      }, 1700);
    } catch (error) {
      console.error("Could not join P2P room", error);
      state.connected = false;
      setMesh(false, "LOCAL FLIGHT");
      setCenter("LOCAL FLIGHT", "Relay unavailable — training mode is still playable.", true);
      setTimeout(() => setCenter("", "", false), 4000);
      if (!state.manualTeam) chooseBalancedTeam();
      toast("P2P connection unavailable. Continuing in solo training mode.", true);
    }
  };
  join();
}

function chooseBalancedTeam() {
  const firstAssignment = state.team === null;
  let solar = 0;
  let voidCount = 0;
  for (const player of players.values()) {
    if (player.team === "solar") solar++;
    else voidCount++;
  }
  state.team = solar <= voidCount ? "solar" : "void";
  if (firstAssignment) {
    const spawn = spawnPosition(state.team);
    state.x = spawn.x;
    state.y = spawn.y;
  }
  ui.team.textContent = state.team === "solar" ? "SOLARIS FACTION" : "VOID FACTION";
  ui.team.style.color = teamColor(state.team);
  ui.avatar.style.color = teamColor(state.team);
  ui.avatar.style.borderColor = `${teamColor(state.team)}77`;
}

function switchTeam() {
  state.manualTeam = true;
  state.team = state.team === "solar" ? "void" : "solar";
  ui.team.textContent = state.team === "solar" ? "SOLARIS FACTION" : "VOID FACTION";
  ui.team.style.color = teamColor(state.team);
  ui.avatar.style.color = teamColor(state.team);
  ui.avatar.style.borderColor = `${teamColor(state.team)}77`;
  toast(`You joined ${state.team === "solar" ? "Solaris" : "Void"}.`);
  publishPlayerState();
}

function publishPlayerState() {
  if (!state.connected) return;
  safeSend(state.actions?.players, {
    name: state.name, team: state.team, x: state.x, y: state.y, vx: state.vx, vy: state.vy,
    angle: state.angle, hp: state.hp, shield: state.shield, weapon: state.weapon, score: state.kills,
  });
}

function receiveCombat(message, userId) {
  if (!message || typeof message !== "object") return;
  if (message.type === "shot") {
    if (typeof message.id !== "string" || seenEvents.has(message.id) || projectiles.length >= 320) return;
    rememberEvent(message.id);
    projectiles.push({
      id: message.id, owner: userId, team: message.team === "solar" ? "solar" : "void",
      x: safeNumber(message.x), y: safeNumber(message.y), vx: safeNumber(message.vx),
      vy: safeNumber(message.vy), life: clamp(safeNumber(message.life, .8), 0, 3),
      damage: clamp(safeNumber(message.damage, 10), 0, 100), type: message.weapon || "blaster",
      size: clamp(safeNumber(message.size, 4), 1, 16), pierce: clamp(safeNumber(message.pierce), 0, 5),
      remote: true, hitSet: new Set(),
    });
  } else if (message.type === "hit" && message.target === state.selfId) {
    applyIncomingDamage(clamp(safeNumber(message.damage), 0, 100), userId, message.id);
  } else if (message.type === "impact") {
    if (message.projectileId) {
      const index = projectiles.findIndex((projectile) => projectile.id === message.projectileId);
      if (index >= 0) projectiles.splice(index, 1);
    }
    addExplosion(safeNumber(message.x), safeNumber(message.y), message.team, 7);
    if (message.structureId) {
      const structure = buildings.get(message.structureId);
      if (structure) {
        applyStructureDamage(message.structureId, safeNumber(message.damage, 10));
      }
    }
  } else if (message.type === "death") {
    if (typeof message.id !== "string" || seenEvents.has(message.id)) return;
    rememberEvent(message.id);
    if (message.attacker === state.selfId) state.kills++;
    if (message.attacker && message.attacker !== message.victim) addFeed(String(message.attackerName || "PILOT"), String(message.victimName || "PILOT"), message.attackerTeam);
    if (message.team === "solar" || message.team === "void") state.score[message.team] = clamp(safeNumber(message.teamScore, state.score[message.team]), 0, 9999);
    updateScoreboard();
  } else if (message.type === "scoreSync" && message.score) {
    state.score.solar = clamp(safeNumber(message.score.solar), 0, 9999);
    state.score.void = clamp(safeNumber(message.score.void), 0, 9999);
    updateScoreboard();
  } else if (message.type === "scoreRequest") {
    safeSend(state.actions?.combat, { type: "scoreSync", score: state.score }, { target: userId });
  } else if (message.type === "shard" && typeof message.id === "string") {
    const shard = shards.find((item) => item.id === message.id);
    if (shard) {
      shard.active = false;
      shard.respawnAt = performance.now() + 14000;
    }
  } else if (message.type === "explosion") {
    addExplosion(safeNumber(message.x), safeNumber(message.y), message.team, clamp(safeNumber(message.size, 14), 3, 40));
  }
}

function rememberEvent(id) {
  seenEvents.add(id);
  if (seenEvents.size > 700) seenEvents = new Set([...seenEvents].slice(-350));
}

function sendCombat(message) {
  safeSend(state.actions?.combat, message);
}

function applyIncomingDamage(amount, attackerId, eventId) {
  if (state.hp <= 0 || performance.now() < state.invulnerableUntil) return;
  const shieldDamage = Math.min(state.shield, amount);
  state.shield -= shieldDamage;
  state.hp = Math.max(0, state.hp - (amount - shieldDamage));
  camera.shake = Math.max(camera.shake, 5);
  spawnBurst(state.x, state.y, teamColor(state.team), 8, 140);
  floaters.push({ x: state.x, y: state.y - 23, text: `-${Math.round(amount)}`, color: "#ff8191", life: .9, max: .9 });
  playTone("hit", 300);
  if (state.hp === 0) {
    state.deaths++;
    state.deadUntil = performance.now() + 2200;
    const enemy = players.get(attackerId);
    const event = `${state.selfId}:${Date.now()}:${++eventCounter}`;
    if (state.team) state.score[enemy?.team || (state.team === "solar" ? "void" : "solar")]++;
    sendCombat({
      type: "death", id: event, victim: state.selfId, victimName: state.name,
      attacker: attackerId, attackerName: enemy?.name || "DRIFTER", attackerTeam: enemy?.team,
      team: enemy?.team || (state.team === "solar" ? "void" : "solar"),
      teamScore: state.score[enemy?.team || (state.team === "solar" ? "void" : "solar")],
    });
    addFeed(enemy?.name || "PILOT", state.name, enemy?.team);
    setCenter("SHIP DESTROYED", "Reforming at the faction gate…", true);
    setTimeout(() => setCenter("", "", false), 2000);
    updateScoreboard();
  }
  publishPlayerState();
}

function addFeed(killer, victim, team) {
  const line = document.createElement("div");
  line.className = "feed-line";
  const factionClass = team === "solar" ? "feed-solar" : "feed-void";
  const killerNode = document.createElement("b");
  killerNode.className = factionClass;
  killerNode.textContent = killer;
  const victimNode = document.createElement("b");
  victimNode.textContent = victim;
  line.append(killerNode, document.createTextNode(" ✦ "), victimNode);
  ui.killFeed.prepend(line);
  while (ui.killFeed.children.length > 5) ui.killFeed.lastElementChild.remove();
}

function addChat(name, text, team, senderId) {
  if (senderId === state.selfId) return;
  const line = document.createElement("div");
  line.className = "chat-line";
  const sender = document.createElement("b");
  sender.className = team === "solar" ? "chat-team-solar" : "";
  sender.textContent = name;
  line.append(sender, document.createTextNode(text));
  ui.chat.append(line);
  while (ui.chat.children.length > 18) ui.chat.firstElementChild.remove();
  ui.chat.scrollTop = ui.chat.scrollHeight;
}

function updateScoreboard() {
  ui.solarScore.textContent = String(state.score.solar).padStart(3, "0");
  ui.voidScore.textContent = String(state.score.void).padStart(3, "0");
}

function initializeShards() {
  let seed = 39117;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 36; i++) {
    const x = 170 + random() * (WORLD.w - 340);
    const y = 160 + random() * (WORLD.h - 320);
    shards.push({ id: `shard-${i}`, x, y, active: true, respawnAt: 0, phase: random() * TAU });
  }
}

function spawnPosition(team = state.team) {
  const side = team === "solar" ? .16 : .84;
  const x = WORLD.w * side + rand(-130, 130);
  const y = WORLD.h * (.5 + rand(-.22, .22));
  return { x: clamp(x, 90, WORLD.w - 90), y: clamp(y, 90, WORLD.h - 90) };
}

function openBuildMenu() {
  if (ui.chatInput === document.activeElement) return;
  ui.buildMenu.classList.remove("hidden");
}

function closeBuildMenu() {
  ui.buildMenu.classList.add("hidden");
}

function selectBuild(type) {
  state.buildMode = type;
  closeBuildMenu();
  toast(`Place ${type === "wall" ? "an energy wall" : type === "turret" ? "an auto-turret" : "a repair beacon"} nearby.`);
}

function placeBuilding(screenX, screenY) {
  const costs = { wall: 20, turret: 40, beacon: 30 };
  const type = state.buildMode;
  if (!type) return false;
  if (buildings.size >= 100) {
    toast("The sector reached its structure limit.", true);
    state.buildMode = null;
    return true;
  }
  if (state.energy < costs[type]) {
    toast(`Need ${costs[type]} energy shards for this structure.`, true);
    state.buildMode = null;
    return true;
  }
  const world = screenToWorld(screenX, screenY);
  const point = Math.sqrt(dist2(world, state));
  if (point > 280 || point < 60) {
    toast("Deploy within 280m of your ship.", true);
    return true;
  }
  const x = clamp(world.x, 35, WORLD.w - 35);
  const y = clamp(world.y, 35, WORLD.h - 35);
  if (obstacles.some((o) => dist2(o, { x, y }) < (o.r + 28) ** 2)) {
    toast("Cannot deploy inside a nebula rock.", true);
    return true;
  }
  if ([...buildings.values()].some((b) => dist2(b, { x, y }) < 50 ** 2)) {
    toast("Structures need more clearance.", true);
    return true;
  }
  const structure = {
    id: `${state.selfId}-${Date.now().toString(36)}-${++eventCounter}`,
    type, x, y, team: state.team, owner: state.selfId, hp: type === "wall" ? 150 : type === "turret" ? 105 : 125,
    maxHp: type === "wall" ? 150 : type === "turret" ? 105 : 125,
    angle: Math.atan2(y - state.y, x - state.x), created: Date.now(), cooldown: 0,
  };
  state.energy -= costs[type];
  announceBuilding(structure);
  playTone("build", type === "turret" ? 340 : 480);
  spawnBurst(x, y, teamColor(state.team), 20, 130);
  state.buildMode = null;
  toast(`${type.toUpperCase()} deployed.`);
  updateVitals();
  return true;
}

function screenToWorld(x, y) {
  return { x: x + camera.x, y: y + camera.y };
}

function spawnBurst(x, y, color, count = 12, speed = 180) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * TAU;
    const velocity = Math.random() * speed;
    particles.push({
      x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
      life: rand(.2, .8), max: .8, size: rand(1.3, 3.8), color,
    });
  }
}

function addExplosion(x, y, team, size = 14) {
  camera.shake = Math.max(camera.shake, size * .5);
  spawnBurst(x, y, teamColor(team), Math.round(size * 1.3), size * 12);
  spawnBurst(x, y, teamHot(team), Math.round(size * .7), size * 8);
}

function createProjectile(weapon, x = state.x, y = state.y, angle = state.angle, spread = 0) {
  const specs = {
    blaster: { speed: 820, damage: 15, life: .9, size: 4, pierce: 0 },
    scatter: { speed: 690, damage: 9, life: .48, size: 3, pierce: 0 },
    rail: { speed: 1450, damage: 39, life: .72, size: 6, pierce: 3 },
  };
  const spec = specs[weapon];
  const shotAngle = angle + spread;
  const startX = x + Math.cos(shotAngle) * 20;
  const startY = y + Math.sin(shotAngle) * 20;
  const id = `${state.selfId}:${Date.now().toString(36)}:${++shotCounter}`;
  const projectile = {
    id, owner: state.selfId, team: state.team, x: startX, y: startY,
    vx: Math.cos(shotAngle) * spec.speed + state.vx * .45,
    vy: Math.sin(shotAngle) * spec.speed + state.vy * .45,
    life: spec.life, damage: spec.damage, type: weapon, size: spec.size,
    pierce: spec.pierce, remote: false, hitSet: new Set(),
  };
  projectiles.push(projectile);
  sendCombat({ type: "shot", id, team: state.team, x: startX, y: startY, vx: projectile.vx, vy: projectile.vy, life: spec.life, damage: spec.damage, weapon, size: spec.size, pierce: spec.pierce });
  spawnBurst(startX, startY, teamColor(state.team), 3, 50);
  playTone(weapon === "rail" ? "rail" : "laser", weapon === "rail" ? 270 : weapon === "scatter" ? 720 : 550);
}

function fireWeapon(now) {
  const cooldown = { blaster: 190, scatter: 680, rail: 1040 }[state.weapon];
  if (now - state.lastShot < cooldown || state.hp <= 0 || !state.team) return;
  state.lastShot = now;
  if (state.weapon === "scatter") {
    for (let i = 0; i < 5; i++) createProjectile("scatter", state.x, state.y, state.angle, (i - 2) * .115 + rand(-.025, .025));
  } else {
    createProjectile(state.weapon);
  }
}

function dash(now) {
  if (now - state.lastDash < 1750 || state.hp <= 0) return;
  state.lastDash = now;
  state.invulnerableUntil = now + 280;
  const forward = Math.atan2(state.vy, state.vx);
  const angle = Math.hypot(state.vx, state.vy) > 24 ? forward : state.angle;
  state.vx += Math.cos(angle) * 570;
  state.vy += Math.sin(angle) * 570;
  camera.shake = Math.max(camera.shake, 2);
  spawnBurst(state.x - Math.cos(angle) * 15, state.y - Math.sin(angle) * 15, teamColor(state.team), 15, 240);
  playTone("boost", 190);
  toast("Thruster burst // I-FRAMES ACTIVE");
}

function updateVitals() {
  ui.hp.textContent = Math.ceil(state.hp);
  ui.hpMeter.style.width = `${clamp(state.hp, 0, 100)}%`;
  ui.shield.textContent = Math.ceil(state.shield);
  ui.shieldMeter.style.width = `${clamp(state.shield, 0, 100)}%`;
  ui.energy.textContent = Math.floor(state.energy);
  ui.kills.textContent = state.kills;
  ui.deaths.textContent = state.deaths;
}

function chooseWeapon(weapon) {
  if (!["blaster", "scatter", "rail"].includes(weapon)) return;
  state.weapon = weapon;
  document.querySelectorAll(".weapon").forEach((button) => button.classList.toggle("active", button.dataset.weapon === weapon));
}

function updatePlayer(dt, now) {
  if (state.deadUntil) {
    if (now >= state.deadUntil) {
      state.deadUntil = 0;
      const spawn = spawnPosition(state.team);
      state.x = spawn.x; state.y = spawn.y;
      state.vx = 0; state.vy = 0; state.hp = 100; state.shield = 100;
      state.invulnerableUntil = now + 1400;
      publishPlayerState();
    } else {
      return;
    }
  }

  const input = getInput();
  const facingX = Math.cos(state.angle);
  const facingY = Math.sin(state.angle);
  const strafeX = -facingY;
  const strafeY = facingX;
  const acceleration = 600;
  state.vx += (facingX * -input.my + strafeX * input.mx) * acceleration * dt;
  state.vy += (facingY * -input.my + strafeY * input.mx) * acceleration * dt;
  const drag = Math.pow(.94, dt * 60);
  state.vx *= drag;
  state.vy *= drag;
  const speed = Math.hypot(state.vx, state.vy);
  if (speed > 390) { state.vx = state.vx / speed * 390; state.vy = state.vy / speed * 390; }
  state.x = clamp(state.x + state.vx * dt, 28, WORLD.w - 28);
  state.y = clamp(state.y + state.vy * dt, 28, WORLD.h - 28);

  if (now < state.invulnerableUntil && Math.random() < .42) {
    particles.push({ x: state.x, y: state.y, vx: rand(-30, 30), vy: rand(-30, 30), life: .24, max: .24, size: 2, color: "#ffffff" });
  }
  if (speed > 100 && Math.random() < dt * 24) {
    particles.push({ x: state.x - facingX * 13, y: state.y - facingY * 13, vx: -state.vx * .2 + rand(-20, 20), vy: -state.vy * .2 + rand(-20, 20), life: .32, max: .32, size: rand(1, 3), color: teamColor(state.team) });
  }
  if (input.firing) fireWeapon(now);
  if (input.boosting || keys.has("ShiftLeft") || keys.has("ShiftRight") || keys.has("Space")) {
    if (now - state.lastDash > 1750) dash(now);
  }
}

function updateShards(now) {
  if (state.hp <= 0) return;
  for (const shard of shards) {
    if (!shard.active && now >= shard.respawnAt) shard.active = true;
    if (!shard.active || dist2(shard, state) > 25 ** 2) continue;
    shard.active = false;
    shard.respawnAt = now + 14000;
    state.energy = Math.min(120, state.energy + 15);
    floaters.push({ x: shard.x, y: shard.y, text: "+15 ENERGY", color: "#ffcf63", life: 1, max: 1 });
    spawnBurst(shard.x, shard.y, "#ffcf63", 13, 135);
    playTone("build", 630);
    sendCombat({ type: "shard", id: shard.id });
    updateVitals();
  }
}

function pointOnSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy || 1;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / length, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function hitWall(x, y, radius) {
  return obstacles.find((obstacle) => dist2({ x, y }, obstacle) < (obstacle.r + radius) ** 2);
}

function wallHit(x, y, structure, fromX, fromY) {
  const startX = Number.isFinite(fromX) ? fromX : x;
  const startY = Number.isFinite(fromY) ? fromY : y;
  const steps = Math.max(1, Math.ceil(Math.hypot(x - startX, y - startY) / 8));
  const angle = -structure.angle;
  for (let step = 0; step <= steps; step++) {
    const ratio = step / steps;
    const dx = startX + (x - startX) * ratio - structure.x;
    const dy = startY + (y - startY) * ratio - structure.y;
    const localX = dx * Math.cos(angle) - dy * Math.sin(angle);
    const localY = dx * Math.sin(angle) + dy * Math.cos(angle);
    if (structure.type === "wall") {
      if (Math.abs(localX) < 34 && Math.abs(localY) < 12) return true;
    } else if (Math.hypot(dx, dy) < (structure.type === "turret" ? 18 : 20)) {
      return true;
    }
  }
  return false;
}

function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.life -= dt;
    const oldX = p.x;
    const oldY = p.y;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (Math.random() < dt * 48) {
      particles.push({ x: p.x, y: p.y, vx: -p.vx * .04 + rand(-12, 12), vy: -p.vy * .04 + rand(-12, 12), life: .16, max: .16, size: p.type === "rail" ? 3 : 1.5, color: p.type === "rail" ? "#d7faff" : teamColor(p.team) });
    }
    if (!p.remote && p.owner === state.selfId) {
      const obstacle = hitWall(p.x, p.y, p.size);
      const building = [...buildings.values()].find((item) => item.team !== p.team && wallHit(p.x, p.y, item, oldX, oldY));
      const target = [...players.values()].find((player) => player.team !== p.team && player.hp > 0 && !p.hitSet.has(player.id) && pointOnSegmentDistance(player.x, player.y, oldX, oldY, p.x, p.y) < 18);
      if (target) {
        p.hitSet.add(target.id);
        sendCombat({ type: "hit", target: target.id, damage: p.damage, attacker: state.selfId, id: `${p.id}:${target.id}` });
        if (p.pierce <= 0 || p.hitSet.size > p.pierce) {
          sendCombat({ type: "impact", x: target.x, y: target.y, team: p.team, projectileId: p.id });
        }
        hitMarkers.push({ x: target.x, y: target.y, life: .35 });
        spawnBurst(target.x, target.y, "#ffffff", 7, 85);
        if (p.pierce > 0 && p.hitSet.size <= p.pierce) {
          p.damage *= .76;
        } else {
          projectiles.splice(i, 1);
          continue;
        }
      } else if (building) {
        applyStructureDamage(building.id, p.damage);
        safeSend(state.actions?.builds, { op: "damage", id: building.id, damage: p.damage });
        sendCombat({ type: "impact", x: p.x, y: p.y, team: p.team, projectileId: p.id });
        addExplosion(p.x, p.y, p.team, 7);
        projectiles.splice(i, 1);
        continue;
      } else if (obstacle || p.x < 0 || p.y < 0 || p.x > WORLD.w || p.y > WORLD.h) {
        sendCombat({ type: "impact", x: p.x, y: p.y, team: p.team, projectileId: p.id });
        addExplosion(p.x, p.y, p.team, 5);
        projectiles.splice(i, 1);
        continue;
      }
    }
    if (p.life <= 0) projectiles.splice(i, 1);
  }
}

function updateBuildings(dt) {
  for (const structure of buildings.values()) {
    if (structure.type === "beacon" && structure.team === state.team && Math.random() < dt * 1.2) {
      if (state.hp > 0 && dist2(structure, state) < 150 ** 2) {
        state.hp = Math.min(100, state.hp + .4);
        state.shield = Math.min(100, state.shield + .6);
      }
      for (const player of players.values()) {
        if (player.hp > 0 && player.team === structure.team && dist2(structure, player) < 150 ** 2) player.hp = Math.min(100, player.hp + .4);
      }
    } else if (structure.type === "turret" && structure.team === state.team) {
      const ownerIsPresent = structure.owner === state.selfId || players.get(structure.owner)?.team === structure.team;
      const activeOwner = ownerIsPresent
        ? structure.owner
        : [state.selfId, ...[...players.values()].filter((player) => player.team === structure.team).map((player) => player.id)].sort()[0];
      if (activeOwner !== state.selfId) continue;
      structure.cooldown = Math.max(0, structure.cooldown - dt);
      if (structure.cooldown > 0) continue;
      const target = [...players.values()].filter((player) => player.team !== structure.team && player.hp > 0 && dist2(structure, player) < 380 ** 2).sort((a, b) => dist2(structure, a) - dist2(structure, b))[0];
      if (!target) continue;
      structure.cooldown = .72;
      const angle = Math.atan2(target.y - structure.y, target.x - structure.x);
      const id = `${structure.id}:${Date.now().toString(36)}:${++shotCounter}`;
      const shot = { id, owner: state.selfId, team: structure.team, x: structure.x + Math.cos(angle) * 20, y: structure.y + Math.sin(angle) * 20, vx: Math.cos(angle) * 700, vy: Math.sin(angle) * 700, life: .66, damage: 11, type: "blaster", size: 3, pierce: 0, remote: false, hitSet: new Set() };
      projectiles.push(shot);
      sendCombat({ type: "shot", id, team: shot.team, x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy, life: shot.life, damage: shot.damage, weapon: shot.type, size: shot.size });
    }
  }
}

function updateCapture(now, dt) {
  solarPresence = 0;
  voidPresence = 0;
  const core = zones[0];
  if (state.hp > 0 && dist2(core, state) < core.r ** 2) state.team === "solar" ? solarPresence++ : voidPresence++;
  for (const player of players.values()) {
    if (player.hp <= 0 || dist2(core, player) > core.r ** 2) continue;
    player.team === "solar" ? solarPresence++ : voidPresence++;
  }
  ui.solarPresence.textContent = solarPresence;
  ui.voidPresence.textContent = voidPresence;
  const total = solarPresence + voidPresence || 1;
  ui.solarControl.style.width = `${(solarPresence / total) * 50}%`;
  ui.voidControl.style.width = `${(voidPresence / total) * 50}%`;

  if (now - lastControlTick > 2000) {
    lastControlTick = now;
    const ids = [state.selfId, ...players.keys()].sort();
    if (ids[0] === state.selfId) {
      let scored = false;
      for (let index = 0; index < zones.length; index++) {
        const zone = zones[index];
        let solar = state.team === "solar" && dist2(zone, state) < zone.r ** 2 ? 1 : 0;
        let voidCount = state.team === "void" && dist2(zone, state) < zone.r ** 2 ? 1 : 0;
        for (const player of players.values()) {
          if (player.hp <= 0 || dist2(zone, player) > zone.r ** 2) continue;
          if (player.team === "solar") solar++;
          else voidCount++;
        }
        if (solar === voidCount) continue;
        state.score[solar > voidCount ? "solar" : "void"] += index === 0 ? 2 : 1;
        scored = true;
      }
      if (scored) {
        sendCombat({ type: "scoreSync", score: state.score });
        updateScoreboard();
      }
    }
  }

  if (dt && state.hp > 0) {
    state.shield = Math.min(100, state.shield + dt * .65);
  }
}

function updateNetwork(now) {
  if (!state.connected || !state.room) return;
  if (now - lastStateSend > 100) {
    lastStateSend = now;
    publishPlayerState();
  }
  if (now - state.lastPingAt > 6000) {
    state.lastPingAt = now;
    const userIds = Object.keys(state.room.getUsers());
    if (userIds.length) {
      state.room.ping(userIds[0]).then((ms) => {
        state.ping = ms;
        ui.ping.textContent = `${Math.round(ms)} ms`;
      }).catch(() => { ui.ping.textContent = "-- ms"; });
    } else {
      state.ping = null;
      ui.ping.textContent = "-- ms";
    }
  }
  if (now - state.lastPeerUpdate > 1000) {
    state.lastPeerUpdate = now;
    updatePeerCount();
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.pow(.92, dt * 60);
    p.vy *= Math.pow(.92, dt * 60);
    if (p.life <= 0) particles.splice(i, 1);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.life -= dt;
    f.y -= 24 * dt;
    if (f.life <= 0) floaters.splice(i, 1);
  }
  for (let i = hitMarkers.length - 1; i >= 0; i--) {
    hitMarkers[i].life -= dt;
    if (hitMarkers[i].life <= 0) hitMarkers.splice(i, 1);
  }
}

function update(dt, now) {
  elapsed += dt;
  updatePlayer(dt, now);
  updateShards(now);
  updateProjectiles(dt);
  updateBuildings(dt);
  updateCapture(now, dt);
  updateParticles(dt);
  updateNetwork(now);
  camera.x = clamp(state.x - canvas.clientWidth / 2, 0, Math.max(0, WORLD.w - canvas.clientWidth));
  camera.y = clamp(state.y - canvas.clientHeight / 2, 0, Math.max(0, WORLD.h - canvas.clientHeight));
  camera.shake *= Math.pow(.06, dt);
  camera.shakeX = (Math.random() - .5) * camera.shake;
  camera.shakeY = (Math.random() - .5) * camera.shake;
  ui.radarCoords.textContent = `${String(Math.floor(state.x / WORLD.w * 999)).padStart(3, "0")} : ${String(Math.floor(state.y / WORLD.h * 999)).padStart(3, "0")}`;
  const availableShards = shards.filter((shard) => shard.active && dist2(shard, state) < 260 ** 2).length;
  ui.shardCount.textContent = `${availableShards} NEARBY`;
  const remaining = Math.max(0, ({ blaster: 190, scatter: 680, rail: 1040 }[state.weapon] - (now - state.lastShot)));
  ui.weaponCooldown.textContent = remaining > 0 ? `${(remaining / 1000).toFixed(1)}s` : "READY";
  ui.weaponCooldown.style.color = remaining > 0 ? "#ffbd52" : "#64f3c1";
  updateVitals();
}

function resize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
  const width = Math.max(1, Math.floor(canvas.clientWidth * ratio));
  const height = Math.max(1, Math.floor(canvas.clientHeight * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
}

function drawBackground(width, height) {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#0b1021");
  gradient.addColorStop(.55, "#11182e");
  gradient.addColorStop(1, "#080c1a");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * .53, height * .48, 5, width * .53, height * .48, Math.max(width, height) * .68);
  glow.addColorStop(0, "rgba(36,48,88,.25)");
  glow.addColorStop(1, "rgba(3,5,14,.62)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  ctx.strokeStyle = "rgba(116,142,205,.035)";
  ctx.lineWidth = 1;
  const grid = 100;
  for (let x = Math.floor(camera.x / grid) * grid; x < camera.x + width + grid; x += grid) {
    ctx.beginPath(); ctx.moveTo(x, camera.y); ctx.lineTo(x, camera.y + height); ctx.stroke();
  }
  for (let y = Math.floor(camera.y / grid) * grid; y < camera.y + height + grid; y += grid) {
    ctx.beginPath(); ctx.moveTo(camera.x, y); ctx.lineTo(camera.x + width, y); ctx.stroke();
  }
  for (const star of stars) {
    if (star.x < camera.x - 5 || star.x > camera.x + width + 5 || star.y < camera.y - 5 || star.y > camera.y + height + 5) continue;
    const twinkle = .65 + Math.sin(elapsed * 1.3 + star.phase) * .35;
    ctx.globalAlpha = star.a * twinkle;
    ctx.fillStyle = "#d9e8ff";
    ctx.fillRect(star.x, star.y, star.r, star.r);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawZones() {
  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    const controllingTeam = i === 0 ? solarPresence > voidPresence ? "solar" : voidPresence > solarPresence ? "void" : null : null;
    ctx.save();
    ctx.globalAlpha = i === 0 ? .7 : .36;
    const g = ctx.createRadialGradient(zone.x, zone.y, zone.r * .1, zone.x, zone.y, zone.r * 1.45);
    const color = controllingTeam ? teamColor(controllingTeam) : "#7084c5";
    g.addColorStop(0, `${color}12`);
    g.addColorStop(.8, `${color}09`);
    g.addColorStop(1, "rgba(70,90,150,0)");
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(zone.x, zone.y, zone.r * 1.45, 0, TAU); ctx.fill();
    ctx.setLineDash([6, 9]);
    ctx.strokeStyle = `${color}72`;
    ctx.lineWidth = i === 0 ? 2 : 1;
    ctx.beginPath(); ctx.arc(zone.x, zone.y, zone.r, elapsed * (i % 2 ? -.04 : .035), TAU + elapsed * .035); ctx.stroke();
    ctx.setLineDash([]);
    if (i === 0) {
      ctx.strokeStyle = "rgba(181,202,255,.15)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(zone.x, zone.y, zone.r * .64, 0, TAU); ctx.stroke();
      ctx.fillStyle = "rgba(188,204,238,.43)";
      ctx.font = "700 9px ui-sans-serif,system-ui";
      ctx.textAlign = "center";
      ctx.fillText("CORE CONTROL", zone.x, zone.y - zone.r - 14);
    } else {
      ctx.fillStyle = "rgba(161,180,220,.48)";
      ctx.font = "700 7px ui-sans-serif,system-ui";
      ctx.textAlign = "center";
      ctx.fillText(zone.name, zone.x, zone.y - zone.r - 9);
    }
    ctx.restore();
  }
}

function drawObstacles() {
  for (const obstacle of obstacles) {
    const gradient = ctx.createRadialGradient(obstacle.x - obstacle.r * .25, obstacle.y - obstacle.r * .3, 3, obstacle.x, obstacle.y, obstacle.r);
    gradient.addColorStop(0, "rgba(106,122,163,.25)");
    gradient.addColorStop(.7, "rgba(42,54,86,.48)");
    gradient.addColorStop(1, "rgba(18,26,47,.9)");
    ctx.save();
    ctx.shadowColor = "rgba(109,131,197,.16)";
    ctx.shadowBlur = 20;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(obstacle.x, obstacle.y, obstacle.r, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "rgba(155,176,224,.13)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    for (let i = 0; i < 5; i++) {
      const angle = i * 1.37 + obstacle.x;
      const r = obstacle.r * (.2 + (i % 3) * .17);
      ctx.fillStyle = "rgba(9,14,28,.26)";
      ctx.beginPath(); ctx.arc(obstacle.x + Math.cos(angle) * r, obstacle.y + Math.sin(angle) * r, 4 + i % 4, 0, TAU); ctx.fill();
    }
  }
}

function drawShards() {
  for (const shard of shards) {
    if (!shard.active) continue;
    const pulse = 1 + Math.sin(elapsed * 3 + shard.phase) * .13;
    ctx.save();
    ctx.translate(shard.x, shard.y);
    ctx.rotate(elapsed * .45 + shard.phase);
    ctx.shadowColor = "#ffcf63";
    ctx.shadowBlur = 17;
    ctx.fillStyle = "#ffcf63";
    ctx.globalAlpha = .8 + Math.sin(elapsed * 4 + shard.phase) * .18;
    ctx.beginPath();
    ctx.moveTo(0, -7 * pulse); ctx.lineTo(5 * pulse, 0); ctx.lineTo(0, 7 * pulse); ctx.lineTo(-5 * pulse, 0);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawBuildings(now) {
  for (const building of buildings.values()) {
    const color = teamColor(building.team);
    const enemy = building.team !== state.team;
    ctx.save();
    ctx.translate(building.x, building.y);
    ctx.rotate(building.type === "wall" ? building.angle : 0);
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = enemy ? "rgba(37,18,40,.88)" : "rgba(13,39,49,.86)";
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    if (building.type === "wall") {
      ctx.fillRect(-34, -9, 68, 18);
      ctx.strokeRect(-34, -9, 68, 18);
      ctx.fillStyle = `${color}88`;
      for (let n = -22; n < 30; n += 16) { ctx.fillRect(n, -6, 7, 12); }
    } else if (building.type === "turret") {
      ctx.beginPath(); ctx.arc(0, 0, 17, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.rotate(building.angle);
      ctx.fillStyle = color;
      ctx.fillRect(0, -3, 20, 6);
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
    } else {
      const pulse = 1 + Math.sin(now / 240 + building.x) * .08;
      ctx.beginPath(); ctx.arc(0, 0, 18 * pulse, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.stroke();
      ctx.fillStyle = color;
      ctx.fillRect(-2, -11, 4, 22); ctx.fillRect(-11, -2, 22, 4);
    }
    ctx.restore();
    const pct = clamp(building.hp / (building.maxHp || 150), 0, 1);
    ctx.fillStyle = "rgba(0,0,0,.5)";
    ctx.fillRect(building.x - 22, building.y - 30, 44, 3);
    ctx.fillStyle = color;
    ctx.fillRect(building.x - 22, building.y - 30, 44 * pct, 3);
  }
}

function drawShip(x, y, angle, team, isSelf, hp = 100, now = performance.now(), invulnerable = false) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  const color = teamColor(team);
  const flicker = invulnerable && Math.floor(now / 65) % 2 === 0;
  if (flicker) ctx.globalAlpha = .4;
  ctx.shadowColor = color;
  ctx.shadowBlur = isSelf ? 20 : 13;
  if (isSelf) {
    const thrust = Math.hypot(state.vx, state.vy) > 35;
    ctx.fillStyle = teamHot(team);
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(thrust ? -28 - Math.random() * 7 : -18, -5);
    ctx.lineTo(-16, 0);
    ctx.lineTo(thrust ? -28 - Math.random() * 7 : -18, 5);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = team === "solar" ? "#fff0ce" : "#d9fbff";
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(19, 0); ctx.lineTo(-11, -12); ctx.lineTo(-6, 0); ctx.lineTo(-11, 12);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.shadowBlur = 4;
  ctx.fillStyle = teamHot(team);
  ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-11, -5); ctx.lineTo(-8, 0); ctx.lineTo(-11, 5); ctx.closePath(); ctx.fill();
  ctx.restore();
  if (state.team && team !== state.team) {
    ctx.save();
    ctx.globalAlpha = .13;
    ctx.strokeStyle = "#ff687e";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, 22, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  if (isSelf || hp < 100) {
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,.48)";
    ctx.fillRect(x - 15, y - 25, 30, 3);
    ctx.fillStyle = teamColor(team);
    ctx.fillRect(x - 15, y - 25, 30 * clamp(hp / 100, 0, 1), 3);
    ctx.restore();
  }
  if (isSelf && now < state.invulnerableUntil) {
    ctx.save();
    ctx.strokeStyle = `rgba(186,239,255,${.35 + Math.sin(now / 35) * .16})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 24 + Math.sin(now / 75) * 2, 0, TAU); ctx.stroke();
    ctx.restore();
  }
}

function drawProjectiles() {
  for (const p of projectiles) {
    const trail = p.type === "rail" ? 32 : 12;
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = teamColor(p.team);
    ctx.globalAlpha = .38;
    ctx.lineWidth = p.type === "rail" ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - p.vx / Math.max(1, Math.hypot(p.vx, p.vy)) * trail, p.y - p.vy / Math.max(1, Math.hypot(p.vx, p.vy)) * trail);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.shadowColor = teamColor(p.team);
    ctx.shadowBlur = p.type === "rail" ? 17 : 10;
    ctx.fillStyle = p.type === "rail" ? "#eaffff" : teamColor(p.team);
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.type === "rail" ? 1.15 : 1), 0, TAU); ctx.fill();
    ctx.restore();
  }
}

function drawEffects() {
  for (const particle of particles) {
    ctx.save();
    ctx.globalAlpha = clamp(particle.life / particle.max, 0, 1);
    ctx.fillStyle = particle.color;
    ctx.shadowColor = particle.color;
    ctx.shadowBlur = 7;
    ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size, 0, TAU); ctx.fill();
    ctx.restore();
  }
  for (const floater of floaters) {
    ctx.save();
    ctx.globalAlpha = clamp(floater.life / floater.max, 0, 1);
    ctx.fillStyle = floater.color;
    ctx.shadowColor = floater.color;
    ctx.shadowBlur = 8;
    ctx.textAlign = "center";
    ctx.font = "800 10px ui-sans-serif,system-ui";
    ctx.fillText(floater.text, floater.x, floater.y);
    ctx.restore();
  }
  for (const marker of hitMarkers) {
    const alpha = clamp(marker.life / .35, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.7;
    ctx.beginPath(); ctx.arc(marker.x, marker.y, 16 - alpha * 3, -.65, .65); ctx.stroke();
    ctx.beginPath(); ctx.arc(marker.x, marker.y, 16 - alpha * 3, Math.PI - .65, Math.PI + .65); ctx.stroke();
    ctx.restore();
  }
}

function drawRadar() {
  if (!radarCtx || !radar.clientWidth) return;
  const ratio = Math.min(devicePixelRatio || 1, 1.5);
  const w = radar.clientWidth;
  const h = radar.clientHeight;
  if (radar.width !== Math.floor(w * ratio) || radar.height !== Math.floor(h * ratio)) {
    radar.width = Math.floor(w * ratio);
    radar.height = Math.floor(h * ratio);
  }
  radarCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
  radarCtx.clearRect(0, 0, w, h);
  radarCtx.fillStyle = "rgba(7,12,25,.75)";
  radarCtx.fillRect(0, 0, w, h);
  radarCtx.strokeStyle = "rgba(111,144,210,.12)";
  radarCtx.lineWidth = 1;
  radarCtx.beginPath(); radarCtx.moveTo(w / 2, 0); radarCtx.lineTo(w / 2, h); radarCtx.moveTo(0, h / 2); radarCtx.lineTo(w, h / 2); radarCtx.stroke();
  for (const zone of zones) {
    const x = zone.x / WORLD.w * w;
    const y = zone.y / WORLD.h * h;
    const r = zone.r / WORLD.w * w;
    radarCtx.strokeStyle = zone === zones[0] ? "rgba(80,232,255,.45)" : "rgba(116,142,205,.2)";
    radarCtx.beginPath(); radarCtx.arc(x, y, Math.max(2, r), 0, TAU); radarCtx.stroke();
  }
  for (const player of players.values()) {
    radarCtx.fillStyle = player.team === state.team ? teamColor(player.team) : "#ff6d8e";
    radarCtx.beginPath(); radarCtx.arc(player.x / WORLD.w * w, player.y / WORLD.h * h, 2.5, 0, TAU); radarCtx.fill();
  }
  radarCtx.fillStyle = "#fff";
  radarCtx.shadowColor = teamColor(state.team);
  radarCtx.shadowBlur = 8;
  radarCtx.beginPath(); radarCtx.arc(state.x / WORLD.w * w, state.y / WORLD.h * h, 3, 0, TAU); radarCtx.fill();
}

function render(now) {
  resize();
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  drawBackground(width, height);
  ctx.save();
  ctx.translate(-camera.x + camera.shakeX, -camera.y + camera.shakeY);
  drawZones();
  drawObstacles();
  drawShards();
  drawBuildings(now);
  drawProjectiles();
  for (const player of players.values()) {
    const age = now - player.updated;
    if (age > 9000) continue;
    const fade = clamp(1 - age / 9000, 0, 1);
    ctx.save(); ctx.globalAlpha = fade;
    drawShip(player.x, player.y, player.angle, player.team, false, player.hp, now);
    ctx.restore();
    ctx.save();
    ctx.fillStyle = "#dbe6ff";
    ctx.globalAlpha = fade * .78;
    ctx.textAlign = "center";
    ctx.font = "700 8px ui-sans-serif,system-ui";
    ctx.fillText(player.name, player.x, player.y - 34);
    ctx.restore();
  }
  drawShip(state.x, state.y, state.angle, state.team, true, state.hp, now, now < state.invulnerableUntil);
  drawEffects();
  ctx.restore();
  drawRadar();
}

function frame(now) {
  const dt = Math.min(.04, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  update(dt, now);
  render(now);
  requestAnimationFrame(frame);
}

function sendChat(text) {
  const content = text.trim().slice(0, 100);
  if (!content) return;
  addChat(state.name, content, state.team, null);
  safeSend(state.actions?.chat, { name: state.name, text: content, team: state.team });
}

function setupInput() {
  window.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
    if (typing) {
      if (event.key === "Escape") target.blur();
      return;
    }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) event.preventDefault();
    keys.add(event.code);
    if (event.repeat) return;
    if (event.code === "KeyB" || event.code === "KeyE") openBuildMenu();
    if (event.code === "Digit1") chooseWeapon("blaster");
    if (event.code === "Digit2") chooseWeapon("scatter");
    if (event.code === "Digit3") chooseWeapon("rail");
    if (event.code === "Enter") { event.preventDefault(); ui.chatInput.focus(); }
    if (event.code === "Escape") { closeBuildMenu(); state.buildMode = null; ui.help.classList.add("hidden"); }
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => { keys.clear(); mouse.down = false; state.fireHeld = false; });
  canvas.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button === 2) {
      chooseWeapon(({ blaster: "scatter", scatter: "rail", rail: "blaster" })[state.weapon]);
      return;
    }
    if (event.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
    if (state.buildMode) {
      if (placeBuilding(mouse.x, mouse.y)) return;
    }
    mouse.down = true;
  });
  window.addEventListener("pointerup", (event) => { if (event.button === 0) mouse.down = false; });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  document.querySelectorAll(".weapon").forEach((button) => button.addEventListener("click", () => chooseWeapon(button.dataset.weapon)));
  $("#team-switch").addEventListener("click", switchTeam);
  $("#sound-toggle").addEventListener("click", () => {
    soundOn = !soundOn;
    $("#sound-toggle").textContent = soundOn ? "♫" : "♪";
    toast(soundOn ? "Synth audio enabled." : "Synth audio muted.");
    if (soundOn) playTone("build", 420);
  });
  $("#help-toggle").addEventListener("click", () => ui.help.classList.toggle("hidden"));
  $("#help-close").addEventListener("click", () => ui.help.classList.add("hidden"));
  $("#build-close").addEventListener("click", closeBuildMenu);
  document.querySelectorAll(".build-option").forEach((button) => button.addEventListener("click", () => selectBuild(button.dataset.build)));
  $("#room-button").addEventListener("click", () => {
    const roomId = prompt("Enter a private room code (letters, numbers, - or _):", state.roomId);
    if (roomId === null) return;
    const cleaned = roomId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
    if (!cleaned) { toast("Room code cannot be empty.", true); return; }
    if (cleaned !== state.roomId) connectRoom(cleaned);
  });
  $("#invite-button").addEventListener("click", async () => {
    const url = new URL(location.href);
    url.searchParams.set("room", state.roomId);
    try {
      await navigator.clipboard.writeText(url.href);
      toast("Invite link copied. Drop into the sector!");
    } catch (error) {
      console.warn("Clipboard unavailable", error);
      prompt("Copy this sector invite:", url.href);
    }
  });
  $("#chat-form").addEventListener("submit", (event) => {
    event.preventDefault();
    sendChat(ui.chatInput.value);
    ui.chatInput.value = "";
    ui.chatInput.blur();
  });
  $("#touch-toggle").addEventListener("click", () => {
    ui.touch.classList.toggle("hidden");
    $("#touch-toggle").classList.toggle("active");
  });
  $("#touch-build").addEventListener("click", openBuildMenu);
  $("#touch-dash").addEventListener("pointerdown", () => dash(performance.now()));
  $("#touch-weapon").addEventListener("click", () => chooseWeapon(({ blaster: "scatter", scatter: "rail", rail: "blaster" })[state.weapon]));
  $("#touch-fire").addEventListener("pointerdown", () => { state.fireHeld = true; });
  $("#touch-fire").addEventListener("pointerup", () => { state.fireHeld = false; });
  $("#touch-fire").addEventListener("pointercancel", () => { state.fireHeld = false; });
  setupStick($("#move-stick"), (x, y) => { touchInput.moveX = x; touchInput.moveY = y; });
  setupStick($("#aim-stick"), (x, y) => {
    if (Math.hypot(x, y) > .12) {
      state.angle = Math.atan2(y, x);
      touchInput.aiming = true;
    } else {
      touchInput.aiming = false;
    }
  });
  window.addEventListener("gamepadconnected", (event) => {
    state.gamepadSeen = true;
    toast(`Gamepad ready: ${event.gamepad.id.slice(0, 35)}`);
  });
}

const touchInput = { moveX: 0, moveY: 0, aiming: false };

function setupStick(root, onMove) {
  const knob = root.querySelector(".stick-base b");
  let pointer = null;
  let rect = null;
  const updateStick = (event) => {
    if (pointer !== event.pointerId) return;
    rect ||= root.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const radius = rect.width * .34;
    const dx = event.clientX - centerX;
    const dy = event.clientY - centerY;
    const length = Math.hypot(dx, dy);
    const scale = length > radius ? radius / length : 1;
    const x = dx * scale / radius;
    const y = dy * scale / radius;
    knob.style.left = `calc(50% + ${dx * scale}px)`;
    knob.style.top = `calc(50% + ${dy * scale}px)`;
    onMove(x, y);
  };
  root.addEventListener("pointerdown", (event) => {
    pointer = event.pointerId;
    rect = root.getBoundingClientRect();
    root.setPointerCapture(pointer);
    updateStick(event);
  });
  root.addEventListener("pointermove", updateStick);
  const release = (event) => {
    if (pointer !== event.pointerId) return;
    pointer = null;
    rect = null;
    knob.style.left = "50%";
    knob.style.top = "50%";
    onMove(0, 0);
  };
  root.addEventListener("pointerup", release);
  root.addEventListener("pointercancel", release);
}

function getInput() {
  let mx = 0;
  let my = 0;
  if (keys.has("KeyW") || keys.has("ArrowUp")) my -= 1;
  if (keys.has("KeyS") || keys.has("ArrowDown")) my += 1;
  if (keys.has("KeyA") || keys.has("ArrowLeft")) mx -= 1;
  if (keys.has("KeyD") || keys.has("ArrowRight")) mx += 1;
  if (Math.hypot(touchInput.moveX, touchInput.moveY) > 0) {
    mx = touchInput.moveX;
    my = touchInput.moveY;
  }

  let gpAim = null;
  let gpFire = false;
  let gpBoost = false;
  const gamepads = navigator.getGamepads?.() || [];
  for (const pad of gamepads) {
    if (!pad || !pad.connected) continue;
    const lx = pad.axes[0] || 0;
    const ly = pad.axes[1] || 0;
    const rx = pad.axes[2] || 0;
    const ry = pad.axes[3] || 0;
    if (Math.hypot(lx, ly) > .16) { mx = lx; my = ly; }
    if (Math.hypot(rx, ry) > .2) gpAim = Math.atan2(ry, rx);
    if (pad.buttons[7]?.pressed || pad.buttons[0]?.pressed) gpFire = true;
    if (pad.buttons[1]?.pressed || pad.buttons[4]?.pressed) gpBoost = true;
    if (!state.gamepadSeen) {
      state.gamepadSeen = true;
      toast(`Gamepad connected: ${pad.id.slice(0, 35)}`);
    }
    break;
  }
  if (!touchInput.aiming) {
    if (gpAim === null) {
      const target = screenToWorld(mouse.x, mouse.y);
      state.angle = Math.atan2(target.y - state.y, target.x - state.x);
    } else state.angle = gpAim;
  }
  if (mx && my) { const len = Math.hypot(mx, my); mx /= Math.max(1, len); my /= Math.max(1, len); }
  return { mx, my, firing: mouse.down || state.fireHeld || gpFire, boosting: gpBoost };
}

function initialize() {
  const params = new URLSearchParams(location.search);
  const requestedRoom = params.get("room");
  state.roomId = requestedRoom ? requestedRoom.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40) || ROOM_DEFAULT : ROOM_DEFAULT;
  const spawn = spawnPosition(null);
  state.x = spawn.x;
  state.y = spawn.y;
  initializeShards();
  loadBuildings();
  setupInput();
  resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(document.querySelector(".game-shell"));
  window.addEventListener("resize", resize);
  connectRoom(state.roomId);
  requestAnimationFrame((time) => { lastFrame = time; requestAnimationFrame(frame); });
}

initialize();
