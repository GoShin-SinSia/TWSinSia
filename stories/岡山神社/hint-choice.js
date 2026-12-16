/* 只呈現選項及回傳選擇；解鎖資格、保存與通知由神社流程處理。 */
window.OkayamaHintChoice = (() => {
  const options = ['狛犬', '鳥居', '石燈籠', '神轎', '手水舍水槽'];
  let active = null;
  function open({ selected = [], onSelect } = {}) {
    if (active) return active.promise;
    const dialog = document.createElement('dialog');
    dialog.className = 'okayama-hint-choice';
    dialog.dataset.input = 'pointer';
    dialog.addEventListener('pointerdown', () => { dialog.dataset.input = 'pointer'; }, true);
    dialog.addEventListener('keydown', () => { dialog.dataset.input = 'keyboard'; }, true);
    dialog.setAttribute('aria-label', '選擇遺構提示');
    dialog.innerHTML = '<p>心滿意足的Molly請你選一個想要的提示</p><div class="okayama-hint-options"></div><p class="okayama-hint-error" role="alert" hidden></p><button type="button" data-return>返回</button>';
    if (options.every(name => selected.includes(name))) {
      dialog.querySelector('p').textContent = '已解鎖所有遺構的提示，請前往雷達查看';
    }
    let resolve, busy = false, finished = false;
    const promise = new Promise(r => { resolve = r; });
    const session = { promise, cancel: () => { if (!busy) finish({status:'cancelled'}); }, abort: () => finish({status:'cancelled'}) };
    active = session;
    function finish(result) {
      if (finished) return;
      finished = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      if (active === session) active = null;
      resolve(result);
    }
    function update() {
      for (const button of dialog.querySelectorAll('[data-hint]')) button.disabled = busy || selected.includes(button.dataset.hint);
      dialog.querySelector('[data-return]').disabled = busy;
    }
    for (const name of options) {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.hint = name; button.textContent = name;
      if (selected.includes(name)) button.classList.add('is-selected');
      button.addEventListener('click', async () => {
        if (busy || finished || selected.includes(name)) return;
        busy = true; update();
        const error = dialog.querySelector('.okayama-hint-error'); error.hidden = true;
        try {
          if (typeof onSelect !== 'function' || !await onSelect(name)) throw Error('save failed');
          if (!finished) finish({status:'selected', name});
        } catch {
          if (!finished) { error.textContent = '未能儲存，請再試一次。'; error.hidden = false; }
        } finally { busy = false; if (!finished) update(); }
      });
      dialog.querySelector('.okayama-hint-options').appendChild(button);
    }
    dialog.querySelector('[data-return]').addEventListener('click', () => session.cancel());
    dialog.addEventListener('cancel', event => { event.preventDefault(); session.cancel(); });
    dialog.addEventListener('close', () => finish({status:'cancelled'}));
    update(); document.body.appendChild(dialog); dialog.showModal();
    return promise;
  }
  return { open, close: () => active?.abort(), options };
})();
