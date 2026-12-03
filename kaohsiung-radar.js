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
  let dialog, watchId = null, locationSession = 0;
  function stopLocation() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    locationSession++;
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
          <span class="radar-shrine-label">岡山神社</span>
        <div class="radar-device-display" role="img" aria-label="無底圖雷達，目標A、B、C與範圍內的自身定位，北向上">
          <span class="radar-self" hidden aria-hidden="true"></span>
        </div>
        </div>
        <footer class="radar-device-footer"><p class="radar-location-status" role="status">定位中…</p></footer>`;
      for (const target of targets) {
        const point = project(target.latitude, target.longitude);
        const marker = document.createElement('span');
        marker.className = 'radar-target';
        marker.style.left = `${point.x}%`;
        marker.style.top = `${point.y}%`;
        marker.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span');
        label.className = 'radar-target-label';
        label.textContent = target.label;
        marker.appendChild(label);
        dialog.querySelector('.radar-device-display').appendChild(marker);
      }
      dialog.querySelector('button').addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', stopLocation);
      document.body.appendChild(dialog);
    }
    if (dialog.open) return;
    dialog.querySelector('.radar-self').hidden = true;
    dialog.querySelector('.radar-location-status').textContent = '定位中…';
    dialog.showModal();
    if (!navigator.geolocation) {
      dialog.querySelector('.radar-location-status').textContent = '此裝置不支援定位。';
      return;
    }
    const session = ++locationSession;
    watchId = navigator.geolocation.watchPosition(position => {
      if (!dialog.open || session !== locationSession) return;
      const { latitude, longitude } = position.coords;
      const point = project(latitude, longitude);
      const inside = Number.isFinite(point.x) && Number.isFinite(point.y)
        && point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100;
      const marker = dialog.querySelector('.radar-self');
      marker.hidden = !inside;
      if (inside) {
        marker.style.left = `${point.x}%`;
        marker.style.top = `${point.y}%`;
      }
      dialog.querySelector('.radar-location-status').textContent = inside
        ? '藍色箭頭是你目前的位置' : '請移動到雷達範圍內';
    }, error => {
      if (!dialog.open || session !== locationSession) return;
      dialog.querySelector('.radar-self').hidden = true;
      dialog.querySelector('.radar-location-status').textContent = error.code === 1
        ? '請允許定位，再重新開啟雷達。' : '暫時無法取得位置，請稍後重新開啟。';
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 });
  }
  window.addEventListener('pagehide', stopLocation);
  return { name, open, close() { dialog?.close(); } };
})();
