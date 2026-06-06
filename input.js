// --- 输入系统 ---
window.addEventListener('mousedown', e => {
    if (e.target.tagName !== 'CANVAS') return;
    if (e.button === 1) {
        camera.isPanning = true;
        camera.lastX = e.clientX;
        camera.lastY = e.clientY;
        e.preventDefault();
    } else if (e.button === 0) {
        let isWallDrag = [1, 11, 12].includes(gameState.currentBuildType);
        if (isWallDrag) {
            gameState.isDraggingWall = true;
            gameState.wallStartG = getGrid(e.clientX, e.clientY);
            gameState.wallDragPoints = [gameState.wallStartG];
        } else if (!gameState.currentBuildType) {
            gameState.selectionBox.active = true;
            gameState.selectionBox.startX = e.clientX;
            gameState.selectionBox.startY = e.clientY;
            gameState.selectionBox.endX = e.clientX;
            gameState.selectionBox.endY = e.clientY;
        }
    }
});

window.addEventListener('mousemove', e => {
    camera.mouseX = e.clientX; camera.mouseY = e.clientY;
    if (camera.isPanning) {
        camera.x -= (e.clientX - camera.lastX) / camera.zoom; camera.y -= (e.clientY - camera.lastY) / camera.zoom;
        camera.lastX = e.clientX; camera.lastY = e.clientY; return;
    }
    let gridPos = getGrid(e.clientX, e.clientY);
    if (gameState.currentBuildType && !gameState.isDraggingWall) {
        gameState.ghostPos = gridPos;
    }
    if (gameState.isDraggingWall) {
        let lastPoint = gameState.wallDragPoints[gameState.wallDragPoints.length - 1];
        if (gridPos.x !== lastPoint.x || gridPos.y !== lastPoint.y) {
            gameState.wallDragPoints = getLinePoints(gameState.wallStartG.x, gameState.wallStartG.y, gridPos.x, gridPos.y);
        }
    } else if (gameState.selectionBox.active) {
        gameState.selectionBox.endX = e.clientX; gameState.selectionBox.endY = e.clientY;
    }
});

window.addEventListener('wheel', e => {
    let factor = e.deltaY > 0 ? 0.9 : 1.1;
    camera.zoom = Math.max(0.3, Math.min(3, camera.zoom * factor));
    e.preventDefault();
}, { passive: false });

