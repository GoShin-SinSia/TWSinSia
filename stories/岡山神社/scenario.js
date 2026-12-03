/* 岡山神社第一章。道具與閱讀完成條件待後續接入。 */
Chat.register({
  id: 'okayama', spotId: 105, title: '岡山神社', development: true,
  name: 'Molly', avatar: 'characters/Molly/photos/avatar.jpg',
  profileFile: 'characters/Molly/profile.json', initialProfile: 'initial',
  stages: [
    { label: '第一章', file: 'stories/岡山神社/岡山神社1.csv',
      onStart: api => api.setName('Molly'),
      onHintVersion: 2,
      onHint: api => {
        api.giveItem('大高雄雷達終結者', { kind: 'kaohsiung-radar' });
        api.giveItem('遺構清點清單', { kind: 'okayama-checklist', desc: '岡山神社專用' });
      },
    },
  ],
});
