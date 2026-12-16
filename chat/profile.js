/* 共用個人頁與文章。JSON 提供資料；文章片段只來自專案內的受信任檔案。 */
function createChatProfile({ config, state, dialog, show }) {
  let data = { profiles: {}, articles: [] }, loading;
  const articleCache = new Map();
  let request = 0;
  const current = () => data.profiles[state()?.player?.profile || config.initialProfile] || {};
  const articleById = id => data.articles.find(a => a.id === id);
  const canOpen = id => [...(current().following || []), ...(current().posts || [])].includes(id) && !state()?.player?.removed;
  const avatar = (parent, author, className) => {
    const el = document.createElement('span'); el.className = className + (author.color === 'blue' ? ' profile-avatar-blue' : ''); el.setAttribute('aria-hidden', 'true'); el.textContent = author.avatar; parent.appendChild(el);
  };
  function renderLinks(container, ids, emptyText) {
    container.replaceChildren();
    if (!ids?.length) {
      const empty = document.createElement('div'); empty.className = 'chat-profile-placeholder'; empty.textContent = emptyText; container.appendChild(empty); return;
    }
    for (const id of ids) {
      const author = articleById(id);
      const button = document.createElement('button'); button.type = 'button'; button.className = 'profile-followed-article'; button.dataset.article = id;
      avatar(button, author, 'profile-followed-avatar');
      const body = document.createElement('span'), title = document.createElement('strong'), name = document.createElement('small'), arrow = document.createElement('span');
      title.textContent = author.title; name.textContent = `${author.author} · ${author.handle}`; arrow.textContent = '↗'; arrow.setAttribute('aria-hidden', 'true');
      body.append(title, name); button.append(body, arrow); button.addEventListener('click', () => openArticle(id)); container.appendChild(button);
    }
  }
  function contentFragment(html) {
    // 保留文章格式，拒絕腳本、事件屬性與外部嵌入。文章資料不提供程式執行入口。
    const template = document.createElement('template'); template.innerHTML = html;
    const tags = new Set(['P','BR','TABLE','THEAD','TBODY','TR','TH','TD','SPAN','ASIDE','H2','H3','FIGURE','FIGCAPTION','SVG','PATH','CIRCLE','STRONG','EM','UL','OL','LI','IMG']);
    for (const el of [...template.content.querySelectorAll('*')]) {
      if (!tags.has(el.tagName.toUpperCase())) { el.remove(); continue; }
      for (const attr of [...el.attributes]) {
        if (!['class','scope','role','aria-label','aria-hidden','viewBox','d','cx','cy','r','src','alt'].includes(attr.name) || (attr.name === 'src' && !/^stories\//.test(attr.value))) el.removeAttribute(attr.name);
      }
    }
    return template.content;
  }
  async function openArticle(id) {
    if (!canOpen(id)) return;
    const owner = state(), token = ++request, root = dialog();
    let screen = root.querySelector(`[data-screen="article-${id}"]`);
    if (!screen) {
      const author = articleById(id);
      screen = document.createElement('section'); screen.className = 'chat-screen relics-site'; screen.dataset.screen = `article-${id}`; screen.hidden = true;
      screen.innerHTML = '<header class="relics-toolbar"><button type="button" data-article-back>← 返回個人頁</button><span></span></header><div class="relics-scroll" tabindex="0"><article class="relics-article"><p class="relics-eyebrow"></p><h1></h1><div class="relics-author"></div><div data-article-body></div><footer class="relics-footer"><button type="button" class="relics-like" aria-label="讚" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10v11H3V10h4Zm0 1 5-8c.4-.6 1.3-.6 1.6.1.6 1.4.6 3 .1 4.5L13 10h6.3c1.1 0 1.9 1 1.7 2.1l-1.4 7c-.2 1.1-1.2 1.9-2.3 1.9H7"/></svg><span>讚</span></button></footer></article></div>';
      screen.querySelector('.relics-toolbar > span').textContent = author.toolbar;
      screen.querySelector('.relics-scroll').setAttribute('aria-label', author.title + '文章');
      screen.querySelector('.relics-eyebrow').textContent = author.eyebrow;
      screen.querySelector('h1').textContent = author.title;
      const byline = screen.querySelector('.relics-author'); avatar(byline, author, 'relics-avatar');
      const info = document.createElement('div'), name = document.createElement('strong'), handle = document.createElement('span'); name.textContent = author.author; handle.textContent = author.handle; info.append(name, handle); byline.appendChild(info);
      screen.querySelector('[data-article-back]').addEventListener('click', () => { request++; show('profile'); root.querySelector(`[data-article="${id}"]`)?.focus(); });
      const like = screen.querySelector('.relics-like'); like.addEventListener('click', () => { const pressed = like.getAttribute('aria-pressed') !== 'true'; like.setAttribute('aria-pressed', String(pressed)); like.setAttribute('aria-label', pressed ? '取消讚' : '讚'); });
      root.appendChild(screen);
    }
    const body = screen.querySelector('[data-article-body]');
    show(`article-${id}`);
    if (body.dataset.loaded) return;
    body.textContent = '文章載入中…';
    try {
      let html = articleCache.get(id);
      if (html === undefined) {
        const response = await fetch(articleById(id).file); if (!response.ok) throw new Error('文章讀取失敗');
        html = await response.text(); articleCache.set(id, html);
      }
      if (token !== request || owner !== state() || !canOpen(id)) return;
      // 內容直接置於 article 下，保留原本段落間距與版面。
      body.replaceChildren(contentFragment(html)); body.dataset.loaded = 'true';
    } catch {
      if (token !== request || owner !== state()) return;
      body.textContent = '文章暫時無法載入。';
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = '重新讀取'; retry.addEventListener('click', () => openArticle(id)); body.appendChild(retry);
    }
  }
  return {
    current, canOpen,
    validate(id) { if (!data.profiles[id]) throw new Error(`找不到個人頁版本 ${id}`); },
    async load() {
      if (!loading) loading = (async () => {
        if (!config.profileFile) { data.profiles[config.initialProfile || 'initial'] = {}; return; }
        const response = await fetch(config.profileFile); if (!response.ok) throw new Error('個人頁資料讀取失敗');
        const next = await response.json();
        if (!next.profiles?.[config.initialProfile] || !Array.isArray(next.articles)) throw new Error('個人頁資料格式錯誤');
        const ids = new Set();
        for (const a of next.articles) { if (!/^[a-z0-9-]+$/.test(a.id) || ids.has(a.id)) throw new Error('文章 ID 不正確或重複'); ids.add(a.id); }
        for (const profile of Object.values(next.profiles)) for (const id of [...(profile.following || []), ...(profile.posts || [])]) if (!ids.has(id)) throw new Error(`個人頁引用不存在的文章 ${id}`);
        data = next;
      })().catch(error => { loading = null; throw error; });
      return loading;
    },
    render() {
      const root = dialog(); if (!root) return;
      const about = root.querySelector('[data-profile-about]');
      about.replaceChildren();
      (current().about || '簡介尚未公開。').split(/\r\n|\r|\n/).forEach((line, index) => {
        if (index) about.appendChild(document.createElement('br'));
        about.appendChild(document.createTextNode(line));
      });
      renderLinks(root.querySelector('[data-profile-following]'), current().following, '尚無公開的關注內容');
      renderLinks(root.querySelector('[data-profile-posts]'), current().posts, '尚無貼文');
      for (const screen of root.querySelectorAll('[data-screen^="article-"]')) if (!canOpen(screen.dataset.screen.slice(8))) screen.remove();
    },
  };
}
