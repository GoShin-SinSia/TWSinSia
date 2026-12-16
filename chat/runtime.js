/* 共用聊天室 runtime：每個關卡各有獨立的狀態、計時器與 DOM。
 * 下列區塊依序為：播放／任務／獎勵、介面／跳章／照片、事件／階段重建。
 * 關卡的章節、人物、座標與事件時點全部由 config 提供。
 */
function createChatRuntime(config) {
  const dialogId = `chat-${config.id}`, dialogSelector = `#${dialogId}`;
  const noticeId = `${dialogId}-notice`, rewardId = `${dialogId}-reward`;
  const startNoticeId = `${dialogId}-start-notice`;
  const chaptersId = `${dialogId}-chapters`, blackoutId = `${dialogId}-blackout`;
  const stateRef = { get state() { return Chat.state(config.id); }, set state(value) { Chat.setState(config.id, value); } };
  let chatStateSaving = false;
  let photoPresentation;
  const profileView = createChatProfile({ config, state: () => stateRef.state, dialog: () => document.getElementById(dialogId), show: screen => showChatScreen(screen) });
const CHAT_WAIT_MS = config.timing?.waitMs ?? 3000;

let chatRewardDeadline = null;
let chatCompletionDeadline = null;
const CHAT_DELETE_MS = config.timing?.deleteMs ?? 60;

const CHAT_TYPE_MS = config.timing?.typeMs ?? 100;
const CHAT_TYPE_DELAY_MS = config.timing?.typeDelayMs ?? 1000;
let chatEditStartedAt = null;
const CHAT_DEFAULT_TYPING_SECONDS = 7;

let chatTaskSaving = false;
let deviceProgressSaving = false;
let chatSaveQueue = Promise.resolve();
let chatPlayerTimer;
let chatBlankDeadline = null; // 僅存於本次觀看，不存檔；離開即重新計時。
let chatRows = [];
let chatLoadedState = null;
let chatLoadToken = 0;
let chatRenderKey = '';
let chatLoadError = '';
let chatSaveError = false;
let chatNextLoading = false;
let chatButtonPending = null;
let chatButtonError = '';
const chatTranslations = new Set();

async function loadChatStage(stage) {
  const path = config.stages[stage - 1]?.file;
  if (!path) return null;
  const response = await fetch(path, { cache: 'no-cache' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`讀檔失敗（${response.status}）`);
  const buffer = await response.arrayBuffer();
  let source;
  try { source = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
  catch { source = new TextDecoder('big5').decode(buffer); }
  const table = parseCSVRows(source);
  const headers = table[0]?.map(value => value.trim()) || [];
  if (!['編號', '類型', '訊息A', '訊息B'].every(key => headers.includes(key))) {
    throw new Error(`${path} 缺少必要欄位`);
  }
  const ids = new Set();
  const rows = csvToObjects(source).map(row => {
    const seconds = row['秒數']?.trim() || '';
    const type = row['類型'].toLowerCase();
    const result = { id: row['編號'], type: type === 'hint_read' ? 'hint' : type === 'button_unblock' ? 'button_nonblock' : type, a: row['訊息A'], b: row['訊息B'], red: row['紅字'] || '', seconds: seconds === '' ? CHAT_DEFAULT_TYPING_SECONDS : Number(seconds) };
    if (!result.id || ids.has(result.id) || !['npc', 'os', 'player', 'hint', 'blank', 'think', 'click_delete', 'type', 'end', 'button_block', 'button_nonblock', 'choose'].includes(result.type) || (!['blank', 'think', 'end'].includes(result.type) && !result.a)) {
      throw new Error(`${path} 編號 ${result.id || '空白'} 的類型、文字或編號不正確`);
    }
    if (['npc', 'blank', 'think'].includes(result.type) && (!Number.isFinite(result.seconds) || result.seconds < 0 || (['blank', 'think'].includes(result.type) && seconds === ''))) {
      throw new Error(`${path} 編號 ${result.id} 的秒數必須是非負數`);
    }
    if (result.type === 'choose' && !result.b) throw new Error(`${path} 編號 ${result.id} 的 choose 缺少訊息B`);
    ids.add(result.id);
    return result;
  });
  if (!rows.length) throw new Error(`${path} 沒有劇情內容`);
  if (!['hint', 'end'].includes(rows.at(-1).type)) throw new Error(`${path} 必須以 hint 或 end 結束`);
  if (rows.slice(0, -1).some(row => ['hint', 'end'].includes(row.type))) throw new Error(`${path} 結束指令之後不能再有內容`);
  const stageConfig = config.stages[stage - 1];
  if (rows.at(-1).type === 'hint' && !stageConfig.task && typeof stageConfig.isComplete !== 'function') throw new Error(`${path} 的 hint 缺少任務或完成條件設定`);
  if (rows.at(-1).type === 'end' && !stageConfig.onEnd) throw new Error(`${path} 的 end 缺少結束處理`);
  for (const events of [stageConfig.enter, stageConfig.after, stageConfig.edits, stageConfig.buttons, stageConfig.buttonVisible]) {
    for (const id of Object.keys(events || {})) if (!ids.has(id)) throw new Error(`${path} 的事件指向不存在的列 ${id}`);
  }
  return rows;
}

function persistChat() {
  const state = stateRef.state;
  const owner = window._firebaseUser;
  chatSaveQueue = chatSaveQueue.then(async () => {
    if (!state || state !== stateRef.state || owner !== window._firebaseUser) return;
    try {
      if (!owner || !window.saveProgress) throw new Error('尚未登入');
      await window.saveProgress();
      if (state === stateRef.state) chatSaveError = false;
    } catch (error) {
      if (state === stateRef.state) chatSaveError = true;
      console.error('聊天進度未能儲存', error);
    }
  });
  return chatSaveQueue;
}

function stopChat() {
  config.onStop?.();
  chatLoadedState = null;
  photoPresentation?.cancel();
  chatRewardDeadline = null;
  chatCompletionDeadline = null;
  document.getElementById(`${dialogId}-complete`)?.close();
  clearInterval(chatPlayerTimer);
  resetChatBlankWait();
  chatLoadToken++;
  chatButtonPending = null;
  chatButtonError = '';
  chatRows = [];
  chatRenderKey = '';
  chatLoadError = '';
  chatSaveError = false;
  chatNextLoading = false;
  chatTranslations.clear();
}

async function startChat() {
  if (!Chat.isAvailable(config.id)) return;
  const state = stateRef.state;
  if (!state?.started) return;
  if (chatLoadedState === state) { tickChat(); return; }
  const token = ++chatLoadToken;
  const openedAt = Date.now();
  chatLoadError = '';
  try {
    const [rows] = await Promise.all([loadChatStage(state.player?.stage || 1), profileView.load()]);
    if (token !== chatLoadToken || state !== stateRef.state) return;
    if (!rows) throw new Error('此階段劇情檔案尚未提供');
    chatRows = rows;
    chatLoadedState = state;
    if (!state.player) {
      state.version = 3;
      state.player = { profile: config.initialProfile, stage: 1, index: 0, messages: [], unread: false, gate: false, dueAt: 0, typingAt: 0 };
      delete state.previewArrivalAt;
      delete state.previewSeen;
      runStageHook('onStart');
      prepareChatRow(openedAt, true);
      persistChat();
    }
    if (!state.player.nickname && config.name) state.player.nickname = config.name;
    enterCurrentRow();
    delete state.player.hintUntil;
    refreshChatTaskRadar();
    // 更新已儲存的本階段訊息標色，不重置或重播劇情。
    let highlightChanged = false;
    for (const message of state.player.messages) {
      const row = rows.find(row => `${state.player.stage}:${row.id}` === message.key);
      if (row && message.red !== row.red) { message.red = row.red; highlightChanged = true; }
    }
    if (highlightChanged) persistChat();
    clearInterval(chatPlayerTimer);
    chatPlayerTimer = setInterval(tickChat, 50);
    tickChat();
  } catch (error) {
    if (token !== chatLoadToken || state !== stateRef.state) return;
    chatLoadedState = null;
    chatLoadError = `無法載入劇情：${error.message}`;
    renderChatLoadFailure();
  }
}

function renderChatLoadFailure() {
  const list = document.querySelector(`${dialogSelector} .chat-conversations`);
  if (!list) return;
  list.replaceChildren();
  const message = document.createElement('p');
  message.textContent = chatLoadError;
  message.className = 'chat-save-error';
  message.setAttribute('role', 'alert');
  list.append(message, chatAction('重新讀取', startChat));
}

function prepareChatRow(time, first = false) {
  resetChatBlankWait();
  consumeChatButtons();
  enterCurrentRow();
  const player = stateRef.state.player;
  const row = chatRows[player.index];
  player.dueAt = 0;
  player.typingAt = 0;

  if (['npc', 'think'].includes(row?.type)) {
    player.typingAt = first ? 0 : time + CHAT_WAIT_MS;
    player.dueAt = first ? time + CHAT_WAIT_MS : player.typingAt + row.seconds * 1000;
  } else if (row?.type === 'hint') {
    activateChatTask();
  }
}

// Nonblocking controls remain available for the rest of this stage, without becoming messages.
function consumeChatButtons() {
  const p = stateRef.state?.player;
  if (!p || p.gate || p.completed) return false;
  let changed = false;
  while (chatRows[p.index]?.type === 'button_nonblock') {
    const row = chatRows[p.index];
    runRowHook('enter', row);
    runRowHook('after', row);
    p.index++;
    changed = true;
  }
  return changed;
}

async function activateChatButton(row) {
  const state = stateRef.state, p = state?.player;
  const stage = p?.stage, index = p?.index, token = chatLoadToken, owner = window._firebaseUser;
  const handler = config.stages[stage - 1]?.buttons?.[row.id];
  if (!p || p.gate || p.completed || state !== chatLoadedState || chatButtonPending || chatStateSaving || !handler
    || config.stages[stage - 1]?.buttonVisible?.[row.id]?.(p) === false) return;
  const pending = {};
  chatButtonPending = pending;
  chatButtonError = '';
  renderChatPlayer(true);
  try {
    const result = await handler(effectsFor(p), { rowId: row.id, stage });
    if (state !== stateRef.state || token !== chatLoadToken || owner !== window._firebaseUser || p.stage !== stage || p.index !== index) return;
    // Blocking events must explicitly confirm completion; cancellation/errors keep this row.
    if (row.type === 'button_block' && (result === true || result?.status === 'completed')) {
      runRowHook('after', row);
      p.index++;
      prepareChatRow(Date.now());
    }
    await persistChat();
  } catch (error) {
    if (state === stateRef.state && token === chatLoadToken) {
      chatButtonError = '事件未完成，請再試一次。';
      console.error('聊天室按鈕事件失敗', error);
    }
  } finally {
    if (chatButtonPending === pending) {
      chatButtonPending = null;
      renderChatPlayer(true);
    }
  }
}

function tickChat() {
  if (chatStateSaving || stateRef.state !== chatLoadedState || !chatLoadedState?.player) return;
  const p = chatLoadedState.player;
  if (!p.gate && !p.completed) enterCurrentRow();
  let changed = consumeChatButtons();
  if (changed) prepareChatRow(Date.now());
  // 以預定送達時間推算，不因切頁或背景計時器延遲而重新等待。
  while (!p.gate && ['npc', 'think'].includes(chatRows[p.index]?.type) && p.dueAt && Date.now() >= p.dueAt) {
    const row = chatRows[p.index];
    const deliveredAt = p.dueAt;
    if (row.type === 'npc') {
      p.messages.push({ key: `${p.stage}:${row.id}`, type: 'npc', a: row.a, b: row.b, red: row.red });
      p.unread = true;
    }
    runRowHook('after', row);
    p.index++;
    p.dueAt = 0;
    p.typingAt = 0;
    if (['npc', 'blank', 'think', 'type'].includes(chatRows[p.index]?.type)) prepareChatRow(deliveredAt);
    else p.gate = p.unread;
    changed = true;
  }
  // blank 只計算留在指定對話且分頁可見的完整等待時間。
  while (!p.gate && chatRows[p.index]?.type === 'blank') {
    if (!isChatConversationVisible()) { resetChatBlankWait(); break; }
    const row = chatRows[p.index];
    if (chatBlankDeadline === null) chatBlankDeadline = Date.now() + row.seconds * 1000;
    if (Date.now() < chatBlankDeadline) break;
    runRowHook('after', row);
    p.index++;
    prepareChatRow(Date.now());
    changed = true;
  }
  const editRow = chatRows[p.index];
  if (!p.gate && (editRow?.type === 'type' || (editRow?.type === 'click_delete' && p.deleting === `${p.stage}:${editRow.id}`))) {
    if (!isChatConversationVisible()) resetChatBlankWait();
    else {
      if (chatEditStartedAt === null) beginChatEdit(editRow, p);
      updateChatBlackout(editRow, p);
      const length = chatCharacters(editRow.a).length;
      const speed = editRow.type === 'type' ? CHAT_TYPE_MS : CHAT_DELETE_MS;
      if (Date.now() - chatEditStartedAt >= (length + 1) * speed) {
        if (editRow.type === 'type') p.messages.push({ key: `${p.stage}:${editRow.id}`, type: 'player', a: editRow.a, b: editRow.b, red: editRow.red });
        runRowHook('after', editRow);
        p.deleting = null;
        p.index++;
        prepareChatRow(Date.now());
        changed = true;
        chatRenderKey = '';
        renderChatPlayer(true);
        const history = document.querySelector(dialogSelector + ' .chat-history');
        if (history) history.scrollTop = history.scrollHeight;
      }
    }
  }
  if (changed) {
    persistChat();
    Chat.refreshLists();
  }
  renderChatPlayer();
  renderChatEnding();
  tickChatRewardNotice();
  tickChatCompletionNotice();
}

function chatAction(label, action) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chat-action';
  button.textContent = label;
  button.addEventListener('click', action);
  return button;
}

function completeChatStep(choice) {
  const p = stateRef.state?.player;
  if (!p || stateRef.state !== chatLoadedState || chatStateSaving) return;
  const row = chatRows[p.index];
  if (p.completed) return;
  const sentReply = !p.gate && ['player', 'choose'].includes(row?.type);
  if (!p.gate && row?.type === 'choose' && !['a', 'b'].includes(choice)) return;
  if (p.gate) {
    p.gate = false;
    p.unread = false;
    prepareChatRow(Date.now());
  } else if (['os', 'player', 'choose'].includes(row?.type)) {
    if (row.type === 'choose') (p.choices ||= {})[`${p.stage}:${row.id}`] = choice;
    if (row.type === 'player' || row.type === 'choose') p.messages.push({ key: `${p.stage}:${row.id}`, type: 'player', a: row.type === 'choose' ? row[choice] : row.a, b: '', red: row.red });
    runRowHook('after', row);
    p.index++;
    prepareChatRow(Date.now());
  } else return;
  persistChat();
  renderChatList();
  tickChat();
  renderChatPlayer(true);
  if (sentReply) {
    const history = document.querySelector(dialogSelector + ' .chat-history');
    if (history) history.scrollTop = history.scrollHeight;
  }
}

async function nextChatStage() {
  const state = stateRef.state;
  const p = state?.player;
  if (chatNextLoading || !p || p.gate || chatRows[p.index]?.type !== 'hint' || !isChatRequirementComplete()) return;
  chatNextLoading = true;
  renderChatPlayer(true);
  try {
    const rows = await loadChatStage(p.stage + 1);
    if (state !== stateRef.state) return;
    if (!rows) { chatLoadError = '下一階段尚未開放'; return; }
    chatRows = rows;
    p.stage++;
    runStageHook('onStart');
    p.index = 0;
    p.ended = false;
    p.gate = false;
    chatLoadError = '';
    prepareChatRow(Date.now());
    persistChat();
  } catch (error) {
    if (state === stateRef.state) chatLoadError = `讀取失敗，請重試：${error.message}`;
  } finally {
    if (state === stateRef.state) {
      chatNextLoading = false;
      renderChatPlayer(true);
    }
  }
}

function renderChatPlayer(force = false) {
  const dialog = document.getElementById(dialogId);
  const p = stateRef.state?.player;
  if (!dialog?.open || dialog.querySelector('[data-screen="chat"]').hidden) return;
  if (!p || stateRef.state !== chatLoadedState) {
    dialog.querySelector('.chat-history').textContent = '正在載入對話…';
    dialog.querySelector('[data-screen="chat"] .chat-options').replaceChildren();
    return;
  }
  const row = chatRows[p.index];
  const typing = !p.gate && ['npc', 'think'].includes(row?.type) && p.typingAt > 0 && Date.now() >= p.typingAt && Date.now() < p.dueAt;
  const editText = chatEditText(row, p);
  const taskComplete = row?.type === 'hint' && isChatRequirementComplete();
  const hiddenButtons = Object.entries(config.stages[p.stage - 1]?.buttonVisible || {}).filter(([, visible]) => visible(p) === false).map(([id]) => id);
  const key = JSON.stringify([p.stage, p.index, p.messages.length, p.gate, typing, p.deleting, taskComplete, chatLoadError, chatSaveError, chatNextLoading, !!chatButtonPending, chatButtonError, hiddenButtons]);
  if (!force && key === chatRenderKey) {
    const draft = dialog.querySelector('.chat-scripted-draft');
    if (draft) updateChatDraft(draft, editText, row?.red);
    return;
  }
  chatRenderKey = key;
  const history = dialog.querySelector('.chat-history');
  const previousTop = history.scrollTop;
  const atBottom = history.scrollHeight - history.scrollTop - history.clientHeight < 60;
  history.classList.add('chat-history-active');
  const keys = new Set(p.messages.map(message => message.key));
  const bubbles = new Map();
  for (const node of [...history.children]) {
    if (node.classList.contains('chat-bubble') && keys.has(node.dataset.messageKey)) bubbles.set(node.dataset.messageKey, node);
    else if (!node.classList.contains('chat-typing') && !node.classList.contains('chat-read-gate')) node.remove();
  }
  let anchor = history.firstChild;
  for (const message of p.messages) {
    let bubble = bubbles.get(message.key);
    if (!bubble) {
      bubble = document.createElement('div');
      bubble.dataset.messageKey = message.key;
      bubble.appendChild(document.createElement('p'));
    }
    bubble.className = `chat-bubble chat-bubble-${message.type}`;
    renderChatHighlightedText(bubble.querySelector('p'), chatTranslations.has(message.key) ? message.b : message.a, message.red);
    let translate = bubble.querySelector('.chat-translate');
    if (message.b) {
      if (!translate) {
        translate = chatAction('', () => {
          if (chatTranslations.has(message.key)) chatTranslations.delete(message.key);
          else chatTranslations.add(message.key);
          renderChatPlayer(true);
        });
        translate.classList.add('chat-translate');
        bubble.appendChild(translate);
      }
      translate.textContent = chatTranslations.has(message.key) ? '原文' : '翻譯';
    } else translate?.remove();
    // 留住既有泡泡與按鈕，僅插入新訊息或修正順序，避免打斷點擊。
    if (bubble !== anchor) history.insertBefore(bubble, anchor);
    anchor = bubble.nextSibling;
  }
  let indicator = history.querySelector('.chat-typing');
  if (typing && !indicator) {
    indicator = document.createElement('div');
    indicator.className = 'chat-typing';
    indicator.setAttribute('aria-label', '對方正在輸入');
    indicator.innerHTML = '<span>●</span><span>●</span><span>●</span>';
    history.appendChild(indicator);
  } else if (!typing) indicator?.remove();
  let gate = history.querySelector('.chat-read-gate');
  if (p.gate && !gate) {
    gate = chatAction('確認已讀', completeChatStep); gate.classList.add('chat-read-gate'); history.appendChild(gate);
  } else if (!p.gate) gate?.remove();
  history.scrollTop = atBottom && !force ? history.scrollHeight : previousTop;
  const options = dialog.querySelector('[data-screen="chat"] .chat-options');
  options.replaceChildren();
  options.classList.toggle('chat-os-box', !p.gate && row?.type === 'os');
  if (chatSaveError) {
    const error = document.createElement('p');
    error.setAttribute('role', 'alert');
    error.textContent = '進度尚未儲存，請確認網路並重試。';
    options.append(error, chatAction('重試儲存', () => persistChat()));
  }
  if (!p.gate && !p.completed) {
    for (const control of chatRows.slice(0, p.index + 1).filter((item, index) =>
      item.type === 'button_nonblock' && index < p.index || item.type === 'button_block' && index === p.index)) {
      if (hiddenButtons.includes(control.id)) continue;
      const button = chatAction('', () => activateChatButton(control));
      renderChatHighlightedText(button, control.a, control.red);
      button.classList.add('chat-event-button');
      button.dataset.rowId = control.id;
      button.disabled = !!chatButtonPending || chatStateSaving || typeof config.stages[p.stage - 1]?.buttons?.[control.id] !== 'function';
      options.appendChild(button);
    }
    if (chatButtonError) {
      const error = document.createElement('p');
      error.setAttribute('role', 'alert'); error.textContent = chatButtonError; options.appendChild(error);
    }
  }
  if (p.gate) options.append('讀完上方訊息後，請點擊「確認已讀」。');
  else if (row?.type === 'os') {
    const os = chatAction(`${row.a}\n\n點擊繼續 ▼`, completeChatStep);
    renderChatHighlightedText(os, row.a, row.red);
    os.append(document.createTextNode('\n\n點擊繼續 ▼'));
    os.classList.add('chat-os-text');
    options.appendChild(os);
  } else if (row?.type === 'player') {
    const reply = chatAction('', completeChatStep);
    renderChatHighlightedText(reply, row.a, row.red);
    options.appendChild(reply);
  }
  else if (row?.type === 'choose') {
    const choices = document.createElement('div'); choices.className = 'chat-choices';
    for (const field of ['a', 'b']) {
      const button = chatAction('', () => completeChatStep(field));
      renderChatHighlightedText(button, row[field], row.red); choices.appendChild(button);
    }
    options.appendChild(choices);
  }
  else if (row?.type === 'click_delete' && p.deleting !== `${p.stage}:${row.id}`) {
    const button = chatAction('', () => {
      if (p.deleting || p.gate || stateRef.state !== chatLoadedState) return;
      p.deleting = `${p.stage}:${row.id}`;
      beginChatEdit(row, p);
      persistChat();
      renderChatPlayer(true);
    });
    renderChatHighlightedText(button, row.a, row.red);
    options.appendChild(button);
  } else if (['click_delete', 'type'].includes(row?.type)) {
    const draft = document.createElement('div');
    draft.className = 'chat-scripted-draft';
    updateChatDraft(draft, editText, row.red);
    options.appendChild(draft);
  }
  else if (row?.type === 'hint') {
    const hint = document.createElement('p');
    if (taskComplete) hint.textContent = config.stages[p.stage - 1]?.hintCompleteText || '已完成任務目標。';
    else renderChatHighlightedText(hint, row.a, row.red);
    options.appendChild(hint);
    if (taskComplete) {
      const button = chatAction(chatNextLoading ? '讀取中…' : '繼續劇情', nextChatStage);
      button.disabled = chatNextLoading;
      options.appendChild(button);
    }
    if (chatLoadError) {
      const notice = document.createElement('p');
      notice.textContent = chatLoadError;
      notice.setAttribute('role', 'status');
      options.appendChild(notice);
    }
  } else if (!['blank', 'end', 'button_block'].includes(row?.type)) options.append(row ? '等待對方的訊息…' : '本階段對話已結束');
}

function updateChatDraft(draft, text, red = '') {
  if (draft.dataset.value === text && draft.dataset.red === red) return;
  draft.dataset.value = text; draft.dataset.red = red;
  renderChatHighlightedText(draft, text, red);
  const cursor = document.createElement('span'); cursor.className = 'chat-text-cursor'; cursor.setAttribute('aria-hidden', 'true'); draft.appendChild(cursor);
}

function resetChatBlankWait() {
  chatBlankDeadline = null;
  chatEditStartedAt = null;
  document.getElementById(blackoutId)?.close();
}

function isChatConversationVisible() {
  const dialog = document.getElementById(dialogId);
  return !!(dialog?.open && !dialog.querySelector('[data-screen="chat"]').hidden && !document.hidden);
}

document.addEventListener('visibilitychange', () => {
  chatRewardDeadline = null;
  chatCompletionDeadline = null;
  resetChatBlankWait();
  if (document.hidden) photoPresentation?.cancel();
  else {
    tickChat();
    const root = document.getElementById(dialogId);
    if (root?.open && !root.querySelector('[data-screen="profile-photo"]').hidden) photoPresentation?.open();
  }
});
window.addEventListener('pagehide', () => { chatCompletionDeadline = null; chatRewardDeadline = null; resetChatBlankWait(); photoPresentation?.cancel(); });
window.addEventListener('pageshow', () => { chatRewardDeadline = null; tickChat(); });

// 使用文字節點，CSV 內容不作為 HTML；每一處完全相同的字串都標色。
function renderChatHighlightedText(target, value, red = '') {
  target.replaceChildren();
  if (!red) { target.textContent = value; return; }
  const parts = value.split(red);
  parts.forEach((part, index) => {
    if (index) {
      const highlight = document.createElement('span');
      highlight.className = 'chat-highlight-red';
      highlight.textContent = red;
      target.appendChild(highlight);
    }
    target.appendChild(document.createTextNode(part));
  });
}


function activateChatTask() {
  const p = stateRef.state?.player;
  if (!p) return;
  const taskConfig = config.stages[p.stage - 1]?.task;
  let changed = false;
  if (taskConfig) {
    p.tasks ||= {};
    if (!p.tasks[taskConfig.id]) {
      p.tasks[taskConfig.id] = { activatedAt: Date.now(), completedAt: null };
      changed = true;
    }
  }
  const effectChanged = runStageHook('onHint');
  if (changed || effectChanged) persistChat();
  if (taskConfig) refreshChatTaskRadar();
}

function isChatTaskComplete() {
  const p = stateRef.state?.player;
  const taskConfig = p && config.stages[p.stage - 1]?.task;
  return !!(taskConfig && p.tasks?.[taskConfig.id]?.completedAt);
}

function isChatRequirementComplete() {
  const p = stateRef.state?.player;
  if (!p || deviceProgressSaving || chatSaveError) return false;
  const stage = config.stages[p.stage - 1];
  return typeof stage?.isComplete === 'function' ? !!stage.isComplete(p) : isChatTaskComplete();
}

async function recordDeviceProgress(key, expectedState, { removeItem } = {}) {
  const state = stateRef.state, owner = window._firebaseUser;
  if (!owner || !state?.player || state !== expectedState || !Chat.isAvailable(config.id)
    || deviceProgressSaving || chatStateSaving || chatChapterBusy) return false;
  deviceProgressSaving = true;
  try {
    await chatSaveQueue;
    if (state !== stateRef.state || owner !== window._firebaseUser) return false;
    const progress = state.player.deviceProgress ||= {};
    const wasComplete = !!progress[key];
    if (wasComplete && !removeItem) return true;
    const item = removeItem && window.items?.get(removeItem);
    const bagOrder = [...(window.bagOrder || [])];
    if (!wasComplete) progress[key] = Date.now();
    if (item) { window.items.delete(removeItem); renderBag(); }
    await persistChat();
    if (state !== stateRef.state || owner !== window._firebaseUser) return false;
    if (chatSaveError) {
      if (!wasComplete) delete progress[key];
      if (item) { window.items.set(removeItem, item); window.bagOrder = bagOrder; renderBag(); }
      return false;
    }
    return true;
  } finally {
    deviceProgressSaving = false;
    if (state === stateRef.state && owner === window._firebaseUser) renderChatPlayer(true);
  }
}

function activeChatTaskTarget() {
  if (!Chat.isAvailable(config.id)) return null;
  const p = stateRef.state?.player;
  const taskConfig = p && config.stages[p.stage - 1]?.task;
  if (!taskConfig || p.gate || chatLoadedState !== stateRef.state || chatRows[p.index]?.type !== 'hint') return null;
  const task = p.tasks?.[taskConfig.id];
  if (!task || task.completedAt) return null;
  if (Number.isFinite(taskConfig.lat) && Number.isFinite(taskConfig.lng)) return { ...taskConfig };
  const spot = SPOTS.find(spot => spot.id === taskConfig.spotId);
  return spot ? { ...taskConfig, lat: spot.lat, lng: spot.lng, radius: spot.radius } : null;
}

function refreshChatTaskRadar() { Chat.refreshRadar(); }

function updateChatTaskCheatButton() { Chat.updateCheatButton(); }

async function completeChatTask({ cheat = false, lat, lng } = {}) {
  const target = activeChatTaskTarget();
  if (!target || chatTaskSaving || chatStateSaving) return false;
  if (cheat) {
    if (!isTestMode() || radar.target !== Chat.taskKey(config.id)) return false;
  } else if (!Number.isFinite(lat) || !Number.isFinite(lng) || haversine(lat, lng, target.lat, target.lng) > target.radius) return false;
  const state = stateRef.state;
  const task = state.player.tasks[target.id];
  chatTaskSaving = true;
  updateChatTaskCheatButton();
  task.completedAt = Date.now();
  await persistChat();
  if (state !== stateRef.state) { chatTaskSaving = false; return false; }
  if (chatSaveError) task.completedAt = null;
  chatTaskSaving = false;
  refreshChatTaskRadar();
  renderChatPlayer(true);
  const banner = document.getElementById('result-banner');
  if (banner) {
    banner.style.display = 'block';
    banner.className = `result-banner ${chatSaveError ? 'result-fail' : 'result-success'}`;
    banner.textContent = chatSaveError ? '任務完成紀錄未能儲存，請重試打卡。' : '已完成任務目標，請回聊天室繼續劇情。';
  }
  return !chatSaveError;
}


function chatCharacters(text) {
  return Array.from(new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text), part => part.segment);
}

function chatEditText(row, p) {
  if (!row || !['click_delete', 'type'].includes(row.type)) return '';
  const chars = chatCharacters(row.a);
  const speed = row.type === 'type' ? CHAT_TYPE_MS : CHAT_DELETE_MS;
  const count = chatEditStartedAt === null ? 0 : Math.max(0, Math.floor((Date.now() - chatEditStartedAt) / speed));
  return chars.slice(0, row.type === 'type' ? Math.min(count, chars.length) : Math.max(0, chars.length - count)).join('');
}

function renderChatEnding() {
  const dialog = document.getElementById(dialogId);
  const p = stateRef.state?.player;
  const footer = dialog?.querySelector('.chat-ending');
  if (!footer) return;
  const row = chatRows[p?.index];
  const key = JSON.stringify([!!p?.removed, !!p?.completed, row?.id, chatSaveError]);
  if (footer.dataset.key !== key) {
    footer.dataset.key = key;
    footer.replaceChildren();
    footer.hidden = !Chat.isAvailable(config.id) || !p?.removed || (!!p?.completed && !chatSaveError);
    if (p?.removed && !p.completed && row?.type === 'os') {
      const button = chatAction(`${row.a}\n\n點擊繼續 ▼`, completeChatStep);
      button.classList.add('chat-os-text');
      footer.appendChild(button);
    }
    if (p?.removed && chatSaveError) footer.appendChild(chatAction('進度尚未儲存，點擊重試', () => persistChat()));
  }

}

function showChatMemoryNotice() {
  const state = stateRef.state;
  if (!config.reward || !state?.player?.rewardNotice || document.hidden || chatRewardDeadline === null || Date.now() < chatRewardDeadline) return;
  if (!state.player.memory) {
    state.player.memory = true;
    state.player.memoryAcquiredAt = new Date().toISOString();
    renderBag();
    persistChat();
  }
  const acknowledge = () => {
    if (stateRef.state === state && state.player.rewardNotice) {
      state.player.rewardNotice = false;
      persistChat();
    }
  };
  GoShinNotice.show({
    id: noticeId, ariaLabel: '獲得物品', data: { chatRewardNotice: config.id },
    message: '你收到了一個物品，去行囊看看吧。', onClose: acknowledge,
  });
}

function appendChatMemoryItem(list) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'bag-item chat-bag-item';
  button.dataset.bagKey = `memory:${config.id}`;
  button.innerHTML = '<span class="bag-icon" aria-hidden="true">▧</span><span class="bag-body"><span class="bag-name"></span></span>';
  button.querySelector('.bag-name').textContent = config.reward.name;
  button.addEventListener('click', openChatMemory);
  list.appendChild(button);
}

