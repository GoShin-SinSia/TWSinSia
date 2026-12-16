/* 通用對話播放器：不讀寫神社進度；每次播放只回報一個結果。 */
window.DialoguePlayer = (() => {
  const active = new WeakMap();
  function parse(source) {
    const headers = parseCSVRows(source)[0] || [];
    if (!['編號', '說話者', '類型', '訊息A'].every(key => headers.includes(key))) throw new Error('對話缺少必要欄位');
    const ids = new Set();
    const rows = csvToObjects(source).map(row => {
      if (!row['編號'] || ids.has(row['編號']) || row['類型'] !== 'talk' || !row['訊息A']) throw new Error(`對話編號 ${row['編號'] || '空白'} 不正確，目前僅支援 talk`);
      ids.add(row['編號']);
      return { id: row['編號'], speaker: row['說話者'], text: row['訊息A'], red: row['紅字A'] || '' };
    });
    if (!rows.length) throw new Error('對話沒有內容');
    return rows;
  }
  function play({ container, file, portrait, signal, typeMs = 35 } = {}) {
    if (!(container instanceof HTMLElement) || !container.isConnected || !portrait || typeof portrait.enabled !== 'boolean'
      || (portrait.enabled && !portrait.src) || !file || !Number.isFinite(typeMs) || typeMs < 0) {
      return Promise.resolve({ status: 'error', error: new Error('請提供容器、劇本與明確的立繪開關設定') });
    }
    active.get(container)?.();
    return new Promise(resolve => {
      let settled = false, timer, rows, index = 0, letters = [], shown = 0, runs = [];
      const controller = new AbortController();
      const root = document.createElement('section'); root.className = 'dialogue-player';
      // 保留容器作為生命週期與 modal 焦點的歸屬，但畫面進入 top layer，
      // 使用 viewport 定位，不參與呼叫端排版，也不受其 overflow／寬度限制。
      root.setAttribute('popover', 'manual');
      root.setAttribute('aria-label', '劇情對話');
      const card = document.createElement('button'); card.type = 'button'; card.className = 'dialogue-card';
      const speaker = document.createElement('span'); speaker.className = 'dialogue-speaker';
      const text = document.createElement('span'); text.className = 'dialogue-text';
      const next = document.createElement('span'); next.className = 'dialogue-next'; next.setAttribute('aria-hidden', 'true');
      card.append(speaker, text, next); root.append(card); container.append(root);
      const host = container.closest('dialog');
      const observer = new MutationObserver(() => { if (!root.isConnected) cancel(); });
      function finish(status, error) {
        if (settled) return;
        settled = true; clearInterval(timer); controller.abort(); observer.disconnect();
        signal?.removeEventListener('abort', cancel); host?.removeEventListener('close', onClose);
        if (active.get(container) === cancel) active.delete(container);
        if (root.matches(':popover-open')) root.hidePopover();
        root.remove(); resolve(error ? { status, error } : { status });
      }
      function cancel() { finish('cancelled'); }
      function onClose() { if (!host.open) cancel(); }
      active.set(container, cancel);
      signal?.addEventListener('abort', cancel, { once: true }); host?.addEventListener('close', onClose);
      observer.observe(document.body, { childList: true, subtree: true });
      if (signal?.aborted || (host && !host.open)) { cancel(); return; }
      root.showPopover();
      if (portrait.enabled) {
        const image = document.createElement('img'); image.className = 'dialogue-portrait'; image.alt = '';
        image.addEventListener('error', () => { image.hidden = true; }, { once: true });
        image.src = portrait.src; root.prepend(image);
      }
      function prepareText(row) {
        text.replaceChildren(); runs = [];
        function addRun(value, highlighted) {
          const node = highlighted ? document.createElement('span') : document.createTextNode('');
          if (highlighted) node.className = 'dialogue-highlight-red';
          text.appendChild(node);
          runs.push({ node, letters: Array.from(value) });
        }
        // 與聊天室相同：每一處完全相同的字串皆標色，CSV 內容不作為 HTML。
        const parts = row.red ? row.text.split(row.red) : [row.text];
        parts.forEach((part, i) => {
          if (i) addRun(row.red, true);
          addRun(part, false);
        });
      }
      function paintText() {
        let remaining = shown;
        for (const run of runs) {
          const count = Math.max(0, Math.min(remaining, run.letters.length));
          run.node.textContent = run.letters.slice(0, count).join('');
          remaining -= count;
        }
      }
      function reveal() {
        clearInterval(timer); shown = letters.length; paintText();
        next.textContent = index === rows.length - 1 ? '點擊結束 ▾' : '點擊繼續 ▾';
      }
      function render() {
        clearInterval(timer);
        const row = rows[index]; speaker.textContent = row.speaker; speaker.hidden = !row.speaker;
        letters = Array.from(row.text); shown = 0; text.textContent = ''; next.textContent = '';
        prepareText(row);
        card.setAttribute('aria-label', `${row.speaker ? row.speaker + '：' : ''}${row.text}。點擊繼續`);
        if (typeMs === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches) { reveal(); return; }
        timer = setInterval(() => {
          shown++; paintText();
          if (shown >= letters.length) reveal();
        }, typeMs);
      }
      card.addEventListener('click', () => {
        if (!rows || settled) return;
        if (shown < letters.length) { reveal(); return; }
        if (index === rows.length - 1) finish('completed');
        else { index++; render(); }
      });
      card.disabled = true; text.textContent = '正在載入對話…';
      fetch(file, { cache: 'no-cache', signal: controller.signal }).then(async response => {
        if (!response.ok) throw new Error(`對話讀取失敗（${response.status}）`);
        const buffer = await response.arrayBuffer();
        let source;
        try { source = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
        catch { source = new TextDecoder('big5').decode(buffer); }
        if (settled) return;
        rows = parse(source); card.disabled = false; render();
      }).catch(error => { if (!settled) finish('error', error); });
    });
  }
  return { play, parse };
})();
