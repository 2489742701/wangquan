// --- 数据配置表 ---
let globalGold = 300;
let nextUnitId = 100;
let tickTimer = 0;
let mapGrid = Array(MAP_SIZE).fill(0).map(() => Array(MAP_SIZE).fill(0));

const UNIT_DATA = {
    villager: { name: '煤渣劳工', armor: 'none', attack: 5, range: 4, atkSpeed: 60, hp: 30, isRanged: true },
    soldier:  { name: '蒸汽火枪手', armor: 'medium', attack: 15, range: 5, atkSpeed: 80, hp: 60, isRanged: true },
    soldier_heavy: { name: '重装火枪手', armor: 'heavy', attack: 20, range: 5, atkSpeed: 100, hp: 100, isRanged: true },
    knight:   { name: '铁卫骑士', armor: 'heavy', attack: 25, range: 1.2, atkSpeed: 50, hp: 120, isRanged: false },
    knight_light: { name: '轻骑斥候', armor: 'none', attack: 15, range: 1.2, atkSpeed: 35, hp: 60, isRanged: false },
    archer:   { name: '长弓猎手', armor: 'none', attack: 12, range: 7, atkSpeed: 70, hp: 35, isRanged: true },
    mage:     { name: '炼金术士', armor: 'none', attack: 30, range: 6, atkSpeed: 120, hp: 40, isRanged: true },
    scout:    { name: '侦察机兵', armor: 'none', attack: 8, range: 4, atkSpeed: 50, hp: 40, isRanged: true },
    scout_small: { name: '轻侦哨兵', armor: 'none', attack: 5, range: 3, atkSpeed: 40, hp: 25, isRanged: true },
    treasure_hunter: { name: '宝物猎人', armor: 'none', attack: 10, range: 1.5, atkSpeed: 60, hp: 50, isRanged: false },
    mercenary: { name: '佣兵', armor: 'medium', attack: 18, range: 1.5, atkSpeed: 55, hp: 80, isRanged: false },
    robot:    { name: '蒸汽机甲', armor: 'heavy', attack: 35, range: 1.5, atkSpeed: 80, hp: 200, isRanged: false },
    robot_soldier: { name: '武装机甲', armor: 'heavy', attack: 25, range: 5, atkSpeed: 90, hp: 150, isRanged: true }
};

const BUILD_DATA = {
    1: { name: '木质围墙', w: 1, h: 1, height: 20, cost: 10, buildTime: 20, colorT: '#795548', colorS: '#5D4037', type: 'wall', category: 'wall', hp: 100 },
    2: { name: '王权中枢', w: 4, h: 4, height: 60, cost: 0, buildTime: 0, colorT: '#34495E', colorS: '#2C3E50', type: 'base' },
    3: { name: '露天矿脉', w: 1, h: 1, height: 15, cost: 0, buildTime: 0, colorT: '#F1C40F', colorS: '#F39C12', type: 'resource' },
    4: { name: '蒸汽炼金厂', w: 1, h: 2, height: 45, cost: 50, buildTime: 180, colorT: '#D35400', colorS: '#A04000', type: 'factory' },
    5: { name: '铁血兵营', w: 2, h: 2, height: 35, cost: 100, buildTime: 200, colorT: '#7F8C8D', colorS: '#616A6B', type: 'barracks' },
    6: { name: '蒸汽林场', w: 2, h: 2, height: 30, cost: 40, buildTime: 120, colorT: '#27ae60', colorS: '#2ecc71', type: 'economy' },
    7: { name: '重型农场', w: 4, h: 3, height: 20, cost: 60, buildTime: 150, colorT: '#d35400', colorS: '#e67e22', type: 'economy' },
    8: { name: '灰烬麦田', w: 4, h: 4, height: 5, cost: 30, buildTime: 80, colorT: '#f1c40f', colorS: '#f39c12', type: 'economy' },
    9: { name: '炉渣巨石', w: 1, h: 1, height: 15, cost: 0, buildTime: 0, colorT: '#95a5a6', colorS: '#7f8c8d', type: 'rock', hp: 200 },
    10: { name: '焦枯木', w: 1, h: 1, height: 25, cost: 0, buildTime: 0, colorT: '#27ae60', colorS: '#5d4037', type: 'tree', hp: 100 },
    11: { name: '石质围墙', w: 1, h: 1, height: 30, cost: 30, buildTime: 40, colorT: '#bdc3c7', colorS: '#7f8c8d', type: 'wall', category: 'wall', hp: 400 },
    12: { name: '铁质围墙', w: 1, h: 1, height: 40, cost: 80, buildTime: 60, colorT: '#5d6d7e', colorS: '#34495e', type: 'wall', category: 'wall', hp: 1000 },
    13: { name: '城门', w: 3, h: 1, height: 20, cost: 50, buildTime: 30, colorT: '#d35400', colorS: '#a04000', type: 'gate', category: 'wall', isPassable: true, isLocked: true, hp: 200 },
    14: { name: '箭塔', w: 1, h: 1, height: 60, cost: 120, buildTime: 200, colorT: '#bdc3c7', colorS: '#7f8c8d', type: 'tower', category: 'wall', hp: 300, range: 8, attack: 10 },
    15: { name: '炮塔', w: 1, h: 1, height: 70, cost: 200, buildTime: 300, colorT: '#5d6d7e', colorS: '#34495e', type: 'tower', category: 'wall', hp: 500, range: 10, attack: 40 },
    16: { name: '哨塔', w: 1, h: 1, height: 50, cost: 80, buildTime: 120, colorT: '#f39c12', colorS: '#e67e22', type: 'tower', category: 'wall', hp: 150, range: 12, attack: 0 }
};

