/* 解謎頁使用獨立完成狀態，不以集章當作破關。 */
// 只讀取既有解鎖紀錄，不變更劇本日期、打卡或開啟規則。
const STORY_COLLECTION_COMPLETION = {
  101: ['reisai-15', 'senza-25', 'kowa-25'],
};
// 尚未接上劇本的關卡也能先共用圖鑑資料，顯示開發狀態。
const QUEST_SHRINE_SETTINGS = {
  111: { development: true }, // 台中神社
  201: { development: true }, // 鳳山神社
  301: { trailer: { id: 'taiwan-teaser-v1', videoId: 'yK5kPbrOa1I' } },
};
function questShrineEntries() {
  return [...SPOTS].sort((a, b) => a.id - b.id).flatMap(spot => {
    const chat = Chat.forSpot(spot.id);
    const settings = QUEST_SHRINE_SETTINGS[spot.id];
    const variants = (STORIES[spot.id]?.variants || []).filter(v => !v.ai && v.lines.length);
    if (!chat && !variants.length && !settings) return [];
    const puzzles = variants.filter(isQuestVariant);
    const records = puzzles.map(v => window.quests.get(storyKey(spot.id, v)));
    const started = !!chat?.state?.started || records.some(q => q?.status === 'active' || q?.status === 'done' || q?.doneDate);
    const collection = STORY_COLLECTION_COMPLETION[spot.id];
    const completed = chat ? !!chat.state?.player?.completed
      : collection ? collection.every(key => window.unlockedStories.has(`${spot.id}:${key}`))
      : puzzles.length > 0 && records.every(q => q?.status === 'done' || !!q?.doneDate);
    const accessible = window.collected.has(spot.id) || started || !!chat?.state?.unlocked;
    const development = !!(settings?.development ?? chat?.config.development);
    const maintenance = !!(settings?.maintenance ?? chat?.config.maintenance) && !development;
    const blocked = (maintenance || development) && !isTestMode();
    return [{ spot, chat, variants, puzzles, started, completed, accessible, maintenance, development, blocked, counted: !development, trailer: settings?.trailer,
      label: blocked ? development ? '開發中' : '維修中' : completed ? '已完成' : !accessible ? '未解鎖' : started ? '進行中' : '未開始',
      hasPuzzle: !!chat || !!settings || puzzles.length > 0 }];
  });
}

function questVariantAccessible(spot, variant) {
  const key = storyKey(spot.id, variant), q = window.quests.get(key);
  const prior = !!q && (q.status === 'active' || q.status === 'done' || !!q.doneDate);
  const unlocked = window.unlockedStories.has(key);
  return (window.collected.has(spot.id) || prior || unlocked) && (prior || unlocked || matchWhen(variant.when, getStoryDate(), gameCtx()));
}

function openInariStoryTestMenu(spot) {
  if (!isTestMode() || spot.id !== 101) return;
  document.getElementById('inari-story-test-menu')?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'inari-story-test-menu';
  dialog.className = 'chat-memory-dialog';
  dialog.setAttribute('aria-label', '重置劇情');
  const title = document.createElement('h2'); title.textContent = '重置劇情';
  const choices = document.createElement('div'); choices.className = 'chat-chapter-buttons';
  const status = document.createElement('p'); status.setAttribute('role', 'status');
  const options = [
    ['清空解鎖紀錄', null], ['15號開啟', 15], ['25號開啟', 25],
  ];
  let busy = false;
  for (const [label, day] of options) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = label;
    button.disabled = day !== null && !window.collected.has(spot.id);
    button.addEventListener('click', async () => {
      if (!isTestMode() || busy || (day !== null && !window.collected.has(spot.id))) return;
      busy = true;
      dialog.querySelectorAll('button').forEach(b => { b.disabled = true; });
      const owner = window._firebaseUser;
      const keys = STORY_COLLECTION_COMPLETION[101].map(id => `101:${id}`);
      const previous = new Map(keys.filter(key => window.unlockedStories.has(key)).map(key => [key, window.unlockedStories.get(key)]));
      if (day === null) keys.forEach(key => window.unlockedStories.delete(key));
      else {
        const date = new Date(getStoryDate()); date.setDate(day);
        const ids = day === 15 ? ['reisai-15'] : ['senza-25', 'kowa-25'];
        ids.forEach(id => window.unlockedStories.set(`101:${id}`, toDateKey(date)));
      }
      try {
        if (window.saveProgress) await window.saveProgress();
        if (owner !== window._firebaseUser) { dialog.close(); return; }
        renderQuests(); renderModalStories(spot); renderModalActions(spot);
        dialog.close();
      } catch (error) {
        if (owner === window._firebaseUser) {
          keys.forEach(key => window.unlockedStories.delete(key));
          previous.forEach((value, key) => window.unlockedStories.set(key, value));
        }
        status.textContent = '未能儲存，請重新開啟選單再試一次。';
      } finally { busy = false; }
    });
    choices.appendChild(button);
  }
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = '取消';
  cancel.addEventListener('click', () => { if (!busy) dialog.close(); });
  dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.append(title, choices, status, cancel); document.body.appendChild(dialog); dialog.showModal();
}

