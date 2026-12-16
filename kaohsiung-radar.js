/* 大高雄雷達；目前使用岡山範圍，北向上，目標與定位共用同一投影。 */
window.GoShinRadar = (() => {
  const name = '大高雄雷達終結者';
  const center = { latitude: 22.799695, longitude: 120.29159 };
  const spanMeters = 1000;
  const metersPerLatitude = 111320;
  const metersPerLongitude = metersPerLatitude * Math.cos(center.latitude * Math.PI / 180);
  const targets = [
    { label: 'A', latitude: 22.79652, longitude: 120.29290 },
    { label: 'B', latitude: 22.79814, longitude: 120.29104 },
    { label: 'C', latitude: 22.80287, longitude: 120.29028 },
  ];
  function project(latitude, longitude) {
    return {
      x: 50 + (longitude - center.longitude) * metersPerLongitude / spanMeters * 100,
      y: 50 - (latitude - center.latitude) * metersPerLatitude / spanMeters * 100,
    };
  }
  let dialog, watchId = null, locationSession = 0, latestPosition = null, tutorialController;
  let currentSession = null, currentState = null, saving = false;
  let simulating = false, dragPointer = null;
  const markers = new Map();
  function validContext() {
    return !!currentState?.player && currentSession?.state === currentState
      && Chat.isAvailable(currentSession.config.id);
  }
  function completed(target) {
    return validContext() && !!currentState.player.deviceProgress?.[currentSession.config.radar.checkInPrefix + target.label];
  }
  function distance(target) {
    if (!latestPosition) return Infinity;
    const rad = Math.PI / 180;
    const dLat = (latestPosition.latitude - target.latitude) * rad;
    const dLng = (latestPosition.longitude - target.longitude) * rad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(target.latitude * rad)
      * Math.cos(latestPosition.latitude * rad) * Math.sin(dLng / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  }
  function refreshTargets() {
    for (const target of targets) {
      const { marker, button } = markers.get(target.label);
      const done = completed(target);
      const finished = !!currentState?.player?.completed;
      marker.classList.toggle('is-checked', done && !finished);
      const place = currentState?.player?.completed && currentSession?.config.radar.completedLabels?.[target.label];
      marker.querySelector('.radar-target-label').textContent = place || target.label;
      marker.setAttribute('aria-label', finished ? (place || target.label) : `${target.label}：${done ? '已打卡' : '未打卡'}`);
      button.hidden = finished || done || !validContext() || !latestPosition || (!simulating && Date.now() - latestPosition.receivedAt > 15000) || distance(target) > 50;
      button.disabled = finished || saving || !!currentSession?.busy || !!tutorialController;
    }
  }
  function unlockedHints() {
    if (!validContext()) return [];
    const config = currentSession.config.radar;
    return Object.keys(config.hints || {}).filter(name => currentState.player.deviceProgress?.[config.hintKeyPrefix + name]);
  }
  function refreshHintMenu() {
    const select = dialog.querySelector('.radar-hint-select');
    select.replaceChildren(new Option('不顯示提示', ''));
    const names = unlockedHints();
    for (const name of names) select.appendChild(new Option(name, name));
    select.hidden = names.length === 0;
    renderHints();
  }
  function renderHints() {
    const layer = dialog.querySelector('.radar-hints');
    layer.replaceChildren();
    const name = dialog.querySelector('.radar-hint-select').value;
    if (!name || !unlockedHints().includes(name)) return;
    for (const hint of currentSession.config.radar.hints[name]) {
      const point = project(hint.latitude, hint.longitude);
      const marker = document.createElement('span');
      marker.className = 'radar-hint-dot';
      marker.style.left = `${point.x}%`; marker.style.top = `${point.y}%`;
      marker.setAttribute('role', 'img'); marker.setAttribute('aria-label', `${name}搜尋位置${hint.note ? '：' + hint.note : ''}`);
      if (hint.note) {
        const note = document.createElement('span'); note.className = 'radar-hint-note'; note.textContent = hint.note;
        marker.appendChild(note);
      }
      layer.appendChild(marker);
    }
  }
  function cancelTutorial() { tutorialController?.abort(); tutorialController = null; }
  function close() { cancelTutorial(); stopSimulation(); stopLocation(); dialog?.close(); }
  async function checkIn(target) {
    if (!dialog?.open || !validContext() || currentState.player.completed || saving || currentSession.busy || tutorialController || completed(target)
      || !latestPosition || (!simulating && Date.now() - latestPosition.receivedAt > 15000) || distance(target) > 50) return;
    const session = currentSession, state = currentState;
    saving = true; refreshTargets();
    const saved = await session.recordDeviceProgress(session.config.radar.checkInPrefix + target.label, state);
    saving = false;
    if (!dialog.open || currentState !== state || !validContext()) return;
    dialog.querySelector('.radar-action-status').textContent = saved ? `${target.label} 已打卡` : '打卡未能儲存，請再試一次。';
    refreshTargets();
  }
  async function playTutorial() {
    if (!validContext()) return;
    const session = currentSession, state = currentState, config = session.config.radar;
    if (state.player.deviceProgress?.[config.readKey]) return;
    cancelTutorial();
    const controller = tutorialController = new AbortController();
    refreshTargets();
    const result = await DialoguePlayer.play({ container: dialog.querySelector('.radar-dialogue-host'),
      ...config.tutorial, signal: controller.signal });
    if (tutorialController !== controller || !dialog.open || currentState !== state || !validContext()) return;
    tutorialController = null;
    if (result.status === 'completed') {
      saving = true; refreshTargets();
      const saved = await session.recordDeviceProgress(config.readKey, state);
      saving = false;
      if (!dialog.open || currentState !== state || !validContext()) return;
      if (!saved) showTutorialRetry('教學完成紀錄未能儲存，請重試。');
    } else if (result.status === 'error') showTutorialRetry('對話讀取失敗，請重試。');
    refreshTargets();
  }
  function showTutorialRetry(message) {
    const host = dialog.querySelector('.radar-dialogue-host');
    const text = document.createElement('p'); text.textContent = message;
    const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = '重試';
    retry.addEventListener('click', () => { host.replaceChildren(); playTutorial(); });
    host.replaceChildren(text, retry);
  }
  function updatePosition(latitude, longitude) {
    latestPosition = { latitude, longitude, receivedAt: Date.now() };
    const point = project(latitude, longitude);
    const inside = Number.isFinite(point.x) && Number.isFinite(point.y)
      && point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100;
    const marker = dialog.querySelector('.radar-self');
    marker.hidden = !inside;
    if (inside) {
      marker.style.left = `${point.x}%`;
      marker.style.top = `${point.y}%`;
    }
    dialog.querySelector('.radar-location-status').textContent = simulating
      ? '模擬定位中：拖動藍色箭頭來測試打卡'
      : inside ? '藍色箭頭是你目前的位置' : '請移動到雷達範圍內';
    dialog.querySelector('.radar-sim-distances').textContent = simulating
      ? targets.map(target => `${target.label}：${Math.round(distance(target))} 公尺`).join('　') : '';
    refreshTargets();
  }
  function endDrag() {
    const marker = dialog?.querySelector('.radar-self');
    if (dragPointer !== null && marker?.hasPointerCapture(dragPointer)) marker.releasePointerCapture(dragPointer);
    dragPointer = null;
    marker?.classList.remove('is-dragging');
  }
  function stopSimulation() {
    endDrag(); simulating = false;
    if (!dialog) return;
    dialog.classList.remove('is-simulating');
    dialog.querySelector('.radar-sim-toggle').checked = false;
    dialog.querySelector('.radar-sim-distances').textContent = '';
    dialog.querySelector('.radar-self').setAttribute('aria-hidden', 'true');
    dialog.querySelector('.radar-self').tabIndex = -1;
  }
  function toggleSimulation(enabled) {
    if (!dialog?.open || (enabled && !isTestMode())) return;
    stopSimulation(); stopLocation();
    simulating = enabled;
    dialog.classList.toggle('is-simulating', enabled);
    dialog.querySelector('.radar-sim-toggle').checked = enabled;
    dialog.querySelector('.radar-self').setAttribute('aria-hidden', String(!enabled));
    dialog.querySelector('.radar-self').tabIndex = enabled ? 0 : -1;
    if (enabled) updatePosition(center.latitude, center.longitude);
    else startLocation();
  }
  function dragPosition(event) {
    if (!simulating || !isTestMode() || dragPointer !== event.pointerId) return;
    const display = dialog.querySelector('.radar-device-display');
    const rect = display.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - rect.left - display.clientLeft) / display.clientWidth));
    const y = Math.max(0, Math.min(1, (event.clientY - rect.top - display.clientTop) / display.clientHeight));
    updatePosition(center.latitude + (0.5 - y) * spanMeters / metersPerLatitude,
      center.longitude + (x - 0.5) * spanMeters / metersPerLongitude);
  }
  function stopLocation() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    locationSession++;
    latestPosition = null;
  }
  function open() {
    if (!window.items?.has(name)) return;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'kaohsiung-radar';
      dialog.setAttribute('aria-labelledby', 'kaohsiung-radar-title');
      dialog.innerHTML = `
        <header class="radar-device-header"><h2 id="kaohsiung-radar-title">${name}</h2><button type="button" aria-label="關閉雷達">關閉</button></header>
        <div class="radar-device-area">
          <nav class="radar-shrine-nav" aria-label="神社雷達頁面">
            <button type="button" class="radar-shrine-label" data-radar-shrine="okayama" aria-current="page">岡山神社</button>
            <button type="button" class="radar-shrine-label" data-radar-shrine="fengshan" disabled>鳳山神社</button>
            <button type="button" class="radar-shrine-label" data-radar-shrine="kaohsiung" disabled>高雄神社</button>
          </nav>
        <div class="radar-device-display" role="group" aria-label="無底圖雷達，目標A、B、C與範圍內的自身定位，北向上">
          <select class="radar-hint-select" aria-label="選擇已解鎖的遺構提示" hidden></select>
          <div class="radar-hints"></div>
          <button type="button" class="radar-self" hidden aria-hidden="true" aria-label="拖曳模擬玩家位置"></button>
        </div>
        </div>
        <footer class="radar-device-footer"><p class="radar-location-status" role="status">定位中…</p><p class="radar-action-status" role="status"></p><p class="radar-completion-status" hidden></p><div class="radar-simulation" hidden><label><input type="checkbox" class="radar-sim-toggle"> 拖曳模擬位置</label><p class="radar-sim-distances"></p></div></footer><div class="radar-dialogue-host"></div>`;
      for (const target of targets) {
        const point = project(target.latitude, target.longitude);
        const marker = document.createElement('span');
        marker.className = 'radar-target';
        marker.style.left = `${point.x}%`;
        marker.style.top = `${point.y}%`;
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'radar-checkin'; button.textContent = '打卡'; button.hidden = true;
        // 靠近上緣時改放圓點下方，確保小螢幕也有完整點擊範圍。
        if (point.y < 20) button.classList.add('radar-checkin-below');
        button.setAttribute('aria-label', `${target.label} 打卡`);
        button.addEventListener('click', () => checkIn(target));
        marker.appendChild(button);
        markers.set(target.label, { marker, button });
        const label = document.createElement('span');
        label.className = 'radar-target-label';
        label.textContent = target.label;
        marker.appendChild(label);
        dialog.querySelector('.radar-device-display').appendChild(marker);
      }
      dialog.querySelector('.radar-hint-select').addEventListener('change', renderHints);
      dialog.querySelector('header button').addEventListener('click', close);
      dialog.addEventListener('cancel', () => { cancelTutorial(); stopSimulation(); stopLocation(); });
      dialog.addEventListener('close', () => { if (!dialog.open) { cancelTutorial(); stopSimulation(); stopLocation(); } });
      dialog.querySelector('.radar-sim-toggle').addEventListener('change', event => toggleSimulation(event.target.checked));
      const self = dialog.querySelector('.radar-self');
      self.addEventListener('pointerdown', event => {
        if (!simulating || !isTestMode() || dragPointer !== null || event.button !== 0) return;
        event.preventDefault(); dragPointer = event.pointerId;
        self.setPointerCapture(event.pointerId); self.classList.add('is-dragging');
      });
      self.addEventListener('pointermove', dragPosition);
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        self.addEventListener(type, event => { if (dragPointer === event.pointerId) endDrag(); });
      }
      document.body.appendChild(dialog);
    }
    if (dialog.open) return;
    cancelTutorial(); stopSimulation(); stopLocation();
    dialog.querySelector('.radar-simulation').hidden = !isTestMode();
    currentSession = Chat.entries().find(s => s.config.radar?.item === name);
    currentState = currentSession?.state;
    dialog.querySelector('.radar-dialogue-host').replaceChildren();
    dialog.querySelector('.radar-action-status').textContent = '';
    const completion = dialog.querySelector('.radar-completion-status');
    completion.hidden = !currentState?.player?.completed;
    completion.textContent = currentState?.player?.completed ? currentSession.config.radar.completionText || '' : '';
    dialog.querySelector('.radar-self').hidden = true;
    dialog.querySelector('.radar-location-status').textContent = '定位中…';
    refreshHintMenu();
    dialog.showModal();
    refreshTargets();
    playTutorial();
    startLocation();
  }
  function startLocation() {
    stopLocation();
    dialog.querySelector('.radar-self').hidden = true;
    dialog.querySelector('.radar-location-status').textContent = '定位中…';
    refreshTargets();
    if (!navigator.geolocation) {
      dialog.querySelector('.radar-location-status').textContent = '此裝置不支援定位。';
      return;
    }
    const session = ++locationSession;
    watchId = navigator.geolocation.watchPosition(position => {
      if (!dialog.open || simulating || session !== locationSession) return;
      const { latitude, longitude } = position.coords;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
      updatePosition(latitude, longitude);
    }, error => {
      if (!dialog.open || simulating || session !== locationSession) return;
      latestPosition = null; refreshTargets();
      dialog.querySelector('.radar-self').hidden = true;
      dialog.querySelector('.radar-location-status').textContent = error.code === 1
        ? '請允許定位，再重新開啟雷達。' : '暫時無法取得位置，請稍後重新開啟。';
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
  }
  window.addEventListener('pagehide', close);
  return { name, open, close };
})();