let gameState = {
    buildings: [],
    units: [],
    selectionBox: { active: false, startX: 0, startY: 0, endX: 0, endY: 0 },
    currentBuildType: null,
    isDraggingWall: false,
    wallStartG: null,
    wallDragPoints: [],
    ghostPos: null,
    floatingTexts: [],
    projectiles: [],
    particles: []
};

// --- 效果系统 ---
function triggerAlert(building) {
    try {
        let actx = new (window.AudioContext || window.webkitAudioContext)();
        let osc = actx.createOscillator(); let gain = actx.createGain();
        osc.type = 'sine'; osc.frequency.value = 880;
        gain.gain.value = 0.3;
        osc.connect(gain); gain.connect(actx.destination);
        osc.start(); osc.stop(actx.currentTime + 0.15);
    } catch(e) {}
    let alertDiv = document.createElement('div');
    alertDiv.style.cssText = 'position:fixed;top:50px;left:50%;transform:translateX(-50%);background:#c0392b;color:#fff;padding:10px 20px;border-radius:4px;z-index:9999;font-weight:bold;';
    alertDiv.innerText = `⚠ ${building.data.name} 遭到攻击！`;
    document.body.appendChild(alertDiv);
    setTimeout(() => alertDiv.remove(), 3000);
    gameState.units.filter(u => u.team === 1 && u.type === 'villager' && Math.hypot(u.wx - building.lx, u.wy - building.ly) <= 5).forEach(v => { v.isAlerted = 100; });
}

function addFloatingText(x, y, text, color) {
    if (gameState.floatingTexts.length > 50) gameState.floatingTexts.shift();
    gameState.floatingTexts.push({ x, y, text, color, life: 60, maxLife: 60, floatY: 0 });
}

function spawnParticles(x, y, color, count, isSmoke) {
    if (gameState.particles.length > 100) return;
    for (let i = 0; i < count; i++) {
        let p = {
            wx: x, wy: y,
            vx: (Math.random() - 0.5) * 0.2,
            vy: (Math.random() - 0.5) * 0.2,
            life: 30, maxLife: 30,
            color: color,
            size: 2 + Math.random() * 2,
            isSmoke: isSmoke
        };
        if (isSmoke) p.vy -= 0.1;
        gameState.particles.push(p);
    }
}

// --- 精灵动画系统 ---
const ANIM_FRAME_COUNT = 4;
const ANIM_SPEED = { idle: 15, walk: 8, jump: 10, death: 20 };

function getUnitAnimState(unit) {
    if (unit.hp <= 0) return 'death';
    if (unit.state === 'garrisoned') return 'idle';
    if (unit.path && unit.path.length > 0) return 'walk';
    if (unit.state === 'moving') return 'walk';
    if (unit.state === 'chopping' || unit.state === 'attacking') return 'walk';
    return 'idle';
}

function updateUnitAnim(unit) {
    let animState = getUnitAnimState(unit);
    if (unit.animState !== animState) {
        unit.animState = animState;
        unit.animFrame = 0;
        unit.animTimer = 0;
    }
    unit.animTimer = (unit.animTimer || 0) + 1;
    let speed = ANIM_SPEED[animState] || 10;
    if (unit.animTimer >= speed) {
        unit.animTimer = 0;
        unit.animFrame = ((unit.animFrame || 0) + 1) % ANIM_FRAME_COUNT;
        if (animState === 'death' && unit.animFrame >= 3) unit.animFrame = 3;
    }
    if (animState === 'walk' && Math.random() < 0.003) {
        unit.animState = 'jump'; unit.animFrame = 0; unit.animTimer = 0;
    }
}

// --- 建筑工厂 ---
function addBuilding(typeId, x, y, team, isInstant = false, gold = 0, groupId = null) {
    let bData = BUILD_DATA[typeId];
    let b = {
        id: Math.random(), typeId, data: bData, team, lx: x, ly: y, selected: false,
        buildProgress: isInstant ? bData.buildTime : 0, isBuilt: isInstant, goldLeft: gold, groupId: groupId,
        queue: [], prodTimer: 0, prodMax: 0, rallyPoint: null,
        hp: bData.hp || 0, maxHp: bData.hp || 0,
        garrisonedUnits: [], militaryCapacity: 5, isArmed: false, atkTimer: 0,
        isLocked: bData.isLocked !== undefined ? bData.isLocked : false
    };
    gameState.buildings.push(b);
    for(let i=0; i<bData.w; i++) for(let j=0; j<bData.h; j++) mapGrid[x+i][y+j] = typeId;
    if (typeof markStaticDirty === 'function') markStaticDirty();
    return b;
}

