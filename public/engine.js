(function (root, factory) {
  const engine = factory();
  if (typeof module === "object" && module.exports) module.exports = engine;
  if (root) root.GameEngine = engine;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SIZE = 100;
  const INCOME = 30;
  const INCOME_INTERVAL = 3;
  const TOWER_COST = 110;
  const BUILDINGS = {
    command_tower: { name: "Command Tower", cost: 0, health: 1400, sight: 15, buildRadius: 16 },
    barracks: { name: "Barracks", cost: 130, health: 520, sight: 7, produces: "infantry" },
    motor_pool: { name: "Motor Pool", cost: 170, health: 600, sight: 7, produces: "vehicles" },
    airfield: { name: "Airfield", cost: 190, health: 540, sight: 8, produces: "aircraft" },
    siege_foundry: { name: "Siege Foundry", cost: 210, health: 680, sight: 7, produces: "artillery" },
    power_plant: { name: "Power Plant", cost: 100, health: 420, sight: 5, income: 8 },
    defense_tower: { name: "Defense Tower", cost: TOWER_COST, health: 480, sight: 8, range: 5, damage: 24, attackRate: 0.75 },
    radar_array: { name: "Radar Array", cost: 135, health: 360, sight: 20 },
    shield_generator: { name: "Shield Generator", cost: 160, health: 620, sight: 8, shieldRadius: 7 },
    field_hospital: { name: "Field Hospital", cost: 125, health: 450, sight: 7, heals: 4 },
    research_lab: { name: "Research Lab", cost: 150, health: 430, sight: 8, research: true }
  };
  const FACTIONS = {
    aegis: {
      name: "Aegis Union",
      color: "#6bd5e8",
      accent: "#b1f5de",
      buildings: {
        command_tower: "Citadel Command", barracks: "Aegis Barracks", motor_pool: "Atlas Motor Pool", airfield: "Skyguard Hangar", siege_foundry: "Lance Foundry", power_plant: "Fusion Reactor", defense_tower: "Sentinel Tower", radar_array: "Signal Spire", shield_generator: "Aegis Projector", field_hospital: "Field Medbay", research_lab: "Strategic Lab"
      },
      units: { rifle: "Ranger", scout: "Pathfinder", heavy: "Bulwark", tank: "Atlas Tank", artillery: "Lance Artillery", fighter: "Striker", bomber: "Wasp Bomber", medic: "Field Medic" },
      bonuses: { armor: 1, income: 0, air: 1 }
    },
    verdant: {
      name: "Verdant Compact",
      color: "#86d27f",
      accent: "#d8f39b",
      buildings: {
        command_tower: "Root Command", barracks: "Grove Guard", motor_pool: "Wheelwright Den", airfield: "Canopy Rookery", siege_foundry: "Thornworks", power_plant: "Biomass Heart", defense_tower: "Vine Sentry", radar_array: "Spore Beacon", shield_generator: "Canopy Ward", field_hospital: "Bloom Clinic", research_lab: "Seed Archive"
      },
      units: { rifle: "Thorn Guard", scout: "Swiftwing", heavy: "Barkshield", tank: "Bramble Crawler", artillery: "Seed Lobber", fighter: "Kitewing", bomber: "Storm Seed", medic: "Bloomkeeper" },
      bonuses: { armor: 0, income: 10, air: 0 }
    },
    cinder: {
      name: "Cinder Directorate",
      color: "#f08c68",
      accent: "#ffd08b",
      buildings: {
        command_tower: "War Command", barracks: "Legion Barracks", motor_pool: "Iron Foundry", airfield: "Ember Hangar", siege_foundry: "Shell Forge", power_plant: "Furnace Core", defense_tower: "Ash Turret", radar_array: "Watchtower", shield_generator: "Magma Aegis", field_hospital: "Iron Clinic", research_lab: "Inferno Lab"
      },
      units: { rifle: "Legionnaire", scout: "Ashrunner", heavy: "Ironclad", tank: "Mammoth Tank", artillery: "Cinder Cannon", fighter: "Firebird", bomber: "Pyre Bomber", medic: "Combat Engineer" },
      bonuses: { armor: 2, income: 0, air: 0 }
    }
  };
  const UNITS = {
    rifle: { role: "Frontline infantry", category: "infantry", factory: "barracks", cost: 45, health: 75, speed: 1.1, damage: 13, range: 2.1, attackRate: 0.9, structureDamage: 10, sight: 7, symbol: "I" },
    scout: { role: "Fast recon", category: "infantry", factory: "barracks", cost: 55, health: 48, speed: 1.8, damage: 8, range: 1.6, attackRate: 0.8, structureDamage: 7, sight: 12, symbol: "R" },
    heavy: { role: "Armored infantry", category: "infantry", factory: "barracks", cost: 90, health: 155, speed: 0.72, damage: 24, range: 1.8, attackRate: 1.1, structureDamage: 22, sight: 6, symbol: "H" },
    medic: { role: "Squad support", category: "infantry", factory: "barracks", cost: 80, health: 70, speed: 1, damage: 3, range: 1.2, attackRate: 1.3, structureDamage: 1, sight: 7, symbol: "+" },
    tank: { role: "Main battle tank", category: "vehicle", factory: "motor_pool", cost: 150, health: 300, speed: 0.68, damage: 42, range: 4.3, attackRate: 1.4, structureDamage: 55, sight: 8, symbol: "T" },
    artillery: { role: "Long-range siege", category: "artillery", factory: "siege_foundry", cost: 180, health: 190, speed: 0.42, damage: 68, range: 7.5, attackRate: 2.4, structureDamage: 90, sight: 7, symbol: "A" },
    fighter: { role: "Air superiority", category: "aircraft", factory: "airfield", cost: 160, health: 140, speed: 2.1, damage: 28, range: 4.6, attackRate: 0.65, structureDamage: 18, sight: 13, symbol: "F" },
    bomber: { role: "Heavy strike aircraft", category: "aircraft", factory: "airfield", cost: 220, health: 200, speed: 1.45, damage: 56, range: 3.2, attackRate: 1.8, structureDamage: 110, sight: 10, symbol: "B" }
  };
  const RESEARCH = {
    reinforced_plating: { name: "Composite Armor", cost: 140, description: "Improves current and future unit durability." },
    ballistics: { name: "Smart Munitions", cost: 160, description: "Increases unit damage against structures." },
    propulsion: { name: "Vector Drives", cost: 145, description: "Increases vehicle and aircraft speed." },
    long_range_radar: { name: "Long-range Radar", cost: 120, description: "Improves all friendly vision." }
  };
  const MAPS = {
    frontier: { name: "Shattered Frontier", forest: 0.09, ridge: 0.055, highland: 0.06 },
    woodlands: { name: "Emerald Woodlands", forest: 0.22, ridge: 0.035, highland: 0.045 },
    highlands: { name: "Crown of Ridges", forest: 0.045, ridge: 0.17, highland: 0.13 },
    riverlands: { name: "Three River Crossings", forest: 0.07, ridge: 0.04, highland: 0.075 }
  };
  const TERRAIN_COST = { plain: 1, forest: 1.3, ridge: Infinity, river: 2.3, bridge: 0.8, highland: 1.15 };

  function tileIndex(x, y) {
    return y * SIZE + x;
  }

  function inBounds(x, y) {
    return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < SIZE && y >= 0 && y < SIZE;
  }

  function validPlayer(game, player) {
    return Number.isInteger(player) && player >= 0 && Array.isArray(game && game.players) && player < game.players.length;
  }

  function factionFor(game, player) {
    return FACTIONS[game.players[player].faction] || FACTIONS.aegis;
  }

  function buildingName(game, player, type) {
    const faction = factionFor(game, player);
    return faction.buildings[type] || BUILDINGS[type].name;
  }

  function unitSpec(game, player, type) {
    const spec = UNITS[type];
    if (!spec) return null;
    const faction = factionFor(game, player);
    const research = game.research[player];
    return Object.assign({}, spec, {
      name: faction.units[type],
      health: Math.round((spec.health + faction.bonuses.armor * 12) * (research.reinforced_plating ? 1.2 : 1)),
      damage: spec.damage + faction.bonuses.armor + (research.ballistics ? 10 : 0),
      speed: spec.speed * (research.propulsion ? 1.15 : 1),
      sight: spec.sight + (research.long_range_radar ? 4 : 0),
      structureDamage: spec.structureDamage + (research.ballistics ? 15 : 0),
      color: faction.color,
      factionColor: faction.color,
      accent: faction.accent
    });
  }

  function addBuilding(game, player, type, x, y) {
    const spec = BUILDINGS[type];
    const building = {
      id: game.nextId++,
      player,
      faction: game.players[player].faction,
      type,
      x,
      y,
      level: 1,
      hp: spec.health,
      maxHp: spec.health,
      cooldown: 0
    };
    game.buildings.push(building);
    return building;
  }

  function isAllied(game, firstPlayer, secondPlayer) {
    return game.players[firstPlayer].team === game.players[secondPlayer].team;
  }

  function makeRandom(seed) {
    let value = seed >>> 0;
    return function () {
      value = (value * 1664525 + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function makeMap(seed, mapId) {
    const terrain = Array(SIZE * SIZE).fill("plain");
    const random = makeRandom(seed);
    const profile = MAPS[mapId] || MAPS.frontier;
    for (let y = 0; y < SIZE / 2; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const roll = random();
        const type = roll < profile.forest
          ? "forest"
          : roll < profile.forest + profile.ridge
            ? "ridge"
            : roll < profile.forest + profile.ridge + profile.highland
              ? "highland"
              : "plain";
        terrain[tileIndex(x, y)] = type;
        terrain[tileIndex(SIZE - 1 - x, SIZE - 1 - y)] = type;
      }
    }

    const riverLine = Math.floor(SIZE / 2);
    for (const y of [riverLine - 1, riverLine]) {
      for (let x = 0; x < SIZE; x += 1) terrain[tileIndex(x, y)] = "river";
    }
    for (const center of [10, 30, 50, 70, 90]) {
      for (const y of [riverLine - 1, riverLine]) {
        for (let x = center - 1; x <= center + 1; x += 1) terrain[tileIndex(x, y)] = "bridge";
      }
    }
    return terrain;
  }

  function addUnit(game, player, type, x, y) {
    const spec = unitSpec(game, player, type);
    const maxHp = spec.health;
    const unit = {
      id: game.nextId++,
      player,
      type,
      x,
      y,
      hp: maxHp,
      maxHp,
      path: [],
      moveProgress: 0,
      attackCooldown: 0,
      siegeCooldown: 0
    };
    game.units.push(unit);
    return unit;
  }

  function createGame(options) {
    options = options || {};
    const seed = Number.isInteger(options.seed) ? options.seed : Math.floor(Math.random() * 0x7fffffff);
    const mapId = Object.prototype.hasOwnProperty.call(MAPS, options.mapId) ? options.mapId : "frontier";
    const mode = options.mode === "coop" ? "coop" : "duel";
    const playerCount = mode === "coop" ? 3 : 2;
    const factionIds = Object.keys(FACTIONS);
    const selectedFactions = Array.isArray(options.factions) ? options.factions : [];
    const positions = mode === "coop"
      ? [{ x: 39, y: 88 }, { x: 61, y: 88 }, { x: 50, y: 10 }]
      : [{ x: 50, y: 89 }, { x: 50, y: 10 }];
    const bossDifficulty = ["easy", "hard", "brutal"].includes(options.bossDifficulty) ? options.bossDifficulty : "easy";
    const players = Array.from({ length: playerCount }, (_, index) => ({
      id: index,
      team: mode === "coop" ? index < 2 ? 0 : 1 : index,
      faction: Object.prototype.hasOwnProperty.call(FACTIONS, selectedFactions[index]) ? selectedFactions[index] : factionIds[index % factionIds.length],
      gold: mode === "coop" && index === 2 ? bossDifficulty === "brutal" ? 1400 : bossDifficulty === "hard" ? 1100 : 850 : 700,
      nexus: 100,
      connected: index === 0 || mode === "duel" && index === 1 && options.bot === true,
      eliminated: false
    }));
    const game = {
      status: options.bot ? "playing" : "waiting",
      mode,
      seed,
      mapId,
      bossDifficulty,
      map: { terrain: makeMap(seed, mapId) },
      bases: positions,
      players,
      towers: [],
      buildings: [],
      units: [],
      research: Array.from({ length: playerCount }, () => ({})),
      visible: Array.from({ length: playerCount }, () => Array(SIZE * SIZE).fill(false)),
      explored: Array.from({ length: playerCount }, () => Array(SIZE * SIZE).fill(false)),
      elapsed: 0,
      incomeElapsed: 0,
      visionElapsed: 0,
      nextId: 1,
      winner: null,
      bot: options.bot === true,
      aiPlayers: mode === "coop" ? options.bot ? [1, 2] : [2] : options.bot ? [1] : []
    };

    positions.forEach((position) => {
      for (let y = position.y - 7; y <= position.y + 7; y += 1) {
        for (let x = position.x - 7; x <= position.x + 7; x += 1) {
          if (inBounds(x, y) && Math.abs(x - position.x) + Math.abs(y - position.y) <= 10) {
            game.map.terrain[tileIndex(x, y)] = "plain";
          }
        }
      }
    });
    positions.forEach((position, player) => {
      addBuilding(game, player, "command_tower", position.x, position.y);
      const offsets = player === 0
        ? [[-2, 1], [-1, 2], [1, 1], [2, 2]]
        : player === 1 && mode === "coop"
          ? [[-2, 2], [-1, 1], [1, 2], [2, 1]]
          : [[-2, -1], [-1, -2], [1, -1], [2, -2]];
      offsets.forEach(([dx, dy], index) => addUnit(game, player, index === 0 ? "scout" : "rifle", position.x + dx, position.y + dy));
      if (mode === "coop" && player === 2) {
        ["barracks", "motor_pool", "airfield", "siege_foundry", "defense_tower", "power_plant"].forEach((type, index) => {
          addBuilding(game, player, type, position.x - 5 + index * 2, position.y + 4);
        });
        const bossUnits = bossDifficulty === "brutal" ? 12 : bossDifficulty === "hard" ? 8 : 5;
        for (let index = 0; index < bossUnits; index += 1) {
          const type = index % 4 === 0 ? "tank" : index % 3 === 0 ? "heavy" : "rifle";
          addUnit(game, player, type, position.x + (index % 5) - 2, position.y + 7 + Math.floor(index / 5));
        }
      }
    });
    refreshVision(game);
    return game;
  }

  function hasBuilding(game, player, type) {
    return game.buildings.some((building) => building.player === player && building.type === type);
  }

  function isUnitAvailable(game, player, type) {
    if (!validPlayer(game, player) || !Object.prototype.hasOwnProperty.call(UNITS, type)) return false;
    return hasBuilding(game, player, UNITS[type].factory);
  }

  function availableUnits(game, player) {
    return Object.keys(UNITS).filter((type) => isUnitAvailable(game, player, type));
  }

  function tileBlocked(game, x, y) {
    if (!inBounds(x, y)) return true;
    return TERRAIN_COST[game.map.terrain[tileIndex(x, y)]] === Infinity;
  }

  function canBuildAt(game, player, x, y) {
    if (!validPlayer(game, player) || !inBounds(x, y) || game.status !== "playing") return false;
    if (!hasBuilding(game, player, "command_tower")) return false;
    const terrain = game.map.terrain[tileIndex(x, y)];
    if (terrain !== "plain" && terrain !== "highland") return false;
    if (game.towers.some((item) => item.x === x && item.y === y)) return false;
    if (game.buildings.some((item) => item.x === x && item.y === y)) return false;
    if (game.units.some((item) => item.x === x && item.y === y)) return false;
    const sources = game.buildings.filter((item) => item.player === player)
      .concat(game.units.filter((item) => item.player === player));
    return sources.some((source) => Math.abs(source.x - x) + Math.abs(source.y - y) <= 16);
  }

  function findBuildSite(game, player, preferredX, preferredY) {
    const candidates = [];
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        candidates.push({ x, y, score: Math.abs(x - preferredX) + Math.abs(y - preferredY) });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    return candidates.find((candidate) => canBuildAt(game, player, candidate.x, candidate.y) && !game.units.some((unit) => unit.x === candidate.x && unit.y === candidate.y)) || null;
  }

  function buildTower(game, player, x, y) {
    return buildBuilding(game, player, x, y, "defense_tower");
  }

  function buildBuilding(game, player, x, y, type) {
    if (!validPlayer(game, player) || type === "command_tower" || !Object.prototype.hasOwnProperty.call(BUILDINGS, type) || !canBuildAt(game, player, x, y)) return false;
    const spec = BUILDINGS[type];
    if (game.players[player].gold < spec.cost) return false;
    game.players[player].gold -= spec.cost;
    addBuilding(game, player, type, x, y);
    refreshVision(game);
    return true;
  }

  function upgradeTower(game, player, towerId) {
    const tower = game.buildings.find((item) => item.id === towerId && item.player === player && item.type === "defense_tower");
    if (!tower || tower.level >= 3) return false;
    const cost = tower.level === 1 ? 75 : 120;
    if (game.players[player].gold < cost) return false;
    game.players[player].gold -= cost;
    tower.level += 1;
    tower.maxHp += 45;
    tower.hp = Math.min(tower.maxHp, tower.hp + 45);
    refreshVision(game);
    return true;
  }

  function research(game, player, technology) {
    if (!validPlayer(game, player) || !hasBuilding(game, player, "research_lab") || !Object.prototype.hasOwnProperty.call(RESEARCH, technology)) return false;
    if (game.research[player][technology]) return false;
    const spec = RESEARCH[technology];
    if (game.players[player].gold < spec.cost) return false;
    game.players[player].gold -= spec.cost;
    game.research[player][technology] = true;
    if (technology === "reinforced_plating") {
      for (const unit of game.units) {
        if (unit.player !== player) continue;
        const extra = unitSpec(game, player, unit.type).health - unit.maxHp;
        unit.maxHp += extra;
        unit.hp += extra;
      }
    }
    refreshVision(game);
    return true;
  }

  function heapPush(heap, item) {
    let index = heap.length;
    heap.push(item);
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (heap[parent].score <= item.score) break;
      heap[index] = heap[parent];
      index = parent;
    }
    heap[index] = item;
  }

  function heapPop(heap) {
    if (!heap.length) return null;
    const first = heap[0];
    const last = heap.pop();
    if (heap.length) {
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        if (left >= heap.length) break;
        const child = right < heap.length && heap[right].score < heap[left].score ? right : left;
        if (heap[child].score >= last.score) break;
        heap[index] = heap[child];
        index = child;
      }
      heap[index] = last;
    }
    return first;
  }

  function findPath(game, startX, startY, goalX, goalY, unitType) {
    const aerial = unitType && UNITS[unitType].category === "aircraft";
    const minimumCost = aerial ? 0.65 : 0.8;
    if (!inBounds(startX, startY) || !inBounds(goalX, goalY) || !aerial && tileBlocked(game, goalX, goalY)) return null;
    const start = tileIndex(startX, startY);
    const goal = tileIndex(goalX, goalY);
    if (start === goal) return [];
    const total = SIZE * SIZE;
    const previous = new Int32Array(total);
    previous.fill(-1);
    const costs = new Float32Array(total);
    costs.fill(Infinity);
    const closed = new Uint8Array(total);
    const open = [];
    costs[start] = 0;
    heapPush(open, { index: start, score: (Math.abs(goalX - startX) + Math.abs(goalY - startY)) * minimumCost });

    while (open.length) {
      const current = heapPop(open);
      if (closed[current.index]) continue;
      if (current.index === goal) break;
      closed[current.index] = 1;
      const x = current.index % SIZE;
      const y = Math.floor(current.index / SIZE);
      const neighbors = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];
      for (const [nextX, nextY] of neighbors) {
        if (!aerial && tileBlocked(game, nextX, nextY)) continue;
        const next = tileIndex(nextX, nextY);
        if (closed[next]) continue;
        const terrainCost = aerial ? 0.65 : TERRAIN_COST[game.map.terrain[next]];
        const nextCost = costs[current.index] + terrainCost;
        if (nextCost >= costs[next]) continue;
        costs[next] = nextCost;
        previous[next] = current.index;
        const heuristic = (Math.abs(goalX - nextX) + Math.abs(goalY - nextY)) * minimumCost;
        heapPush(open, { index: next, score: nextCost + heuristic });
      }
    }

    if (previous[goal] === -1) return null;
    const path = [];
    for (let index = goal; index !== start; index = previous[index]) path.push({ x: index % SIZE, y: Math.floor(index / SIZE) });
    path.reverse();
    return path;
  }

  function orderUnits(game, player, unitIds, x, y) {
    if (!validPlayer(game, player) || !inBounds(x, y) || !Array.isArray(unitIds)) return false;
    let ordered = false;
    const selected = new Set(unitIds);
    const units = game.units.filter((unit) => unit.player === player && selected.has(unit.id));
    if (!units.length) return false;
    const offsets = [{ x: 0, y: 0 }];
    for (let radius = 1; radius <= 5 && offsets.length < units.length * 3; radius += 1) {
      for (let offsetY = -radius; offsetY <= radius; offsetY += 1) {
        for (let offsetX = -radius; offsetX <= radius; offsetX += 1) {
          if (Math.max(Math.abs(offsetX), Math.abs(offsetY)) === radius) offsets.push({ x: offsetX, y: offsetY });
        }
      }
    }
    const reserved = new Set();
    for (const unit of units) {
      for (const offset of offsets) {
        const targetX = x + offset.x;
        const targetY = y + offset.y;
        if (!inBounds(targetX, targetY) || UNITS[unit.type].category !== "aircraft" && tileBlocked(game, targetX, targetY)) continue;
        const key = tileIndex(targetX, targetY);
        if (reserved.has(key)) continue;
        const path = findPath(game, unit.x, unit.y, targetX, targetY, unit.type);
        if (!path) continue;
        unit.path = path;
        unit.moveProgress = 0;
        reserved.add(key);
        ordered = true;
        break;
      }
    }
    return ordered;
  }

  function spawnUnit(game, player, type, factoryId) {
    if (!validPlayer(game, player) || game.status !== "playing" || !Object.prototype.hasOwnProperty.call(UNITS, type)) return false;
    const spec = unitSpec(game, player, type);
    const factories = game.buildings.filter((building) => building.player === player && building.type === UNITS[type].factory);
    const factory = factoryId === undefined ? factories[0] : factories.find((building) => building.id === factoryId);
    if (!factory) return false;
    if (game.players[player].gold < spec.cost) return false;
    const site = findBuildSite(game, player, factory.x, factory.y);
    if (!site) return false;
    game.players[player].gold -= spec.cost;
    const unit = addUnit(game, player, type, site.x, site.y);
    refreshVision(game);
    return unit.id;
  }

  function lineOfSight(game, startX, startY, targetX, targetY) {
    let x = startX;
    let y = startY;
    const dx = Math.abs(targetX - startX);
    const dy = Math.abs(targetY - startY);
    const stepX = startX < targetX ? 1 : -1;
    const stepY = startY < targetY ? 1 : -1;
    let error = dx - dy;
    while (x !== targetX || y !== targetY) {
      const twice = error * 2;
      if (twice > -dy) {
        error -= dy;
        x += stepX;
      }
      if (twice < dx) {
        error += dx;
        y += stepY;
      }
      if (x === targetX && y === targetY) return true;
      const terrain = game.map.terrain[tileIndex(x, y)];
      if (terrain === "ridge" || terrain === "forest") return false;
    }
    return true;
  }

  function getVisionSources(game, player) {
    const sources = [{ x: game.bases[player].x, y: game.bases[player].y, radius: 7 }];
    for (const unit of game.units) {
      if (unit.player !== player) continue;
      const radius = UNITS[unit.type].sight + (game.map.terrain[tileIndex(unit.x, unit.y)] === "highland" ? 1 : 0);
      sources.push({ x: unit.x, y: unit.y, radius });
    }
    for (const tower of game.towers) {
      if (tower.player === player) {
        const heightBonus = game.map.terrain[tileIndex(tower.x, tower.y)] === "highland" ? 1 : 0;
        sources.push({ x: tower.x, y: tower.y, radius: 5 + tower.level + heightBonus });
      }
    }
    for (const building of game.buildings) {
      if (isAllied(game, player, building.player)) sources.push({ x: building.x, y: building.y, radius: BUILDINGS[building.type].sight });
    }
    return sources;
  }

  function computeVisibility(game, player) {
    const visible = Array(SIZE * SIZE).fill(false);
    for (const source of getVisionSources(game, player)) {
      const minX = Math.max(0, source.x - source.radius);
      const maxX = Math.min(SIZE - 1, source.x + source.radius);
      const minY = Math.max(0, source.y - source.radius);
      const maxY = Math.min(SIZE - 1, source.y + source.radius);
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (Math.hypot(source.x - x, source.y - y) > source.radius) continue;
          if (lineOfSight(game, source.x, source.y, x, y)) visible[tileIndex(x, y)] = true;
        }
      }
    }
    return visible;
  }

  function refreshVision(game) {
    for (let player = 0; player < game.players.length; player += 1) {
      const visible = computeVisibility(game, player);
      for (let ally = 0; ally < game.players.length; ally += 1) {
        if (ally === player || !isAllied(game, player, ally)) continue;
        const allyVisible = computeVisibility(game, ally);
        for (let index = 0; index < visible.length; index += 1) visible[index] = visible[index] || allyVisible[index];
      }
      game.visible[player] = visible;
      for (let index = 0; index < visible.length; index += 1) {
        if (visible[index]) game.explored[player][index] = true;
      }
    }
  }

  function combatTarget(game, unit) {
    const spec = UNITS[unit.type];
    let target = null;
    let targetDistance = Infinity;
    for (const enemy of game.units) {
      if (isAllied(game, enemy.player, unit.player)) continue;
      const distance = Math.hypot(enemy.x - unit.x, enemy.y - unit.y);
      if (distance <= spec.range && distance < targetDistance && lineOfSight(game, unit.x, unit.y, enemy.x, enemy.y)) {
        target = enemy;
        targetDistance = distance;
      }
    }
    if (target) return { target, distance: targetDistance };
    for (const enemy of game.buildings) {
      if (isAllied(game, enemy.player, unit.player)) continue;
      const distance = Math.hypot(enemy.x - unit.x, enemy.y - unit.y);
      if (distance <= spec.range && distance < targetDistance && lineOfSight(game, unit.x, unit.y, enemy.x, enemy.y)) {
        target = enemy;
        targetDistance = distance;
      }
    }
    return target ? { target, distance: targetDistance } : null;
  }

  function isShielded(game, building) {
    return game.buildings.some((shield) => isAllied(game, shield.player, building.player)
      && shield.type === "shield_generator"
      && Math.hypot(shield.x - building.x, shield.y - building.y) <= BUILDINGS.shield_generator.shieldRadius);
  }

  function damageStructure(game, building, damage) {
    const reduction = isShielded(game, building) ? 0.55 : 1;
    building.hp -= Math.max(1, Math.ceil(damage * reduction));
  }

  function updateMatchOutcome(game) {
    for (const player of game.players) {
      const command = game.buildings.find((building) => building.player === player.id && building.type === "command_tower");
      player.nexus = command ? Math.ceil(command.hp / command.maxHp * 100) : 0;
      player.eliminated = !game.buildings.some((building) => building.player === player.id);
    }

    if (game.mode === "coop") {
      if (game.players[2].eliminated) {
        game.winner = 0;
        game.status = "finished";
      } else if (game.players[0].eliminated && game.players[1].eliminated) {
        game.winner = 1;
        game.status = "finished";
      }
      return;
    }
    const activeTeams = new Set(game.players.filter((player) => !player.eliminated).map((player) => player.team));
    if (activeTeams.size <= 1 && game.players.some((player) => player.eliminated)) {
      game.winner = activeTeams.size ? Array.from(activeTeams)[0] : null;
      game.status = "finished";
    }
  }

  function step(game, deltaSeconds) {
    if (!game || game.status !== "playing" || !Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const delta = Math.min(deltaSeconds, 1);
    game.elapsed += delta;
    game.incomeElapsed += delta;
    game.visionElapsed += delta;

    while (game.incomeElapsed >= INCOME_INTERVAL) {
      game.incomeElapsed -= INCOME_INTERVAL;
      for (const player of game.players) {
        const factionBonus = FACTIONS[player.faction].bonuses.income;
        const generators = game.buildings.filter((building) => building.player === player.id && building.type === "power_plant").length;
        const bossIncome = game.mode === "coop" && player.id === 2 ? game.bossDifficulty === "brutal" ? 45 : game.bossDifficulty === "hard" ? 25 : 0 : 0;
        player.gold += INCOME + factionBonus + generators * BUILDINGS.power_plant.income + bossIncome;
      }
    }

    for (const building of game.buildings) {
      building.cooldown = Math.max(0, building.cooldown - delta);
      if (building.type !== "defense_tower" || building.cooldown > 0) continue;
      const spec = BUILDINGS.defense_tower;
      const highGround = game.map.terrain[tileIndex(building.x, building.y)] === "highland" ? 0.75 : 0;
      const range = spec.range + (building.level - 1) * 0.8 + highGround;
      const target = game.units
        .filter((unit) => !isAllied(game, unit.player, building.player))
        .map((unit) => ({ unit, distance: Math.hypot(unit.x - building.x, unit.y - building.y) }))
        .filter((entry) => entry.distance <= range && lineOfSight(game, building.x, building.y, entry.unit.x, entry.unit.y))
        .sort((first, second) => first.distance - second.distance)[0];
      if (target) {
        target.unit.hp -= spec.damage + (building.level - 1) * 6;
        building.cooldown = spec.attackRate;
      }
    }

    for (const hospital of game.buildings.filter((building) => building.type === "field_hospital")) {
      if (hospital.cooldown > 0) continue;
      const patient = game.units
        .filter((unit) => isAllied(game, unit.player, hospital.player) && unit.hp < unit.maxHp && Math.hypot(unit.x - hospital.x, unit.y - hospital.y) <= 5)
        .sort((first, second) => first.hp / first.maxHp - second.hp / second.maxHp)[0];
      if (patient) {
        patient.hp = Math.min(patient.maxHp, patient.hp + BUILDINGS.field_hospital.heals);
        hospital.cooldown = 1;
      }
    }

    for (const unit of game.units) {
      const spec = unitSpec(game, unit.player, unit.type);
      unit.attackCooldown = Math.max(0, unit.attackCooldown - delta);
      const engagement = combatTarget(game, unit);
      if (engagement) {
        if (unit.attackCooldown === 0) {
          const target = engagement.target;
          const cover = game.map.terrain[tileIndex(target.x, target.y)] === "forest" ? 0.75 : 1;
          if (game.units.includes(target)) target.hp -= Math.max(1, Math.ceil(spec.damage * cover));
          else damageStructure(game, target, spec.structureDamage * cover);
          unit.attackCooldown = spec.attackRate;
        }
        unit.moveProgress = 0;
        continue;
      }
      if (!unit.path.length) continue;
      unit.moveProgress += spec.speed * delta;
      while (unit.path.length) {
        const next = unit.path[0];
        const tileCost = spec.category === "aircraft" ? 0.65 : TERRAIN_COST[game.map.terrain[tileIndex(next.x, next.y)]];
        if (!Number.isFinite(tileCost)) {
          unit.path = [];
          unit.moveProgress = 0;
          break;
        }
        if (unit.moveProgress < tileCost) break;
        const destination = unit.path.shift();
        unit.x = destination.x;
        unit.y = destination.y;
        unit.moveProgress -= tileCost;
      }
    }

    game.units = game.units.filter((unit) => unit.hp > 0);
    game.towers = game.towers.filter((tower) => tower.hp > 0);
    game.buildings = game.buildings.filter((building) => building.hp > 0);
    updateMatchOutcome(game);
    if (game.visionElapsed >= 0.5) {
      game.visionElapsed = 0;
      refreshVision(game);
    }
  }

  function botAction(game, playerId) {
    const player = Number.isInteger(playerId) ? playerId : 1;
    if (!game || game.status !== "playing" || !validPlayer(game, player) || !game.aiPlayers.includes(player)) return null;
    const base = game.bases[player];
    const gold = game.players[player].gold;
    const priorities = ["barracks", "motor_pool", "airfield", "siege_foundry", "power_plant", "defense_tower", "radar_array", "shield_generator", "field_hospital", "research_lab"];
    const missing = priorities.find((type) => !hasBuilding(game, player, type) && gold >= BUILDINGS[type].cost);
    if (missing) {
      const site = findBuildSite(game, player, base.x + (Math.random() * 9 | 0) - 4, base.y + (Math.random() * 9 | 0) - 4);
      if (site && buildBuilding(game, player, site.x, site.y, missing)) return { type: "building", buildingType: missing };
    }

    const enemies = game.players.filter((other) => !other.eliminated && !isAllied(game, player, other.id));
    const target = enemies
      .map((enemy) => game.buildings.find((building) => building.player === enemy.id && building.type === "command_tower"))
      .filter(Boolean)
      .sort((first, second) => Math.hypot(first.x - base.x, first.y - base.y) - Math.hypot(second.x - base.x, second.y - base.y))[0];
    const idleUnits = game.units.filter((unit) => unit.player === player && unit.path.length === 0);
    if (target && idleUnits.length > 0) {
      orderUnits(game, player, idleUnits.map((unit) => unit.id), target.x, target.y);
      return { type: "move" };
    }

    const available = availableUnits(game, player).filter((type) => UNITS[type].factory && UNITS[type].cost <= gold);
    if (available.length) {
      const type = available[Math.floor(Math.random() * available.length)];
      const factory = game.buildings.find((building) => building.player === player && building.type === UNITS[type].factory);
      const id = spawnUnit(game, player, type, factory.id);
      if (id && target) orderUnits(game, player, [id], target.x, target.y);
      return id ? { type: "train", unitType: type } : null;
    }
    return null;
  }

  function bossAction(game) {
    return botAction(game, 2);
  }

  function snapshot(game) {
    return JSON.parse(JSON.stringify(game));
  }

  function snapshotFor(game, player) {
    const view = snapshot(game);
    const visible = game.visible[player];
    view.visible = visible.slice();
    view.explored = game.explored[player].slice();
    view.units = view.units.filter((unit) => isAllied(game, unit.player, player) || visible[tileIndex(unit.x, unit.y)]);
    view.units.forEach((unit) => {
      if (!isAllied(game, unit.player, player)) {
        unit.path = [];
        unit.moveProgress = 0;
      }
    });
    view.towers = view.towers.filter((tower) => isAllied(game, tower.player, player) || visible[tileIndex(tower.x, tower.y)]);
    view.buildings = view.buildings.filter((building) => isAllied(game, building.player, player) || visible[tileIndex(building.x, building.y)]);
    view.players.forEach((other, index) => {
      if (index !== player) other.gold = null;
    });
    view.research = view.research.map((research, index) => index === player ? research : {});
    return view;
  }

  return {
    SIZE,
    INCOME,
    INCOME_INTERVAL,
    TOWER_COST,
    BUILDINGS,
    FACTIONS,
    UNITS,
    RESEARCH,
    TERRAIN_COST,
    MAPS,
    buildingName,
    unitSpec,
    isAllied,
    createGame,
    availableUnits,
    isUnitAvailable,
    canBuildAt,
    buildTower,
    buildBuilding,
    upgradeTower,
    research,
    orderUnits,
    spawnUnit,
    botAction,
    bossAction,
    computeVisibility,
    step,
    snapshot,
    snapshotFor
  };
});
