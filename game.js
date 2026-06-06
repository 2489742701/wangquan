// --- 游戏核心初始化 ---
addBuilding(2, 15, 15, 1, true);
addBuilding(3, 10, 10, 0, true, 1000);
for (let gx = 0; gx < MAP_SIZE; gx++) {
    for (let gy = 0; gy < MAP_SIZE; gy++) {
        if (gx < 25 && gy < 25) continue;
        if (mapGrid[gx][gy] !== 0) continue;
        let r = Math.random();
        if (r < 0.05) addBuilding(9, gx, gy, 0, true);
        else if (r < 0.15) addBuilding(10, gx, gy, 0, true);
    }
}
gameState.units.push(Object.assign(
    { id: 1, type: 'villager', team: 1, wx: 14, wy: 14, selected: false, state: 'idle', gold: false, path: [], weapon: 'hammer', facingX: 1, facingY: 0 },
    UNIT_DATA.villager, { hp: UNIT_DATA.villager.hp, maxHp: UNIT_DATA.villager.hp, atkTimer: 0 }
));

// --- 主循环 ---
function gameLoop() { update(); renderFrame(gameState); requestAnimationFrame(gameLoop); }
gameLoop();