// --- 工具函数 ---
function getLinePoints(x0, y0, x1, y1) {
    let points = [];
    let dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    let sx = (x0 < x1) ? 1 : -1, sy = (y0 < y1) ? 1 : -1;
    let err = dx - dy;
    while (true) {
        points.push({x: x0, y: y0});
        if (x0 === x1 && y0 === y1) break;
        let e2 = 2 * err;
        if (e2 > -dy) { err -= dy; x0 += sx; }
        if (e2 < dx) { err += dx; y0 += sy; }
    }
    return points;
}

function selectWallGroup(b) {
    if (!b.data.category || b.data.category !== 'wall') return;
    let visited = new Set();
    let queue = [b];
    while (queue.length > 0) {
        let cur = queue.shift();
        if (visited.has(cur.id)) continue;
        visited.add(cur.id);
        cur.selected = true;
        gameState.buildings.forEach(nb => {
            if (visited.has(nb.id)) return;
            if (!nb.data.category || nb.data.category !== 'wall') return;
            if (Math.abs(nb.lx - cur.lx) <= 1 && Math.abs(nb.ly - cur.ly) <= 1) queue.push(nb);
        });
    }
}

function findPath(sx, sy, ex, ey) {
    sx = Math.round(sx); sy = Math.round(sy); ex = Math.round(ex); ey = Math.round(ey);
    if (sx === ex && sy === ey) return [];
    if (ex < 0 || ey < 0 || ex >= MAP_SIZE || ey >= MAP_SIZE) return [{x: ex, y: ey}];

    let bAtTarget = gameState.buildings.find(b => ex >= b.lx && ex < b.lx + b.data.w && ey >= b.ly && ey < b.ly + b.data.h);
    if (bAtTarget && bAtTarget.data.isPassable && !bAtTarget.isLocked) return [{x: ex, y: ey}];

    let openSet = [];
    let closedSet = new Set();
    let gScore = {};
    let fScore = {};
    let cameFrom = {};
    let key = (x, y) => x + ',' + y;
    let heuristic = (x1, y1, x2, y2) => Math.abs(x1 - x2) + Math.abs(y1 - y2);

    let startKey = key(sx, sy);
    gScore[startKey] = 0;
    fScore[startKey] = heuristic(sx, sy, ex, ey);
    openSet.push({x: sx, y: sy, f: fScore[startKey]});

    let maxIter = 2000;
    while (openSet.length > 0 && maxIter-- > 0) {
        openSet.sort((a, b) => a.f - b.f);
        let current = openSet.shift();
        let ck = key(current.x, current.y);

        if (current.x === ex && current.y === ey) {
            let path = [];
            let k = ck;
            while (cameFrom[k] !== undefined) {
                let parts = k.split(',');
                path.unshift({x: parseInt(parts[0]), y: parseInt(parts[1])});
                k = cameFrom[k];
            }
            return path;
        }

        closedSet.add(ck);

        let neighbors = [
            {x: current.x+1, y: current.y}, {x: current.x-1, y: current.y},
            {x: current.x, y: current.y+1}, {x: current.x, y: current.y-1},
            {x: current.x+1, y: current.y+1}, {x: current.x+1, y: current.y-1},
            {x: current.x-1, y: current.y+1}, {x: current.x-1, y: current.y-1}
        ];

        for (let n of neighbors) {
            if (n.x < 0 || n.y < 0 || n.x >= MAP_SIZE || n.y >= MAP_SIZE) continue;
            let nk = key(n.x, n.y);
            if (closedSet.has(nk)) continue;

            if (mapGrid[n.x][n.y] !== 0) {
                let nb = gameState.buildings.find(b => n.x >= b.lx && n.x < b.lx + b.data.w && n.y >= b.ly && n.y < b.ly + b.data.h);
                if (!nb || !nb.data.isPassable || nb.isLocked) continue;
            }

            let isDiag = (n.x !== current.x && n.y !== current.y);
            if (isDiag) {
                if (mapGrid[current.x + (n.x - current.x)][current.y] !== 0 || mapGrid[current.x][current.y + (n.y - current.y)] !== 0) continue;
            }

            let tentG = gScore[ck] + (isDiag ? 1.414 : 1);
            if (gScore[nk] === undefined || tentG < gScore[nk]) {
                cameFrom[nk] = ck;
                gScore[nk] = tentG;
                fScore[nk] = tentG + heuristic(n.x, n.y, ex, ey);
                if (!openSet.find(o => o.x === n.x && o.y === n.y)) {
                    openSet.push({x: n.x, y: n.y, f: fScore[nk]});
                }
            }
        }
    }

    return [{x: ex, y: ey}];
}