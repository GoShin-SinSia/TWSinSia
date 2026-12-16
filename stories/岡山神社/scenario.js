// 提示資格與已選提示保存在該神社進度；選擇器與小遊戲不直接管理存檔。
let okayamaUnsavedHintWin = null;
async function requestOkayamaHint() {
  const session = Chat.session('okayama'), state = session.state, owner = window._firebaseUser;
  const valid = () => session.state === state && window._firebaseUser === owner && Chat.isAvailable('okayama');
  const selected = () => OkayamaHintChoice.options.filter(name => state.player.deviceProgress?.[`okayama-hint-${name}`]);
  const earned = () => Array.from({length: OkayamaHintChoice.options.length}, (_, i) => i + 1).filter(n => state.player.deviceProgress?.[`okayama-hint-earned-${n}`]).length;
  if (!valid()) return {status:'cancelled'};
  if (selected().length < OkayamaHintChoice.options.length && earned() <= selected().length) {
    if (okayamaUnsavedHintWin !== state) {
      const game = await MollyHandsome.open();
      if (!valid() || game.status !== 'completed') return {status:'cancelled'};
      okayamaUnsavedHintWin = state;
    }
    if (!await session.recordDeviceProgress(`okayama-hint-earned-${selected().length + 1}`, state)) throw Error('無法儲存提示資格');
    if (!valid()) return {status:'cancelled'};
    okayamaUnsavedHintWin = null;
  }
  const choice = await OkayamaHintChoice.open({ selected: selected(), onSelect: name =>
    valid() && earned() > selected().length && session.recordDeviceProgress(`okayama-hint-${name}`, state) });
  if (valid() && choice.status === 'selected') {
    GoShinNotice.show({ id:'okayama-hint-notice', message:`已經將「${choice.name}」加入到雷達中了` });
  }
  return choice;
}
/* 岡山神社流程與雷達設定；共用播放器不管理這些進度。 */
Chat.register({
  id: 'okayama', spotId: 105, title: '岡山神社',
  name: 'Molly', avatar: 'chat/characters/Molly/photos/avatar.jpg',
  profileFile: 'chat/characters/Molly/profile.json', initialProfile: 'initial',
  onStop: () => {
    okayamaUnsavedHintWin = null;
    window.MollyHandsome?.close();
    window.OkayamaHintChoice?.close();
    document.getElementById('okayama-hint-notice')?.close();
  },
  itemRequirements: {
    '遺構清點清單': state => {
      const player = state?.player;
      if (!state?.started || !player || player.completed || player.deviceProgress?.['okayama-checklist-submitted']) return false;
      return player.stage === 2 || (player.stage === 1 && Object.keys(player.effects || {}).some(key => /^1:onHint(?::|$)/.test(key)));
    },
  },
  completionNotice: { message: '恭喜你已完成岡山神社的解謎', delayMs: 3000 },
  rebuild: (api, player) => {
    if (!player) { api.removeItem('遺構清點清單'); return; }
    if (player.stage < 2) return;
    api.giveItem('大高雄雷達終結者', { kind: 'kaohsiung-radar' });
    api.setDeviceProgress('okayama-radar-read');
    api.setDeviceProgress('okayama-checklist-read');
    if (player.stage === 2) api.giveItem('遺構清點清單', { kind: 'okayama-checklist', desc: '岡山神社專用' });
    else {
      api.removeItem('遺構清點清單');
      api.setDeviceProgress('okayama-checklist-submitted');
      for (const label of ['A', 'B', 'C']) api.setDeviceProgress('okayama-radar-' + label);
    }
  },
  testCheckpoints: [
    { label: '第一章（剛獲得道具）', stage: 1, at: 'hint' },
    { label: '第二章（開始解謎）', stage: 2, at: 'hint', prepare: api => {
      api.giveItem('大高雄雷達終結者', { kind: 'kaohsiung-radar' });
      api.giveItem('遺構清點清單', { kind: 'okayama-checklist', desc: '岡山神社專用' });
      api.setDeviceProgress('okayama-radar-read');
      api.setDeviceProgress('okayama-checklist-read');
    } },
  ],
  radar: { item: '大高雄雷達終結者', tutorial: { file: 'stories/岡山神社/岡山雷達1.csv', portrait: { enabled: false } },
    readKey: 'okayama-radar-read', checkInPrefix: 'okayama-radar-', hintKeyPrefix: 'okayama-hint-',
    completionText: '恭喜你已完成岡山神社的解謎',
    completedLabels: { A: '岡山公園', B: '岡山壽天宮', C: '岡山農工' },
    hints: {
      '狛犬': [{ latitude: 22.798145, longitude: 120.29104 }],
      '鳥居': [{ latitude: 22.79667, longitude: 120.29256 }],
      '石燈籠': [{ latitude: 22.79817, longitude: 120.29135 },
        { latitude: 22.80287, longitude: 120.29028, note: '在門口就能看得到' }],
      '神轎': [{ latitude: 22.79891, longitude: 120.29126 }],
      '手水舍水槽': [{ latitude: 22.79817, longitude: 120.29135 }],
    } },
  checklist: { item: '遺構清點清單', tutorial: { file: 'stories/岡山神社/岡山清單1.csv', portrait: { enabled: false } },
    readKey: 'okayama-checklist-read', submitStage: 2, requiredCheckIns: ['A', 'B', 'C'],
    completionKey: 'okayama-checklist-submitted',
    answers: { '狛犬': [2], '鳥居': [1], '石燈籠': [4, 5], '神轎': [2], '手水舍水槽': [1] } },
  stages: [
    { label: '第一章', file: 'stories/岡山神社/岡山神社1.csv',
      isComplete: player => ['okayama-radar-read', 'okayama-checklist-read'].every(key => !!player.deviceProgress?.[key]),
      hintCompleteText: '已完成閱讀。',
      onStart: api => api.setName('Molly'),
      onHintVersion: 2,
      onHint: api => {
        api.giveItem('大高雄雷達終結者', { kind: 'kaohsiung-radar' });
        api.giveItem('遺構清點清單', { kind: 'okayama-checklist', desc: '岡山神社專用' });
      },
    },
    { label: '第二章', file: 'stories/岡山神社/岡山神社2.csv',
      buttons: { '7': requestOkayamaHint },
      buttonVisible: { '7': player => !player.deviceProgress?.['okayama-checklist-submitted'] },
      isComplete: player => !!player.deviceProgress?.['okayama-checklist-submitted'],
    },
    { label: '第三章', file: 'stories/岡山神社/岡山神社3.csv', onEnd: api => {
      for (const name of ['狛犬', '鳥居', '石燈籠', '神轎', '手水舍水槽']) api.setDeviceProgress('okayama-hint-' + name);
      api.finish();
    } },
  ],
});
