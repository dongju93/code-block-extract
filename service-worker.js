const DEFAULT_OPTIONS = {
  cbePanelPosition: "right",
  cbeDefaultOpen: "manual",
  cbeDefaultLanguage: "all",
  cbeDefaultCommandOnly: false,
  cbeCopyMode: "raw",
  cbeExcludedSites: "",
};

async function applyPanelBehavior() {
  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
}

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(DEFAULT_OPTIONS);
  await chrome.storage.local.set(existing);
  await applyPanelBehavior();
});

chrome.runtime.onStartup.addListener(async () => {
  await applyPanelBehavior();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes.cbeDefaultOpen) return;

  (async () => {
    await applyPanelBehavior();
  })();
});

chrome.action.onClicked.addListener(async (tab) => {
  const { cbeDefaultOpen } = await chrome.storage.local.get({ cbeDefaultOpen: "manual" });
  if (cbeDefaultOpen === "auto") return;

  await chrome.sidePanel.open({ windowId: tab.windowId });
});