function openChatMemory() {
  if (!stateRef.state?.player?.memory) return;
  let dialog = document.getElementById(rewardId);
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = rewardId;
    dialog.className = 'chat-memory-dialog chat-memory-viewer';
    dialog.setAttribute('aria-label', config.reward.name);
    dialog.innerHTML = '<img class="chat-memory-photo" alt=""><p class="chat-memory-caption"></p>';
    dialog.querySelector('img').src = config.reward.image;
    dialog.querySelector('img').alt = config.reward.name;
    dialog.querySelector('p').textContent = config.reward.caption || '';
    dialog.appendChild(chatAction('關閉', () => dialog.close()));
    document.body.appendChild(dialog);
  }
  dialog.showModal();
}


function beginChatEdit(row, player) {
  const delay = row.type === 'type' ? CHAT_TYPE_DELAY_MS : (config.stages[player.stage - 1]?.edits?.[row.id]?.blackoutMs || 0);
  chatEditStartedAt = Date.now() + delay;
  updateChatBlackout(row, player);
}

function updateChatBlackout(row, player) {
  let overlay = document.getElementById(blackoutId);
  const active = !!config.stages[player.stage - 1]?.edits?.[row.id]?.blackoutMs && chatEditStartedAt !== null && Date.now() < chatEditStartedAt && isChatConversationVisible();
  if (!active) { overlay?.close(); return; }
  if (!overlay) {
    // 使用頂層 modal，確保蓋住聊天室 dialog 以及整個頁面。
    overlay = document.createElement('dialog');
    overlay.id = blackoutId;
    overlay.className = 'chat-blackout';
    overlay.tabIndex = -1;
    overlay.setAttribute('aria-label', '劇情轉場');
    overlay.addEventListener('cancel', event => event.preventDefault());
    document.body.appendChild(overlay);
  }
  if (!overlay.open) overlay.showModal();
}


