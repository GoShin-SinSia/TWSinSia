// 僅供自動測試，正式網站不載入此關卡。
Chat.register({
  id:'fixture', spotId:999, title:'共用驗證神社', initialProfile:'initial',
  stages:[
    {label:'開始',file:'tests/chat/fixtures/first.csv',task:{id:'fixture-task',name:'獨立任務',lat:10,lng:10,radius:30},after:{reply:api=>api.setName('另一位角色')}},
    {label:'結尾',file:'tests/chat/fixtures/second.csv',onEnd:api=>api.finish()},
  ],
});
