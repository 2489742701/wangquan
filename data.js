// --- 数据配置表 ---
let globalGold = 300;
let nextUnitId = 100;
let tickTimer = 0;
let mapGrid = Array(MAP_SIZE).fill(0).map(() => Array(MAP_SIZE).fill(0));

const UNIT_DATA = {
    villager: { name: '煤渣劳工', armor: 'none', attack: 5, range: 4, atkSpeed: 60, hp: 30, isRanged: true },
    soldier:  { name: '蒸汽火枪手', armor: 'medium', attack: 15, range: 5, atkSpeed: 80, hp: 60, isRanged: true },
    knight:   { name: '铁卫骑士', armor: 'heavy', attack: 25, range: 1.2, atkSpeed: 50, hp: 120, isRanged: false }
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
    9: { name: '炉渣巨石', w: 1, h: 1, height: 15, cost: 0, buildTime: 0, colorT: '#95a5a6', colorS: '#7f8c8d', type: 'rock', hp: 9999 },
    10: { name: '焦枯木', w: 1, h: 1, height: 25, cost: 0, buildTime: 0, colorT: '#27ae60', colorS: '#5d4037', type: 'tree', hp: 30 },
    11: { name: '石质围墙', w: 1, h: 1, height: 30, cost: 30, buildTime: 40, colorT: '#bdc3c7', colorS: '#7f8c8d', type: 'wall', category: 'wall', hp: 400 },
    12: { name: '铁质围墙', w: 1, h: 1, height: 40, cost: 80, buildTime: 60, colorT: '#5d6d7e', colorS: '#34495e', type: 'wall', category: 'wall', hp: 1000 },
    13: { name: '城门', w: 1, h: 1, height: 20, cost: 50, buildTime: 30, colorT: '#d35400', colorS: '#a04000', type: 'gate', category: 'wall', isPassable: true, isLocked: true, hp: 200 },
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
    gameState.floatingTexts.push({ x, y, text, color, life: 60, maxLife: 60, floatY: 0 });
}

function spawnParticles(x, y, color, count, isSmoke) {
    if (gameState.particles.length > 200) return;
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
    let path = [{x: ex, y: ey}];
    if (mapGrid[ex] && mapGrid[ex][ey]) {
        let bAtTarget = gameState.buildings.find(b => ex >= b.lx && ex < b.lx + b.data.w && ey >= b.ly && ey < b.ly + b.data.h);
        if (bAtTarget && bAtTarget.data.isPassable && !bAtTarget.isLocked) return path;
        if (mapGrid[ex][ey] !== 0) {
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
                let nx = ex + dx, ny = ey + dy;
                if (nx >= 0 && ny >= 0 && nx < MAP_SIZE && ny < MAP_SIZE && mapGrid[nx][ny] === 0) return [{x: nx, y: ny}];
                let nb = gameState.buildings.find(b => nx >= b.lx && nx < b.lx + b.data.w && ny >= b.ly && ny < b.ly + b.data.h);
                if (nb && nb.data.isPassable && !nb.isLocked) return [{x: nx, y: ny}];
            }
        }
    }
    return path;
}