function tickChatRewardNotice() {
  if (!stateRef.state?.player?.rewardNotice) { chatRewardDeadline = null; return; }
  if (document.hidden || document.querySelector('[data-chat-reward-notice][open]')) return;
  if (chatRewardDeadline === null) chatRewardDeadline = Date.now() + (stateRef.state?.player?.rewardDelayMs ?? 0);
  if (Date.now() >= chatRewardDeadline) showChatMemoryNotice();
}

function tickChatCompletionNotice() {
  const state = stateRef.state, p = state?.player;
  if (!config.completionNotice || !p?.completionNoticePending) { chatCompletionDeadline = null; return; }
  if (document.hidden || chatSaveError || chatStateSaving || document.getElementById(`${dialogId}-complete`)?.open) return;
  if (chatCompletionDeadline === null) chatCompletionDeadline = Date.now() + (config.completionNotice.delayMs || 0);
  if (Date.now() < chatCompletionDeadline) return;
  GoShinNotice.show({ id: `${dialogId}-complete`, message: config.completionNotice.message, onClose: () => {
    if (state === stateRef.state && state === chatLoadedState && p.completionNoticePending) {
      p.completionNoticePending = false; persistChat();
    }
  } });
}

// ── 共用介面：入口、對話、個人頁與測試選單 ──
function renderChatEntry(box) {
  box.replaceChildren();
  box.style.display = 'block';
  const button = document.createElement('button');
  button.className = 'modal-act primary chat-entry-button';
  button.textContent = stateRef.state?.player?.completed ? '已完成解謎' : stateRef.state?.started ? '繼續解謎' : Chat.canStart(config.id) ? '開始解謎' : '請先到神社打卡';
  button.disabled = !!stateRef.state?.player?.completed || !Chat.canStart(config.id) || chatStateSaving;
  button.addEventListener('click', () => ensureChat(button));
  box.appendChild(button);
}