function renderQuests() {
  const entries = questShrineEntries(), grid = document.getElementById('quest-shrine-grid');
  if (!grid) return;
  grid.replaceChildren(...entries.map(entry => createShrineCard(entry.spot, { quest: entry })));
  const counted = entries.filter(e => e.counted);
  const done = counted.filter(e => e.completed).length;
  document.getElementById('quest-summary').textContent = `已完成 ${done}／${counted.length} 座`;
  const progress = document.getElementById('quest-total-progress');
  progress.setAttribute('aria-valuenow', done);
  progress.setAttribute('aria-valuemax', counted.length);
  document.getElementById('quest-total-fill').style.width = `${counted.length ? done / counted.length * 100 : 0}%`;
  document.getElementById('quest-empty').style.display = entries.length ? 'none' : 'block';
}

function renderQuestDetails(box, spot) {
  const entry = questShrineEntries().find(e => e.spot.id === spot.id);
  box.replaceChildren(); box.style.display = 'block';
  box.classList.toggle('quest-maintenance-details', !!entry?.blocked);
  if (!entry) { box.textContent = '此神社的解謎尚未開放。'; return; }
  if (entry.blocked) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'modal-act primary';
    button.textContent = entry.trailer ? '預告' : entry.development ? '開發中，就要開放了' : '維修中，等待重新開放';
    button.disabled = !entry.trailer;
    if (entry.trailer) {
      button.classList.add('quest-trailer-info');
      button.addEventListener('click', () => openQuestTrailer(entry));
    }
    box.appendChild(button); return;
  }
  if (!entry.accessible) {
    const note = document.createElement('p'); note.className = 'modal-story-hint';
    note.textContent = '請先到此神社打卡一次，即可解鎖。已集過章後不需重複打卡。'; box.appendChild(note); return;
  }
  if (entry.trailer) {
    const trailer = document.createElement('button'); trailer.type = 'button'; trailer.className = 'modal-act primary quest-trailer-button quest-trailer-info'; trailer.textContent = '預告';
    trailer.addEventListener('click', () => openQuestTrailer(entry)); box.appendChild(trailer);
  }
  if (entry.chat) {
    const trailerButton = box.querySelector('.quest-trailer-button');
    entry.chat.renderEntry(box);
    if (trailerButton) box.appendChild(trailerButton);
    return;
  }
  if (!entry.variants.length) { box.textContent = '劇情內容準備中。'; return; }
  for (const v of entry.variants) {
    const puzzle = isQuestVariant(v), allowed = questVariantAccessible(spot, v);
    const info = puzzle ? questInfo(spot, v) : null;
    const card = document.createElement('section'); card.className = 'quest-detail';
    const title = document.createElement('h3'); title.textContent = v.title; card.appendChild(title);
    const meta = document.createElement('p'); meta.className = 'modal-story-hint';
    meta.textContent = puzzle ? (info.state === 'done' ? '已完成' : info.state === 'active' ? '進行中' : '未開始') : '劇情';
    card.appendChild(meta);
    const button = (label, handler, disabled = false) => {
      const el = document.createElement('button'); el.type = 'button'; el.className = 'modal-story-btn'; el.textContent = label; el.disabled = disabled; el.addEventListener('click', handler); card.appendChild(el);
    };
    if (!allowed) {
      meta.textContent = `開放條件：${describeWhen(v.when) || '尚未符合條件'}`;
    } else {
      const replay = puzzle && info.state === 'done';
      button(puzzle ? (replay ? '再玩一次' : info.state === 'active' ? '繼續解謎' : '開始解謎') : '閱讀劇情', () => {
        if (!questVariantAccessible(spot, v)) return;
        closeModal(); openStory(spot, v, { restart: replay });
      });
      if (puzzle && info.state === 'active') button('從頭開始', () => {
        if (confirm(`要從頭開始「${v.title}」嗎？已解開的謎題紀錄會保留。`)) { closeModal(); openStory(spot, v, { restart: true }); }
      });
      if (puzzle && info.target && info.state !== 'done') button('前往任務地點', () => {
        closeModal(); switchTab('gps');
        setRadarTarget({ ...info.target, name: `${v.title}・任務地點` });
        if (radar.watchId == null) toggleRadar();
      });
      if (puzzle && info.targetHidden && info.state !== 'done') {
        const note = document.createElement('p'); note.className = 'modal-story-hint'; note.textContent = '下一個地點要靠線索推理。'; card.appendChild(note);
      }
    }
    box.appendChild(card);
  }
}

// 非固定視窗：只在成功打卡時出現，確認後才播放原本的短劇情。
function showCheckInNotice(spot) {
  const entry = questShrineEntries().find(e => e.spot.id === spot.id);
  const dialog = document.createElement('dialog'); dialog.className = 'checkin-notice'; dialog.id = 'checkin-notice'; dialog.setAttribute('aria-labelledby', 'checkin-notice-title');
  const title = document.createElement('h2'); title.id = 'checkin-notice-title'; title.textContent = '打卡成功！';
  const message = document.createElement('p');
  message.textContent = entry && !entry.completed
    ? entry.hasPuzzle ? '已解鎖此神社的解謎。任務需要前往指定地點，請至「解謎」分頁查看。' : '已解鎖此神社的劇情，請至「解謎」分頁查看。'
    : `已完成「${spot.name}」打卡。`;
  const ok = document.createElement('button'); ok.type = 'button'; ok.textContent = '知道了';
  dialog.append(title, message, ok); document.body.appendChild(dialog);
  return new Promise(resolve => {
    dialog.addEventListener('close', () => { dialog.remove(); resolve(); }, { once: true });
    ok.addEventListener('click', () => dialog.close()); dialog.showModal();
  });
}
