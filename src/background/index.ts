import { resolveSearchUrl } from '../shared/engines'
import { isOpenSearchesMessage } from '../shared/messages'
import { openSearchTabs } from '../shared/openSearches'
import { getEngines, getSearchMode, getSelectedEngineIds } from '../shared/storage'

const CONTEXT_MENU_ID = 'multi-search-selection'

async function openRememberedEngines(query: string): Promise<number> {
  const trimmed = query.trim()
  if (!trimmed) {
    return 0
  }

  const engines = await getEngines()
  const selectedIds = await getSelectedEngineIds(engines)
  const mode = await getSearchMode()
  const idSet = new Set(selectedIds)
  const targets = engines.filter((engine) => engine.enabled && idSet.has(engine.id))
  const urls = targets
    .map((engine) => resolveSearchUrl(engine, trimmed, mode))
    .filter((url) => url.length > 0)

  if (urls.length === 0) {
    return 0
  }

  return openSearchTabs(urls)
}

function ensureContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_ID,
      title: 'Search “%s” with Multi Search',
      contexts: ['selection'],
    })
  })
}

chrome.runtime.onInstalled.addListener(() => {
  ensureContextMenu()
})

chrome.runtime.onStartup.addListener(() => {
  ensureContextMenu()
})

ensureContextMenu()

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId !== CONTEXT_MENU_ID) {
    return
  }

  const query = typeof info.selectionText === 'string' ? info.selectionText.trim() : ''
  if (!query) {
    return
  }

  void openRememberedEngines(query)
})

chrome.omnibox.setDefaultSuggestion({
  description: 'Search with Multi Search across your selected engines',
})

chrome.omnibox.onInputChanged.addListener((text, suggest) => {
  const trimmed = text.trim()
  if (!trimmed) {
    chrome.omnibox.setDefaultSuggestion({
      description: 'Type a query to open your selected engines',
    })
    suggest([])
    return
  }

  void (async () => {
    const engines = await getEngines()
    const selectedIds = await getSelectedEngineIds(engines)
    const idSet = new Set(selectedIds)
    const count = engines.filter((engine) => engine.enabled && idSet.has(engine.id)).length

    if (count === 0) {
      chrome.omnibox.setDefaultSuggestion({
        description: 'No engines selected — open Options or the popup to pick engines first',
      })
    } else {
      const engineWord = count === 1 ? 'engine' : 'engines'
      chrome.omnibox.setDefaultSuggestion({
        description: `Open “${trimmed}” in ${count} selected ${engineWord}`,
      })
    }

    suggest([])
  })()
})

chrome.omnibox.onInputEntered.addListener((text) => {
  // Always open new tabs so the page the user was on stays put,
  // even when Chrome reports CURRENT_TAB disposition.
  void openRememberedEngines(text)
})

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!isOpenSearchesMessage(message)) {
    return
  }

  void openSearchTabs(message.urls).then((opened) => {
    sendResponse({ ok: true, opened })
  })

  return true
})
