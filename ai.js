// --- AI 逻辑与更新流 ---
let frameCounter = 0;
function update() {
    frameCounter++;
    let edgeSpeed = 8 / camera.zoom;
    let mx = camera.mouseX || 0, my = camera.mouseY || 0;
    if (mx < 30) camera.x -= edgeSpeed; if (mx > canvas.width - 30) camera.x += edgeSpeed;
    if (my < 30) camera.y -= edgeSpeed; if (my > canvas.height - 30) camera.y += edgeSpeed;

    // 建筑生产与攻击
    gameState.buildings.forEach(b => {
        if (b.isBuilt && b.queue && b.queue.length > 0) {
            b.prodTimer++;
            if (b.prodTimer >= b.prodMax) {
                let task = b.queue.shift();
                let uData = UNIT_DATA[task.type] || UNIT_DATA.villager;
                let newUnit = Object.assign(
                    { id: nextUnitId++, type: task.type, team: b.team, wx: b.lx + b.data.w + 0.5, wy: b.ly + b.data.h + 0.5, selected: false, state: 'idle', path: [], weapon: task.type === 'villager' ? 'hammer' : (task.type === 'knight' ? 'sword' : 'rifle'), facingX: 1, facingY: 0 },
                    uData, { hp: uData.hp, maxHp: uData.hp, atkTimer: 0 }
                );
                if (b.rallyPoint) {
                    newUnit.state = 'moving';
                    newUnit.path = findPath(newUnit.wx, newUnit.wy, b.rallyPoint.x, b.rallyPoint.y);
                }
                gameState.units.push(newUnit);
                if (b.queue.length > 0) { b.prodTimer = 0; b.prodMax = b.queue[0].time; }
                else { b.prodTimer = 0; b.prodMax = 0; }
            }
            if (b.selected && frameCounter % 10 === 0) updateUI();
        }
        if (b.isArmed && b.isBuilt && b.team === 1) {
            let bcx = b.lx + b.data.w / 2, bcy = b.ly + b.data.h / 2;
            let enemy = gameState.units.find(u => u.team !== 1 && Math.hypot(u.wx - bcx, u.wy - bcy) <= 6);
            if (enemy) {
                b.atkTimer = (b.atkTimer || 0) + 1;
                if (b.atkTimer >= 80) {
                    b.atkTimer = 0;
                    gameState.projectiles.push({ startX: bcx, startY: bcy, targetId: enemy.id, attackerId: null, attackerBuildingId: b.id, progress: 0, speed: 0.04, type: 'building' });
                    spawnParticles(bcx, bcy, '#7f8c8d', 3, true);
                }
            }
        }
        if (b.data.type === 'tower' && b.isBuilt && b.team === 1 && b.data.attack > 0) {
            let tcx = b.lx + 0.5, tcy = b.ly + 0.5;
            let tRange = b.data.range || 8;
            let tEnemy = gameState.units.find(u => u.team !== 1 && Math.hypot(u.wx - tcx, u.wy - tcy) <= tRange);
            if (tEnemy) {
                b.atkTimer = (b.atkTimer || 0) + 1;
                if (b.atkTimer >= 60) {
                    b.atkTimer = 0;
                    gameState.projectiles.push({ startX: tcx, startY: tcy, targetId: tEnemy.id, attackerId: null, attackerBuildingId: b.id, progress: 0, speed: 0.03, type: 'building' });
                    spawnParticles(tcx, tcy, '#7f8c8d', 4, true);
                }
            }
        }
    });

    // 单位状态机
    gameState.units.forEach(unit => {
        if (unit.targetId) {
            let tb = gameState.buildings.find(b => b.id === unit.targetId);
            if (!tb || (unit.state === 'mining' && tb.goldLeft <= 0)) {
                unit.state = 'idle'; unit.targetId = null; unit.path = [];
            }
            if (unit.state === 'garrisoned' && (!tb || tb.hp <= 0)) {
                unit.state = 'idle'; unit.targetId = null;
                if (tb) tb.garrisonedUnits = tb.garrisonedUnits.filter(id => id !== unit.id);
            }
        }

        if (unit.type === 'villager' && unit.team === 1) {
            switch(unit.state) {
                case 'idle':

                    break;
                case 'building':
                    let tbB = gameState.buildings.find(b => b.id === unit.targetId);
                    if (tbB && !tbB.isBuilt) {
                        if (Math.hypot(tbB.lx - unit.wx, tbB.ly - unit.wy) < 2.5) {
                            unit.path = []; tbB.buildProgress++;
                            if (tbB.selected) updateUI();
                            if (tbB.buildProgress >= tbB.data.buildTime) { tbB.isBuilt = true; unit.state = 'idle'; markStaticDirty(); }
                        } else unit.path = findPath(unit.wx, unit.wy, tbB.lx, tbB.ly);
                    } else unit.state = 'idle';
                    break;
                case 'moving_to_mine':
                    let tbM = gameState.buildings.find(b => b.id === unit.targetId);
                    if (tbM && tbM.goldLeft > 0) {
                        if (Math.hypot(tbM.lx - unit.wx, tbM.ly - unit.wy) < 1.5) { unit.state = 'mining'; unit.timer = 60; unit.path = []; }
                    } else unit.state = 'idle';
                    break;
                case 'mining':
                    let mine = gameState.buildings.find(b => b.id === unit.targetId);
                    if (mine && mine.goldLeft > 0) {
                        unit.lastTargetId = mine.id;
                        unit.timer--;
                        if (unit.timer <= 0) {
                            mine.goldLeft -= 10; unit.gold = true; unit.state = 'moving_to_base';
                            if (mine.selected) updateUI();
                            let base = gameState.buildings.find(b => b.typeId === 2 && b.team === 1);
                            if (base) { unit.targetId = base.id; unit.path = findPath(unit.wx, unit.wy, base.lx, base.ly); }
                            if (mine.goldLeft <= 0) { mapGrid[mine.lx][mine.ly] = 0; gameState.buildings = gameState.buildings.filter(b => b.id !== mine.id); markStaticDirty(); updateUI(); }
                        }
                    } else unit.state = 'idle';
                    break;
                case 'moving_to_base':
                    let base = gameState.buildings.find(b => b.id === unit.targetId && b.typeId === 2);
                    if (!base) base = gameState.buildings.find(b => b.typeId === 2 && b.team === 1);
                    if (base && Math.hypot(base.lx + 1 - unit.wx, base.ly + 1 - unit.wy) < 3) {
                        if (unit.gold) { globalGold += 10; document.getElementById('gold-count').innerText = globalGold; unit.gold = false; addFloatingText(base.lx, base.ly, '+10', '#f1c40f'); }
                        let prevMine = gameState.buildings.find(b => b.id === unit.lastTargetId && b.goldLeft > 0);
                        if (prevMine) {
                            unit.state = 'moving_to_mine'; unit.targetId = prevMine.id;
                            unit.path = findPath(unit.wx, unit.wy, prevMine.lx, prevMine.ly);
                        } else {
                            unit.state = 'idle'; unit.lastTargetId = null;
                        }
                    }
                    break;
                case 'chopping':
                    let tbC = gameState.buildings.find(b => b.id === unit.targetId);
                    if (!tbC || tbC.hp <= 0) { unit.state = 'idle'; unit.targetId = null; }
                    else {
                        let dist = Math.hypot(tbC.lx - unit.wx, tbC.ly - unit.wy);
                        if (dist > 1.5) { unit.path = findPath(unit.wx, unit.wy, tbC.lx, tbC.ly); }
                        else {
                            unit.path = [];
                            unit.atkTimer = (unit.atkTimer || 0) + 1;
                            if (unit.atkTimer >= 60) {
                                unit.atkTimer = 0; tbC.hp -= 10;
                                spawnParticles(tbC.lx, tbC.ly, '#7f8c8d', 3, false);
                                addFloatingText(tbC.lx, tbC.ly, '-10', '#e67e22');
                                if (tbC.hp <= 0) {
                                    let goldGain = tbC.data.type === 'tree' ? 5 : 7;
                                    globalGold += goldGain; document.getElementById('gold-count').innerText = globalGold;
                                    addFloatingText(tbC.lx, tbC.ly, '+' + goldGain, '#f1c40f');
                                    mapGrid[tbC.lx][tbC.ly] = 0;
                                    gameState.buildings = gameState.buildings.filter(b => b.id !== tbC.id);
                                    markStaticDirty();
                                    spawnParticles(tbC.lx, tbC.ly, '#7f8c8d', 10, true);
                                    unit.state = 'idle'; unit.targetId = null;
                                }
                            }
                        }
                    }
                    break;
                case 'garrisoned':
                    let gWall = gameState.buildings.find(b => b.id === unit.targetId);
                    if (gWall && gWall.hp > 0) {
                        unit.wx = gWall.lx + 0.5; unit.wy = gWall.ly + 0.5;
                    } else {
                        unit.state = 'idle'; unit.targetId = null;
                        if (gWall) gWall.garrisonedUnits = gWall.garrisonedUnits.filter(id => id !== unit.id);
                    }
                    break;
                case 'moving':
                    break;
            }
        } else if (unit.state === 'attacking') {
            let target = gameState.units.find(u => u.id === unit.targetUnitId);
            if (!target || target.hp <= 0) { unit.state = 'idle'; unit.targetUnitId = null; }
            else {
                let dist = Math.hypot(target.wx - unit.wx, target.wy - unit.wy);
                if (dist > unit.range) {
                    unit.path = findPath(unit.wx, unit.wy, target.wx, target.wy);
                } else {
                    unit.path = [];
                    unit.atkTimer = (unit.atkTimer || 0) + 1;
                    if (unit.atkTimer >= unit.atkSpeed) {
                        unit.atkTimer = 0;
                        gameState.projectiles.push({ startX: unit.wx, startY: unit.wy, targetId: target.id, attackerId: unit.id, progress: 0, speed: 0.05, type: unit.type });
                        spawnParticles(unit.wx, unit.wy, '#7f8c8d', 5, true);
                        spawnParticles(unit.wx, unit.wy, '#e67e22', 3, false);
                    }
                }
            }
        }

        // 物理移动
        if (unit.path && unit.path.length > 0) {
            let tgt = unit.path[0], dx = tgt.x - unit.wx, dy = tgt.y - unit.wy, dist = Math.hypot(dx, dy);
            if (dist < 0.1) {
                unit.wx = tgt.x; unit.wy = tgt.y; unit.path.shift();
                if (unit.path.length === 0 && unit.state === 'moving') unit.state = 'idle';
            } else {
                unit.facingX = dx / dist;
                unit.facingY = dy / dist;
                unit.wx += (dx/dist)*0.12;
                unit.wy += (dy/dist)*0.12;
            }
        } else if (unit.state === 'moving') {
            unit.state = 'idle';
        }
        updateUnitAnim(unit);
    });

    // 漂浮字更新
    gameState.floatingTexts.forEach(t => { t.floatY += 1.5; t.life--; });
    gameState.floatingTexts = gameState.floatingTexts.filter(t => t.life > 0);

    // 弹道飞行与命中
    gameState.projectiles.forEach(p => { p.progress += p.speed; });
    let landedProjectiles = gameState.projectiles.filter(p => p.progress >= 1);
    landedProjectiles.forEach(p => {
        let target = gameState.units.find(u => u.id === p.targetId);
        let attacker = gameState.units.find(u => u.id === p.attackerId);
        let attackerB = gameState.buildings.find(b => b.id === p.attackerBuildingId);
        if (target && target.hp > 0 && (attacker || attackerB)) {
            let dmg = attacker ? attacker.attack : (attackerB ? (attackerB.data.attack || 10) : 10);
            let resisted = false;
            if (attacker && (attacker.type === 'soldier' || attacker.type === 'villager') && target.armor === 'heavy') {
                dmg = Math.floor(dmg * 0.4);
                resisted = true;
            }
            target.hp -= dmg;
            addFloatingText(target.wx, target.wy, '-' + dmg, '#e74c3c');
            if (resisted) addFloatingText(target.wx, target.wy - 0.5, '偏甲', '#3498db');
            spawnParticles(target.wx, target.wy, '#c0392b', 8, false);
            if (target.hp <= 0) {
                target.state = 'dead'; target.deathTimer = 600;
                if (attacker) { attacker.state = 'idle'; attacker.targetUnitId = null; }
            }
        }
    });
    gameState.projectiles = gameState.projectiles.filter(p => p.progress < 1);

    // 建筑武装判定
    gameState.buildings.forEach(b => {
        if (b.team === 1 && b.hp > 0 && b.garrisonedUnits.length > 0) b.isArmed = true;
        else b.isArmed = false;
    });

    // 警报衰减 & 死亡体
    gameState.units.forEach(u => { if (u.isAlerted && u.isAlerted > 0) u.isAlerted--; });
    gameState.units.filter(u => u.state === 'dead').forEach(u => { u.deathTimer--; });
    gameState.units = gameState.units.filter(u => u.state !== 'dead' || u.deathTimer > 0);

    // 粒子更新
    gameState.particles.forEach(p => {
        p.wx += p.vx; p.wy += p.vy;
        if (p.isSmoke) p.size += 0.05;
        p.life--;
    });
    gameState.particles = gameState.particles.filter(p => p.life > 0);

    // --- 单位排斥力 (防止重叠, 每2帧计算一次) ---
    if (frameCounter % 2 === 0) {
        for (let i = 0; i < gameState.units.length; i++) {
            for (let j = i + 1; j < gameState.units.length; j++) {
                let u1 = gameState.units[i], u2 = gameState.units[j];
                if (u1.state === 'dead' || u2.state === 'dead') continue;
                let dx = u1.wx - u2.wx, dy = u1.wy - u2.wy;
                let dist = Math.hypot(dx, dy);
                if (dist > 0 && dist < 0.8) {
                    let f = (0.8 - dist) * 0.1;
                    u1.wx += (dx / dist) * f; u1.wy += (dy / dist) * f;
                    u2.wx -= (dx / dist) * f; u2.wy -= (dy / dist) * f;
                }
            }
        }
    }

    // 周期经济结算
    tickTimer++;
    if (tickTimer >= 120) {
        tickTimer = 0;
        gameState.buildings.forEach(b => {
            if (!b.isBuilt || b.team !== 1) return;
            if (b.typeId === 6) {
                let isCrowded = false;
                for (let ix = b.lx - 2; ix <= b.lx + 3; ix++) {
                    for (let iy = b.ly - 2; iy <= b.ly + 3; iy++) {
                        if (ix < 0 || iy < 0 || ix >= MAP_SIZE || iy >= MAP_SIZE) continue;
                        if (ix >= b.lx && ix < b.lx + b.data.w && iy >= b.ly && iy < b.ly + b.data.h) continue;
                        if (mapGrid[ix][iy] !== 0) { isCrowded = true; break; }
                    }
                    if (isCrowded) break;
                }
                if (isCrowded) {
                    globalGold += 5; addFloatingText(b.lx, b.ly, '+5 (环境拥挤)', '#e74c3c');
                } else {
                    globalGold += 20; addFloatingText(b.lx, b.ly, '+20', '#2ecc71');
                }
                document.getElementById('gold-count').innerText = globalGold;
            }
        });
    }
}