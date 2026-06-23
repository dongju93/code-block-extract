const state = {
  activeTabId: null,
  blocks: [],
  filtered: [],
  disabled: false,
  query: "",
  language: "all",
  commandOnly: false,
  copyMode: "raw",
};

const elements = {
  summary: document.getElementById("summary"),
  searchInput: document.getElementById("searchInput"),
  languageFilter: document.getElementById("languageFilter"),
  commandOnly: document.getElementById("commandOnly"),
  copyMode: document.getElementById("copyMode"),
  copyAll: document.getElementById("copyAll"),
  openOptions: document.getElementById("openOptions"),
  closePanel: document.getElementById("closePanel"),
  panelStatus: document.getElementById("panelStatus"),
  emptyState: document.getElementById("emptyState"),
  blocksList: document.getElementById("blocksList"),
};

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function pluralizeLine(count) {
  return `${count} ${count === 1 ? "line" : "lines"}`;
}

function cleanCode(value) {
  return value
    .replace(/^\s*\d+\s*[|:]\s?/gm, "")
    .replace(/^\s*(?:\$|>)\s+/gm, "")
    .replace(/[ \t]+$/gm, "")
    .trim();
}

function copyValue(block) {
  return state.copyMode === "clean" ? cleanCode(block.text) : block.text;
}

async function copyText(value) {
  await navigator.clipboard.writeText(value);
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab || null;
}

async function loadOptions() {
  const options = await chrome.storage.local.get({
    cbeDefaultLanguage: "all",
    cbeDefaultCommandOnly: false,
    cbeCopyMode: "raw",
  });

  state.query = "";
  state.language = options.cbeDefaultLanguage;
  state.commandOnly = options.cbeDefaultCommandOnly;
  state.copyMode = options.cbeCopyMode;

  elements.searchInput.value = state.query;
  elements.commandOnly.checked = state.commandOnly;
  elements.copyMode.value = state.copyMode;
}

async function saveOptions() {
  await chrome.storage.local.set({
    cbeCopyMode: state.copyMode,
  });
}

function setBlocks(blocks, disabled = false) {
  state.blocks = Array.isArray(blocks) ? blocks : [];
  state.disabled = disabled;
  updateLanguageOptions();
  applyFilters();
}

function updateLanguageOptions() {
  const languages = [...new Set(state.blocks.map((block) => block.language || "text"))].sort();
  const selected = languages.includes(state.language) ? state.language : "all";

  elements.languageFilter.textContent = "";
  elements.languageFilter.append(new Option("All", "all"));

  for (const language of languages) {
    elements.languageFilter.append(new Option(language, language));
  }

  state.language = selected;
  elements.languageFilter.value = selected;
}

function applyFilters() {
  const query = state.query.trim().toLowerCase();

  state.filtered = state.blocks.filter((block) => {
    if (state.language !== "all" && block.language !== state.language) return false;
    if (state.commandOnly && !block.isCommand) return false;
    if (!query) return true;

    return [block.title, block.language, block.text].some((value) =>
      String(value || "")
        .toLowerCase()
        .includes(query),
    );
  });

  render();
}

function render() {
  elements.summary.textContent = `${state.filtered.length} / ${state.blocks.length} blocks`;
  elements.panelStatus.textContent = state.disabled ? "This site is excluded." : "";
  elements.emptyState.textContent = state.disabled
    ? "Code extraction is disabled for this site."
    : "No code blocks found on this page.";
  elements.emptyState.hidden = state.filtered.length !== 0;
  elements.blocksList.textContent = "";

  for (const block of state.filtered) {
    elements.blocksList.append(renderBlock(block));
  }
}

function renderBlock(block) {
  const card = document.createElement("article");
  card.className = "code-card";
  card.dataset.blockId = block.id;

  card.innerHTML = `
    <header class="card-header">
      <h2 class="card-title">${escapeHtml(block.title)}</h2>
      <div class="meta">
        <span>${escapeHtml(block.language || "text")}</span>
        <span>${pluralizeLine(block.lineCount)}</span>
        ${block.isCommand ? "<span>command</span>" : ""}
      </div>
    </header>
    <div class="actions">
      <button class="card-button" type="button" data-action="copy">Copy</button>
      <button class="card-button" type="button" data-action="goto">Go to source</button>
    </div>
    <pre class="preview"><code>${escapeHtml(block.preview)}</code></pre>
    <details>
      <summary>Expand</summary>
      <pre class="full-code"><code>${escapeHtml(block.text)}</code></pre>
    </details>
    <div class="status" aria-live="polite"></div>
  `;

  card.querySelector("[data-action='copy']").addEventListener("click", async () => {
    const status = card.querySelector(".status");
    try {
      await copyText(copyValue(block));
      status.textContent = "Copied.";
    } catch {
      status.textContent = "Copy failed.";
    }
  });

  card.querySelector("[data-action='goto']").addEventListener("click", async () => {
    const status = card.querySelector(".status");
    try {
      const response = await chrome.tabs.sendMessage(state.activeTabId, {
        type: "CBE_SCROLL_TO_BLOCK",
        id: block.id,
      });
      status.textContent = response?.ok ? "Moved to source." : "Source not found.";
    } catch {
      status.textContent = "Cannot access this page.";
    }
  });

  return card;
}

async function refreshFromActiveTab() {
  const tab = await getActiveTab();
  state.activeTabId = tab?.id || null;

  if (!state.activeTabId) {
    setBlocks([]);
    return;
  }

  try {
    const response = await chrome.tabs.sendMessage(state.activeTabId, { type: "CBE_GET_BLOCKS" });
    setBlocks(response?.blocks || [], Boolean(response?.disabled));
  } catch {
    setBlocks([]);
  }
}

elements.searchInput.addEventListener("input", async (event) => {
  state.query = event.target.value;
  applyFilters();
});

elements.languageFilter.addEventListener("change", async (event) => {
  state.language = event.target.value;
  applyFilters();
});

elements.commandOnly.addEventListener("change", async (event) => {
  state.commandOnly = event.target.checked;
  applyFilters();
});

elements.copyMode.addEventListener("change", async (event) => {
  state.copyMode = event.target.value;
  await saveOptions();
});

elements.copyAll.addEventListener("click", async () => {
  if (state.filtered.length === 0) return;

  const text = state.filtered.map(copyValue).join("\n\n");
  await copyText(text);
  elements.panelStatus.textContent = "Copied filtered blocks.";
});

elements.openOptions.addEventListener("click", async () => {
  await chrome.runtime.openOptionsPage();
});

elements.closePanel.addEventListener("click", () => {
  window.close();
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "CBE_BLOCKS_UPDATED") return false;
  if (sender.tab?.id !== state.activeTabId) return false;

  setBlocks(message.blocks, Boolean(message.disabled));
  return false;
});

chrome.tabs.onActivated.addListener(async () => {
  await refreshFromActiveTab();
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (tabId === state.activeTabId && changeInfo.status === "complete") {
    await refreshFromActiveTab();
  }
});

(async () => {
  await loadOptions();
  await refreshFromActiveTab();
})();
