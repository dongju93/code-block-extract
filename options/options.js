const DEFAULT_OPTIONS = {
  cbePanelPosition: "right",
  cbeDefaultOpen: "manual",
  cbeDefaultLanguage: "all",
  cbeDefaultCommandOnly: false,
  cbeCopyMode: "raw",
  cbeExcludedSites: "",
};

const elements = {
  form: document.getElementById("optionsForm"),
  panelPosition: document.getElementById("panelPosition"),
  defaultOpen: document.getElementById("defaultOpen"),
  defaultLanguage: document.getElementById("defaultLanguage"),
  defaultCommandOnly: document.getElementById("defaultCommandOnly"),
  copyMode: document.getElementById("copyMode"),
  excludedSites: document.getElementById("excludedSites"),
  resetOptions: document.getElementById("resetOptions"),
  status: document.getElementById("status"),
};

function setFormValues(options) {
  elements.panelPosition.value = options.cbePanelPosition;
  elements.defaultOpen.value = options.cbeDefaultOpen;
  elements.defaultLanguage.value = options.cbeDefaultLanguage;
  elements.defaultCommandOnly.checked = options.cbeDefaultCommandOnly;
  elements.copyMode.value = options.cbeCopyMode;
  elements.excludedSites.value = options.cbeExcludedSites;
}

function getFormValues() {
  return {
    cbePanelPosition: elements.panelPosition.value,
    cbeDefaultOpen: elements.defaultOpen.value,
    cbeDefaultLanguage: elements.defaultLanguage.value,
    cbeDefaultCommandOnly: elements.defaultCommandOnly.checked,
    cbeCopyMode: elements.copyMode.value,
    cbeExcludedSites: elements.excludedSites.value,
  };
}

async function loadOptions() {
  const options = await chrome.storage.local.get(DEFAULT_OPTIONS);
  setFormValues(options);
}

async function saveOptions(event) {
  event.preventDefault();
  await chrome.storage.local.set(getFormValues());
  elements.status.textContent = "Saved.";
}

async function resetOptions() {
  await chrome.storage.local.set(DEFAULT_OPTIONS);
  setFormValues(DEFAULT_OPTIONS);
  elements.status.textContent = "Reset.";
}

elements.form.addEventListener("submit", saveOptions);
elements.resetOptions.addEventListener("click", resetOptions);

loadOptions();
