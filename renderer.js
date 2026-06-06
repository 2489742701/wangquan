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

['villager', 'soldier', 'knight'].forEach(k => loadSprite(k));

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

// 绘制单体建筑 (支持贴图回退到几何体)
function drawBuilding(b, ratio) {
    let ptsB = [{x:b.lx, y:b.ly}, {x:b.lx+b.data.w, y:b.ly}, {x:b.lx+b.data.w, y:b.ly+b.data.h}, {x:b.lx, y:b.ly+b.data.h}].map(p => ({
        x: (p.x - p.y) * (TILE_W / 2), y: (p.x + p.y) * (TILE_H / 2)
    }));
    
    // 【贴图占位符逻辑】
    if (ASSETS[b.data.type] && ASSETS[b.data.type].complete) {
        ctx.drawImage(ASSETS[b.data.type], ptsB[0].x - 64, ptsB[0].y - 128); 
    } else if (b.data.type === 'rock') {
        let cx = (ptsB[0].x + ptsB[2].x) / 2, cy = (ptsB[0].y + ptsB[2].y) / 2 - 10;
        ctx.fillStyle = b.data.colorS;
        ctx.beginPath(); ctx.ellipse(cx, cy, 25, 15, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = b.data.colorT;
        ctx.beginPath(); ctx.ellipse(cx, cy - 5, 15, 10, 0, 0, Math.PI * 2); ctx.fill();
    } else if (b.data.type === 'tree') {
        let bx = (ptsB[0].x + ptsB[2].x) / 2, by = ptsB[0].y;
        ctx.fillStyle = '#5d4037';
        ctx.fillRect(bx - 4, by - 30, 8, 30);
        ctx.fillStyle = '#1a7a40';
        ctx.beginPath();
        ctx.moveTo(bx, by - 60); ctx.lineTo(bx + 20, by - 30); ctx.lineTo(bx, by - 20); ctx.lineTo(bx - 20, by - 30);
        ctx.closePath(); ctx.fill();
    } else if (b.data.type === 'gate') {
        let cx = (ptsB[0].x + ptsB[2].x) / 2, by = ptsB[0].y;
        let ch = b.data.height * ratio;
        ctx.fillStyle = b.data.colorS;
        ctx.fillRect(cx - 10, by - ch - 5, 5, ch + 5);
        ctx.fillRect(cx + 5, by - ch - 5, 5, ch + 5);
        ctx.fillStyle = b.data.colorT;
        ctx.fillRect(cx - 10, by - ch - 5, 20, 4);
        if (b.isLocked) {
            ctx.fillStyle = '#5D4037';
            ctx.fillRect(cx - 5, by - ch, 10, ch);
        }
    } else if (b.data.type === 'tower') {
        let cx = (ptsB[0].x + ptsB[2].x) / 2, by = ptsB[0].y;
        let ch = b.data.height * ratio;
        ctx.fillStyle = b.data.colorS;
        ctx.fillRect(cx - 6, by - ch, 12, ch);
        ctx.fillStyle = b.data.colorT;
        ctx.fillRect(cx - 10, by - ch - 5, 20, 8);
        if (b.data.attack > 0) {
            ctx.fillStyle = '#e74c3c';
            ctx.fillRect(cx - 2, by - ch + 5, 4, 4);
        }
    } else {
        // 回退逻辑：代码绘制几何体
        let ch = b.data.height * ratio;
        let ptsT = ptsB.map(p => ({ x: p.x, y: p.y - ch }));
        ctx.fillStyle = b.data.colorS; ctx.beginPath(); ctx.moveTo(ptsB[3].x, ptsB[3].y); ctx.lineTo(ptsB[2].x, ptsB[2].y); ctx.lineTo(ptsT[2].x, ptsT[2].y); ctx.lineTo(ptsT[3].x, ptsT[3].y); ctx.fill(); ctx.stroke();
        ctx.fillStyle = b.data.colorS; ctx.beginPath(); ctx.moveTo(ptsB[2].x, ptsB[2].y); ctx.lineTo(ptsB[1].x, ptsB[1].y); ctx.lineTo(ptsT[1].x, ptsT[1].y); ctx.lineTo(ptsT[2].x, ptsT[2].y); ctx.fill(); ctx.stroke();
        ctx.fillStyle = b.data.colorT; ctx.beginPath(); ctx.moveTo(ptsT[0].x, ptsT[0].y); ctx.lineTo(ptsT[1].x, ptsT[1].y); ctx.lineTo(ptsT[2].x, ptsT[2].y); ctx.lineTo(ptsT[3].x, ptsT[3].y); ctx.fill(); ctx.stroke();
    }
}

// 主渲染流
function renderFrame(gameState) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 4); ctx.scale(camera.zoom, camera.zoom); ctx.translate(-camera.x, -camera.y);

    let renderQ = [];

    // 绘制地砖
    for (let r = 0; r < MAP_SIZE; r++) {
        for (let c = 0; c < MAP_SIZE; c++) {
            let sx = (c - r) * (TILE_W / 2), sy = (c + r) * (TILE_H / 2);
            let viewW = 1200 / camera.zoom, viewH = 800 / camera.zoom;
            if (sx < camera.x - viewW || sx > camera.x + viewW || sy < camera.y - viewH || sy > camera.y + viewH) continue;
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