window.addEventListener('mouseup', e => {
    if (e.button === 1) { camera.isPanning = false; return; }
    if (e.button === 0) {
        if (gameState.isDraggingWall) {
            gameState.isDraggingWall = false;
            let wallType = gameState.currentBuildType;
            let cost = gameState.wallDragPoints.length * BUILD_DATA[wallType].cost;
            if (globalGold >= cost) {
                globalGold -= cost; document.getElementById('gold-count').innerText = globalGold;
                let groupId = Date.now();
                let newBuildings = [];
                gameState.wallDragPoints.forEach(p => { if(mapGrid[p.x] && mapGrid[p.x][p.y] === 0) newBuildings.push(addBuilding(wallType, p.x, p.y, 1, false, 0, groupId)); });
                let idleVillagers = gameState.units.filter(u => u.type === 'villager' && u.team === 1 && (u.state === 'idle' || u.state === 'moving'));
                newBuildings.forEach(nb => {
                    let nearest = idleVillagers.sort((a, b) => Math.hypot(a.wx - nb.lx, a.wy - nb.ly) - Math.hypot(b.wx - nb.lx, b.wy - nb.ly))[0];
                    if (nearest) {
                        nearest.state = 'building'; nearest.targetId = nb.id;
                        nearest.path = findPath(nearest.wx, nearest.wy, nb.lx, nb.ly);
                        idleVillagers = idleVillagers.filter(v => v.id !== nearest.id);
                    }
                });
                gameState.currentBuildType = null; updateUI();
            }
            gameState.wallDragPoints = [];
            gameState.ghostPos = null;
        } else if (gameState.currentBuildType) {
            let bData = BUILD_DATA[gameState.currentBuildType];
            let gPos = getGrid(e.clientX, e.clientY);

            // 城门自动对齐墙壁方向
            if (bData.type === 'gate') {
                let hasWallX = false, hasWallY = false;
                for (let d = -2; d <= 2; d++) {
                    if (d === 0) continue;
                    let bx = gameState.buildings.find(b => b.data.category === 'wall' && b.lx === gPos.x + d && b.ly === gPos.y);
                    let by = gameState.buildings.find(b => b.data.category === 'wall' && b.lx === gPos.x && b.ly === gPos.y + d);
                    if (bx) hasWallX = true;
                    if (by) hasWallY = true;
                }
                if (hasWallY && !hasWallX) {
                    bData = Object.assign({}, bData, { w: 1, h: 3 });
                }
            }

            let canPlace = true;
            for(let i=0; i<bData.w; i++) for(let j=0; j<bData.h; j++) {
                if(gPos.x+i<0 || gPos.y+j<0 || gPos.x+i>=MAP_SIZE || gPos.y+j>=MAP_SIZE) { canPlace=false; continue; }
                let gridVal = mapGrid[gPos.x+i][gPos.y+j];
                if (bData.type === 'gate' && gridVal !== 0) {
                    let existingB = gameState.buildings.find(b => b.lx === gPos.x+i && b.ly === gPos.y+j && b.data.category === 'wall');
                    if (!existingB) canPlace = false;
                } else if (gridVal !== 0) {
                    canPlace = false;
                }
            }
            if(canPlace && globalGold >= bData.cost) {
                globalGold -= bData.cost; document.getElementById('gold-count').innerText = globalGold;
                // 城门覆盖已有墙壁
                if (bData.type === 'gate') {
                    for(let i=0; i<bData.w; i++) for(let j=0; j<bData.h; j++) {
                        let existingB = gameState.buildings.find(b => b.lx === gPos.x+i && b.ly === gPos.y+j && b.data.category === 'wall');
                        if (existingB) {
                            gameState.buildings = gameState.buildings.filter(b => b.id !== existingB.id);
                        }
                    }
                }
                let newB = addBuilding(gameState.currentBuildType, gPos.x, gPos.y, 1, false);
                if (bData.w === 1 && bData.h === 3) { newB.data = Object.assign({}, BUILD_DATA[13], { w: 1, h: 3 }); }
                gameState.units.filter(u => u.selected && u.type === 'villager' && u.team === 1).forEach(u => {
                    u.state = 'building'; u.targetId = newB.id;
                    u.path = findPath(u.wx, u.wy, gPos.x, gPos.y);
                });
                gameState.currentBuildType = null; gameState.ghostPos = null; updateUI();
            }
        } else if (gameState.selectionBox.active) {
            gameState.selectionBox.active = false;
            let box = gameState.selectionBox;
            let isClick = (Math.abs(box.endX - box.startX) < 5 && Math.abs(box.endY - box.startY) < 5);
            gameState.units.forEach(u => u.selected = false); gameState.buildings.forEach(b => b.selected = false);
            if (isClick) {
                let hitUnit = null, hitBuilding = null;
                let minUnitDist = 40, minBDist = Infinity;
                gameState.units.forEach(u => {
                    if (u.state === 'dead') return;
                    let sx = getScreenX(u.wx, u.wy), sy = getScreenY(u.wx, u.wy) - 12;
                    let d = Math.hypot(sx - e.clientX, sy - e.clientY);
                    if (d < minUnitDist) { minUnitDist = d; hitUnit = u; }
                });
                gameState.buildings.forEach(b => {
                    if (b.data.type === 'rock' || b.data.type === 'tree') return;
                    let bcx = (b.lx + b.data.w/2 - b.ly - b.data.h/2) * (TILE_W/2);
                    let bcy = (b.lx + b.data.w/2 + b.ly + b.data.h/2) * (TILE_H/2);
                    let bsx = (bcx - camera.x) * camera.zoom + canvas.width/2;
                    let bsy = (bcy - camera.y) * camera.zoom + canvas.height/4;
                    let d = Math.hypot(bsx - e.clientX, bsy - e.clientY);
                    let threshold = Math.max(b.data.w, b.data.h) * TILE_W * camera.zoom * 0.5;
                    if (d < threshold && d < minBDist) { minBDist = d; hitBuilding = b; }
                });
                if (hitUnit) { hitUnit.selected = true; }
                else if (hitBuilding) {
                    hitBuilding.selected = true;
                    if (hitBuilding.groupId) {
                        gameState.buildings.forEach(b => { if(b.groupId === hitBuilding.groupId) b.selected = true; });
                    }
                    selectWallGroup(hitBuilding);
                }
            } else {
                let bL = Math.min(box.startX, box.endX), bR = Math.max(box.startX, box.endX);
                let bT = Math.min(box.startY, box.endY), bB = Math.max(box.startY, box.endY);
                let hasUnit = false;
                gameState.units.forEach(u => {
                    if (u.team === 1 && u.state !== 'dead') {
                        let sx = getScreenX(u.wx, u.wy), sy = getScreenY(u.wx, u.wy) - 12;
                        if (sx >= bL && sx <= bR && sy >= bT && sy <= bB) { u.selected = true; hasUnit = true; }
                    }
                });
                if (!hasUnit) {
                    gameState.buildings.forEach(b => {
                        if (b.data.type === 'rock' || b.data.type === 'tree') return;
                        let bcx = (b.lx + b.data.w/2 - b.ly - b.data.h/2) * (TILE_W/2);
                        let bcy = (b.lx + b.data.w/2 + b.ly + b.data.h/2) * (TILE_H/2);
                        let bsx = (bcx - camera.x) * camera.zoom + canvas.width/2;
                        let bsy = (bcy - camera.y) * camera.zoom + canvas.height/4;
                        if (bsx >= bL && bsx <= bR && bsy >= bT && bsy <= bB) b.selected = true;
                    });
                }
            }
            updateUI();
        }
    }
});

