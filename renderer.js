// --- 渲染器核心配置 ---
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;
const TILE_W = 64, TILE_H = 32, MAP_SIZE = 100;

let camera = { x: 0, y: 0, zoom: 0.6, isPanning: false, lastX: 0, lastY: 0, vx: 0, vy: 0 };

function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; ctx.imageSmoothingEnabled = false; }
window.addEventListener('resize', resizeCanvas); resizeCanvas();

// --- 数学矩阵 ---
function getGrid(clientX, clientY) {
    let worldX = (clientX - canvas.width / 2) / camera.zoom + camera.x;
    let worldY = (clientY - canvas.height / 4) / camera.zoom + camera.y;
    return { x: Math.floor(worldX / TILE_W + worldY / TILE_H), y: Math.floor(worldY / TILE_H - worldX / TILE_W) };
}
function getScreenX(wx, wy) { return ((wx - wy) * (TILE_W / 2) - camera.x) * camera.zoom + canvas.width / 2; }
function getScreenY(wx, wy) { return ((wx + wy) * (TILE_H / 2) - camera.y) * camera.zoom + canvas.height / 4; }

// --- 精灵图加载器 ---
const SPRITE_FRAMES = {};
const SPRITE_READY = {};

function loadSprite(unitKey) {
    if (SPRITE_READY[unitKey]) return;
    SPRITE_READY[unitKey] = true;
    SPRITE_FRAMES[unitKey] = {};
    ['idle', 'walk', 'jump', 'death'].forEach(state => {
        SPRITE_FRAMES[unitKey][state] = [];
        for (let i = 0; i < 4; i++) {
            let img = new Image();
            img.src = `assets/sprites/${unitKey}/${state}_${i}.png`;
            SPRITE_FRAMES[unitKey][state].push(img);
        }
    });
}

function initAllSprites() {
    ['villager', 'soldier', 'soldier_heavy', 'knight', 'knight_light',
     'archer', 'mage', 'scout', 'scout_small',
     'treasure_hunter', 'mercenary', 'robot', 'robot_soldier'].forEach(k => loadSprite(k));
}
initAllSprites();

function getSpriteFrame(unit) {
    let key = unit.type;
    if (!SPRITE_FRAMES[key]) return null;
    let animState = unit.animState || 'idle';
    let frame = unit.animFrame || 0;
    let frames = SPRITE_FRAMES[key][animState];
    if (!frames || !frames[frame] || !frames[frame].complete) return null;
    return frames[frame];
}

// --- 美术资产管理器 ---
const ASSETS = {};

// --- 静态建筑层 (树木/石头/已建成围墙 离屏缓存) ---
const staticCanvas = document.createElement('canvas');
staticCanvas.width = MAP_SIZE * TILE_W * 2;
staticCanvas.height = MAP_SIZE * TILE_H * 2;
const staticCtx = staticCanvas.getContext('2d');
staticCtx.imageSmoothingEnabled = false;
let staticLayerDirty = true;
const STATIC_OFFSET_X = staticCanvas.width / 2;
const STATIC_OFFSET_Y = 100;

function isStaticBuilding(b) {
    if (b.data.type === 'rock' || b.data.type === 'tree') return true;
    if (b.data.category === 'wall' && b.data.type !== 'gate' && b.isBuilt) return true;
    return false;
}

function drawPartOn(c, lx, ly, w, h, height, cSide, cTop) {
    let pts = [{x:lx, y:ly}, {x:lx+w, y:ly}, {x:lx+w, y:ly+h}, {x:lx, y:ly+h}].map(p => ({
        x: (p.x - p.y) * (TILE_W / 2), y: (p.x + p.y) * (TILE_H / 2)
    }));
    let topPts = pts.map(p => ({ x: p.x, y: p.y - height }));
    c.fillStyle = cSide; c.beginPath(); c.moveTo(pts[3].x, pts[3].y); c.lineTo(pts[2].x, pts[2].y); c.lineTo(topPts[2].x, topPts[2].y); c.lineTo(topPts[3].x, topPts[3].y); c.fill(); c.stroke();
    c.fillStyle = cSide; c.beginPath(); c.moveTo(pts[2].x, pts[2].y); c.lineTo(pts[1].x, pts[1].y); c.lineTo(topPts[1].x, topPts[1].y); c.lineTo(topPts[2].x, topPts[2].y); c.fill(); c.stroke();
    c.fillStyle = cTop; c.beginPath(); c.moveTo(topPts[0].x, topPts[0].y); c.lineTo(topPts[1].x, topPts[1].y); c.lineTo(topPts[2].x, topPts[2].y); c.lineTo(topPts[3].x, topPts[3].y); c.fill(); c.stroke();
}

