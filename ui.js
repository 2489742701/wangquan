// --- UI 系统 ---
function enqueueUnit(bId, unitType, cost, prodTime) {
    if (globalGold < cost) return;
    globalGold -= cost; document.getElementById('gold-count').innerText = globalGold;
    let b = gameState.buildings.find(x => x.id === bId);
    if (b) {
        b.queue.push({ type: unitType, time: prodTime });
        if (b.queue.length === 1) { b.prodTimer = 0; b.prodMax = prodTime; }
        updateUI();
    }
}

function updateUI() {
    const actions = document.getElementById('action-section'); actions.innerHTML = '';
    const hpBg = document.getElementById('hp-bar-bg'); const hpFill = document.getElementById('hp-bar-fill');
    const prodBg = document.getElementById('prod-bar-bg'); const prodFill = document.getElementById('prod-bar-fill');
    hpBg.style.display = 'none'; prodBg.style.display = 'none';

    let selB = gameState.buildings.find(b => b.selected);
    let selU = gameState.units.filter(u => u.selected);

    if (selB) {
        document.getElementById('info-title').innerText = selB.data.name;

        if (selB.typeId === 3) {
            document.getElementById('info-desc').innerText = `剩余资金: ${selB.goldLeft} G`;
        } else if (!selB.isBuilt) {
            document.getElementById('info-desc').innerText = `状态: 正在施工...`;
            hpBg.style.display = 'block'; hpFill.style.width = `${(selB.buildProgress/selB.data.buildTime)*100}%`;
        } else {
            let statusText = '运转正常';
            if (selB.queue && selB.queue.length > 0) {
                statusText = `正在生产: 队列剩 ${selB.queue.length} 个`;
                prodBg.style.display = 'block'; prodFill.style.width = `${(selB.prodTimer/selB.prodMax)*100}%`;
                let queueDiv = document.createElement('div'); queueDiv.style.cssText = 'display:flex;gap:4px;margin-top:6px;';
                selB.queue.forEach((item, idx) => {
                    let slot = document.createElement('div'); slot.style.cssText = 'width:28px;height:28px;border:1px solid #7f8c8d;display:flex;align-items:center;justify-content:center;font-size:10px;color:#fff;background:' + (idx === 0 ? '#3498db' : '#2c3e50');
                    slot.innerText = item.type === 'villager' ? '劳' : (item.type === 'soldier' ? '枪' : '骑');
                    queueDiv.appendChild(slot);
                });
                actions.appendChild(queueDiv);
            }
            document.getElementById('info-desc').innerText = `状态: ${statusText}`;
            if (selB.data.type === 'gate') {
                let gBtn = document.createElement('div'); gBtn.className = 'action-btn';
                gBtn.innerHTML = selB.isLocked ? '开启城门' : '锁闭城门';
                gBtn.onclick = () => { selB.isLocked = !selB.isLocked; updateUI(); };
                actions.appendChild(gBtn);
            }
            if (selB.data.type === 'tower') {
                document.getElementById('info-desc').innerText = `射程: ${selB.data.range} | 攻击: ${selB.data.attack}`;
            }

            if (selB.team === 1) {
                if (selB.typeId === 2) {
                    let btn = document.createElement('div'); btn.className = 'action-btn';
                    btn.innerHTML = `征召劳工 <span class="btn-cost">50 G</span>`;
                    btn.onclick = () => enqueueUnit(selB.id, 'villager', 50, 100);
                    actions.appendChild(btn);
                }
                if (selB.typeId === 5) {
                    let btn = document.createElement('div'); btn.className = 'action-btn';
                    btn.innerHTML = `训练火枪手 <span class="btn-cost">80 G</span>`;
                    btn.onclick = () => enqueueUnit(selB.id, 'soldier', 80, 150);
                    actions.appendChild(btn);
                    let btn2 = document.createElement('div'); btn2.className = 'action-btn';
                    btn2.innerHTML = `训练铁卫骑士 <span class="btn-cost">150 G</span>`;
                    btn2.onclick = () => enqueueUnit(selB.id, 'knight', 150, 250);
                    actions.appendChild(btn2);
                }
            }
        }

        if (selB.groupId && !selB.isBuilt) {
            let btn = document.createElement('div'); btn.className = 'action-btn'; btn.style.background = '#c0392b';
            btn.innerHTML = `拆除未建地基 ❌`;
            btn.onclick = () => {
                let toRefund = gameState.buildings.filter(b => b.groupId === selB.groupId).length;
                globalGold += toRefund * BUILD_DATA[1].cost; document.getElementById('gold-count').innerText = globalGold;
                gameState.buildings.filter(b => b.groupId === selB.groupId).forEach(b => mapGrid[b.lx][b.ly] = 0);
                gameState.buildings = gameState.buildings.filter(b => b.groupId !== selB.groupId);
                updateUI();
            };
            actions.appendChild(btn);
        }
    } else if (selU.length > 0) {
        document.getElementById('info-title').innerText = `已选中 ${selU.length} 个单位`;
        document.getElementById('info-desc').innerText = `劳工与步兵混编`;

        let hasVillager = selU.some(u => u.type === 'villager' && u.team === 1);
        if (hasVillager) {
            [1, 11, 12, 13, 14, 15, 16, 4, 5, 6, 7, 8].forEach(id => {
                let bData = BUILD_DATA[id];
                let btn = document.createElement('div'); btn.className = 'action-btn';
                let isWallDrag = [1, 11, 12].includes(id);
                let label = isWallDrag ? '拖拽' + bData.name : bData.name;
                btn.innerHTML = `${label} <span class="btn-cost">${bData.cost} G${isWallDrag ? '/格' : ''}</span>`;
                btn.onclick = () => { gameState.currentBuildType = id; updateUI(); };
                actions.appendChild(btn);
            });
        }
    } else {
        document.getElementById('info-title').innerText = '系统就绪';
        document.getElementById('info-desc').innerText = '左键框选单位，或点击建筑。';
    }
}