window.GoShinChecklist = (() => {
  const name = '遺構清點清單';
  const submitNoticeId = 'okayama-checklist-submit-notice';
  let dialog, tutorialController, currentSession, currentState, generation = 0;
  function cancelTutorial() {
    generation++;
    tutorialController?.abort(); tutorialController = null;
  }
  function closeView() {
    cancelTutorial();
    document.getElementById(submitNoticeId)?.close();
    dialog?.close();
  }
  function validContext() {
    return !!currentState?.player && currentSession?.state === currentState
      && Chat.isAvailable(currentSession.config.id);
  }
  async function playTutorial() {
    if (!dialog?.open || !validContext()) return;
    const session = currentSession, state = currentState, config = session.config.checklist;
    if (state.player.deviceProgress?.[config.readKey]) return;
    cancelTutorial();
    const token = generation;
    const controller = tutorialController = new AbortController();
    const result = await DialoguePlayer.play({ container: dialog.querySelector('.checklist-dialogue-host'),
      ...config.tutorial, signal: controller.signal });
    if (generation !== token || !dialog?.open || !validContext()) return;
    tutorialController = null;
    if (result.status === 'completed') {
      const saved = await session.recordDeviceProgress(config.readKey, state);
      if (generation !== token || !dialog?.open || !validContext()) return;
      if (!saved) showRetry('教學完成紀錄未能儲存，請重試。');
    } else if (result.status === 'error') showRetry('對話讀取失敗，請重試。');
  }
  function showRetry(message) {
    const host = dialog.querySelector('.checklist-dialogue-host');
    const text = document.createElement('p'); text.textContent = message;
    const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = '重試';
    retry.addEventListener('click', () => { host.replaceChildren(); playTutorial(); });
    host.replaceChildren(text, retry);
  }
  async function submit() {
    if (!dialog?.open || !validContext() || tutorialController || currentSession.busy) return;
    const player = currentState.player, config = currentSession.config.checklist;
    if (!player.deviceProgress?.[config.readKey]) return;
    if (!player.completed && !currentSession.hasReachedHint(config.submitStage)) {
      GoShinNotice.show({
        id: submitNoticeId,
        message: '請在閱讀完兩個新道具的使用教學後，回到聊天室繼續劇情。',
      });
      return;
    }
    const checkInPrefix = currentSession.config.radar.checkInPrefix;
    if (!player.completed && !config.requiredCheckIns.every(label => player.deviceProgress?.[checkInPrefix + label])) {
      GoShinNotice.show({ id: submitNoticeId, message: '請先完成雷達的全部打卡' });
      return;
    }
    const correct = [...dialog.querySelectorAll('tbody input')].every(input =>
      input.value !== '' && config.answers[input.dataset.relic]?.includes(input.valueAsNumber));
    if (!correct) {
      GoShinNotice.show({ id: submitNoticeId, message: '答案有誤，再接再厲！' });
      return;
    }
    const session = currentSession, state = currentState, token = generation;
    const button = dialog.querySelector('.checklist-submit');
    button.disabled = true;
    try {
      const saved = await session.recordDeviceProgress(config.completionKey, state, { removeItem: name });
      if (token !== generation || !dialog?.open || !validContext() || currentState !== state) return;
      if (saved) closeView();
      GoShinNotice.show({ id: submitNoticeId, message: saved
        ? '核對完成！請回到聊天室繼續劇情。' : '未能儲存，請再試一次。' });
    } finally { button.disabled = false; }
  }
  function open() {
    if (!window.items?.has(name)) return;
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'okayama-checklist';
      dialog.setAttribute('aria-labelledby', 'okayama-checklist-title');
      dialog.innerHTML = `
        <header class="checklist-header"><h2 id="okayama-checklist-title">${name}</h2><button type="button" aria-label="關閉清單">關閉</button></header>
        <div class="checklist-body">
          <table><thead><tr><th scope="col">遺構</th><th scope="col">數量</th></tr></thead><tbody></tbody></table>
          <button type="button" class="checklist-submit">送出</button>
        </div><div class="checklist-dialogue-host"></div>`;
      for (const [index, relic] of ['狛犬', '鳥居', '石燈籠', '神轎', '手水舍水槽'].entries()) {
        const row = document.createElement('tr');
        row.innerHTML = `<th scope="row"><label for="relic-count-${index}">${relic}</label></th><td><div class="checklist-stepper"><button type="button" class="count-minus" aria-label="減少${relic}數量">−</button><input id="relic-count-${index}" type="number" min="0" max="9" step="1" inputmode="numeric" aria-label="${relic}數量"><button type="button" class="count-plus" aria-label="增加${relic}數量">＋</button></div></td>`;
        const input = row.querySelector('input');
        input.dataset.relic = relic;
        const minus = row.querySelector('.count-minus');
        const plus = row.querySelector('.count-plus');
        function updateCount() {
          if (input.value !== '') {
            const value = input.valueAsNumber;
            input.value = Number.isFinite(value) ? String(Math.max(0, Math.min(9, Math.trunc(value)))) : '';
          }
          minus.disabled = input.value === '' || Number(input.value) === 0;
          plus.disabled = Number(input.value) === 9;
        }
        minus.addEventListener('click', () => {
          input.value = String(Number(input.value) - 1);
          updateCount();
        });
        plus.addEventListener('click', () => {
          input.value = String(Number(input.value) + 1);
          updateCount();
        });
        input.addEventListener('input', updateCount);
        input.addEventListener('change', updateCount);
        updateCount();
        dialog.querySelector('tbody').appendChild(row);
      }
      dialog.querySelector('.checklist-header button').addEventListener('click', closeView);
      dialog.querySelector('.checklist-submit').addEventListener('click', submit);
      dialog.addEventListener('cancel', cancelTutorial);
      const view = dialog;
      dialog.addEventListener('close', () => { if (dialog === view && !view.open) cancelTutorial(); });
      document.body.appendChild(dialog);
    }
    if (dialog.open) return;
    cancelTutorial();
    currentSession = Chat.entries().find(session => session.config.checklist?.item === name);
    currentState = currentSession?.state;
    dialog.querySelector('.checklist-dialogue-host').replaceChildren();
    dialog.showModal();
    playTutorial();
  }
  return {
    open,
    close() {
      closeView();
      dialog?.remove();
      dialog = null;
    },
  };
})();