function drawBuildingOn(c, b, ratio) {
    c.save();
    c.translate(STATIC_OFFSET_X, STATIC_OFFSET_Y);

    function drawPart(lx, ly, w, h, height, cSide, cTop) { drawPartOn(c, lx, ly, w, h, height, cSide, cTop); }

    let ptsB = [{x:b.lx, y:b.ly}, {x:b.lx+b.data.w, y:b.ly}, {x:b.lx+b.data.w, y:b.ly+b.data.h}, {x:b.lx, y:b.ly+b.data.h}].map(p => ({
        x: (p.x - p.y) * (TILE_W / 2), y: (p.x + p.y) * (TILE_H / 2)
    }));

    if (b.data.type === 'rock') {
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = (ptsB[0].y + ptsB[2].y) / 2 - 10;
        c.fillStyle = '#6b7b8d'; c.strokeStyle = '#4a5568'; c.lineWidth = 1;
        c.beginPath(); c.ellipse(cx, cy, 22, 13, 0, 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = '#8fa4b5';
        c.beginPath(); c.ellipse(cx - 3, cy - 4, 12, 8, -0.2, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#a8c0d0';
        c.beginPath(); c.ellipse(cx - 6, cy - 6, 5, 3, -0.4, 0, Math.PI * 2); c.fill();
    } else if (b.data.type === 'tree') {
        let bx = (ptsB[0].x + ptsB[2].x) / 2, by = ptsB[0].y;
        c.fillStyle = '#4a3728'; c.fillRect(bx - 3, by - 38, 6, 38);
        c.fillStyle = '#1a5c2a';
        c.beginPath(); c.moveTo(bx, by - 70); c.lineTo(bx + 20, by - 38); c.lineTo(bx, by - 25); c.lineTo(bx - 20, by - 38); c.closePath(); c.fill();
        c.fillStyle = '#2d8a42';
        c.beginPath(); c.moveTo(bx, by - 58); c.lineTo(bx + 14, by - 38); c.lineTo(bx, by - 28); c.lineTo(bx - 14, by - 38); c.closePath(); c.fill();
        c.fillStyle = '#45a85c';
        c.beginPath(); c.moveTo(bx, by - 50); c.lineTo(bx + 8, by - 38); c.lineTo(bx, by - 30); c.lineTo(bx - 8, by - 38); c.closePath(); c.fill();
    } else if (b.data.category === 'wall' && b.data.type !== 'gate') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, 1, 1, h * 0.65, b.data.colorS, b.data.colorS);
        drawPart(b.lx - 0.08, b.ly - 0.08, 1.16, 1.16, h * 0.35, b.data.colorT, b.data.colorT);
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = ptsB[0].y - h;
        c.fillStyle = '#444'; c.fillRect(cx - 4, cy - 5, 8, 5);
        c.fillStyle = '#666'; c.fillRect(cx - 3, cy - 3, 6, 3);
    }

    c.restore();
}

function updateStaticLayer() {
    staticCtx.clearRect(0, 0, staticCanvas.width, staticCanvas.height);
    let staticBuildings = gameState.buildings.filter(b => isStaticBuilding(b));
    staticBuildings.sort((a, b) => (a.lx + a.ly) - (b.lx + b.ly));
    staticBuildings.forEach(b => drawBuildingOn(staticCtx, b, 1));
    staticLayerDirty = false;
}

function markStaticDirty() { staticLayerDirty = true; }