async function ensureChat(button) {
  if (!Chat.canStart(config.id)) return;
  // 已建立時沿用原狀態，不覆寫聊天室或重複新增行囊入口。
  if (stateRef.state?.started) {
    if (typeof closeModal === 'function') closeModal();
    return openChat();
  }
  const next = { version: 1, started: true, startedAt: new Date().toISOString() };
  const saved = await changeChat(next, button);
  if (!saved || stateRef.state !== next) return;
  GoShinNotice.show({
    id: startNoticeId, ariaLabel: '聊天室已建立', data: { chatStartNotice: config.id },
    message: '請到行囊裡打開聊天室，開始解謎。',
  });
}

async function changeChat(next, button, prepare = null) {
  if (chatStateSaving || deviceProgressSaving) return;
  chatStateSaving = true;
  button.disabled = true;
  const owner = window._firebaseUser;
  const previous = stateRef.state;
  await chatSaveQueue;
  if (!owner || owner !== window._firebaseUser || previous !== stateRef.state) { chatStateSaving = false; button.disabled = false; return false; }
  const previousItems = prepare ? new Map(window.items) : null;
  const previousBagOrder = prepare ? [...(window.bagOrder || [])] : null;
  stateRef.state = next;
  const box = document.getElementById('modal-stories');
  box.querySelector('.chat-save-error')?.remove();
  try {
    if (!window.saveProgress || !owner) throw new Error('尚未登入');
    prepare?.(next);
    await window.saveProgress();
    if (owner !== window._firebaseUser) return;
    if (previous !== next) {
      if (config.radar) window.GoShinRadar?.close();
      if (config.checklist) window.GoShinChecklist?.close();
      stopChat();
      refreshChatTaskRadar();
      document.getElementById(dialogId)?.close();
    }
    if (previous !== next) {
      document.getElementById(rewardId)?.close();
      document.getElementById(noticeId)?.close();
      document.getElementById(startNoticeId)?.close();
    }
    renderBag();
  } catch (error) {
    if (owner !== window._firebaseUser) return;
    stateRef.state = previous;
    if (previousItems) {
      window.items = previousItems;
      window.bagOrder = previousBagOrder;
      renderBag();
    }
    const notice = document.createElement('p');
    notice.className = 'chat-save-error';
    notice.setAttribute('role', 'alert');
    notice.textContent = '未能儲存，請確認網路後再試一次。';
    box.appendChild(notice);
    console.error('聊天室狀態儲存失敗', error);
    return;
  } finally {
    chatStateSaving = false;
    button.disabled = false;
  }
  if (typeof renderQuests === 'function') renderQuests();
  if (currentModalIsQuest && currentModalSpot?.id === config.spotId) {
    renderModalStories(currentModalSpot);
    renderModalActions(currentModalSpot);
  }
  return true;
}

