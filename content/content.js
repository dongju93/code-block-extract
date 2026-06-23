(() => {
  const BLOCK_ATTR = "data-cbe-block-id";
  const HIGHLIGHT_CLASS = "cbe-highlight";
  const COMMAND_RE = /^\s*(?:npm|pnpm|npx|yarn|brew|git|curl|docker|kubectl|pip|uv|cargo|go)\b/m;
  const STRUCTURED_RE =
    /(^\s*[{[][\s\S]*[}\]]\s*$)|(^\s*[\w.-]+\s*:\s*.+$)|(\b(?:import|export|const|let|function|class|def|print)\b)/m;

  let blocks = [];
  let scanTimer = 0;
  let disabledByOptions = false;

  function getText(element) {
    return (element.innerText || element.textContent || "")
      .replace(/\u200b/g, "")
      .replace(/\r\n/g, "\n")
      .trim();
  }

  function lineCount(text) {
    return text ? text.split("\n").length : 0;
  }

  function isEligibleCode(text) {
    if (!text) return false;

    const lines = lineCount(text);
    const compact = text.replace(/\s+/g, "");

    if (compact.length < 12) return false;
    if (lines > 1 && text.length >= 24) return true;
    if (text.length >= 90) return true;
    if (COMMAND_RE.test(text)) return true;
    if (STRUCTURED_RE.test(text) && text.length >= 32) return true;

    return false;
  }

  function normalizeLanguage(value) {
    const language = String(value || "")
      .toLowerCase()
      .replace(/^language-/, "")
      .replace(/^lang-/, "")
      .replace(/^highlight-source-/, "")
      .replace(/^source-/, "")
      .trim();

    const aliases = {
      sh: "shell",
      bash: "shell",
      zsh: "shell",
      shellsession: "shell",
      console: "shell",
      javascript: "js",
      jsx: "js",
      typescript: "ts",
      tsx: "ts",
      py: "python",
      yml: "yaml",
      md: "markdown",
      docker: "dockerfile",
    };

    return aliases[language] || language || "text";
  }

  function languageFromClass(element) {
    let current = element;

    while (current && current !== document.body) {
      for (const className of current.classList || []) {
        if (/^(language-|lang-|highlight-source-|source-)/.test(className)) {
          return normalizeLanguage(className);
        }
      }

      const dataLanguage =
        current.getAttribute?.("data-language") || current.getAttribute?.("data-lang");
      if (dataLanguage) return normalizeLanguage(dataLanguage);

      current = current.parentElement;
    }

    return "";
  }

  function languageFromContent(text) {
    const trimmed = text.trim();

    if (COMMAND_RE.test(trimmed) || /^\s*(?:\$|#|>)\s+\w+/m.test(trimmed)) return "shell";

    try {
      JSON.parse(trimmed);
      return "json";
    } catch {
      /* Continue with heuristic detection. */
    }

    if (/^\s*[\w.-]+\s*:\s*.+$/m.test(trimmed) && !/[{};]/.test(trimmed)) return "yaml";
    if (/\bFROM\s+\S+|^\s*(?:RUN|COPY|CMD|ENTRYPOINT|EXPOSE)\b/m.test(trimmed)) return "dockerfile";
    if (/\b(?:interface|type)\s+\w+\s*=|:\s*(?:string|number|boolean)\b/.test(trimmed)) return "ts";
    if (/\b(?:import|export|const|let|function|class)\b/.test(trimmed)) return "js";
    if (/\b(?:def|print|from\s+\w+\s+import)\b/.test(trimmed)) return "python";

    return "text";
  }

  function detectLanguage(element, text) {
    return languageFromClass(element) || languageFromContent(text);
  }

  function nearestHeading(element) {
    const headings = Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6"));
    let selected = "";

    for (const heading of headings) {
      const position = heading.compareDocumentPosition(element);
      if (position & Node.DOCUMENT_POSITION_FOLLOWING) {
        const label = getText(heading);
        if (label) selected = label;
      }
    }

    return selected;
  }

  function previousParagraph(element) {
    let current = element.previousElementSibling;
    let steps = 0;

    while (current && steps < 4) {
      if (/^(p|li|summary|figcaption)$/i.test(current.tagName)) {
        const text = getText(current).replace(/\s+/g, " ");
        if (text.length >= 8) return text.slice(0, 80);
      }

      current = current.previousElementSibling;
      steps += 1;
    }

    return "";
  }

  function collectCandidates() {
    const candidates = [];
    const seen = new WeakSet();

    for (const pre of document.querySelectorAll("pre")) {
      if (!seen.has(pre)) {
        candidates.push(pre);
        seen.add(pre);
      }
    }

    for (const code of document.querySelectorAll(
      "code, [class*='language-'], [data-language], [data-lang]",
    )) {
      const block = code.closest("pre") || code;
      if (seen.has(block)) continue;
      candidates.push(block);
      seen.add(block);
    }

    return candidates;
  }

  function normalizeHostPattern(value) {
    return String(value || "")
      .trim()
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .replace(/\/.*$/, "")
      .replace(/^\*\./, "");
  }

  function hostMatchesPattern(host, pattern) {
    const normalizedHost = normalizeHostPattern(host);
    const normalizedPattern = normalizeHostPattern(pattern);

    if (!normalizedHost || !normalizedPattern) return false;
    return normalizedHost === normalizedPattern || normalizedHost.endsWith(`.${normalizedPattern}`);
  }

  async function refreshDisabledState() {
    const { cbeExcludedSites = "" } = await chrome.storage.local.get({ cbeExcludedSites: "" });
    const patterns = cbeExcludedSites.split(/\n|,/).map(normalizeHostPattern).filter(Boolean);
    disabledByOptions = patterns.some((pattern) => hostMatchesPattern(location.hostname, pattern));
  }

  function scanCodeBlocks() {
    if (disabledByOptions) {
      blocks = [];
      return blocks;
    }

    const nextBlocks = [];
    const textSeen = new Set();

    collectCandidates().forEach((element) => {
      const text = getText(element);
      if (!isEligibleCode(text)) return;

      const textKey = text.slice(0, 500);
      if (textSeen.has(textKey)) return;
      textSeen.add(textKey);

      const id = element.getAttribute(BLOCK_ATTR) || `cbe-block-${Date.now()}-${nextBlocks.length}`;
      element.setAttribute(BLOCK_ATTR, id);

      const lines = lineCount(text);
      const title =
        nearestHeading(element) ||
        previousParagraph(element) ||
        `Code block ${nextBlocks.length + 1}`;
      const language = detectLanguage(element, text);

      nextBlocks.push({
        id,
        text,
        title,
        language,
        lineCount: lines,
        isCommand: COMMAND_RE.test(text),
        preview: text.split("\n").slice(0, 6).join("\n"),
      });
    });

    blocks = nextBlocks;
    return blocks;
  }

  function publishBlocks() {
    const payload = scanCodeBlocks();
    chrome.runtime.sendMessage(
      { type: "CBE_BLOCKS_UPDATED", blocks: payload, disabled: disabledByOptions },
      () => {
        chrome.runtime.lastError;
      },
    );
  }

  function scheduleScan() {
    window.clearTimeout(scanTimer);
    scanTimer = window.setTimeout(publishBlocks, 350);
  }

  function scrollToBlock(id) {
    const element = document.querySelector(`[${BLOCK_ATTR}="${CSS.escape(id)}"]`);
    if (!element) return false;

    element.scrollIntoView({ behavior: "smooth", block: "center" });
    element.classList.add(HIGHLIGHT_CLASS);
    window.setTimeout(() => {
      element.classList.remove(HIGHLIGHT_CLASS);
    }, 2600);

    return true;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "CBE_GET_BLOCKS") {
      sendResponse({ blocks: scanCodeBlocks(), disabled: disabledByOptions });
      return false;
    }

    if (message?.type === "CBE_SCROLL_TO_BLOCK") {
      sendResponse({ ok: scrollToBlock(message.id) });
      return false;
    }

    return false;
  });

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes.cbeExcludedSites) return;

    (async () => {
      await refreshDisabledState();
      publishBlocks();
    })();
  });

  (async () => {
    await refreshDisabledState();
    publishBlocks();
  })();
})();