// --- 动态建筑绘制 (主Canvas) ---
function drawBuilding(b, ratio) {
    let ptsB = [{x:b.lx, y:b.ly}, {x:b.lx+b.data.w, y:b.ly}, {x:b.lx+b.data.w, y:b.ly+b.data.h}, {x:b.lx, y:b.ly+b.data.h}].map(p => ({
        x: (p.x - p.y) * (TILE_W / 2), y: (p.x + p.y) * (TILE_H / 2)
    }));

    function drawPart(lx, ly, w, h, height, cSide, cTop) { drawPartOn(ctx, lx, ly, w, h, height, cSide, cTop); }

    if (ASSETS[b.data.type] && ASSETS[b.data.type].complete) {
        ctx.drawImage(ASSETS[b.data.type], ptsB[0].x - 64, ptsB[0].y - 128);
    } else if (b.data.type === 'gate') {
        let h = b.data.height * ratio;
        let gw = b.data.w, gh = b.data.h;
        drawPart(b.lx, b.ly, gw, gh, h * 0.65, '#5D4037', '#6D4C41');
        drawPart(b.lx - 0.08, b.ly - 0.08, gw + 0.16, gh + 0.16, h * 0.2, '#795548', '#8D6E63');
        drawPart(b.lx + 0.15, b.ly + 0.15, gw - 0.3, gh - 0.3, h * 0.15, '#d35400', '#e67e22');
        let cx = (ptsB[0].x + ptsB[2].x) / 2, by = ptsB[0].y;
        if (b.isLocked) {
            ctx.fillStyle = '#3E2723'; ctx.fillRect(cx - 5, by - h * 0.55, 10, h * 0.4);
            ctx.fillStyle = '#f1c40f'; ctx.fillRect(cx - 2, by - h * 0.45, 4, 4);
        } else {
            ctx.fillStyle = '#4E342E'; ctx.fillRect(cx - 6, by - h * 0.55, 12, h * 0.4);
        }
    } else if (b.data.type === 'tower') {
        let h = b.data.height * ratio;
        drawPart(b.lx - 0.25, b.ly - 0.25, 1.5, 1.5, h * 0.12, '#1a252f', '#2c3e50');
        drawPart(b.lx + 0.12, b.ly + 0.12, 0.76, 0.76, h * 0.5, '#2c3e50', '#4a6274');
        drawPart(b.lx - 0.25, b.ly - 0.25, 1.5, 1.5, h * 0.08, '#7b241c', '#c0392b');
        drawPart(b.lx + 0.12, b.ly + 0.12, 0.76, 0.76, h * 0.25, '#c0392b', '#e74c3c');
        let sx = (b.lx - b.ly) * (TILE_W / 2);
        let sy = (b.lx + b.ly) * (TILE_H / 2) - h * 0.55;
        ctx.fillStyle = '#0d0d0d'; ctx.fillRect(sx - 5, sy - 5, 10, 10);
        ctx.fillStyle = '#1a1a2e'; ctx.fillRect(sx - 3, sy - 3, 6, 6);
        if (b.data.attack > 0) {
            ctx.fillStyle = '#e74c3c'; ctx.fillRect(sx - 1, sy - 1, 2, 2);
        }
    } else if (b.data.category === 'wall' && b.data.type !== 'gate') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, 1, 1, h * 0.65, b.data.colorS, b.data.colorS);
        drawPart(b.lx - 0.08, b.ly - 0.08, 1.16, 1.16, h * 0.35, b.data.colorT, b.data.colorT);
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = ptsB[0].y - h;
        ctx.fillStyle = '#444'; ctx.fillRect(cx - 4, cy - 5, 8, 5);
        ctx.fillStyle = '#666'; ctx.fillRect(cx - 3, cy - 3, 6, 3);
    } else if (b.data.type === 'base') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, b.data.w, b.data.h, h * 0.55, '#1a252f', '#2C3E50');
        drawPart(b.lx + 0.4, b.ly + 0.4, b.data.w - 0.8, b.data.h - 0.8, h * 0.3, '#2C3E50', '#4a6274');
        drawPart(b.lx + 0.8, b.ly + 0.8, b.data.w - 1.6, b.data.h - 1.6, h * 0.15, '#7b241c', '#c0392b');
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = ptsB[0].y - h;
        ctx.fillStyle = '#f1c40f'; ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('♛', cx, cy + 4);
    } else if (b.data.type === 'barracks') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, b.data.w, b.data.h, h * 0.65, '#4a5568', '#616A6B');
        drawPart(b.lx - 0.1, b.ly - 0.1, b.data.w + 0.2, b.data.h + 0.2, h * 0.15, '#616A6B', '#8B4513');
        drawPart(b.lx + 0.25, b.ly + 0.25, b.data.w - 0.5, b.data.h - 0.5, h * 0.2, '#8B4513', '#c0392b');
    } else if (b.data.type === 'factory') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, b.data.w, b.data.h, h * 0.55, '#7B3F00', '#A04000');
        drawPart(b.lx - 0.1, b.ly - 0.1, b.data.w + 0.2, b.data.h + 0.2, h * 0.2, '#555', '#777');
        drawPart(b.lx + 0.15, b.ly, 0.25, b.data.h, h * 0.3, '#333', '#555');
    } else if (b.data.type === 'resource') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, 1, 1, h * 0.5, '#D4A017', '#F1C40F');
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = ptsB[0].y - h * 0.6;
        ctx.fillStyle = '#f1c40f'; ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
    } else if (b.data.type === 'economy') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, b.data.w, b.data.h, h * 0.8, b.data.colorS, b.data.colorT);
        drawPart(b.lx - 0.05, b.ly - 0.05, b.data.w + 0.1, b.data.h + 0.1, h * 0.2, b.data.colorT, b.data.colorT);
    } else {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, b.data.w, b.data.h, h, b.data.colorS, b.data.colorT);
    }
}

