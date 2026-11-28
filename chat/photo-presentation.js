/* 照片首次演出：設定由個人頁提供，成功展示記號隨帳號劇情存檔。 */
function createPhotoPresentation({ screen, photo, state, persist, reveal }) {
  const svg = screen.querySelector('.chat-profile-photo');
  const controls = [...screen.querySelectorAll('.chat-photo-controls button')];
  const status = document.createElement('div'); status.className = 'chat-photo-loading'; status.setAttribute('role', 'status'); status.hidden = true;
  screen.querySelector('.chat-photo-view').appendChild(status);
  let generation = 0, timer, releaseDelay;
  const visible = () => !screen.hidden && screen.closest('dialog')?.open && !document.hidden;
  function cancel() {
    generation++;
    clearTimeout(timer); releaseDelay?.(); releaseDelay = null;
    status.hidden = true; screen.removeAttribute('aria-busy'); delete screen.dataset.photoReady;
  }
  function background(color) {
    if (color && CSS.supports('color', color)) screen.style.setProperty('--chat-photo-background', color);
    else screen.style.removeProperty('--chat-photo-background');
  }
  function showError() {
    status.replaceChildren(document.createTextNode('圖片無法載入。'));
    const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = '重新載入'; retry.addEventListener('click', open); status.appendChild(retry); status.hidden = false;
    screen.setAttribute('aria-busy', 'false');
  }
  async function open() {
    cancel();
    const token = generation, owner = state(), data = photo();
    if (!owner?.player || !data || !visible()) return;
    const effect = data.firstOpen, key = effect?.id || data.src;
    const first = !!effect && !owner.player.photoViews?.[key];
    background(data.backgroundColor);
    if (!first) {
      screen.photoCloseUp = effect ? false : !!data.closeUp;
      svg.style.visibility = ''; controls.forEach(b => b.disabled = false);
      reveal(); return;
    }
    // 預載與等待並行，圖片成功解碼且至少等待指定時間才露出。
    svg.style.visibility = 'hidden'; controls.forEach(b => b.disabled = true);
    status.textContent = 'Loading…'; status.hidden = false; screen.setAttribute('aria-busy', 'true');
    const delay = new Promise(resolve => { releaseDelay = resolve; timer = setTimeout(resolve, Math.max(0, effect.delayMs || 0)); });
    try {
      const image = new Image(); image.src = data.src; await image.decode();
      if (token !== generation || owner !== state()) return;
      screen.dataset.photoReady = 'true';
      await delay;
      if (token !== generation || owner !== state() || !visible() || photo() !== data) return;
      status.hidden = true; screen.setAttribute('aria-busy', 'false');
      background(effect.backgroundColor || data.backgroundColor);
      screen.photoCloseUp = !!data.closeUp; reveal();
      svg.style.visibility = ''; controls.forEach(b => b.disabled = false);
      owner.player.photoViews ||= {}; owner.player.photoViews[key] = true;
      persist();
    } catch {
      clearTimeout(timer); releaseDelay?.();
      if (token === generation && owner === state() && visible()) showError();
    }
  }
  return { open, cancel };
}
