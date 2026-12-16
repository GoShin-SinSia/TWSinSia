/* 所有聊天室的登錄、存檔與主遊戲接線。每個 runtime 有獨立計時器與播放狀態。 */
const Chat = (() => {
  const sessions = new Map();
  let states = {};
  let generation = 0;
  const taskKey = id => `chat-task:${id}`;
  return {
    register(config) {
      if (!/^[a-z0-9-]+$/.test(config.id) || sessions.has(config.id) || !config.stages?.length) throw new Error('聊天室 ID 重複或設定不完整');
      sessions.set(config.id, createChatRuntime(config));
    },
    renderAvatar(element, config) {
      element.replaceChildren();
      if (!config.avatar) return;
      const image = document.createElement('img');
      image.src = config.avatar;
      image.alt = '';
      element.appendChild(image);
    },
    session(id) { return sessions.get(id); },
    entries() { return [...sessions.values()]; },
    isAvailable(id) { const s = sessions.get(id); return !!s && (!(s.config.maintenance || s.config.development) || isTestMode()); },
    canStart(id) { const s = sessions.get(id); return this.isAvailable(id) && (!!s.state?.started || !!s.state?.unlocked || !!window.collected?.has(s.config.spotId)); },
    forSpot(spotId) { return [...sessions.values()].find(s => s.config.spotId === spotId); },
    state(id) { return states[id] || null; },
    setState(id, state) { states[id] = state; },
    data() { return structuredClone(states); },
    async load(data = {}) {
      const token = ++generation;
      this.stopAll();
      // 新格式一旦存在（即使該關為 null），就不再從舊欄位復活進度。
      states = structuredClone(data.chats || {});
      for (const session of sessions.values()) {
        if (!Object.hasOwn(states, session.config.id) && !Object.hasOwn(data, 'chats') && session.config.legacyKey) {
          states[session.config.id] = structuredClone(data[session.config.legacyKey] || null);
        }
        if (states[session.config.id]?.player) {
          session.config.migrate?.(states[session.config.id].player);
          states[session.config.id].version = 3;
        }
      }
      await Promise.all(this.entries().filter(s => s.state?.player).map(s => s.start()));
      for (const session of sessions.values()) {
        if (token !== generation) return;
        await session.reconcileItems();
      }
      if (token === generation) this.refreshLists();
    },
    async startConversations() {
      await Promise.all(this.entries().filter(s => s.state?.started && this.isAvailable(s.config.id)).map(s => s.start()));
    },
    stopAll() { window.GoShinRadar?.close(); window.GoShinChecklist?.close(); for (const s of sessions.values()) { s.stop(); s.close(); } },
    clear() { generation++; this.stopAll(); states = {}; },
    refreshLists() { for (const s of sessions.values()) s.renderList(); },
    closeViews() { for (const s of sessions.values()) s.close(); },
    renderList(container) {
      container.replaceChildren();
      // 舊存檔缺少建立時間時排在前面；同時建立則保留原有順序。
      const conversations = this.entries().sort((a, b) =>
        (Date.parse(a.state?.startedAt) || 0) - (Date.parse(b.state?.startedAt) || 0));
      for (const s of conversations) {
        const p = s.state?.player;
        if (!this.isAvailable(s.config.id) || !s.state?.started || !p?.messages?.length || p.removed) continue;
        const row = document.createElement('button');
        row.type = 'button'; row.className = 'chat-conversation';
        row.innerHTML = '<span class="chat-avatar" aria-hidden="true"></span><span class="chat-conversation-name"></span><span class="chat-new-message"></span><span class="chat-conversation-shrine"></span>';
        this.renderAvatar(row.querySelector('.chat-avatar'), s.config);
        row.querySelector('.chat-conversation-name').textContent = p.nickname || '';
        row.querySelector('.chat-new-message').textContent = p.unread ? '你有新消息' : '';
        row.querySelector('.chat-conversation-shrine').textContent = s.config.title;
        row.addEventListener('click', () => s.open(true));
        container.appendChild(row);
      }
      if (!container.childElementCount) {
        const empty = document.createElement('p'); empty.className = 'chat-list-empty'; empty.textContent = '目前還沒有對話'; container.appendChild(empty);
      }
    },
    appendBag(list) {
      if (this.entries().some(s => s.state?.started)) {
        const item = document.createElement('button'); item.type = 'button'; item.className = 'bag-item chat-bag-item';
        item.dataset.bagKey = 'chat';
        item.innerHTML = '<span class="bag-icon" aria-hidden="true">✉</span><span class="bag-body"><span class="bag-name">聊天室<span class="chat-item-arrow" aria-hidden="true">›</span></span><span class="bag-desc">點擊查看所有對話</span></span>';
        item.addEventListener('click', () => {
          const available = this.entries().filter(s => s.state?.started && this.isAvailable(s.config.id));
          const session = available.find(s => s.state.player?.removed && !s.state.player.completed)
            || available[0] || this.entries().find(s => s.state?.started);
          session?.open();
        }); list.appendChild(item);
      }
      for (const s of sessions.values()) if (s.state?.player?.memory) s.appendReward(list);
    },
    bagCount() { return Number(this.entries().some(s => s.state?.started)) + this.entries().filter(s => s.state?.player?.memory).length; },
    taskTargets() { return this.entries().map(s => ({ session: s, target: s.target() })).filter(x => x.target); },
    selectedTask() {
      if (typeof radar === 'undefined') return null;
      return this.taskTargets().find(x => radar.target === taskKey(x.session.config.id));
    },
    taskKey,
    refreshTestMode() {
      for (const s of sessions.values()) {
        s.refreshTestMode();
        if (s.config.radar && !this.isAvailable(s.config.id)) window.GoShinRadar?.close();
        if (s.config.checklist && !this.isAvailable(s.config.id)) window.GoShinChecklist?.close();
      }
      this.updateCheatButton();
    },
    updateCheatButton() {
      const button = document.getElementById('chat-task-cheat'); if (!button) return;
      const selected = this.selectedTask();
      button.hidden = !isTestMode();
      const spot = typeof resolveRadarTarget === 'function' ? resolveRadarTarget()?.spot : null;
      button.disabled = selected ? !!selected.session.busy : !spot || checkInBusy;
    },
    completeTask(options) { return this.selectedTask()?.session.completeTask(options) || Promise.resolve(false); },
    refreshRadar() { if (typeof fillRadarTargets === 'function') { fillRadarTargets(); drawRadar(); } },
  };
})();
