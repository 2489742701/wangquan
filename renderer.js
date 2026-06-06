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
    let states = ['idle', 'walk', 'jump', 'death'];
    states.forEach(state => {
        SPRITE_FRAMES[unitKey][state] = [];
        for (let i = 0; i < 4; i++) {
            let img = new Image();
            img.src = `assets/sprites/${unitKey}/${state}_${i}.png`;
            SPRITE_FRAMES[unitKey][state].push(img);
        }
    });
}

function initAllSprites() {
    let spriteKeys = [
        'villager', 'soldier', 'soldier_heavy', 'knight', 'knight_light',
        'archer', 'mage', 'scout', 'scout_small',
        'treasure_hunter', 'mercenary', 'robot', 'robot_soldier'
    ];
    spriteKeys.forEach(k => loadSprite(k));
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

// --- 美术资产管理器 (预留给 AI 贴图) ---
const ASSETS = {};

// --- 静态地图缓存 (Offscreen Canvas) ---
const mapCanvas = document.createElement('canvas');
mapCanvas.width = MAP_SIZE * TILE_W;
mapCanvas.height = MAP_SIZE * TILE_H;
const mapCtx = mapCanvas.getContext('2d');
mapCtx.imageSmoothingEnabled = false;
let mapDirty = true;

function preRenderMap() {
    mapCtx.clearRect(0, 0, mapCanvas.width, mapCanvas.height);
    for (let r = 0; r < MAP_SIZE; r++) {
        for (let c = 0; c < MAP_SIZE; c++) {
            let sx = (c - r) * (TILE_W / 2) + mapCanvas.width / 2;
            let sy = (c + r) * (TILE_H / 2) + 100;
            let shade = (r * 7 + c * 3) % 3;
            let colors = ['#1a7a40', '#166b35', '#126030'];
            mapCtx.beginPath();
            mapCtx.moveTo(sx, sy - TILE_H / 2); mapCtx.lineTo(sx + TILE_W / 2, sy);
            mapCtx.lineTo(sx, sy + TILE_H / 2); mapCtx.lineTo(sx - TILE_W / 2, sy);
            mapCtx.fillStyle = colors[shade]; mapCtx.fill();
            mapCtx.strokeStyle = 'rgba(255,255,255,0.05)'; mapCtx.stroke();
        }
    }
    mapDirty = false;
}
preRenderMap();

// 绘制单体建筑 (分层几何体，工业要塞风格)
function drawBuilding(b, ratio) {
    let ptsB = [{x:b.lx, y:b.ly}, {x:b.lx+b.data.w, y:b.ly}, {x:b.lx+b.data.w, y:b.ly+b.data.h}, {x:b.lx, y:b.ly+b.data.h}].map(p => ({
        x: (p.x - p.y) * (TILE_W / 2), y: (p.x + p.y) * (TILE_H / 2)
    }));

    function drawPart(lx, ly, w, h, height, cSide, cTop) {
        let pts = [{x:lx, y:ly}, {x:lx+w, y:ly}, {x:lx+w, y:ly+h}, {x:lx, y:ly+h}].map(p => ({
            x: (p.x - p.y) * (TILE_W / 2), y: (p.x + p.y) * (TILE_H / 2)
        }));
        let topPts = pts.map(p => ({ x: p.x, y: p.y - height }));
        ctx.fillStyle = cSide; ctx.beginPath(); ctx.moveTo(pts[3].x, pts[3].y); ctx.lineTo(pts[2].x, pts[2].y); ctx.lineTo(topPts[2].x, topPts[2].y); ctx.lineTo(topPts[3].x, topPts[3].y); ctx.fill(); ctx.stroke();
        ctx.fillStyle = cSide; ctx.beginPath(); ctx.moveTo(pts[2].x, pts[2].y); ctx.lineTo(pts[1].x, pts[1].y); ctx.lineTo(topPts[1].x, topPts[1].y); ctx.lineTo(topPts[2].x, topPts[2].y); ctx.fill(); ctx.stroke();
        ctx.fillStyle = cTop; ctx.beginPath(); ctx.moveTo(topPts[0].x, topPts[0].y); ctx.lineTo(topPts[1].x, topPts[1].y); ctx.lineTo(topPts[2].x, topPts[2].y); ctx.lineTo(topPts[3].x, topPts[3].y); ctx.fill(); ctx.stroke();
    }

    if (ASSETS[b.data.type] && ASSETS[b.data.type].complete) {
        ctx.drawImage(ASSETS[b.data.type], ptsB[0].x - 64, ptsB[0].y - 128);
    } else if (b.data.type === 'rock') {
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = (ptsB[0].y + ptsB[2].y) / 2 - 10;
        ctx.fillStyle = '#7f8c8d'; ctx.strokeStyle = '#555';
        ctx.beginPath(); ctx.ellipse(cx, cy, 25, 15, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#95a5a6';
        ctx.beginPath(); ctx.ellipse(cx, cy - 5, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#bdc3c7';
        ctx.beginPath(); ctx.ellipse(cx - 5, cy - 3, 6, 4, -0.3, 0, Math.PI * 2); ctx.fill();
    } else if (b.data.type === 'tree') {
        let bx = (ptsB[0].x + ptsB[2].x) / 2, by = ptsB[0].y;
        ctx.fillStyle = '#5d4037'; ctx.fillRect(bx - 3, by - 35, 6, 35);
        ctx.fillStyle = '#2e7d32';
        ctx.beginPath(); ctx.moveTo(bx, by - 65); ctx.lineTo(bx + 18, by - 35); ctx.lineTo(bx, by - 25); ctx.lineTo(bx - 18, by - 35); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#1b5e20';
        ctx.beginPath(); ctx.moveTo(bx, by - 55); ctx.lineTo(bx + 12, by - 35); ctx.lineTo(bx, by - 28); ctx.lineTo(bx - 12, by - 35); ctx.closePath(); ctx.fill();
    } else if (b.data.type === 'gate') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, 1, 1, h * 0.8, b.data.colorS, b.data.colorS);
        drawPart(b.lx - 0.05, b.ly - 0.05, 1.1, 1.1, h * 0.2, b.data.colorT, b.data.colorT);
        if (b.isLocked) {
            let cx = (ptsB[0].x + ptsB[2].x) / 2, by = ptsB[0].y;
            ctx.fillStyle = '#5D4037'; ctx.fillRect(cx - 4, by - h * 0.7, 8, h * 0.6);
        }
    } else if (b.data.type === 'tower') {
        let h = b.data.height * ratio;
        drawPart(b.lx - 0.2, b.ly - 0.2, 1.4, 1.4, h * 0.15, '#2c3e50', '#34495e');
        drawPart(b.lx + 0.15, b.ly + 0.15, 0.7, 0.7, h * 0.45, '#34495e', '#7f8c8d');
        drawPart(b.lx - 0.2, b.ly - 0.2, 1.4, 1.4, h * 0.1, '#9a352a', '#c0392b');
        drawPart(b.lx + 0.15, b.ly + 0.15, 0.7, 0.7, h * 0.3, '#c0392b', '#e74c3c');
        let sx = (b.lx - b.ly) * (TILE_W / 2);
        let sy = (b.lx + b.ly) * (TILE_H / 2) - h * 0.5;
        ctx.fillStyle = '#111'; ctx.fillRect(sx - 4, sy - 4, 8, 8);
        if (b.data.attack > 0) {
            ctx.fillStyle = '#e74c3c'; ctx.fillRect(sx - 2, sy - 2, 4, 4);
        }
    } else if (b.data.category === 'wall' && b.data.type !== 'gate') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, 1, 1, h * 0.7, b.data.colorS, b.data.colorS);
        drawPart(b.lx - 0.05, b.ly - 0.05, 1.1, 1.1, h * 0.3, b.data.colorT, b.data.colorT);
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = ptsB[0].y - h;
        ctx.fillStyle = '#555'; ctx.fillRect(cx - 3, cy - 4, 6, 4);
    } else if (b.data.type === 'base') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, b.data.w, b.data.h, h * 0.6, '#2C3E50', '#34495E');
        drawPart(b.lx + 0.5, b.ly + 0.5, b.data.w - 1, b.data.h - 1, h * 0.3, '#34495e', '#5d6d7e');
        drawPart(b.lx + 1, b.ly + 1, b.data.w - 2, b.data.h - 2, h * 0.1, '#c0392b', '#e74c3c');
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = ptsB[0].y - h;
        ctx.fillStyle = '#f1c40f'; ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('♛', cx, cy);
    } else if (b.data.type === 'barracks') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, b.data.w, b.data.h, h * 0.7, '#616A6B', '#7F8C8D');
        drawPart(b.lx - 0.1, b.ly - 0.1, b.data.w + 0.2, b.data.h + 0.2, h * 0.15, '#7F8C8D', '#A04000');
        drawPart(b.lx + 0.3, b.ly + 0.3, b.data.w - 0.6, b.data.h - 0.6, h * 0.15, '#c0392b', '#e74c3c');
    } else if (b.data.type === 'factory') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, b.data.w, b.data.h, h * 0.6, '#A04000', '#D35400');
        drawPart(b.lx - 0.1, b.ly - 0.1, b.data.w + 0.2, b.data.h + 0.2, h * 0.2, '#7f8c8d', '#bdc3c7');
        drawPart(b.lx + 0.2, b.ly, 0.3, b.data.h, h * 0.25, '#555', '#777');
    } else if (b.data.type === 'resource') {
        let h = b.data.height * ratio;
        drawPart(b.lx, b.ly, 1, 1, h * 0.5, '#F39C12', '#F1C40F');
        ctx.fillStyle = '#f1c40f';
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = ptsB[0].y - h * 0.6;
        ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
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

    let renderQ = [];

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

    // 压入渲染队列并进行 Z-Sorting
    gameState.buildings.forEach(b => renderQ.push({ type: 'building', depth: b.lx + b.ly + b.data.w + b.data.h - 1, data: b }));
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
                    ctx.save();
                    ctx.translate(sx, 0);
                    ctx.scale(-1, 1);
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

    // 建筑血条/进度条 (UI 层，在所有 3D 物体之上)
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

    // 绘制拖拽城墙预览
    if (gameState.wallDragPoints.length > 0) {
        ctx.globalAlpha = 0.6;
        gameState.wallDragPoints.forEach(p => {
            let valid = true; // 实际需检查碰撞
            drawBuilding({lx: p.x, ly: p.y, data: BUILD_DATA[1]}, 1); 
        });
        ctx.globalAlpha = 1.0;
    }

    // 绘制建筑幻影 (非拖拽模式)
    if (gameState.currentBuildType && !gameState.isDraggingWall && gameState.ghostPos) {
        let gp = gameState.ghostPos;
        let bData = BUILD_DATA[gameState.currentBuildType];
        if (bData) {
            ctx.globalAlpha = 0.5;
            drawBuilding({lx: gp.x, ly: gp.y, data: bData}, 1);
            ctx.globalAlpha = 1.0;
        }
    }

    // 绘制弹道 (抛物线)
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

    // 漂浮字渲染
    if (gameState.floatingTexts) {
        gameState.floatingTexts.forEach(t => {
            let sx = ((t.x - t.y) * (TILE_W / 2) - camera.x) * camera.zoom + canvas.width / 2;
            let sy = ((t.x + t.y) * (TILE_H / 2) - camera.y) * camera.zoom + canvas.height / 4 - t.floatY;
            let alpha = t.life / t.maxLife;
            ctx.globalAlpha = alpha;
            ctx.font = 'bold 24px sans-serif';
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#000'; ctx.lineWidth = 4;
            ctx.strokeText(t.text, sx, sy);
            ctx.fillStyle = t.color;
            ctx.fillText(t.text, sx, sy);
        });
        ctx.globalAlpha = 1.0;
        ctx.lineWidth = 1;
    }

    if (gameState.selectionBox.active) {
        let box = gameState.selectionBox;
        let w = box.endX - box.startX, h = box.endY - box.startY;
        ctx.fillStyle = 'rgba(46, 204, 113, 0.2)'; ctx.fillRect(box.startX, box.startY, w, h);
        ctx.strokeStyle = '#2ecc71'; ctx.lineWidth = 1; ctx.strokeRect(box.startX, box.startY, w, h);
    }
}