window.addEventListener('dblclick', e => {
    if (e.target.tagName !== 'CANVAS') return;
    let g = getGrid(e.clientX, e.clientY);
    let wallGroup = gameState.buildings.filter(b => b.data.category === 'wall' && !b.data.isPassable && b.team === 1 && b.isBuilt && Math.hypot(b.lx - g.x, b.ly - g.y) < 2);
    if (wallGroup.length === 0) return;
    let selUnits = gameState.units.filter(u => u.selected && u.team === 1 && u.state !== 'garrisoned');
    if (selUnits.length === 0) return;
    selUnits.forEach(u => {
        let availableSlots = wallGroup.filter(b => {
            if (u.type === 'villager') return true;
            return b.garrisonedUnits.length < b.militaryCapacity;
        });
        let nearest = availableSlots.sort((a, b) => Math.hypot(a.lx - u.wx, a.ly - u.wy) - Math.hypot(b.lx - u.wx, b.ly - u.wy))[0];
        if (nearest) {
            u.state = 'garrisoned'; u.targetId = nearest.id; u.path = [];
            nearest.garrisonedUnits.push(u.id);
        }
    });
});

window.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (e.target.tagName !== 'CANVAS') return;
    let g = getGrid(e.clientX, e.clientY);
    let gateB = gameState.buildings.find(b => b.data.type === 'gate' && b.team === 1 && b.lx === g.x && b.ly === g.y);
    if (gateB) { gateB.isLocked = !gateB.isLocked; addFloatingText(gateB.lx, gateB.ly, gateB.isLocked ? '锁闭' : '开启', gateB.isLocked ? '#e74c3c' : '#2ecc71'); return; }
    let selB = gameState.buildings.find(b => b.selected && b.team === 1 && (b.typeId === 2 || b.typeId === 5));
    let selU = gameState.units.filter(u => u.selected && u.team === 1);
    if (selB && selU.length === 0) {
        selB.rallyPoint = { x: g.x, y: g.y };
        return;
    }
    if (selU.length === 0) return;
    let mineB = gameState.buildings.find(b => b.typeId === 3 && b.goldLeft > 0 && Math.hypot(b.lx - g.x, b.ly - g.y) < 1.5);
    if (mineB && selU.some(u => u.type === 'villager')) {
        selU.filter(u => u.type === 'villager').forEach(u => { u.state = 'moving_to_mine'; u.targetId = mineB.id; u.lastTargetId = mineB.id; u.path = findPath(u.wx, u.wy, mineB.lx, mineB.ly); });
        return;
    }
    let treeB = gameState.buildings.find(b => b.data.type === 'tree' && Math.hypot(b.lx - g.x, b.ly - g.y) < 1.5);
    if (treeB && selU.some(u => u.type === 'villager')) {
        selU.filter(u => u.type === 'villager').forEach(u => { u.state = 'chopping'; u.targetId = treeB.id; u.path = findPath(u.wx, u.wy, treeB.lx, treeB.ly); u.atkTimer = 0; });
        return;
    }
    let rockB = gameState.buildings.find(b => b.data.type === 'rock' && Math.hypot(b.lx - g.x, b.ly - g.y) < 1.5);
    if (rockB && selU.some(u => u.type === 'villager')) {
        selU.filter(u => u.type === 'villager').forEach(u => { u.state = 'chopping'; u.targetId = rockB.id; u.path = findPath(u.wx, u.wy, rockB.lx, rockB.ly); u.atkTimer = 0; });
        return;
    }
    let targetB = gameState.buildings.find(b => b.typeId === 10 && b.lx === g.x && b.ly === g.y);
    if (targetB && selU.some(u => u.type === 'villager')) {
        selU.filter(u => u.type === 'villager').forEach(u => { u.state = 'chopping'; u.targetId = targetB.id; u.path = []; u.atkTimer = 0; });
        return;
    }
    let target = gameState.units.find(u => u.team !== 1 && Math.hypot(u.wx - g.x, u.wy - g.y) < 1.5);
    if (target) {
        selU.forEach(u => { u.state = 'attacking'; u.targetUnitId = target.id; u.path = []; });
    } else {
        selU.forEach(u => { u.state = 'moving'; u.path = findPath(u.wx, u.wy, g.x, g.y); });
    }
});