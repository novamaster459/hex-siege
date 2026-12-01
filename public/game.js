(function () {
  "use strict";

  const canvas = document.getElementById("board");
  const context = canvas.getContext("2d");
  const boardViewport = document.getElementById("board-viewport");
  const lobby = document.getElementById("lobby");
  const gameView = document.getElementById("game");
  const modal = document.getElementById("result-modal");
  const createButton = document.getElementById("create-button");
  const joinButton = document.getElementById("join-button");
  const roomInput = document.getElementById("room-code");
  const mapSelect = document.getElementById("map-select");
  const modeSelect = document.getElementById("mode-select");
  const factionSelect = document.getElementById("faction-select");
  const allyFactionSelect = document.getElementById("ally-faction-select");
  const bossFactionSelect = document.getElementById("boss-faction-select");
  const bossDifficultySelect = document.getElementById("boss-difficulty");
  const lobbyMessage = document.getElementById("lobby-message");
  const gameMessage = document.getElementById("game-message");
  const offlineNotice = document.getElementById("offline-notice");
  const unitPicker = document.getElementById("unit-picker");
  const buildPicker = document.getElementById("build-picker");
  const techPicker = document.getElementById("tech-picker");
  const unitOptions = document.getElementById("unit-options");
  const buildingOptions = document.getElementById("building-options");
  const researchOptions = document.getElementById("research-options");
  const menus = { units: unitPicker, buildings: buildPicker, research: techPicker };

  const HALF_TILE_WIDTH = 12;
  const HALF_TILE_HEIGHT = 7.2;
  const MAP_MARGIN = 16;
  const MAP_WIDTH = GameEngine.SIZE * HALF_TILE_WIDTH * 2 + MAP_MARGIN * 2;
  const MAP_HEIGHT = GameEngine.SIZE * HALF_TILE_HEIGHT * 2 + MAP_MARGIN * 2;
  const TERRAIN_COLORS = {
    plain: ["#263840", "#22343b"],
    forest: ["#31563e", "#294b37"],
    ridge: ["#535c5e", "#485253"],
    river: ["#286a79", "#245d6c"],
    bridge: ["#9a774e", "#826543"],
    highland: ["#756544", "#66583b"]
  };

  let socket = null;
  let currentGame = null;
  let player = 0;
  let local = false;
  let selectedIds = new Set();
  let selectedStructure = null;
  const controlGroups = Array.from({ length: 9 }, () => []);
  let assigningGroup = false;
  let placement = null;
  let frame = 0;
  let lastFrameTime = 0;
  let botActionTime = 0;
  let menuStateKey = "";
  let audioContext = null;
  let spaceDown = false;
  let panStart = null;
  let touchStart = null;

  function audio(type) {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audioContext = audioContext || new AudioContext();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type === "hit" ? "triangle" : "sine";
      oscillator.frequency.value = type === "hit" ? 180 : 520;
      gain.gain.setValueAtTime(0.055, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + 0.12);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + 0.12);
    } catch (error) {
      console.warn("Audio playback is unavailable.", error);
    }
  }

  function updateConnection() {
    const online = navigator.onLine && socket && socket.connected;
    document.getElementById("connection-dot").className = "connection-dot " + (online ? "online" : "offline");
    document.getElementById("connection-label").textContent = online ? "Online" : "Offline Mode";
    offlineNotice.hidden = Boolean(online);
    createButton.disabled = joinButton.disabled = !navigator.onLine || !socket || !socket.connected;
    createButton.title = joinButton.title = createButton.disabled ? "Online rooms are unavailable offline." : "";
  }

  function showMessage(element, message) {
    element.textContent = message || "";
  }

  function connect() {
    if (typeof window.io !== "function" || !navigator.onLine) {
      updateConnection();
      return;
    }
    socket = window.io({ reconnectionAttempts: 3, timeout: 3500 });
    socket.on("connect", updateConnection);
    socket.on("disconnect", () => {
      updateConnection();
      if (!local && currentGame && currentGame.status !== "finished") showMessage(gameMessage, "Connection lost. The match can no longer continue.");
    });
    socket.on("connect_error", updateConnection);
    socket.on("game:state", (state) => {
      if (local) return;
      currentGame = state.game;
      player = state.player;
      selectedIds = new Set(Array.from(selectedIds).filter((id) => currentGame.units.some((unit) => unit.id === id && unit.player === player)));
      if (state.game.status === "playing" && !frame) {
        lastFrameTime = performance.now();
        frame = requestAnimationFrame(loop);
      } else if (state.game.status === "finished" && modal.hidden) {
        showResult();
      }
      updateHud();
      draw();
    });
    updateConnection();
  }

  function setMenus(open) {
    Object.keys(menus).forEach((name) => {
      menus[name].hidden = name !== open;
    });
  }

  function startGame(game, isLocal, assignedPlayer, code) {
    currentGame = game;
    local = isLocal;
    player = assignedPlayer;
    menuStateKey = "";
    selectedIds.clear();
    selectedStructure = null;
    controlGroups.forEach((group) => group.splice(0));
    assigningGroup = false;
    placement = null;
    setMenus(null);
    lobby.hidden = true;
    gameView.hidden = false;
    modal.hidden = true;
    document.getElementById("match-code").textContent = code || (isLocal ? "OFFLINE MATCH" : "");
    document.getElementById("match-caption").textContent = game.mode === "coop" ? "CO-OP BOSS RAID" : isLocal ? "OFFLINE DUEL" : "ONLINE DUEL";
    document.getElementById("opponent-name").textContent = game.mode === "coop" ? `${game.bossDifficulty.toUpperCase()} BOSS` : GameEngine.FACTIONS[game.players[1 - assignedPlayer].faction].name;
    document.getElementById("enemy-label").textContent = game.mode === "coop" ? `${game.bossDifficulty} Boss` : GameEngine.FACTIONS[game.players[1 - assignedPlayer].faction].name;
    botActionTime = 0;
    lastFrameTime = performance.now();
    showMessage(gameMessage, "Select a unit, then right-click or tap a destination.");
    const commandTower = currentGame.buildings.find((building) => building.player === player && building.type === "command_tower");
    selectedStructure = commandTower ? { kind: "building", id: commandTower.id } : null;
    updateGroupSlots();
    updateHud();
    draw();
    centerOnBase();
    if (frame) cancelAnimationFrame(frame);
    frame = requestAnimationFrame(loop);
  }

  function loop(now) {
    if (!currentGame) return;
    if (currentGame.status !== "playing") {
      frame = 0;
      return;
    }
    const delta = Math.min((now - lastFrameTime) / 1000, 0.1);
    lastFrameTime = now;
    if (local) {
      GameEngine.step(currentGame, delta);
      botActionTime += delta;
      const aiInterval = currentGame.mode === "coop" && currentGame.bossDifficulty === "brutal" ? 0.55
        : currentGame.mode === "coop" && currentGame.bossDifficulty === "hard" ? 0.9 : 1.3;
      if (botActionTime >= aiInterval && currentGame.status === "playing") {
        botActionTime = 0;
        currentGame.aiPlayers.forEach((aiPlayer) => {
          const action = currentGame.mode === "coop" && aiPlayer === 2
            ? GameEngine.bossAction(currentGame)
            : GameEngine.botAction(currentGame, aiPlayer);
          if (action) audio("buy");
        });
      }
      updateHud();
    }
    draw();
    if (currentGame.status === "finished") showResult();
    else frame = requestAnimationFrame(loop);
  }

  function showResult() {
    const won = !currentGame.players[player].eliminated && currentGame.winner === currentGame.players[player].team;
    document.getElementById("result-title").textContent = won ? "Victory" : "Defeat";
    document.getElementById("result-title").style.color = won ? "var(--mint)" : "var(--red)";
    document.getElementById("result-description").textContent = won
      ? "The enemy command network is down. Well played."
      : currentGame.players[player].eliminated ? "Your last structure fell. Your allies can still finish the fight." : "Your faction has been eliminated. Rally and try again.";
    modal.hidden = false;
    audio(won ? "buy" : "hit");
  }

  function updateHud() {
    if (!currentGame) return;
    const enemy = currentGame.players.find((other) => !GameEngine.isAllied(currentGame, player, other.id) && !other.eliminated)
      || currentGame.players.find((other) => !GameEngine.isAllied(currentGame, player, other.id));
    const selfHealth = currentGame.players[player].nexus;
    const enemyHealth = enemy ? enemy.nexus : 0;
    document.getElementById("gold-count").textContent = currentGame.players[player].gold;
    document.getElementById("self-health").textContent = selfHealth;
    document.getElementById("enemy-health").textContent = enemyHealth;
    document.getElementById("self-health-bar").style.width = selfHealth + "%";
    document.getElementById("enemy-health-bar").style.width = enemyHealth + "%";
    selectedIds = new Set(Array.from(selectedIds).filter((id) => currentGame.units.some((unit) => unit.id === id && unit.player === player)));
    document.getElementById("selection-count").textContent = `${selectedIds.size} ${selectedIds.size === 1 ? "unit" : "units"} selected`;
    updateGroupSlots();
    refreshMenus();

    const selectedTower = selectedStructure && selectedStructure.kind === "building"
      ? currentGame.buildings.find((tower) => tower.id === selectedStructure.id && tower.player === player && tower.type === "defense_tower")
      : null;
    const upgradeButton = document.getElementById("upgrade-tower-button");
    upgradeButton.hidden = !selectedTower || selectedTower.level >= 3;
    if (selectedTower && selectedTower.level < 3) {
      const cost = selectedTower.level === 1 ? 75 : 120;
      document.getElementById("tower-upgrade-cost").textContent = `Level ${selectedTower.level + 1} · ${cost} gold`;
      upgradeButton.disabled = currentGame.players[player].gold < cost;
    }
    const selectedBuilding = getSelectedBuilding();
    document.getElementById("army-button").disabled = !selectedBuilding || !GameEngine.BUILDINGS[selectedBuilding.type].produces;
    document.getElementById("build-button").disabled = !selectedBuilding || selectedBuilding.type !== "command_tower";
    document.getElementById("tech-button").disabled = !selectedBuilding || selectedBuilding.type !== "research_lab";

    if (currentGame.status === "waiting") showMessage(gameMessage, "Waiting for another player to join…");
    else if (currentGame.players[player].eliminated && currentGame.status === "playing") {
      showMessage(gameMessage, "Your faction is eliminated. Your ally can still finish the fight.");
    } else if (!placement && !menusVisible() && !selectedIds.size && !selectedStructure && currentGame.status === "playing") {
      showMessage(gameMessage, "Select a unit, then right-click or tap a destination.");
    }
  }

  function menusVisible() {
    return Object.keys(menus).some((name) => !menus[name].hidden);
  }

  function getSelectedBuilding() {
    if (!selectedStructure || selectedStructure.kind !== "building") return null;
    return currentGame.buildings.find((building) => building.id === selectedStructure.id && building.player === player) || null;
  }

  function updateGroupSlots() {
    document.querySelectorAll("[data-group-slot]").forEach((button) => {
      const slot = Number(button.dataset.groupSlot) - 1;
      const activeIds = controlGroups[slot].filter((id) => currentGame && currentGame.units.some((unit) => unit.id === id && unit.player === player));
      controlGroups[slot] = activeIds;
      const sameSelection = activeIds.length === selectedIds.size && activeIds.every((id) => selectedIds.has(id));
      button.classList.toggle("active", sameSelection && activeIds.length > 0);
      button.classList.toggle("assigned", activeIds.length > 0);
      button.querySelector("span").textContent = activeIds.length ? `${activeIds.length}u` : "—";
    });
    const assignButton = document.getElementById("assign-group-button");
    assignButton.classList.toggle("selected", assigningGroup);
    assignButton.textContent = assigningGroup ? "Choose 1–9" : "Assign selected";
  }

  function refreshMenus() {
    const key = [
      currentGame.players[player].gold,
      currentGame.buildings.filter((item) => item.player === player).map((item) => item.type).sort().join(","),
      selectedStructure ? selectedStructure.id : "",
      Object.keys(currentGame.research[player]).filter((technology) => currentGame.research[player][technology]).sort().join(",")
    ].join("|");
    if (key === menuStateKey) return;
    menuStateKey = key;
    populateUnitOptions();
    populateBuildingOptions();
    populateResearchOptions();
  }

  function makeOptionButton(className, title, detail, note, disabled, dataName, dataValue, selected) {
    const button = document.createElement("button");
    button.className = className + (selected ? " selected" : "");
    button.disabled = Boolean(disabled);
    button.dataset[dataName] = dataValue;
    const copy = document.createElement("span");
    copy.className = "option-copy";
    const titleNode = document.createElement("b");
    titleNode.textContent = title;
    const detailNode = document.createElement("small");
    detailNode.textContent = detail;
    const noteNode = document.createElement("em");
    noteNode.textContent = note;
    copy.append(titleNode, detailNode, noteNode);
    button.appendChild(copy);
    return button;
  }

  function unitIcon(category) {
    if (category === "aircraft") {
      return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2 19 13 29 18 29 21 19 19 18 28 16 30 14 28 13 19 3 21 3 18 13 13Z" fill="currentColor"/><path d="m13 14 3 2 3-2" fill="none" stroke="#101b23" stroke-width="1.5"/></svg>';
    }
    if (category === "vehicle" || category === "artillery") {
      return '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="m5 17 4-6h14l4 6v6H5Z" fill="currentColor"/><path d="M13 11V8h8l4 3M17 8h10" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M9 24a2 2 0 1 0 0-4 2 2 0 0 0 0 4m13 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4" fill="#101b23"/></svg>';
    }
    return '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="7" r="4" fill="currentColor"/><path d="M11 13h10l2 9h-5l-1 8h-3l-1-8H8Z" fill="currentColor"/><path d="m11 15-6 7m16-7 6 7M12 30l-5 1m13-1 5 1" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>';
  }

  function populateUnitOptions() {
    const gold = currentGame.players[player].gold;
    const factory = getSelectedBuilding();
    const production = factory && GameEngine.BUILDINGS[factory.type].produces ? factory.type : null;
    unitOptions.replaceChildren();
    for (const [type, spec] of Object.entries(GameEngine.UNITS)) {
      const currentSpec = GameEngine.unitSpec(currentGame, player, type);
      const unlocked = Boolean(production && spec.factory === production && GameEngine.isUnitAvailable(currentGame, player, type));
      const requirement = unlocked ? spec.role : `Select a ${GameEngine.buildingName(currentGame, player, spec.factory)} to train`;
      const button = makeOptionButton(
        `unit-option ${type}-option${unlocked ? "" : " locked"}`,
        currentSpec.name,
        `${spec.cost} credits · ${currentSpec.health} HP`,
        unlocked ? spec.role : requirement,
        !unlocked || gold < spec.cost,
        "unitType",
        type,
        selectedIds.size > 0 && currentGame.units.some((unit) => unit.player === player && unit.type === type && selectedIds.has(unit.id))
      );
      const badge = document.createElement("span");
      badge.className = `unit-badge ${type}-badge ${spec.category}-badge`;
      badge.innerHTML = unitIcon(spec.category);
      if (factory) button.dataset.factoryId = factory.id;
      button.prepend(badge);
      unitOptions.appendChild(button);
    }
  }

  function populateBuildingOptions() {
    const gold = currentGame.players[player].gold;
    buildingOptions.replaceChildren();
    const buildings = Object.keys(GameEngine.BUILDINGS).filter((type) => type !== "command_tower");
    for (const type of buildings) {
      const spec = GameEngine.BUILDINGS[type];
      const note = spec.produces ? `Produces ${spec.produces}` : type === "defense_tower" ? "Auto-fires at enemies" : type === "power_plant" ? "Raises income" : type === "shield_generator" ? "Protects nearby structures" : type === "field_hospital" ? "Repairs nearby units" : type === "research_lab" ? "Unlocks faction upgrades" : "Extends battlefield vision";
      const button = makeOptionButton(
        `unit-option building-option ${type}-option`,
        GameEngine.buildingName(currentGame, player, type),
        `${spec.cost} credits · ${spec.health} HP`,
        note,
        gold < spec.cost,
        "buildingType",
        type,
        false
      );
      buildingOptions.appendChild(button);
    }
  }

  function populateResearchOptions() {
    const gold = currentGame.players[player].gold;
    const hasLab = currentGame.buildings.some((building) => building.player === player && building.type === "research_lab");
    researchOptions.replaceChildren();
    for (const [technology, spec] of Object.entries(GameEngine.RESEARCH)) {
      const researched = currentGame.research[player][technology] === true;
      const button = makeOptionButton(
        "unit-option research-option",
        spec.name,
        `${spec.cost} gold`,
        researched ? "Research complete" : hasLab ? spec.description : "Requires a Research Lab",
        !hasLab || researched || gold < spec.cost,
        "technology",
        technology,
        researched
      );
      researchOptions.appendChild(button);
    }
  }

  function dimensions() {
    const ratio = Math.min(window.devicePixelRatio || 1, 1.25);
    const width = MAP_WIDTH;
    const height = MAP_HEIGHT;
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    if (canvas.style.width !== width + "px") canvas.style.width = width + "px";
    if (canvas.style.height !== height + "px") canvas.style.height = height + "px";
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { width, height, halfWidth: HALF_TILE_WIDTH, halfHeight: HALF_TILE_HEIGHT };
  }

  function project(x, y, board) {
    return {
      x: board.width / 2 + (x - y) * board.halfWidth,
      y: MAP_MARGIN + board.halfHeight + (x + y) * board.halfHeight
    };
  }

  function indexOf(x, y) {
    return y * GameEngine.SIZE + x;
  }

  function pointToTile(px, py, board) {
    const projectedX = (px - board.width / 2) / board.halfWidth;
    const projectedY = (py - MAP_MARGIN - board.halfHeight) / board.halfHeight;
    return {
      x: Math.round((projectedX + projectedY) / 2),
      y: Math.round((projectedY - projectedX) / 2)
    };
  }

  function tilePoints(center, board) {
    return [
      { x: center.x, y: center.y - board.halfHeight },
      { x: center.x + board.halfWidth, y: center.y },
      { x: center.x, y: center.y + board.halfHeight },
      { x: center.x - board.halfWidth, y: center.y }
    ];
  }

  function polygon(points, fill, stroke) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let index = 1; index < points.length; index += 1) context.lineTo(points[index].x, points[index].y);
    context.closePath();
    if (fill) {
      context.fillStyle = fill;
      context.fill();
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.stroke();
    }
  }

  function perspectiveMaps() {
    if (local) return { visible: currentGame.visible[player], explored: currentGame.explored[player] };
    return { visible: currentGame.visible, explored: currentGame.explored };
  }

  function draw() {
    if (!currentGame) return;
    const board = dimensions();
    const maps = perspectiveMaps();
    const visible = maps.visible || Array(GameEngine.SIZE * GameEngine.SIZE).fill(true);
    const explored = maps.explored || visible;
    context.clearRect(0, 0, board.width, board.height);
    const background = context.createLinearGradient(0, 0, 0, board.height);
    background.addColorStop(0, "#14232b");
    background.addColorStop(1, "#0b151d");
    context.fillStyle = background;
    context.fillRect(0, 0, board.width, board.height);

    const viewLeft = Math.max(0, boardViewport.scrollLeft - board.halfWidth * 2);
    const viewTop = Math.max(0, boardViewport.scrollTop - board.halfHeight * 2);
    const viewRight = Math.min(board.width, boardViewport.scrollLeft + boardViewport.clientWidth + board.halfWidth * 2);
    const viewBottom = Math.min(board.height, boardViewport.scrollTop + boardViewport.clientHeight + board.halfHeight * 2);
    const corners = [
      pointToTile(viewLeft, viewTop, board),
      pointToTile(viewRight, viewTop, board),
      pointToTile(viewLeft, viewBottom, board),
      pointToTile(viewRight, viewBottom, board)
    ];
    const minX = Math.max(0, Math.min(...corners.map((point) => point.x)) - 3);
    const maxX = Math.min(GameEngine.SIZE - 1, Math.max(...corners.map((point) => point.x)) + 3);
    const minY = Math.max(0, Math.min(...corners.map((point) => point.y)) - 3);
    const maxY = Math.min(GameEngine.SIZE - 1, Math.max(...corners.map((point) => point.y)) + 3);
    const tiles = [];
    for (let diagonal = minX + minY; diagonal <= maxX + maxY; diagonal += 1) {
      for (let x = Math.max(minX, diagonal - maxY); x <= Math.min(maxX, diagonal - minY); x += 1) {
        tiles.push({ x, y: diagonal - x });
      }
    }
    const depth = board.halfHeight * 0.3;
    for (const tile of tiles) {
      const tileIndex = indexOf(tile.x, tile.y);
      const center = project(tile.x, tile.y, board);
      const points = tilePoints(center, board);
      const known = explored[tileIndex];
      const currentlyVisible = visible[tileIndex];
      const terrain = currentGame.map.terrain[tileIndex];
      if (known) {
        polygon([
          points[1], points[2],
          { x: points[2].x, y: points[2].y + depth },
          { x: points[1].x, y: points[1].y + depth }
        ], currentlyVisible ? "#18282f" : "#101c22");
        polygon([
          points[2], points[3],
          { x: points[3].x, y: points[3].y + depth },
          { x: points[2].x, y: points[2].y + depth }
        ], currentlyVisible ? "#1d3035" : "#131f23");
        const colors = TERRAIN_COLORS[terrain] || TERRAIN_COLORS.plain;
        const shade = (tile.x + tile.y) % 2;
        const fill = currentlyVisible ? colors[shade] : shade ? "#18242a" : "#1b282d";
        polygon(points, fill, currentlyVisible ? "#44585a" : "#2b393d");
        if (currentlyVisible) drawTerrainFeature(terrain, center, board, tile.x, tile.y);
      } else {
        polygon(points, "#080e14", "#111b22");
      }
      if (placement && currentlyVisible) {
        if (GameEngine.canBuildAt(currentGame, player, tile.x, tile.y)) {
          polygon(points, "#79f2c01a");
        }
      }
    }

    drawOrderPaths(board);
    currentGame.buildings.forEach((building) => {
      if (building.player === player || visible[indexOf(building.x, building.y)]) drawBuilding(building, board);
    });
    const units = currentGame.units
      .filter((unit) => unit.player === player || visible[indexOf(unit.x, unit.y)])
      .slice()
      .sort((first, second) => first.x + first.y - second.x - second.y);
    units.forEach((unit) => drawUnit(unit, board));
    if (placement) drawPlacementMarker(board);
  }

  function drawTerrainFeature(type, center, board, x, y) {
    const pulse = (x * 7 + y * 11) % 3;
    if (type === "forest") {
      for (let index = 0; index < 2; index += 1) {
        const offset = (index ? 1 : -1) * board.halfWidth * 0.35;
        const height = board.halfHeight * (1.2 + ((pulse + index) % 2) * 0.35);
        polygon([
          { x: center.x + offset, y: center.y - height },
          { x: center.x + offset + board.halfWidth * 0.3, y: center.y - board.halfHeight * 0.15 },
          { x: center.x + offset, y: center.y + board.halfHeight * 0.18 },
          { x: center.x + offset - board.halfWidth * 0.3, y: center.y - board.halfHeight * 0.15 }
        ], index ? "#36714b" : "#468858");
      }
    } else if (type === "ridge") {
      const peak = board.halfHeight * (1.1 + pulse * 0.25);
      polygon([
        { x: center.x - board.halfWidth * 0.62, y: center.y + board.halfHeight * 0.1 },
        { x: center.x - board.halfWidth * 0.15, y: center.y - peak },
        { x: center.x + board.halfWidth * 0.42, y: center.y + board.halfHeight * 0.1 }
      ], "#929b99");
      polygon([
        { x: center.x - board.halfWidth * 0.15, y: center.y - peak },
        { x: center.x + board.halfWidth * 0.28, y: center.y - board.halfHeight * 0.45 },
        { x: center.x + board.halfWidth * 0.42, y: center.y + board.halfHeight * 0.1 }
      ], "#667575");
    } else if (type === "river") {
      context.strokeStyle = "#69d5df88";
      context.lineWidth = 0.8;
      context.beginPath();
      context.moveTo(center.x - board.halfWidth * 0.45, center.y - board.halfHeight * 0.25);
      context.quadraticCurveTo(center.x, center.y, center.x + board.halfWidth * 0.42, center.y + board.halfHeight * 0.18);
      context.stroke();
    } else if (type === "bridge") {
      context.strokeStyle = "#d6b27a";
      context.lineWidth = 1;
      for (let plank = -1; plank <= 1; plank += 1) {
        context.beginPath();
        context.moveTo(center.x - board.halfWidth * 0.55, center.y + plank * board.halfHeight * 0.24);
        context.lineTo(center.x + board.halfWidth * 0.55, center.y + plank * board.halfHeight * 0.24);
        context.stroke();
      }
    } else if (type === "highland") {
      polygon([
        { x: center.x, y: center.y - board.halfHeight * 0.52 },
        { x: center.x + board.halfWidth * 0.35, y: center.y },
        { x: center.x, y: center.y + board.halfHeight * 0.45 },
        { x: center.x - board.halfWidth * 0.35, y: center.y }
      ], "#a78c57");
    }
  }

  function drawBases(board, visible) {
    currentGame.bases.forEach((base, owner) => {
      const known = owner === player || visible[indexOf(base.x, base.y)];
      if (!known) return;
      const center = project(base.x, base.y, board);
      const color = owner === player ? "#79f2c0" : "#ff7187";
      const size = board.halfWidth * 0.9;
      const top = { x: center.x, y: center.y - size * 1.6 };
      const left = { x: center.x - size, y: center.y - size * 0.2 };
      const right = { x: center.x + size, y: center.y - size * 0.2 };
      const front = { x: center.x, y: center.y + size * 0.85 };
      const mid = { x: center.x, y: center.y - size * 0.3 };
      context.save();
      context.shadowColor = color;
      context.shadowBlur = size;
      polygon([top, left, mid], color);
      polygon([top, mid, right], owner === player ? "#43bf9a" : "#d24e68");
      polygon([left, mid, front], owner === player ? "#319d7b" : "#a63d54");
      polygon([mid, right, front], color);
      context.restore();
      context.fillStyle = color;
      context.font = "600 7px monospace";
      context.textAlign = "center";
      context.textBaseline = "top";
      context.fillText(owner === player ? "YOUR NEXUS" : "ENEMY NEXUS", center.x, center.y + size);
    });
  }

  function drawOrderPaths(board) {
    context.save();
    context.strokeStyle = "#b8ffe6bb";
    context.lineWidth = 1.4;
    context.setLineDash([3, 3]);
    for (const unit of currentGame.units) {
      if (unit.player !== player || !selectedIds.has(unit.id) || !unit.path.length) continue;
      const start = project(unit.x, unit.y, board);
      context.beginPath();
      context.moveTo(start.x, start.y);
      for (const point of unit.path) {
        const next = project(point.x, point.y, board);
        context.lineTo(next.x, next.y);
      }
      context.stroke();
    }
    context.restore();
  }

  function drawBuilding(building, board) {
    const center = project(building.x, building.y, board);
    const faction = GameEngine.FACTIONS[currentGame.players[building.player].faction];
    const color = faction.color;
    const accent = faction.accent;
    const width = board.halfWidth * (building.type === "command_tower" ? 1.05 : 0.84);
    const height = board.halfHeight * (building.type === "command_tower" ? 3.5 : building.type === "radar_array" ? 3 : 1.8);
    const selected = selectedStructure && selectedStructure.kind === "building" && selectedStructure.id === building.id;
    const floor = center.y + board.halfHeight * 0.48;
    if (selected && building.type === "defense_tower") {
      const highGround = currentGame.map.terrain[indexOf(building.x, building.y)] === "highland" ? 0.75 : 0;
      const range = GameEngine.BUILDINGS.defense_tower.range + (building.level - 1) * 0.8 + highGround;
      context.beginPath();
      context.ellipse(center.x, center.y, range * board.halfWidth, range * board.halfHeight, 0, 0, Math.PI * 2);
      context.fillStyle = "#79f2c00b";
      context.fill();
      context.strokeStyle = "#79f2c055";
      context.setLineDash([4, 4]);
      context.stroke();
      context.setLineDash([]);
    }
    polygon([
      { x: center.x, y: floor - board.halfHeight * 0.38 },
      { x: center.x + width, y: floor },
      { x: center.x, y: floor + board.halfHeight * 0.38 },
      { x: center.x - width, y: floor }
    ], "#18252b", selected ? "#f5f6ad" : "#4c6368");
    context.save();
    context.shadowColor = color;
    context.shadowBlur = selected ? 13 : 4;

    if (building.type === "command_tower" || building.type === "radar_array") {
      const shaftWidth = width * 0.42;
      polygon([
        { x: center.x - shaftWidth, y: floor - height * 0.2 },
        { x: center.x, y: floor - height * 0.36 },
        { x: center.x + shaftWidth, y: floor - height * 0.2 },
        { x: center.x + shaftWidth, y: floor },
        { x: center.x, y: floor + board.halfHeight * 0.2 },
        { x: center.x - shaftWidth, y: floor }
      ], "#253b42", "#59767b");
      polygon([
        { x: center.x - shaftWidth, y: floor - height * 0.2 },
        { x: center.x, y: floor - height * 0.42 },
        { x: center.x + shaftWidth, y: floor - height * 0.2 },
        { x: center.x, y: floor - height * 0.05 }
      ], color);
      if (building.type === "command_tower") {
        context.fillStyle = accent;
        context.fillRect(center.x - 1.2, floor - height * 0.85, 2.4, height * 0.35);
        polygon([
          { x: center.x - width * 0.52, y: floor - height * 0.54 },
          { x: center.x, y: floor - height * 0.69 },
          { x: center.x + width * 0.52, y: floor - height * 0.54 },
          { x: center.x, y: floor - height * 0.39 }
        ], accent);
      } else {
        context.beginPath();
        context.ellipse(center.x, floor - height * 0.77, width * 0.55, board.halfHeight * 0.28, 0, Math.PI, 0);
        context.strokeStyle = accent;
        context.lineWidth = 2;
        context.stroke();
        context.fillStyle = accent;
        context.fillRect(center.x - 1, floor - height * 0.78, 2, height * 0.22);
      }
    } else if (building.type === "defense_tower") {
      context.fillStyle = "#34484d";
      context.fillRect(center.x - width * 0.38, floor - height * 0.65, width * 0.76, height * 0.55);
      context.fillStyle = color;
      context.beginPath();
      context.ellipse(center.x, floor - height * 0.64, width * 0.42, board.halfHeight * 0.28, 0, 0, Math.PI * 2);
      context.fill();
      context.fillRect(center.x - 1.5, floor - height * 0.82, width * 0.85, 3);
    } else if (building.type === "shield_generator") {
      polygon([
        { x: center.x, y: floor - height * 0.72 },
        { x: center.x + width * 0.7, y: floor - height * 0.18 },
        { x: center.x, y: floor + board.halfHeight * 0.05 },
        { x: center.x - width * 0.7, y: floor - height * 0.18 }
      ], `${color}66`, accent);
      context.beginPath();
      context.ellipse(center.x, floor - height * 0.18, width * 0.72, board.halfHeight * 0.52, 0, Math.PI, 0);
      context.strokeStyle = `${accent}cc`;
      context.stroke();
    } else {
      const bodyHeight = height * (building.type === "field_hospital" ? 0.56 : 0.65);
      polygon([
        { x: center.x - width, y: floor - bodyHeight },
        { x: center.x, y: floor - bodyHeight - board.halfHeight * 0.3 },
        { x: center.x + width, y: floor - bodyHeight },
        { x: center.x + width, y: floor - board.halfHeight * 0.18 },
        { x: center.x, y: floor + board.halfHeight * 0.2 },
        { x: center.x - width, y: floor - board.halfHeight * 0.18 }
      ], "#26393e", "#657b7b");
      polygon([
        { x: center.x - width, y: floor - bodyHeight },
        { x: center.x, y: floor - bodyHeight - board.halfHeight * 0.3 },
        { x: center.x + width, y: floor - bodyHeight },
        { x: center.x, y: floor - bodyHeight + board.halfHeight * 0.3 }
      ], color);
      if (building.type === "airfield") {
        context.strokeStyle = accent;
        context.lineWidth = 1.4;
        context.beginPath();
        context.moveTo(center.x - width * 0.66, floor - board.halfHeight * 0.16);
        context.lineTo(center.x + width * 0.66, floor - board.halfHeight * 0.16);
        context.stroke();
      } else if (building.type === "field_hospital") {
        context.fillStyle = accent;
        context.fillRect(center.x - 1, floor - height * 0.47, 2, height * 0.23);
        context.fillRect(center.x - 4, floor - height * 0.4, 8, 2);
      } else if (building.type === "power_plant" || building.type === "siege_foundry") {
        context.fillStyle = accent;
        context.fillRect(center.x - width * 0.52, floor - height * 0.78, width * 0.16, height * 0.32);
        context.fillRect(center.x + width * 0.34, floor - height * 0.72, width * 0.17, height * 0.26);
      } else if (building.type === "motor_pool") {
        context.fillStyle = "#101b21";
        context.fillRect(center.x - width * 0.35, floor - height * 0.32, width * 0.7, height * 0.28);
        context.strokeStyle = accent;
        context.strokeRect(center.x - width * 0.35, floor - height * 0.32, width * 0.7, height * 0.28);
      } else if (building.type === "research_lab") {
        context.strokeStyle = accent;
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(center.x, floor - height * 0.75);
        context.lineTo(center.x - width * 0.35, floor - height * 0.34);
        context.lineTo(center.x + width * 0.35, floor - height * 0.34);
        context.closePath();
        context.stroke();
      }
    }
    context.restore();
    drawHealthBar(center.x, floor - height * 0.92, width * 1.35, building.hp / building.maxHp, color);
  }

  function drawHealthBar(x, y, width, ratio, color) {
    context.fillStyle = "#091014d9";
    context.fillRect(x - width / 2, y, width, 2.4);
    context.fillStyle = color;
    context.fillRect(x - width / 2, y, width * Math.max(0, ratio), 2.4);
  }

  function drawUnit(unit, board) {
    const spec = GameEngine.unitSpec(currentGame, unit.player, unit.type);
    const center = project(unit.x, unit.y, board);
    const selected = unit.player === player && selectedIds.has(unit.id);
    const color = spec.factionColor;
    const size = board.halfWidth * (spec.category === "vehicle" || spec.category === "artillery" || spec.category === "aircraft" ? 0.58 : 0.43);
    const drawY = spec.category === "aircraft" ? center.y - board.halfHeight * 1.2 : center.y;
    context.fillStyle = "#07101699";
    context.beginPath();
    context.ellipse(center.x, center.y + board.halfHeight * 0.42, size * 1.15, size * 0.48, 0, 0, Math.PI * 2);
    context.fill();
    if (selected) {
      context.strokeStyle = "#f4ffae";
      context.lineWidth = 1.5;
      context.beginPath();
      context.ellipse(center.x, drawY + board.halfHeight * 0.12, size * 1.4, size * 0.68, 0, 0, Math.PI * 2);
      context.stroke();
    }
    context.save();
    context.shadowColor = color;
    context.shadowBlur = selected ? 8 : 3;
    if (spec.category === "aircraft") {
      polygon([
        { x: center.x, y: drawY - size * 1.05 },
        { x: center.x + size * 1.5, y: drawY + size * 0.35 },
        { x: center.x + size * 0.34, y: drawY + size * 0.12 },
        { x: center.x + size * 0.3, y: drawY + size * 0.95 },
        { x: center.x, y: drawY + size * 0.6 },
        { x: center.x - size * 0.3, y: drawY + size * 0.95 },
        { x: center.x - size * 0.34, y: drawY + size * 0.12 },
        { x: center.x - size * 1.5, y: drawY + size * 0.35 }
      ], color, "#edfff7");
    } else if (spec.category === "vehicle" || spec.category === "artillery") {
      context.fillStyle = "#18232a";
      context.fillRect(center.x - size * 1.05, drawY - size * 0.12, size * 2.1, size * 0.8);
      context.fillStyle = color;
      context.fillRect(center.x - size * 0.9, drawY - size * 0.28, size * 1.8, size * 0.55);
      context.beginPath();
      context.ellipse(center.x, drawY - size * 0.25, size * 0.48, size * 0.32, 0, 0, Math.PI * 2);
      context.fill();
      context.fillRect(center.x, drawY - size * 0.33, size * (spec.category === "artillery" ? 1.35 : 0.95), size * 0.12);
      for (const wheelX of [-0.65, 0, 0.65]) {
        context.beginPath();
        context.arc(center.x + size * wheelX, drawY + size * 0.42, size * 0.18, 0, Math.PI * 2);
        context.fillStyle = "#091116";
        context.fill();
      }
    } else {
      context.fillStyle = color;
      context.beginPath();
      context.arc(center.x, drawY - size * 0.55, size * 0.26, 0, Math.PI * 2);
      context.fill();
      polygon([
        { x: center.x - size * 0.28, y: drawY - size * 0.22 },
        { x: center.x + size * 0.28, y: drawY - size * 0.22 },
        { x: center.x + size * 0.42, y: drawY + size * 0.42 },
        { x: center.x - size * 0.42, y: drawY + size * 0.42 }
      ], color, "#e7fff5");
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(center.x - size * 0.22, drawY + size * 0.35);
      context.lineTo(center.x - size * 0.36, drawY + size * 0.85);
      context.moveTo(center.x + size * 0.22, drawY + size * 0.35);
      context.lineTo(center.x + size * 0.36, drawY + size * 0.85);
      context.stroke();
    }
    context.restore();
    const group = controlGroups.findIndex((ids) => ids.includes(unit.id));
    if (group !== -1) {
      context.fillStyle = "#0b151de8";
      context.fillRect(center.x - 4, drawY - size * 1.4, 8, 7);
      context.fillStyle = "#f4fff8";
      context.font = "bold 6px monospace";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(String(group + 1), center.x, drawY - size * 1.4 + 3.5);
    }
    drawHealthBar(center.x, drawY + size * 0.94, size * 2, unit.hp / unit.maxHp, color);
  }

  function drawPlacementMarker(board) {
    if (!placement) return;
    const cursor = placement.cursor;
    if (!cursor || cursor.x < 0 || cursor.y < 0) return;
    const center = project(cursor.x, cursor.y, board);
    const points = tilePoints(center, board);
    polygon(points, "#79f2c04f", "#c5ffe9");
  }

  function centerOnBase() {
    if (!currentGame) return;
    const base = currentGame.bases[player];
    centerOnTile(base.x, base.y);
  }

  function centerOnTile(x, y) {
    const board = dimensions();
    const center = project(x, y, board);
    boardViewport.scrollLeft = Math.max(0, center.x - boardViewport.clientWidth / 2);
    boardViewport.scrollTop = Math.max(0, center.y - boardViewport.clientHeight / 2);
  }

  function centerOnSelected() {
    const units = currentGame.units.filter((unit) => selectedIds.has(unit.id));
    if (!units.length) return centerOnBase();
    const x = units.reduce((sum, unit) => sum + unit.x, 0) / units.length;
    const y = units.reduce((sum, unit) => sum + unit.y, 0) / units.length;
    centerOnTile(Math.round(x), Math.round(y));
  }

  function sendAction(action, success) {
    if (local) {
      let result = false;
      if (action.type === "move") result = GameEngine.orderUnits(currentGame, player, action.unitIds, action.x, action.y);
      if (action.type === "tower") result = GameEngine.buildTower(currentGame, player, action.x, action.y);
      if (action.type === "building") result = GameEngine.buildBuilding(currentGame, player, action.x, action.y, action.buildingType);
      if (action.type === "train") result = GameEngine.spawnUnit(currentGame, player, action.unitType, action.factoryId);
      if (action.type === "upgrade") result = GameEngine.upgradeTower(currentGame, player, action.towerId);
      if (action.type === "research") result = GameEngine.research(currentGame, player, action.technology);
      if (result === false) {
        showMessage(gameMessage, "Command unavailable: check range, terrain, prerequisites, and gold.");
        return false;
      }
      if (success) success(result);
      updateHud();
      draw();
      return true;
    }
    if (!socket || !socket.connected) {
      showMessage(gameMessage, "You are disconnected from this online match.");
      return false;
    }
    socket.emit("game:action", action, (result) => {
      if (!result || !result.ok) {
        showMessage(gameMessage, result ? result.error : "Command could not be sent.");
        return;
      }
      if (success) success(result.unitId);
      updateHud();
      draw();
    });
    return true;
  }

  function clickWorld(event) {
    if (!currentGame || currentGame.status !== "playing") return;
    const rect = canvas.getBoundingClientRect();
    const cell = pointToTile(event.clientX - rect.left, event.clientY - rect.top, dimensions());
    if (cell.x < 0 || cell.x >= GameEngine.SIZE || cell.y < 0 || cell.y >= GameEngine.SIZE) return;
    if (placement) {
      const action = placement.type === "tower"
        ? { type: "tower", x: cell.x, y: cell.y }
        : { type: "building", buildingType: placement.type, x: cell.x, y: cell.y };
      if (sendAction(action)) {
        placement = null;
        selectedStructure = null;
        showMessage(gameMessage, "Structure deployed.");
      }
      updateHud();
      draw();
      return;
    }

    const unit = currentGame.units.find((item) => item.x === cell.x && item.y === cell.y);
    if (unit && unit.player === player) {
      const touch = event.pointerType === "touch";
      if (event.shiftKey || touch && selectedIds.size > 0) {
        if (selectedIds.has(unit.id)) selectedIds.delete(unit.id);
        else selectedIds.add(unit.id);
      } else {
        selectedIds = new Set([unit.id]);
      }
      selectedStructure = null;
      showMessage(gameMessage, `${selectedIds.size} unit${selectedIds.size === 1 ? "" : "s"} selected. Tap or right-click a destination.`);
      updateHud();
      draw();
      return;
    }

    const building = currentGame.buildings.find((item) => item.x === cell.x && item.y === cell.y && item.player === player);
    if (building) {
      selectedStructure = { kind: "building", id: building.id };
      selectedIds.clear();
      showMessage(gameMessage, `${GameEngine.buildingName(currentGame, player, building.type)} selected.`);
      updateHud();
      if (GameEngine.BUILDINGS[building.type].produces) showMenu("units");
      draw();
      return;
    }

    if (selectedIds.size) {
      const ids = Array.from(selectedIds);
      if (sendAction({ type: "move", unitIds: ids, x: cell.x, y: cell.y })) {
        showMessage(gameMessage, `Move order issued to ${ids.length} unit${ids.length === 1 ? "" : "s"}.`);
        audio("buy");
      }
    } else if (event.button !== 2) {
      selectedStructure = null;
      updateHud();
      draw();
    }
  }

  function closeMenus() {
    setMenus(null);
  }

  function showMenu(name) {
    const shouldOpen = menus[name].hidden;
    closeMenus();
    if (shouldOpen) {
      menus[name].hidden = false;
      updateHud();
    }
  }

  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button === 1 || spaceDown) {
      panStart = { x: event.clientX, y: event.clientY, left: boardViewport.scrollLeft, top: boardViewport.scrollTop };
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (event.pointerType === "touch") {
      touchStart = { clientX: event.clientX, clientY: event.clientY, pointerType: "touch", shiftKey: false, moved: false };
      return;
    }
    if (event.button === 2 || event.button === 0) clickWorld(event);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (panStart) {
      boardViewport.scrollLeft = panStart.left + panStart.x - event.clientX;
      boardViewport.scrollTop = panStart.top + panStart.y - event.clientY;
      return;
    }
    if (touchStart && Math.hypot(event.clientX - touchStart.clientX, event.clientY - touchStart.clientY) > 8) {
      touchStart.moved = true;
      return;
    }
    if (placement) {
      const rect = canvas.getBoundingClientRect();
      placement.cursor = pointToTile(event.clientX - rect.left, event.clientY - rect.top, dimensions());
      draw();
    }
  });
  window.addEventListener("pointerup", (event) => {
    if (touchStart && !touchStart.moved) clickWorld(touchStart);
    touchStart = null;
    panStart = null;
    if (placement && event.pointerType !== "touch") {
      const rect = canvas.getBoundingClientRect();
      if (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) {
        placement.cursor = pointToTile(event.clientX - rect.left, event.clientY - rect.top, dimensions());
        draw();
      }
    }
  });
  window.addEventListener("pointercancel", () => { touchStart = null; panStart = null; });

  document.getElementById("army-button").addEventListener("click", () => showMenu("units"));
  document.getElementById("build-button").addEventListener("click", () => showMenu("buildings"));
  document.getElementById("tech-button").addEventListener("click", () => showMenu("research"));
  document.querySelectorAll("[data-close-menu]").forEach((button) => button.addEventListener("click", closeMenus));

  unitOptions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-unit-type]");
    if (!button || button.disabled) return;
    const type = button.dataset.unitType;
    const factoryId = Number(button.dataset.factoryId);
    const factory = getSelectedBuilding();
    if (!factory || factory.id !== factoryId) return;
    closeMenus();
    sendAction({ type: "train", unitType: type, factoryId }, (unitId) => {
      if (unitId) selectedIds.add(unitId);
      selectedStructure = null;
      showMessage(gameMessage, `${GameEngine.unitSpec(currentGame, player, type).name} deployed from ${GameEngine.buildingName(currentGame, player, factory.type)}.`);
      centerOnSelected();
    });
  });

  buildingOptions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-building-type]");
    if (!button || button.disabled) return;
    placement = { type: button.dataset.buildingType, cursor: null };
    closeMenus();
    showMessage(gameMessage, `Place the ${GameEngine.buildingName(currentGame, player, placement.type)} within your construction radius.`);
    draw();
  });

  researchOptions.addEventListener("click", (event) => {
    const button = event.target.closest("[data-technology]");
    if (!button || button.disabled) return;
    const technology = button.dataset.technology;
    closeMenus();
    sendAction({ type: "research", technology }, () => {
      showMessage(gameMessage, `${GameEngine.RESEARCH[technology].name} research complete.`);
      audio("buy");
    });
  });

  document.getElementById("upgrade-tower-button").addEventListener("click", () => {
    if (!selectedStructure || selectedStructure.kind !== "building") return;
    sendAction({ type: "upgrade", towerId: selectedStructure.id }, () => {
      showMessage(gameMessage, "Tower upgraded.");
      audio("buy");
    });
  });

  document.getElementById("select-all-button").addEventListener("click", () => {
    if (!currentGame) return;
    selectedIds = new Set(currentGame.units.filter((unit) => unit.player === player).map((unit) => unit.id));
    selectedStructure = null;
    updateHud();
    draw();
  });
  document.getElementById("clear-selection-button").addEventListener("click", () => {
    selectedIds.clear();
    selectedStructure = null;
    updateHud();
    draw();
  });
  document.getElementById("center-map-button").addEventListener("click", centerOnSelected);
  document.getElementById("assign-group-button").addEventListener("click", () => {
    if (!selectedIds.size) {
      showMessage(gameMessage, "Select units before assigning a control group.");
      return;
    }
    assigningGroup = !assigningGroup;
    showMessage(gameMessage, assigningGroup ? "Choose a numbered slot to assign these units." : "Control-group assignment cancelled.");
    updateGroupSlots();
  });
  document.querySelectorAll("[data-group-slot]").forEach((button) => {
    button.addEventListener("click", () => {
      const slot = Number(button.dataset.groupSlot) - 1;
      if (assigningGroup) {
        controlGroups[slot] = Array.from(selectedIds);
        assigningGroup = false;
        showMessage(gameMessage, `${selectedIds.size} unit${selectedIds.size === 1 ? "" : "s"} assigned to Group ${slot + 1}.`);
        updateGroupSlots();
      } else {
        selectGroup(slot);
      }
    });
  });

  function selectGroup(slot) {
    const units = controlGroups[slot].filter((id) => currentGame.units.some((unit) => unit.id === id && unit.player === player));
    if (!units.length) {
      showMessage(gameMessage, `Group ${slot + 1} is empty. Select units and assign it with Ctrl+Shift+${slot + 1}.`);
      return;
    }
    selectedIds = new Set(units);
    selectedStructure = null;
    updateHud();
    centerOnSelected();
    draw();
    showMessage(gameMessage, `Group ${slot + 1} selected · ${units.length} units.`);
  }

  document.getElementById("bot-button").addEventListener("click", () => {
    showMessage(lobbyMessage, "");
    const mode = modeSelect.value;
    const factions = mode === "coop"
      ? [factionSelect.value, allyFactionSelect.value, bossFactionSelect.value]
      : [factionSelect.value, bossFactionSelect.value];
    startGame(GameEngine.createGame({
      bot: true,
      mode,
      mapId: mapSelect.value,
      factions,
      bossDifficulty: bossDifficultySelect.value
    }), true, 0, "");
  });

  function updateSetupFields() {
    const coop = modeSelect.value === "coop";
    document.getElementById("ally-faction-field").hidden = !coop;
    document.getElementById("boss-difficulty-field").hidden = !coop;
    document.querySelector('label[for="boss-faction-select"] span').textContent = coop ? "Boss faction" : "Rival faction";
  }
  modeSelect.addEventListener("change", updateSetupFields);
  updateSetupFields();

  createButton.addEventListener("click", () => {
    if (!socket || !socket.connected) {
      showMessage(lobbyMessage, "Online rooms are unavailable. Try Play vs. Bot.");
      updateConnection();
      return;
    }
    const mode = modeSelect.value;
    const factions = mode === "coop"
      ? [factionSelect.value, allyFactionSelect.value, bossFactionSelect.value]
      : [factionSelect.value, bossFactionSelect.value];
    socket.emit("room:create", {
      mode,
      mapId: mapSelect.value,
      factions,
      bossDifficulty: bossDifficultySelect.value
    }, (result) => {
      if (!result || !result.ok) return showMessage(lobbyMessage, "Could not create a room. Please try again.");
      player = result.player;
      startGame(result.game, false, player, result.code);
    });
  });

  joinButton.addEventListener("click", () => {
    if (!socket || !socket.connected) {
      showMessage(lobbyMessage, "Online rooms are unavailable. Try Play vs. Bot.");
      updateConnection();
      return;
    }
    socket.emit("room:join", { code: roomInput.value, faction: factionSelect.value }, (result) => {
      if (!result || !result.ok) return showMessage(lobbyMessage, result ? result.error : "Could not join this room.");
      player = result.player;
      startGame(result.game, false, player, result.code);
    });
  });

  document.getElementById("leave-button").addEventListener("click", () => {
    if (!local && socket) socket.disconnect();
    currentGame = null;
    if (frame) cancelAnimationFrame(frame);
    closeMenus();
    gameView.hidden = true;
    lobby.hidden = false;
    modal.hidden = true;
    if (!local) {
      socket = null;
      connect();
    } else {
      updateConnection();
    }
  });

  document.getElementById("rematch-button").addEventListener("click", () => {
    modal.hidden = true;
    closeMenus();
    gameView.hidden = true;
    lobby.hidden = false;
    currentGame = null;
    if (frame) cancelAnimationFrame(frame);
    if (!local) {
      if (socket) socket.disconnect();
      socket = null;
      connect();
    }
  });

  window.addEventListener("resize", draw);
  window.addEventListener("online", () => {
    if (!socket) connect();
    else if (!socket.connected) socket.connect();
    updateConnection();
  });
  window.addEventListener("offline", updateConnection);
  window.addEventListener("keydown", (event) => {
    if (event.code === "Space" && !event.repeat) spaceDown = true;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return;
    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit && event.ctrlKey && event.shiftKey && currentGame) {
      event.preventDefault();
      if (!selectedIds.size) {
        showMessage(gameMessage, "Select units before assigning a control group.");
        return;
      }
      const slot = Number(digit[1]) - 1;
      controlGroups[slot] = Array.from(selectedIds);
      showMessage(gameMessage, `${selectedIds.size} unit${selectedIds.size === 1 ? "" : "s"} assigned to Group ${slot + 1}.`);
      updateGroupSlots();
      return;
    }
    if (digit && !event.ctrlKey && !event.altKey && currentGame) {
      const slot = Number(digit[1]) - 1;
      if (controlGroups[slot].length) selectGroup(slot);
      else if (slot === 0) showMenu("units");
      else if (slot === 1) showMenu("buildings");
      else if (slot === 2) showMenu("research");
      return;
    }
    if (event.key.toLowerCase() === "a") document.getElementById("select-all-button").click();
  });
  window.addEventListener("keyup", (event) => {
    if (event.code === "Space") spaceDown = false;
  });
  roomInput.addEventListener("input", () => { roomInput.value = roomInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4); });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch((error) => console.warn("Service worker registration failed.", error));
    });
  }
  connect();
})();
