const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
});

app.use(express.static(path.join(__dirname, "public")));

const MAX_PLAYERS = 10;

// Campeones (podés agregar más sin problema)
const CHAMPIONS = [
  "Aatrox",
  "Ahri",
  "Akali",
  "Akshan",
  "Alistar",
  "Amumu",
  "Anivia",
  "Annie",
  "Aphelios",
  "Ashe",
  "Aurelion Sol",
  "Azir",
  "Bard",
  "Bel'Veth",
  "Blitzcrank",
  "Brand",
  "Braum",
  "Briar",
  "Caitlyn",
  "Camille",
  "Cassiopeia",
  "Cho'Gath",
  "Corki",
  "Darius",
  "Diana",
  "Dr. Mundo",
  "Draven",
  "Ekko",
  "Elise",
  "Evelynn",
  "Ezreal",
  "Fiddlesticks",
  "Fiora",
  "Fizz",
  "Galio",
  "Gangplank",
  "Garen",
  "Gnar",
  "Gragas",
  "Graves",
  "Gwen",
  "Hecarim",
  "Heimerdinger",
  "Illaoi",
  "Irelia",
  "Ivern",
  "Janna",
  "Jarvan IV",
  "Jax",
  "Jayce",
  "Jhin",
  "Jinx",
  "Kai'Sa",
  "Kalista",
  "Karma",
  "Karthus",
  "Kassadin",
  "Katarina",
  "Kayle",
  "Kayn",
  "Kennen",
  "Kha'Zix",
  "Kindred",
  "Kled",
  "Kog'Maw",
  "LeBlanc",
  "Lee Sin",
  "Leona",
  "Lillia",
  "Lissandra",
  "Lucian",
  "Lulu",
  "Lux",
  "Malphite",
  "Malzahar",
  "Maokai",
  "Master Yi",
  "Milio",
  "Miss Fortune",
  "Mordekaiser",
  "Morgana",
  "Nami",
  "Nasus",
  "Nautilus",
  "Neeko",
  "Nidalee",
  "Nilah",
  "Nocturne",
  "Nunu & Willump",
  "Olaf",
  "Orianna",
  "Ornn",
  "Pantheon",
  "Poppy",
  "Pyke",
  "Qiyana",
  "Quinn",
  "Rakan",
  "Rammus",
  "Rek'Sai",
  "Rell",
  "Renata Glasc",
  "Renekton",
  "Rengar",
  "Riven",
  "Rumble",
  "Ryze",
  "Samira",
  "Sejuani",
  "Senna",
  "Seraphine",
  "Sett",
  "Shaco",
  "Shen",
  "Shyvana",
  "Singed",
  "Sion",
  "Sivir",
  "Skarner",
  "Sona",
  "Soraka",
  "Swain",
  "Sylas",
  "Syndra",
  "Tahm Kench",
  "Taliyah",
  "Talon",
  "Taric",
  "Teemo",
  "Thresh",
  "Tristana",
  "Trundle",
  "Tryndamere",
  "Twisted Fate",
  "Twitch",
  "Udyr",
  "Urgot",
  "Varus",
  "Vayne",
  "Veigar",
  "Vel'Koz",
  "Vex",
  "Vi",
  "Viego",
  "Viktor",
  "Vladimir",
  "Volibear",
  "Warwick",
  "Wukong",
  "Xayah",
  "Xerath",
  "Xin Zhao",
  "Yasuo",
  "Yone",
  "Yorick",
  "Yuumi",
  "Yunara",
  "Zac",
  "Zed",
  "Zeri",
  "Ziggs",
  "Zilean",
  "Zoe",
  "Zyra",
];

// ====== Estado en memoria (una sola partida) ======
const state = {
  hostId: null,
  players: new Map(), // socketId -> { name, isImpostor:false, roleAssigned:false, vote:null, connected:true }
  phase: "lobby", // "lobby" | "roles" | "voting" | "results"
  impostorCount: 1,
  champion: null,
  votes: new Map(), // voterId -> targetId
};

// ====== Helpers ======
function broadcastState() {
  const playersArr = Array.from(state.players.entries()).map(([id, p]) => ({
    id,
    name: p.name,
    connected: p.connected,
  }));
  io.emit("state:update", {
    hostId: state.hostId,
    players: playersArr,
    phase: state.phase,
    impostorCount: state.impostorCount,
  });
}

function pickChampion() {
  return CHAMPIONS[Math.floor(Math.random() * CHAMPIONS.length)];
}