async function openChat(conversation = false) {
  // 共用列表仍可開啟；只有進入本關對話才受關卡開放狀態限制。
  if (conversation && !Chat.isAvailable(config.id)) return;
  if (!stateRef.state?.started) return;
  const openingState = stateRef.state;
  Chat.closeViews();
  // 開啟共用聊天室時，才啟動所有已建立角色的首訊計時。
  await Chat.startConversations();
  if (conversation && !Chat.isAvailable(config.id)) return;
  if (stateRef.state !== openingState || !stateRef.state?.started) return;
  let dialog = document.getElementById(dialogId);
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = dialogId;
    dialog.className = 'shrine-chat';
    dialog.setAttribute('aria-label', '聊天室');
    dialog.innerHTML = `
      <section class="chat-screen" data-screen="list">
        <header class="chat-header"><button type="button" data-chat-close class="chat-return">← 返回</button><span class="chat-list-title">所有對話</span><span aria-hidden="true"></span></header>
        <div class="chat-conversations" aria-live="polite"></div><footer class="chat-ending chat-options chat-os-box" hidden></footer>
      </section>
      <section class="chat-screen" data-screen="chat" hidden>
        <header class="chat-header">
          <button type="button" data-chat-list class="chat-return" aria-label="返回所有對話">← 所有對話</button>
          <button type="button" class="chat-person" data-profile aria-label="查看對方個人頁">
            <span class="chat-avatar" aria-hidden="true"></span><span><span class="chat-display-name"></span><span class="chat-caption">查看個人頁面</span></span>
          </button>
          <span class="chat-context"></span>
        </header>
        <div class="chat-history">
          <span class="chat-date">對話尚未開始</span>
          <div class="chat-empty"><span aria-hidden="true">✉</span><h2>等待一封訊息</h2><p>這裡將留下你與對方的對話。</p></div>
        </div>
        <footer class="chat-options"><span>回覆選項會隨對話出現</span><small>此聊天室不提供自由輸入</small></footer>
      </section>
      <section class="chat-screen" data-screen="profile" hidden>
        <header class="chat-header chat-profile-header"><button type="button" data-chat-back>← 返回對話</button><span>個人頁</span><span aria-hidden="true"></span></header>
        <div class="chat-profile-scroll">
          <div class="chat-cover" aria-hidden="true"></div>
          <div class="chat-profile-body">
            <span class="chat-avatar chat-avatar-large" aria-hidden="true"></span>
            <h2 class="chat-display-name"></h2><button type="button" class="chat-caption chat-profile-photo-link" data-profile-photo></button>
            <section class="chat-profile-section"><h3>關於我</h3><p data-profile-about></p></section>
            <section class="chat-profile-section"><h3>關注</h3><div data-profile-following></div></section>
            <section class="chat-profile-section"><h3>貼文</h3><div data-profile-posts></div></section>
          </div>
        </div>
      </section>`;
    const photoScreen = document.createElement('section');
    photoScreen.className = 'chat-screen chat-photo-screen';
    photoScreen.dataset.screen = 'profile-photo';
    photoScreen.hidden = true;
    photoScreen.innerHTML = `<header class="chat-header"><button type="button" data-photo-back>← 返回個人頁</button><span></span><button type="button" data-chat-close aria-label="關閉聊天室">關閉</button></header><div class="chat-photo-view"><svg class="chat-profile-photo" viewBox="0 0 1 1" role="img"><image/></svg></div>`;
    photoScreen.insertAdjacentHTML('beforeend', '<div class="chat-photo-controls"><button type="button" data-photo-zoom="out" aria-label="縮小照片">−</button><button type="button" data-photo-zoom="in" aria-label="放大照片">＋</button><button type="button" data-photo-fit>全圖</button></div>');
    dialog.appendChild(photoScreen);
    setupChatPhotoViewer(photoScreen);
    photoPresentation = createPhotoPresentation({ screen: photoScreen, photo: () => profileView.current().photo, state: () => stateRef.state, persist: persistChat, reveal: () => photoScreen.resetPhotoView() });
    dialog.querySelector('[data-profile-photo]').addEventListener('click', () => showChatScreen('profile-photo'));
    photoScreen.querySelector('[data-photo-back]').addEventListener('click', () => {
      showChatScreen('profile');
      dialog.querySelector('[data-profile-photo]').focus();
    });

    document.body.appendChild(dialog);
    dialog.addEventListener('close', () => {
      // close事件可能在視窗已重新開啟後才送達，不能取消新一輪演出。
      if (dialog.open) return;
      resetChatBlankWait();
      photoPresentation.cancel();
    });
    dialog.addEventListener('cancel', resetChatBlankWait);
    dialog.querySelector('[data-profile]').addEventListener('click', () => showChatScreen('profile'));
    dialog.querySelector('[data-chat-back]').addEventListener('click', () => showChatScreen('chat'));
    dialog.querySelector('[data-chat-list]').addEventListener('click', () => {
      renderChatList();
      showChatScreen('list');
    });
    dialog.querySelectorAll('[data-chat-close]').forEach(b => b.addEventListener('click', () => dialog.close()));
  }
  dialog.querySelector('.chat-context').textContent = config.title;
  profileView.render();
  renderChatNickname();
  renderChatList();
  if (!dialog.open) dialog.showModal();
  showChatScreen(conversation ? 'chat' : 'list');
  if (chatLoadError) renderChatLoadFailure();
}

