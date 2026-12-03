/* 選用連接使用者已啟動的獨立測試 Chrome，避免從代理環境啟動 GUI 程序。 */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
if (!process.env.CHROME_CDP_URL) throw new Error('請設定 CHROME_CDP_URL');
chromium.launch = async () => chromium.connectOverCDP(process.env.CHROME_CDP_URL);
