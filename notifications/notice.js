/* 共用單按鈕通知。流程、存檔與確認後的行為由呼叫端處理。 */
window.GoShinNotice = (() => {
  function show({ id, message, buttonText = '知道了', ariaLabel = '通知', data = {}, onClose } = {}) {
    const existing = id && document.getElementById(id);
    if (existing?.open) return existing;
    existing?.remove();
    const dialog = document.createElement('dialog');
    if (id) dialog.id = id;
    dialog.className = 'game-notice';
    dialog.setAttribute('aria-label', ariaLabel);
    Object.assign(dialog.dataset, data);
    const text = document.createElement('p'); text.textContent = message;
    const button = document.createElement('button'); button.type = 'button'; button.textContent = buttonText;
    let acknowledged = false;
    function finish() {
      if (acknowledged) return;
      acknowledged = true;
      try { onClose?.(); } finally { dialog.remove(); }
    }
    function close() { dialog.close(); finish(); }
    button.addEventListener('click', close);
    dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
    dialog.addEventListener('close', finish, { once: true });
    dialog.append(text, button); document.body.appendChild(dialog); dialog.showModal();
    return dialog;
  }
  return { show };
})();