function showChatScreen(screen) {
  resetChatBlankWait();
  photoPresentation?.cancel();
  if (screen.startsWith('article-') && !profileView.canOpen(screen.slice(8))) screen = 'profile';
  if (screen === 'profile-photo' && !profileView.current().photo) screen = 'profile';
  if (stateRef.state?.player?.removed) screen = 'list';
  if (screen === 'profile') profileView.render();
  if (screen === 'profile' || screen === 'profile-photo') renderChatProfilePhoto();
  const dialog = document.getElementById(dialogId);
  dialog.querySelectorAll('[data-screen]').forEach(section => {
    section.hidden = section.dataset.screen !== screen;
  });
  dialog.querySelector(`[data-screen="${screen}"] button`)?.focus();
  if (screen === 'profile-photo') photoPresentation.open();
  if (screen === 'profile') requestAnimationFrame(fillChatPhotoLabel);
  if (screen === 'chat') { tickChat(); renderChatPlayer(true); }
  renderChatEnding();
}

function renderChatList() {
  const list = document.querySelector(`${dialogSelector} .chat-conversations`);
  if (list) Chat.renderList(list);
}

function renderChatNickname() {
  document.querySelectorAll(dialogSelector + ' .chat-avatar').forEach(element => Chat.renderAvatar(element, config));
  const name = stateRef.state?.player?.nickname || '';
  document.querySelectorAll(dialogSelector + ' .chat-display-name').forEach(element => { element.textContent = name; });
}


