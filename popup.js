const PREVIEW_CHARS = 1200;

const statusEl = document.getElementById("status");
const contentEl = document.getElementById("content");
const toastEl = document.getElementById("toast");
const bodyEl = document.getElementById("field-body");
const expandBtn = document.getElementById("btn-expand");

/** @type {null | {
 *  title: string,
 *  url: string,
 *  description: string,
 *  author: string,
 *  published: string,
 *  outline: {level:number,text:string}[],
 *  body: string
 * }} */
let digest = null;
let bodyExpanded = false;

function showStatus(message, kind) {
  statusEl.hidden = false;
  statusEl.className = `status status-${kind || "error"}`;
  statusEl.textContent = message;
  contentEl.hidden = true;
  contentEl.classList.add("hidden");
}

function showContent() {
  statusEl.hidden = true;
  contentEl.hidden = false;
  contentEl.classList.remove("hidden");
}

function showToast(msg) {
  toastEl.hidden = false;
  toastEl.textContent = msg;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    toastEl.hidden = true;
  }, 1800);
}

function isRestrictedUrl(url) {
  if (!url) return { blocked: true, reason: "无法获取当前标签页地址。" };
  let u;
  try {
    u = new URL(url);
  } catch {
    return { blocked: true, reason: "当前页面地址无效，无法提取内容。" };
  }

  const href = u.href;
  const host = u.hostname;

  if (
    u.protocol === "chrome:" ||
    u.protocol === "chrome-extension:" ||
    u.protocol === "edge:" ||
    u.protocol === "about:" ||
    u.protocol === "devtools:"
  ) {
    return {
      blocked: true,
      reason:
        "无法在浏览器内部页面（如 chrome://）上运行。\n请打开普通网页后再试。",
    };
  }

  if (
    host === "chrome.google.com" &&
    u.pathname.startsWith("/webstore")
  ) {
    return {
      blocked: true,
      reason:
        "Chrome 网上应用店页面禁止扩展注入脚本。\n请在其他普通网页上使用「页面整理」。",
    };
  }

  if (
    host === "chromewebstore.google.com" ||
    (host.endsWith("google.com") && href.includes("chromewebstore"))
  ) {
    return {
      blocked: true,
      reason:
        "Chrome 网上应用店页面禁止扩展注入脚本。\n请在其他普通网页上使用「页面整理」。",
    };
  }

  if (u.protocol === "file:") {
    return {
      blocked: true,
      reason:
        "本地文件页面可能受浏览器限制，无法可靠读取。\n请打开 http/https 网页后再试。",
    };
  }

  if (!/^https?:$/i.test(u.protocol)) {
    return {
      blocked: true,
      reason: `不支持的页面协议（${u.protocol}）。\n请在普通 http/https 网页上使用。`,
    };
  }

  return { blocked: false };
}

function looksLikePdfUrl(url) {
  try {
    const u = new URL(url);
    return /\.pdf($|\?)/i.test(u.pathname + u.search);
  } catch {
    return false;
  }
}

function setText(id, text) {
  const el = document.getElementById(id);
  el.textContent = text || "—";
}

function toggleBlock(id, show) {
  const el = document.getElementById(id);
  el.hidden = !show;
}

function renderBodyPreview() {
  if (!digest) return;
  const full = digest.body || "";
  const needsTruncate = full.length > PREVIEW_CHARS;

  if (!needsTruncate || bodyExpanded) {
    bodyEl.textContent = full || "（未提取到正文）";
    bodyEl.classList.toggle("truncated", false);
    expandBtn.hidden = !needsTruncate;
    expandBtn.textContent = needsTruncate ? "收起" : "";
    expandBtn.classList.toggle("hidden", !needsTruncate);
    return;
  }

  bodyEl.textContent = full.slice(0, PREVIEW_CHARS) + "…";
  bodyEl.classList.add("truncated");
  expandBtn.hidden = false;
  expandBtn.classList.remove("hidden");
  expandBtn.textContent = "展开全文";
}

function renderDigest(data) {
  digest = data;
  bodyExpanded = false;

  setText("field-title", data.title);
  setText("field-url", data.url);

  const hasDesc = Boolean(data.description);
  toggleBlock("block-description", hasDesc);
  if (hasDesc) setText("field-description", data.description);

  const hasAuthor = Boolean(data.author);
  const hasPublished = Boolean(data.published);
  toggleBlock("block-author", hasAuthor);
  toggleBlock("block-published", hasPublished);
  toggleBlock("block-meta", hasAuthor || hasPublished);
  if (hasAuthor) setText("field-author", data.author);
  if (hasPublished) setText("field-published", data.published);

  const outline = Array.isArray(data.outline) ? data.outline : [];
  const outlineEl = document.getElementById("field-outline");
  outlineEl.replaceChildren();
  if (outline.length) {
    toggleBlock("block-outline", true);
    for (const item of outline) {
      const li = document.createElement("li");
      li.className = `l${item.level || 1}`;
      li.textContent = item.text;
      outlineEl.appendChild(li);
    }
  } else {
    toggleBlock("block-outline", false);
  }

  renderBodyPreview();
  showContent();
}

function escapeMd(text) {
  return String(text || "").replace(/\r\n/g, "\n");
}

