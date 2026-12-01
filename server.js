"use strict";

const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");
const GameEngine = require("./public/engine.js");

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer);
const rooms = new Map();
const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

app.get("/health", (_request, response) => response.status(200).send("OK"));
app.use(express.static(path.join(__dirname, "public"), { index: "index.html" }));

function createCode() {
  let code;
  do {
    code = Array.from({ length: 4 }, () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function emitState(room) {
  room.sockets.forEach((socket, player) => {
    if (!socket) return;
    socket.emit("game:state", {
      code: room.code,
      game: GameEngine.snapshotFor(room.game, player),
      player,
      connected: room.sockets.map(Boolean)
    });
  });
}

function leaveRoom(socket, room) {
  if (!room) return;
  const index = room.sockets.indexOf(socket);
  if (index === -1) return;
  room.sockets[index] = null;
  room.game.players[index].connected = false;
  socket.leave(room.code);
  if (room.sockets.every((player) => !player)) {
    clearInterval(room.timer);
    rooms.delete(room.code);
  } else if (room.game.mode === "coop") {
    if (!room.game.aiPlayers.includes(index)) room.game.aiPlayers.push(index);
    room.game.players[index].connected = false;
    emitState(room);
  } else {
    const remaining = room.sockets[0] ? 0 : 1;
    room.game.winner = room.game.players[remaining].team;
    room.game.status = "finished";
    emitState(room);
  }
}

io.on("connection", (socket) => {
  socket.on("room:create", (setup, reply) => {
    if (typeof setup === "function") {
      reply = setup;
      setup = {};
    }
    setup = setup && typeof setup === "object" ? setup : { mapId: typeof setup === "string" ? setup : "frontier" };
    if (socket.data.room) leaveRoom(socket, socket.data.room);
    const room = {
      code: createCode(),
      game: GameEngine.createGame({
        mode: setup.mode,
        mapId: setup.mapId,
        factions: setup.factions,
        bossDifficulty: setup.bossDifficulty
      }),
      sockets: [socket, null],
      ticks: 0,
      aiElapsed: 0,
      timer: null
    };
    socket.data.room = room;
    socket.data.player = 0;
    rooms.set(room.code, room);
    socket.join(room.code);
    if (typeof reply === "function") reply({ ok: true, code: room.code, player: 0, game: GameEngine.snapshotFor(room.game, 0) });
    emitState(room);
  });

  socket.on("room:join", (request, reply) => {
    const rawCode = typeof request === "string" ? request : request && request.code;
    const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
    const room = rooms.get(code);
    if (!room) {
      if (typeof reply === "function") reply({ ok: false, error: "Room not found. Check the code and try again." });
      return;
    }
    if (room.game.status === "finished") {
      if (typeof reply === "function") reply({ ok: false, error: "That match has already ended." });
      return;
    }
    if (room.sockets.includes(socket)) {
      if (typeof reply === "function") reply({ ok: false, error: "You are already in that room." });
      return;
    }
    if (room.sockets[1]) {
      if (typeof reply === "function") reply({ ok: false, error: "That room is already full." });
      return;
    }
    if (socket.data.room) leaveRoom(socket, socket.data.room);
    room.sockets[1] = socket;
    room.game.aiPlayers = room.game.aiPlayers.filter((playerId) => playerId !== 1);
    room.game.status = "playing";
    room.game.players[1].connected = true;
    if (request && typeof request === "object" && GameEngine.FACTIONS[request.faction]) {
      room.game.players[1].faction = request.faction;
      room.game.buildings.filter((building) => building.player === 1).forEach((building) => { building.faction = request.faction; });
      room.game.units.filter((unit) => unit.player === 1).forEach((unit) => {
        const healthRatio = unit.hp / unit.maxHp;
        unit.maxHp = GameEngine.unitSpec(room.game, 1, unit.type).health;
        unit.hp = Math.max(1, Math.round(unit.maxHp * healthRatio));
      });
    }
    socket.data.room = room;
    socket.data.player = 1;
    socket.join(room.code);
    room.timer = setInterval(() => {
      GameEngine.step(room.game, 0.1);
      room.ticks += 1;
      room.aiElapsed += 0.1;
      const aiInterval = room.game.bossDifficulty === "brutal" ? 0.55 : room.game.bossDifficulty === "hard" ? 0.9 : 1.3;
      if (room.aiElapsed >= aiInterval) {
        room.aiElapsed = 0;
        room.game.aiPlayers.forEach((aiPlayer) => {
          if (room.game.mode === "coop" && aiPlayer === 2) GameEngine.bossAction(room.game);
          else GameEngine.botAction(room.game, aiPlayer);
        });
      }
      if (room.ticks % 3 === 0) emitState(room);
      if (room.game.status === "finished") {
        clearInterval(room.timer);
        emitState(room);
      }
    }, 100);
    if (typeof reply === "function") reply({ ok: true, code: room.code, player: 1, game: GameEngine.snapshotFor(room.game, 1) });
    emitState(room);
  });

  socket.on("game:action", (action, reply) => {
    const room = socket.data.room;
    const player = socket.data.player;
    if (!room || room.game.status !== "playing") {
      if (typeof reply === "function") reply({ ok: false, error: "The match is not active." });
      return;
    }
    if (room.game.players[player].eliminated) {
      if (typeof reply === "function") reply({ ok: false, error: "Your faction has been eliminated." });
      return;
    }
    let result = false;
    if (action && action.type === "move") result = GameEngine.orderUnits(room.game, player, action.unitIds, action.x, action.y);
    if (action && action.type === "tower") result = GameEngine.buildTower(room.game, player, action.x, action.y);
    if (action && action.type === "building") result = GameEngine.buildBuilding(room.game, player, action.x, action.y, action.buildingType);
    if (action && action.type === "train") result = GameEngine.spawnUnit(room.game, player, action.unitType, action.factoryId);
    if (action && action.type === "upgrade") result = GameEngine.upgradeTower(room.game, player, action.towerId);
    if (action && action.type === "research") result = GameEngine.research(room.game, player, action.technology);
    const accepted = result !== false;
    if (typeof reply === "function") {
      reply({
        ok: accepted,
        error: accepted ? null : "Invalid command, unavailable technology, or not enough gold.",
        unitId: action && action.type === "train" && accepted ? result : null
      });
    }
    if (accepted) emitState(room);
  });

  socket.on("disconnect", () => {
    const room = socket.data.room;
    if (room) leaveRoom(socket, room);
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, "0.0.0.0", () => {
  console.log(`Hex-Siege listening on 0.0.0.0:${PORT}`);
});