function pickImpostors(n) {
  const ids = Array.from(state.players.keys());
  const pool = [...ids];
  const chosen = [];
  for (let i = 0; i < n && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen;
}

function isHost(socket) {
  return socket.id === state.hostId;
}

function assignNewHostIfNeeded() {
  if (!state.hostId || !state.players.get(state.hostId)?.connected) {
    const first = Array.from(state.players.entries()).find(
      ([, p]) => p.connected
    );
    state.hostId = first ? first[0] : null;
  }
}

// ====== Lógica principal Socket.IO ======
io.on("connection", (socket) => {
  // Alguien se conecta; no se registra hasta que mande su nombre
  socket.emit("hello");

  socket.on("player:join", (name) => {
    if (state.players.size >= MAX_PLAYERS && !state.players.has(socket.id)) {
      socket.emit("error:msg", "La partida está llena (máx. 10).");
      return;
    }
    // Registrar/actualizar jugador
    state.players.set(socket.id, {
      name: String(name || "Jugador").slice(0, 20),
      isImpostor: false,
      roleAssigned: false,
      vote: null,
      connected: true,
    });

    // Si no hay host, este pasa a ser host
    if (!state.hostId) state.hostId = socket.id;

    broadcastState();
  });

  socket.on("host:set-impostors", (count) => {
    if (!isHost(socket)) return;
    const n = Math.max(1, Math.min(Number(count) || 1, 3)); // límite sano
    state.impostorCount = n;
    broadcastState();
  });

  socket.on("host:start", () => {
    if (!isHost(socket)) return;

    // Validaciones
    const alivePlayers = Array.from(state.players.entries()).filter(
      ([, p]) => p.connected
    );
    if (alivePlayers.length < 3) {
      socket.emit("error:msg", "Se necesitan al menos 3 jugadores conectados.");
      return;
    }
    if (state.impostorCount >= alivePlayers.length) {
      socket.emit(
        "error:msg",
        "Los impostores deben ser menos que los jugadores."
      );
      return;
    }

    // Reset de rondas previas
    state.votes.clear();
    state.players.forEach((p) => {
      p.isImpostor = false;
      p.roleAssigned = false;
      p.vote = null;
    });

    // Elegir campeón e impostores
    state.champion = pickChampion();
    const impostorIds = pickImpostors(state.impostorCount);
    impostorIds.forEach((id) => {
      const pl = state.players.get(id);
      if (pl) pl.isImpostor = true;
    });

    state.phase = "roles";

    // Enviar rol privado
    state.players.forEach((p, id) => {
      const target = io.sockets.sockets.get(id);
      if (target && p.connected) {
        if (p.isImpostor) {
          target.emit("role:assign", { role: "IMPOSTOR", hint: null });
        } else {
          target.emit("role:assign", { role: "CAMPION", hint: state.champion });
        }
        p.roleAssigned = true;
      }
    });

    broadcastState();
  });

  socket.on("host:begin-voting", () => {
    if (!isHost(socket)) return;
    if (state.phase !== "roles") return;
    state.phase = "voting";
    state.votes.clear();
    state.players.forEach((p) => (p.vote = null));
    broadcastState();
    io.emit("voting:open");
  });

  socket.on("vote:cast", (targetId) => {
    if (state.phase !== "voting") return;
    const voter = state.players.get(socket.id);
    const target = state.players.get(targetId);
    if (!voter || !voter.connected) return;
    if (!target || !target.connected) return;

    state.votes.set(socket.id, targetId);
    voter.vote = targetId;
    io.to(socket.id).emit("vote:ack", targetId);

    // Broadcast liviano de conteo (sin detalles)
    const total = Array.from(state.players.values()).filter(
      (p) => p.connected
    ).length;
    const received = state.votes.size;
    io.emit("voting:progress", { received, total });
  });

  socket.on("host:reveal", () => {
    if (!isHost(socket)) return;
    if (state.phase !== "voting") return;

    // Conteo de votos
    const tally = {};
    state.votes.forEach((targetId) => {
      tally[targetId] = (tally[targetId] || 0) + 1;
    });

    // Encontrar más votado (si empate, ninguno expulsado)
    let topId = null;
    let topVotes = 0;
    let tie = false;
    for (const [pid, count] of Object.entries(tally)) {
      if (count > topVotes) {
        topId = pid;
        topVotes = count;
        tie = false;
      } else if (count === topVotes && count > 0) {
        tie = true;
      }
    }

    // Resultado
    let expelled = null;
    let impostors = [];
    state.players.forEach((p, id) => {
      if (p.isImpostor) impostors.push({ id, name: p.name });
    });

    if (!tie && topId && state.players.get(topId)?.connected) {
      expelled = { id: topId, name: state.players.get(topId).name };
    }

    const expelledIsImpostor = expelled
      ? state.players.get(expelled.id)?.isImpostor === true
      : false;

    state.phase = "results";

    io.emit("results:show", {
      votes: Array.from(state.votes.entries()).map(([voterId, targetId]) => ({
        voterId,
        voterName: state.players.get(voterId)?.name || "¿?",
        targetId,
        targetName: state.players.get(targetId)?.name || "¿?",
      })),
      expelled,
      impostors,
      expelledIsImpostor,
      champion: state.champion,
    });

    broadcastState();
  });

  socket.on("host:reset", () => {
    if (!isHost(socket)) return;

    state.phase = "lobby";
    state.champion = null;
    state.votes.clear();
    state.players.forEach((p) => {
      p.isImpostor = false;
      p.roleAssigned = false;
      p.vote = null;
    });

    broadcastState();
    io.emit("game:reset");
  });

  socket.on("disconnect", () => {
    const player = state.players.get(socket.id);
    if (player) {
      player.connected = false;
      // Si nadie conectado, limpiar todo
      const anyConnected = Array.from(state.players.values()).some(
        (p) => p.connected
      );
      if (!anyConnected) {
        state.players.clear();
        state.hostId = null;
        state.phase = "lobby";
        state.champion = null;
        state.votes.clear();
      } else {
        if (socket.id === state.hostId) {
          assignNewHostIfNeeded();
        }
      }
      broadcastState();
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log("Servidor escuchando en http://localhost:" + PORT);
});
