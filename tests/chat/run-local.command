#!/bin/zsh
# 從 Finder 雙擊，在使用者的 Terminal 執行聊天室測試。
cd -- "${0:A:h}/../.." || exit 1

node_bin="${NODE_BINARY:-$(command -v node)}"
if [[ -z "$node_bin" || ! -x "$node_bin" ]]; then
  node_bin='/Applications/ChatGPT.app/Contents/Resources/cua_node/bin/node'
fi

if [[ ! -x "$node_bin" ]]; then
  print '找不到 Node.js。請先安裝 Node.js，或設定 NODE_BINARY 後再執行。'
  read -r '?按 Enter 關閉…'
  exit 1
fi

if [[ -z "$PLAYWRIGHT_MODULE" ]]; then
  if ! "$node_bin" -e "require.resolve('playwright')" >/dev/null 2>&1; then
    bundled_playwright='/Applications/ChatGPT.app/Contents/Resources/cua_node/lib/node_modules/playwright'
    if [[ -d "$bundled_playwright" ]]; then
      export PLAYWRIGHT_MODULE="$bundled_playwright"
    fi
  fi
fi

print '執行聊天室測試。Firebase 使用本機替身，不寫入雲端。'
"$node_bin" tests/chat/run.cjs
result=$?
if (( result == 0 )); then
  print '\n聊天室測試全部通過。'
else
  print "\n聊天室測試未通過，結束碼：$result。請保留上方錯誤訊息。"
fi
read -r '?按 Enter 關閉…'
exit "$result"