function toMarkdown(data) {
  const lines = [];
  lines.push(`# ${escapeMd(data.title || "无标题")}`);
  lines.push("");
  lines.push(`来源：${data.url || ""}`);
  if (data.author) lines.push(`作者：${data.author}`);
  if (data.published) lines.push(`发布时间：${data.published}`);
  if (data.description) {
    lines.push("");
    lines.push(`> ${escapeMd(data.description).replace(/\n/g, "\n> ")}`);
  }
  if (data.outline && data.outline.length) {
    lines.push("");
    lines.push("## 大纲");
    lines.push("");
    for (const h of data.outline) {
      const indent = "  ".repeat(Math.max(0, (h.level || 1) - 1));
      lines.push(`${indent}- ${escapeMd(h.text)}`);
    }
  }
  lines.push("");
  lines.push("## 正文");
  lines.push("");
  lines.push(escapeMd(data.body || ""));
  lines.push("");
  return lines.join("\n");
}

function toPlainText(data) {
  const lines = [];
  lines.push(data.title || "无标题");
  lines.push(data.url || "");
  if (data.author) lines.push(`作者：${data.author}`);
  if (data.published) lines.push(`发布时间：${data.published}`);
  if (data.description) {
    lines.push("");
    lines.push(data.description);
  }
  if (data.outline && data.outline.length) {
    lines.push("");
    lines.push("大纲");
    for (const h of data.outline) {
      lines.push(`${"#".repeat(h.level || 1)} ${h.text}`);
    }
  }
  lines.push("");
  lines.push(data.body || "");
  return lines.join("\n");
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

function downloadMarkdown(data) {
  const md = toMarkdown(data);
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safe = (data.title || "page")
    .replace(/[\\/:*?"<>|]+/g, "_")
    .slice(0, 60);
  a.href = url;
  a.download = `${safe || "page"}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function extractFromTab(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    files: ["extract.js"],
  });
  const first = results && results[0];
  if (!first || first.result == null) {
    throw new Error("empty");
  }
  return first.result;
}

function mapScriptError(err, tabUrl) {
  const msg = String((err && err.message) || err || "");
  if (looksLikePdfUrl(tabUrl) || /pdf/i.test(msg)) {
    return "当前似乎是 PDF 查看器页面，无法可靠提取正文。\n请打开普通网页文章后再试。";
  }
  if (
    /Cannot access|cannot be scripted|The extensions gallery|chromewebstore|Extension manifest must request|Missing host permission|Cannot access contents of/i.test(
      msg
    )
  ) {
    return "此页面阻止了内容脚本注入（常见于浏览器商店、受保护页面或特殊查看器）。\n「页面整理」仅支持普通网页，且不会绕过页面限制。";
  }
  if (/No tab|Invalid tab|Receiving end does not exist/i.test(msg)) {
    return "无法连接到当前标签页。\n请刷新页面后再次打开扩展。";
  }
  return `提取失败：${msg || "未知错误"}\n请刷新页面后重试。若仍失败，该站点可能禁止脚本注入。`;
}

async function init() {
  showStatus("正在读取当前页面…", "loading");

  let tab;
  try {
    tab = await getActiveTab();
  } catch (e) {
    showStatus("无法获取当前标签页。请确认已授予扩展权限。", "error");
    return;
  }

  if (!tab || tab.id == null) {
    showStatus("未找到活动标签页。", "error");
    return;
  }

  const restricted = isRestrictedUrl(tab.url || "");
  if (restricted.blocked) {
    showStatus(restricted.reason, "error");
    return;
  }

  if (looksLikePdfUrl(tab.url)) {
    showStatus(
      "当前标签指向 PDF 文件。\n浏览器 PDF 查看器通常无法提取正文，请打开普通网页文章。",
      "error"
    );
    return;
  }

  try {
    const data = await extractFromTab(tab.id);
    if (!data || data.ok === false) {
      showStatus(
        "未能提取页面内容。该页面可能为空或禁止脚本访问。",
        "error"
      );
      return;
    }
    if (data.isPdf) {
      showStatus(
        "检测到 PDF 查看器页面，无法可靠提取文字内容。\n请打开普通网页文章后再试。",
        "error"
      );
      return;
    }
    if (!data.title && !data.body) {
      showStatus(
        "页面几乎没有可提取的文本内容。\n可能是高度动态或受保护的页面。",
        "error"
      );
      return;
    }
    renderDigest(data);
  } catch (err) {
    showStatus(mapScriptError(err, tab.url), "error");
  }
}

expandBtn.addEventListener("click", () => {
  bodyExpanded = !bodyExpanded;
  renderBodyPreview();
});

document.getElementById("btn-md").addEventListener("click", async () => {
  if (!digest) return;
  const ok = await copyText(toMarkdown(digest));
  showToast(ok ? "已复制 Markdown" : "复制失败，请手动选择文本");
});

document.getElementById("btn-text").addEventListener("click", async () => {
  if (!digest) return;
  const ok = await copyText(toPlainText(digest));
  showToast(ok ? "已复制纯文本" : "复制失败，请手动选择文本");
});

document.getElementById("btn-download").addEventListener("click", () => {
  if (!digest) return;
  downloadMarkdown(digest);
  showToast("已开始下载 .md");
});

init();