let chatChapterBusy = false;
function openChatChapterMenu() {
  if (!isTestMode() || chatStateSaving) return;
  let dialog = document.getElementById(chaptersId);
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = chaptersId;
    dialog.className = 'chat-memory-dialog';
    dialog.setAttribute('aria-label', '測試章節選擇');
    dialog.innerHTML = '<h2>測試章節選擇</h2><p>跳章會取代目前劇情進度，清除後續進度與「回憶」。一般集章及其他道具會保留。</p><div class="chat-chapter-buttons"></div><p class="chat-chapter-status" role="status"></p>';
    const choices = dialog.querySelector('.chat-chapter-buttons');
    choices.appendChild(chatAction('重置', () => selectChatChapter(0, dialog)));
    config.stages.forEach((stage, index) => {
      const chapter = index + 1;
      choices.appendChild(chatAction(stage.label, () => selectChatChapter(chapter, dialog)));
      for (const checkpoint of config.testCheckpoints || []) {
        if (checkpoint.stage === chapter) choices.appendChild(chatAction(checkpoint.label, () => selectChatChapter(chapter, dialog, checkpoint)));
      }
    });
    if (config.stages.at(-1).onEnd) choices.appendChild(chatAction('完結', () => selectChatChapter(config.stages.length + 1, dialog)));
    dialog.appendChild(chatAction('取消', () => { if (!chatChapterBusy) dialog.close(); }));
    dialog.addEventListener('cancel', event => { if (chatChapterBusy) event.preventDefault(); });
    document.body.appendChild(dialog);
  }
  dialog.querySelector('.chat-chapter-status').textContent = '';
  if (!dialog.open) dialog.showModal();
}

async function selectChatChapter(chapter, dialog, checkpoint = null) {
  if (!isTestMode() || chatChapterBusy || chatStateSaving || (!Number.isInteger(chapter) || chapter < 0 || chapter > config.stages.length + 1)) return;
  if (checkpoint && (!config.testCheckpoints?.includes(checkpoint) || checkpoint.at !== 'hint' || checkpoint.stage !== chapter)) return;
  chatChapterBusy = true;
  const owner = window._firebaseUser;
  const buttons = dialog.querySelectorAll('button');
  buttons.forEach(button => { button.disabled = true; });
  const status = dialog.querySelector('.chat-chapter-status');
  status.textContent = '準備章節中…';
  try {
    const next = checkpoint ? await buildChapterState(chapter, { atHint: true })
      : chapter === 0 ? null : chapter === 1 ? { version: 3, unlocked: true, started: false } : await buildChapterState(chapter);
    if (!owner || owner !== window._firebaseUser) throw new Error('登入狀態已變更，請重新開啟選單');
    // 跳章沿用聊天室建立時間，避免測試時改變列表順序。
    if (next && stateRef.state?.startedAt) next.startedAt = stateRef.state.startedAt;
    const saved = await changeChat(next, document.createElement('button'), checkpoint || config.rebuild
      ? state => {
        if (checkpoint) { runStageHook('onHint', state.player); checkpoint.prepare?.(effectsFor(state.player)); }
        config.rebuild?.(effectsFor(state?.player || {}), state?.player);
      } : null);
    if (!saved) throw new Error('未能儲存，原進度已保留，請重試');
    dialog.close();
    if (next?.started) await startChat();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    chatChapterBusy = false;
    buttons.forEach(button => { button.disabled = false; });
  }
}

// 修復舊存檔中與關卡時間點不一致的道具；使用同一交易保留儲存失敗回復。
async function reconcileChatItems() {
  if (!window._firebaseUser || !window.items) return;
  const state = stateRef.state;
  const invalid = Object.entries(config.itemRequirements || {}).filter(([name, allowed]) => window.items.has(name) && !allowed(state));
  if (!invalid.length) return;
  const saved = await changeChat(state, document.createElement('button'), () => {
    for (const [name, allowed] of invalid) if (!allowed(state)) window.items.delete(name);
    renderBag();
  });
  if (saved && config.checklist && !window.items.has(config.checklist.item)) window.GoShinChecklist?.close();
}

function renderChatProfilePhoto() {
  const dialog = document.getElementById(dialogId);
  if (!dialog) return;
  const data = profileView.current().photo;
  const link = dialog.querySelector('[data-profile-photo]');
  link.hidden = !data;
  if (!data) {
    link.textContent = '';
    dialog.querySelector('.chat-profile-photo image').removeAttribute('href');
    return;
  }
  link.textContent = data.label;
  const screen = dialog.querySelector('[data-screen="profile-photo"]');
  if (data.backgroundColor && CSS.supports('color', data.backgroundColor)) screen.style.setProperty('--chat-photo-background', data.backgroundColor);
  else screen.style.removeProperty('--chat-photo-background');
  screen.querySelector('.chat-header > span').textContent = data.label;
  const photo = screen.querySelector('.chat-profile-photo');
  photo.setAttribute('aria-label', data.label);
  const image = photo.querySelector('image');
  image.setAttribute('href', data.src);
  image.setAttribute('width', data.width);
  image.setAttribute('height', data.height);
}

function fillChatPhotoLabel() {
  const link = document.querySelector(dialogSelector + ' [data-profile-photo]');
  const data = profileView.current().photo;
  if (!link || !link.offsetWidth || !data?.fillCharacter) return;
  const parentStyle = getComputedStyle(link.parentElement);
  const width = link.parentElement.clientWidth - parseFloat(parentStyle.paddingLeft) - parseFloat(parentStyle.paddingRight);
  const measure = document.createElement('span');
  measure.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;pointer-events:none';
  link.appendChild(measure);
  const style = getComputedStyle(link);
  measure.style.font = style.font;
  measure.style.letterSpacing = style.letterSpacing;
  let label = data.fillPrefix || data.label;
  measure.textContent = label + data.fillCharacter;
  while (measure.getBoundingClientRect().width <= width - 2 && label.length < 500) {
    label += data.fillCharacter;
    measure.textContent = label + data.fillCharacter;
  }
  link.textContent = label;
}

