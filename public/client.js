const socket = io();

// DOM refs
const joinCard = document.getElementById("joinCard");
const lobbyCard = document.getElementById("lobbyCard");
const nameInput = document.getElementById("nameInput");
const joinBtn = document.getElementById("joinBtn");

const phaseEl = document.getElementById("phase");
const hostNameEl = document.getElementById("hostName");
const impostorCountEl = document.getElementById("impostorCount");
const hostControls = document.getElementById("hostControls");

const impostorSelect = document.getElementById("impostorSelect");
const startBtn = document.getElementById("startBtn");
const beginVotingBtn = document.getElementById("beginVotingBtn");
const revealBtn = document.getElementById("revealBtn");
const resetBtn = document.getElementById("resetBtn");

const playersEl = document.getElementById("players");
const roleBox = document.getElementById("roleBox");
const roleText = document.getElementById("roleText");
const hintText = document.getElementById("hintText");

const votingBox = document.getElementById("votingBox");
const voteTargets = document.getElementById("voteTargets");
const voteProgress = document.getElementById("voteProgress");

const resultsBox = document.getElementById("resultsBox");
const resultsEl = document.getElementById("results");

let meId = null;
let currentState = null;

// ===== UI helpers =====
function show(el, on = true) {
  el.style.display = on ? "" : "none";
}
function badge(text) {
  const s = document.createElement("span");
  s.className = "badge";
  s.textContent = text;
  return s;
}
function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

// ===== Join flow =====
joinBtn.addEventListener("click", () => {
  const name = (nameInput.value || "").trim();
  if (!name) {
    alert("Poné tu nombre");
    return;
  }
  socket.emit("player:join", name);
  show(joinCard, false);
  show(lobbyCard, true);
});

// ===== Host controls =====
impostorSelect.addEventListener("change", () => {
  socket.emit("host:set-impostors", Number(impostorSelect.value));
});
startBtn.addEventListener("click", () => socket.emit("host:start"));
beginVotingBtn.addEventListener("click", () =>
  socket.emit("host:begin-voting")
);
revealBtn.addEventListener("click", () => socket.emit("host:reveal"));
resetBtn.addEventListener("click", () => {
  if (confirm("¿Seguro que querés reiniciar la partida?")) {
    socket.emit("host:reset");
  }
});

// ===== Sockets =====
socket.on("hello", () => {
  // Guardar mi id
  meId = socket.id;
});

socket.on("state:update", (s) => {
  currentState = s;

  phaseEl.textContent = s.phase;
  impostorCountEl.textContent = s.impostorCount;

  // Host name
  const host =
    (s.players.find((p) => p.id === s.hostId) || { name: "-" }).name || "-";
  hostNameEl.textContent = host;

  // Controles del host visibles solo si soy host
  show(hostControls, s.hostId === meId);

  // Sincronizar select de impostores
  impostorSelect.value = String(s.impostorCount);

  // Lista de jugadores
  clear(playersEl);
  s.players.forEach((p) => {
    const item = document.createElement("span");
    item.className = "badge" + (p.id === meId ? " me" : "");
    item.textContent = p.name + (p.connected ? "" : " (desconectado)");
    playersEl.appendChild(item);
  });

  // Mostrar/ocultar secciones según fase
  if (s.phase === "lobby") {
    show(roleBox, false);
    show(votingBox, false);
    show(resultsBox, false);
  }
  if (s.phase === "roles") {
    show(votingBox, false);
    show(resultsBox, false);
  }
  if (s.phase === "voting") {
    show(votingBox, true);
    show(resultsBox, false);
  }
  if (s.phase === "results") {
    show(votingBox, false);
    show(resultsBox, true);
  }
});

socket.on("role:assign", ({ role, hint }) => {
  show(roleBox, true);
  if (role === "IMPOSTOR") {
    roleText.innerHTML = `<span class="warn">Sos IMPOSTOR 😈</span>`;
    hintText.textContent = "Tu objetivo: disimular. No sabés el campeón.";
  } else {
    roleText.innerHTML = `Rol: Jugador normal`;
    hintText.innerHTML = `Campeón secreto: <strong>${hint}</strong>`;
  }
});

socket.on("voting:open", () => {
  // Construir botones de votación
  if (!currentState) return;
  buildVoteTargets(currentState.players);
  voteProgress.textContent = "Votación abierta. Elegí a quién expulsar.";
});

socket.on("vote:ack", (targetId) => {
  const btns = voteTargets.querySelectorAll("button");
  btns.forEach((b) => (b.disabled = true));
  voteProgress.textContent = "Voto registrado. Esperando al resto…";
});

socket.on("voting:progress", ({ received, total }) => {
  voteProgress.textContent = `Votos recibidos: ${received}/${total}`;
});

socket.on("results:show", (data) => {
  show(resultsBox, true);
  clear(resultsEl);

  const h = document.createElement("div");
  h.innerHTML = `
    <p>Campeón secreto: <strong>${data.champion}</strong></p>
    <p>Impostores: ${data.impostors
      .map((i) => `<span class="badge">${i.name}</span>`)
      .join(" ")}</p>
  `;
  resultsEl.appendChild(h);

  const voted = document.createElement("div");
  voted.innerHTML = `<p class="section-title">Votos</p>`;
  data.votes.forEach((v) => {
    const p = document.createElement("p");
    p.textContent = `${v.voterName} → ${v.targetName}`;
    voted.appendChild(p);
  });
  resultsEl.appendChild(voted);

  const outcome = document.createElement("p");
  if (!data.expelled) {
    outcome.innerHTML = `<strong class="warn">Hubo empate o nadie fue expulsado.</strong>`;
  } else if (data.expelledIsImpostor) {
    outcome.innerHTML = `<strong class="success">${data.expelled.name} fue expulsado y era IMPOSTOR. ¡Gana el equipo!</strong>`;
  } else {
    outcome.innerHTML = `<strong class="err">${data.expelled.name} fue expulsado pero NO era impostor. 😵</strong>`;
  }
  resultsEl.appendChild(outcome);
});

socket.on("game:reset", () => {
  show(roleBox, false);
  show(votingBox, false);
  show(resultsBox, false);
  clear(voteTargets);
  voteProgress.textContent = "Esperando…";
  roleText.textContent = "";
  hintText.textContent = "";
});

socket.on("error:msg", (msg) => alert(msg));

// ===== Vote UI =====
function buildVoteTargets(players) {
  clear(voteTargets);
  players
    .filter((p) => p.id !== meId) // no votarse a uno mismo (si querés permitir, borrá esta línea)
    .forEach((p) => {
      const btn = document.createElement("button");
      btn.textContent = p.name;
      btn.addEventListener("click", () => {
        if (confirm(`¿Votar a ${p.name}?`)) {
          socket.emit("vote:cast", p.id);
        }
      });
      voteTargets.appendChild(btn);
    });
}