// 主渲染流
function renderFrame(gameState) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 4); ctx.scale(camera.zoom, camera.zoom); ctx.translate(-camera.x, -camera.y);

    // 绘制地砖 (视锥剔除)
    let viewW = (canvas.width / 2) / camera.zoom + TILE_W * 2;
    let viewH = (canvas.height / 2) / camera.zoom + TILE_H * 2;
    let camMinX = camera.x - viewW, camMaxX = camera.x + viewW;
    let camMinY = camera.y - viewH, camMaxY = camera.y + viewH;
    let startC = Math.max(0, Math.floor((camMinX / (TILE_W/2) + camMinY / (TILE_H/2)) / 2) - 2);
    let endC = Math.min(MAP_SIZE, Math.ceil((camMaxX / (TILE_W/2) + camMaxY / (TILE_H/2)) / 2) + 2);
    let startR = Math.max(0, Math.floor((camMinY / (TILE_H/2) - camMaxX / (TILE_W/2)) / 2) - 2);
    let endR = Math.min(MAP_SIZE, Math.ceil((camMaxY / (TILE_H/2) - camMinX / (TILE_W/2)) / 2) + 2);
    for (let r = startR; r < endR; r++) {
        for (let c = startC; c < endC; c++) {
            let sx = (c - r) * (TILE_W / 2), sy = (c + r) * (TILE_H / 2);
            let shade = (r * 7 + c * 3) % 3;
            let colors = ['#1a7a40', '#166b35', '#126030'];
            ctx.beginPath(); ctx.moveTo(sx, sy - TILE_H/2); ctx.lineTo(sx + TILE_W/2, sy); ctx.lineTo(sx, sy + TILE_H/2); ctx.lineTo(sx - TILE_W/2, sy);
            ctx.fillStyle = colors[shade]; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.stroke();
        }
    }

    // 贴静态层 (树木/石头/已建城墙)
    if (staticLayerDirty) updateStaticLayer();
    ctx.drawImage(staticCanvas, -STATIC_OFFSET_X, -STATIC_OFFSET_Y);

    // 动态渲染队列 (只含非静态建筑 + 单位 + 粒子)
    let renderQ = [];
    gameState.buildings.forEach(b => {
        if (isStaticBuilding(b)) return;
        renderQ.push({ type: 'building', depth: b.lx + b.ly + b.data.w + b.data.h - 1, data: b });
    });
    gameState.units.forEach(u => {
        let depth = u.wx + u.wy;
        if (u.state === 'garrisoned') {
            let wb = gameState.buildings.find(b => b.id === u.targetId);
            if (wb) depth = wb.lx + wb.ly + wb.data.w + wb.data.h;
        }
        renderQ.push({ type: 'unit', depth: depth, data: u });
    });
    if (gameState.particles) gameState.particles.forEach(p => renderQ.push({ type: 'particle', depth: p.wx + p.wy, data: p }));
    renderQ.sort((a, b) => a.depth - b.depth);

    renderQ.forEach(item => {
        if (item.type === 'building') {
            let b = item.data;
            let ratio = b.isBuilt ? 1 : (b.buildProgress / b.data.buildTime);
            drawBuilding(b, ratio);

            if (b.selected) {
                let pts = [{x: b.lx, y: b.ly}, {x: b.lx+b.data.w, y: b.ly}, {x: b.lx+b.data.w, y: b.ly+b.data.h}, {x: b.lx, y: b.ly+b.data.h}].map(p => ({ x: (p.x - p.y) * (TILE_W / 2), y: (p.x + p.y) * (TILE_H / 2) }));
                ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); ctx.lineTo(pts[1].x, pts[1].y); ctx.lineTo(pts[2].x, pts[2].y); ctx.lineTo(pts[3].x, pts[3].y); ctx.closePath();
                let isDefense = b.data.category === 'wall' || b.data.type === 'tower' || b.data.type === 'gate';
                ctx.strokeStyle = isDefense ? '#f1c40f' : (b.team === 1 ? '#3498db' : (b.team === 2 ? '#e74c3c' : '#f1c40f')); ctx.lineWidth = 3; ctx.stroke(); ctx.lineWidth = 1;
                if (b.rallyPoint) {
                    let cx = (b.lx + b.data.w / 2 - b.ly - b.data.h / 2) * (TILE_W / 2);
                    let cy = (b.lx + b.data.w / 2 + b.ly + b.data.h / 2) * (TILE_H / 2);
                    let rx = (b.rallyPoint.x - b.rallyPoint.y) * (TILE_W / 2);
                    let ry = (b.rallyPoint.x + b.rallyPoint.y) * (TILE_H / 2);
                    ctx.setLineDash([5, 5]); ctx.strokeStyle = '#f1c40f'; ctx.lineWidth = 2;
                    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(rx, ry); ctx.stroke();
                    ctx.setLineDash([]); ctx.lineWidth = 1;
                    ctx.fillStyle = '#f1c40f'; ctx.beginPath();
                    ctx.moveTo(rx - 5, ry - 10); ctx.lineTo(rx + 5, ry - 10); ctx.lineTo(rx, ry); ctx.closePath(); ctx.fill();
                }
            }
        } else if (item.type === 'unit') {
            let u = item.data;
            let sx = (u.wx - u.wy) * (TILE_W / 2), sy = (u.wx + u.wy) * (TILE_H / 2);
            if (u.state === 'garrisoned') {
                let wb = gameState.buildings.find(b => b.id === u.targetId);
                if (wb) sy -= wb.data.height * 0.8;
            }
            if (u.selected) { ctx.beginPath(); ctx.ellipse(sx, sy, 15, 7, 0, 0, Math.PI*2); ctx.strokeStyle = 'lime'; ctx.lineWidth=2; ctx.stroke(); }

            let spriteImg = getSpriteFrame(u);
            if (spriteImg) {
                let drawSize = 32;
                let facingLeft = u.facingX !== undefined && (u.facingX - u.facingY) < 0;
                if (facingLeft) {
                    ctx.save(); ctx.translate(sx, 0); ctx.scale(-1, 1);
                    ctx.drawImage(spriteImg, -drawSize/2, sy - drawSize - 2, drawSize, drawSize);
                    ctx.restore();
                } else {
                    ctx.drawImage(spriteImg, sx - drawSize/2, sy - drawSize - 2, drawSize, drawSize);
                }
            } else {
                ctx.fillStyle = u.team === 1 ? (u.type === 'villager' ? '#95a5a6' : (u.type === 'knight' ? '#7f8c8d' : '#2980b9')) : '#c0392b';
                ctx.beginPath(); ctx.arc(sx, sy - 12, 6, 0, Math.PI*2); ctx.fill();
            }
            if (u.gold) { ctx.fillStyle = '#f1c40f'; ctx.beginPath(); ctx.arc(sx, sy-25, 4, 0, Math.PI*2); ctx.fill(); }
            if (u.maxHp) {
                let barW = 20, barH = 4, barX = sx - barW/2, barY = sy - 25;
                ctx.fillStyle = '#000'; ctx.fillRect(barX, barY, barW, barH);
                let ratio = u.hp / u.maxHp;
                ctx.fillStyle = ratio < 0.3 ? '#e74c3c' : '#2ecc71';
                ctx.fillRect(barX, barY, barW * ratio, barH);
            }
            if (u.isAlerted && u.isAlerted > 0) {
                ctx.fillStyle = '#e74c3c'; ctx.font = 'bold 20px sans-serif'; ctx.textAlign = 'center';
                ctx.fillText('!', sx, sy - 40);
            }
        } else if (item.type === 'particle') {
            let p = item.data;
            let sx = (p.wx - p.wy) * (TILE_W / 2), sy = (p.wx + p.wy) * (TILE_H / 2);
            ctx.globalAlpha = p.life / p.maxLife;
            ctx.fillStyle = p.color;
            ctx.beginPath(); ctx.arc(sx, sy - 5, p.size, 0, Math.PI * 2); ctx.fill();
            ctx.globalAlpha = 1.0;
        }
    });

    // 建筑血条/进度条
    gameState.buildings.forEach(b => {
        if (b.isArmed) {
            let cx = (b.lx - b.ly) * (TILE_W / 2);
            let cy = (b.lx + b.ly) * (TILE_H / 2) - b.data.height - 15;
            ctx.fillStyle = '#e67e22'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center';
            ctx.fillText('⚔', cx, cy);
        }
        if (b.selected) {
            let cx = (b.lx - b.ly) * (TILE_W / 2);
            let cy = (b.lx + b.ly) * (TILE_H / 2) - b.data.height - 30;
            let barW = 40, barH = 6;
            ctx.fillStyle = '#000'; ctx.fillRect(cx - barW/2, cy, barW, barH);
            if (!b.isBuilt) {
                let ratio = b.buildProgress / b.data.buildTime;
                ctx.fillStyle = '#e67e22'; ctx.fillRect(cx - barW/2, cy, barW * ratio, barH);
            } else if (b.typeId !== 3) {
                ctx.fillStyle = '#2ecc71'; ctx.fillRect(cx - barW/2, cy, barW, barH);
            }
        }
    });

    // 拖拽城墙预览
    if (gameState.wallDragPoints.length > 0) {
        ctx.globalAlpha = 0.6;
        let wallType = gameState.currentBuildType || 1;
        gameState.wallDragPoints.forEach(p => {
            drawBuilding({lx: p.x, ly: p.y, data: BUILD_DATA[wallType]}, 1);
        });
        ctx.globalAlpha = 1.0;
    }

    // 建筑幻影
    if (gameState.currentBuildType && !gameState.isDraggingWall && gameState.ghostPos) {
        let gp = gameState.ghostPos;
        let bData = BUILD_DATA[gameState.currentBuildType];
        if (bData) {
            ctx.globalAlpha = 0.5;
            drawBuilding({lx: gp.x, ly: gp.y, data: bData}, 1);
            ctx.globalAlpha = 1.0;
        }
    }

    // 弹道
    if (gameState.projectiles) {
        gameState.projectiles.forEach(p => {
            let target = gameState.units.find(u => u.id === p.targetId);
            if (!target) return;
            let currX = p.startX + (target.wx - p.startX) * p.progress;
            let currY = p.startY + (target.wy - p.startY) * p.progress;
            let arcHeight = (p.type === 'knight') ? 2 : (p.type === 'building' ? 1.5 : 0.5);
            let z = arcHeight * Math.sin(Math.PI * p.progress);
            let sx = (currX - currY) * (TILE_W / 2);
            let sy = (currX + currY) * (TILE_H / 2) - z * TILE_H;
            if (p.type === 'knight') {
                ctx.fillStyle = '#2c3e50'; ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.arc(sx, sy - 12, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            } else if (p.type === 'building') {
                ctx.fillStyle = '#e67e22';
                ctx.beginPath(); ctx.arc(sx, sy - 12, 3, 0, Math.PI * 2); ctx.fill();
            } else {
                ctx.fillStyle = '#f1c40f';
                ctx.beginPath(); ctx.arc(sx, sy - 12, 2, 0, Math.PI * 2); ctx.fill();
            }
        });
    }

    ctx.restore();

    // 漂浮字
    if (gameState.floatingTexts) {
        gameState.floatingTexts.forEach(t => {
            let sx = ((t.x - t.y) * (TILE_W / 2) - camera.x) * camera.zoom + canvas.width / 2;
            let sy = ((t.x + t.y) * (TILE_H / 2) - camera.y) * camera.zoom + canvas.height / 4 - t.floatY;
            ctx.globalAlpha = t.life / t.maxLife;
            ctx.font = 'bold 24px sans-serif'; ctx.textAlign = 'center';
            ctx.strokeStyle = '#000'; ctx.lineWidth = 4; ctx.strokeText(t.text, sx, sy);
            ctx.fillStyle = t.color; ctx.fillText(t.text, sx, sy);
        });
        ctx.globalAlpha = 1.0; ctx.lineWidth = 1;
    }

    if (gameState.selectionBox.active) {
        let box = gameState.selectionBox;
        let w = box.endX - box.startX, h = box.endY - box.startY;
        ctx.fillStyle = 'rgba(46, 204, 113, 0.2)'; ctx.fillRect(box.startX, box.startY, w, h);
        ctx.strokeStyle = '#2ecc71'; ctx.lineWidth = 1; ctx.strokeRect(box.startX, box.startY, w, h);
    }
}