function setupChatPhotoViewer(screen) {
  const svg = screen.querySelector('.chat-profile-photo');
  let box, fitWidth;
  const pointers = new Map();
  function draw() { svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`); }
  function fit(closeUp = false) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const data = profileView.current().photo;
    if (!data) return;
    const bounds = closeUp && data.closeUp ? data.closeUp : data.bounds || [0, 0, data.width, data.height];
    const full = data.bounds || [0, 0, data.width, data.height];
    const ratio = rect.width / rect.height;
    fitWidth = Math.max(full[2], full[3] * ratio);
    const w = Math.max(bounds[2], bounds[3] * ratio);
    const h = w / ratio;
    const cx = bounds[0] + bounds[2] / 2, cy = bounds[1] + bounds[3] / 2;
    box = {x: cx-w/2, y: cy-h/2, w, h};
    pointers.clear();
    draw();
  }
  function zoom(factor, px = .5, py = .5) {
    if (!box) return;
    const w = Math.max(fitWidth / 12, Math.min(fitWidth * 2, box.w * factor));
    const h = w * box.h / box.w;
    box = {x: box.x + (box.w-w)*px, y: box.y + (box.h-h)*py, w, h};
    draw();
  }
  screen.resetPhotoView = () => fit(screen.photoCloseUp ?? true);
  screen.querySelector('[data-photo-fit]').addEventListener('click', () => fit());
  screen.querySelector('[data-photo-zoom="in"]').addEventListener('click', () => zoom(.8));
  screen.querySelector('[data-photo-zoom="out"]').addEventListener('click', () => zoom(1.25));
  svg.addEventListener('wheel', event => {
    event.preventDefault();
    const r = svg.getBoundingClientRect();
    zoom(Math.exp(event.deltaY * .002), (event.clientX-r.left)/r.width, (event.clientY-r.top)/r.height);
  }, {passive: false});
  svg.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    svg.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, {x:event.clientX, y:event.clientY});
  });
  svg.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId) || !box) return;
    const before = [...pointers.values()];
    const old = pointers.get(event.pointerId);
    pointers.set(event.pointerId, {x:event.clientX, y:event.clientY});
    const after = [...pointers.values()];
    const r = svg.getBoundingClientRect();
    if (before.length === 2) {
      const distance = points => Math.hypot(points[0].x-points[1].x, points[0].y-points[1].y);
      const oldDistance = distance(before), newDistance = distance(after);
      const cx = (before[0].x+before[1].x)/2, cy = (before[0].y+before[1].y)/2;
      if (oldDistance > 0 && newDistance > 0) zoom(oldDistance/newDistance, (cx-r.left)/r.width, (cy-r.top)/r.height);
      box.x -= ((after[0].x+after[1].x)/2-cx)*box.w/r.width;
      box.y -= ((after[0].y+after[1].y)/2-cy)*box.h/r.height;
    } else {
      box.x -= (event.clientX-old.x)*box.w/r.width;
      box.y -= (event.clientY-old.y)*box.h/r.height;
    }
    draw();
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) svg.addEventListener(type, event => pointers.delete(event.pointerId));
  new ResizeObserver(() => { if (!screen.hidden) fit(screen.photoCloseUp ?? true); }).observe(svg);
  new ResizeObserver(fillChatPhotoLabel).observe(screen.parentElement.querySelector('[data-profile-photo]').parentElement);
}

// ── 共用事件能力與測試跳章重建（不播放動畫、不提前發獎勵） ──
function effectsFor(player, replay = false) {
  return {
    giveItem(name, details = {}) {
      if (replay || window.items?.has(name)) return;
      window.items ||= new Map();
      window.items.set(name, { ...details, spotId: config.spotId, date: toDateKey(new Date()), acquiredAt: new Date().toISOString() });
      renderBag();
    },
    removeItem(name) { if (!replay && window.items?.delete(name)) renderBag(); },
    setDeviceProgress(key, value = Date.now()) { (player.deviceProgress ||= {})[key] = value; },
    setName(name) { player.nickname = name; if (!replay) renderChatNickname(); },
    setProfile(id) { profileView.validate(id); player.profile = id; },
    removeConversation() {
      if (player.removed) return;
      player.removed = true; player.messages = []; player.unread = false;
      if (!replay) {
        chatTranslations.clear();
        document.querySelector(`${dialogSelector} .chat-history`)?.replaceChildren();
        document.querySelector(`${dialogSelector} [data-screen="chat"] .chat-options`)?.replaceChildren();
        renderChatList();
        if (document.getElementById(dialogId)) showChatScreen('list');
      }
    },
    finish({ rewardDelayMs = 0 } = {}) {
      player.completed = true;
      player.rewardDelayMs = rewardDelayMs;
      if (config.reward && !player.memory) player.rewardNotice = true;
      if (config.completionNotice) player.completionNoticePending = true;
      if (!replay) {
        chatRewardDeadline = Date.now() + rewardDelayMs;
        if (config.completionNotice) chatCompletionDeadline = Date.now() + (config.completionNotice.delayMs || 0);
        renderBag();
        if (typeof currentModalIsQuest !== 'undefined' && currentModalIsQuest && currentModalSpot?.id === config.spotId) renderModalStories(currentModalSpot);
      }
    },
  };
}
function runStageHook(name, player = stateRef.state?.player, replay = false) {
  if (!player) return;
  const hook = config.stages[player.stage - 1]?.[name];
  const version = config.stages[player.stage - 1]?.[`${name}Version`];
  const key = `${player.stage}:${name}${version ? `:${version}` : ''}`;
  player.effects ||= {};
  if (!hook || player.effects[key]) return;
  hook(effectsFor(player, replay));
  player.effects[key] = true;
  return true;
}
function runRowHook(when, row, player = stateRef.state?.player, replay = false) {
  if (!player || !row) return;
  const hook = config.stages[player.stage - 1]?.[when]?.[row.id];
  const key = `${player.stage}:${when}:${row.id}`;
  player.effects ||= {};
  if (!hook || player.effects[key]) return;
  hook(effectsFor(player, replay));
  player.effects[key] = true;
}
function enterCurrentRow() {
  const p = stateRef.state?.player;
  if (!p || p.completed) return;
  const row = chatRows[p.index];
  if (!row) throw new Error('劇情意外到達檔尾，缺少 hint 或 end，或存檔索引無效');
  runRowHook('enter', row);
  if (p.gate) return;
  if (row.type === 'hint') activateChatTask();
  if (row.type === 'end' && !p.ended) {
    p.dueAt = p.typingAt = 0;
    p.ended = true;
    runStageHook('onEnd');
    persistChat();
  }
}
async function buildChapterState(chapter, { atHint = false } = {}) {
  const last = config.stages.length;
  const selected = Math.min(chapter, last);
  const [stages] = await Promise.all([
    Promise.all(Array.from({ length: selected }, (_, index) => loadChatStage(index + 1))), profileView.load(),
  ]);
  const missing = stages.findIndex(rows => !rows);
  if (missing !== -1) throw new Error(`第 ${missing + 1} 章檔案尚未提供`);
  if (atHint && stages.at(-1).at(-1).type !== 'hint') throw new Error('此章沒有提示節點');
  const now = Date.now();
  const player = { stage: 1, index: 0, messages: [], tasks: {}, effects: {}, profile: config.initialProfile, nickname: config.name || '', unread: false, gate: false, dueAt: 0, typingAt: 0 };
  for (let stage = 1; stage <= selected; stage++) {
    player.stage = stage;
    runStageHook('onStart', player, true);
    if (stage === chapter && !atHint) break;
    const replayRows = atHint && stage === selected ? stages[stage - 1].slice(0, -1) : stages[stage - 1];
    for (const row of replayRows) {
      runRowHook('enter', row, player, true);
      if (['npc', 'player', 'type', 'choose'].includes(row.type)) player.messages.push({ key: `${stage}:${row.id}`, type: row.type === 'npc' ? 'npc' : 'player', a: row.a, b: ['player', 'choose'].includes(row.type) ? '' : row.b, red: row.red });
      runRowHook('after', row, player, true);
      if (row.type === 'hint') {
        const task = config.stages[stage - 1].task;
        if (task) player.tasks[task.id] = { activatedAt: now, completedAt: now };
        runStageHook('onHint', player, true);
      }
      if (row.type === 'end') runStageHook('onEnd', player, true);
    }
  }
  player.stage = selected;
  player.index = atHint || chapter > last ? stages.at(-1).length - 1 : 0;
  const first = stages.at(-1)[player.index];
  if (!player.completed && ['npc', 'think'].includes(first.type)) {
    player.typingAt = now + CHAT_WAIT_MS;
    player.dueAt = player.typingAt + first.seconds * 1000;
  }
  return { version: 3, started: true, startedAt: new Date(now).toISOString(), player };
}
return {
  config,
  get state() { return stateRef.state; },
  get busy() { return chatTaskSaving || chatStateSaving || chatChapterBusy || deviceProgressSaving; },
  recordDeviceProgress,
  reconcileItems: reconcileChatItems,
  hasReachedHint(stage) {
    const p = stateRef.state?.player;
    return !!p && (p.stage > stage || (p.stage === stage && stateRef.state === chatLoadedState
      && !p.gate && chatRows[p.index]?.type === 'hint'));
  },
  start: startChat, stop: stopChat, open: openChat, renderEntry: renderChatEntry,
  chapters: openChatChapterMenu, target: activeChatTaskTarget, completeTask: completeChatTask,
  appendReward: appendChatMemoryItem, renderList: renderChatList,
  close() { for (const id of [dialogId, noticeId, startNoticeId, rewardId, chaptersId, blackoutId]) document.getElementById(id)?.close(); },
  refreshTestMode() {
    if (!isTestMode()) document.getElementById(chaptersId)?.close();
    if (!Chat.isAvailable(config.id)) { stopChat(); document.getElementById(dialogId)?.close(); }
    else if (stateRef.state?.player) startChat();
    reconcileChatItems();
    renderChatList();
  },
};

}
