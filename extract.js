/**
 * Injected into the active tab. Read-only page digest extraction.
 * Does not fill forms, click, post, or navigate.
 */
(() => {
  const BLOCKED_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "SVG",
    "IFRAME",
    "CANVAS",
    "TEMPLATE",
  ]);
  const SKIP_SECTION = new Set(["NAV", "FOOTER", "ASIDE", "HEADER"]);

  function textOf(el) {
    if (!el) return "";
    return (el.textContent || "").replace(/\s+/g, " ").trim();
  }

  function metaContent(selectors) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el) continue;
      const content =
        el.getAttribute("content") ||
        el.getAttribute("value") ||
        textOf(el);
      if (content) return content.trim();
    }
    return "";
  }

  function getCanonicalUrl() {
    const link = document.querySelector('link[rel="canonical"]');
    const href = link && link.getAttribute("href");
    if (href) {
      try {
        return new URL(href, location.href).href;
      } catch {
        return href;
      }
    }
    return location.href;
  }

  function getTitle() {
    return (
      metaContent([
        'meta[property="og:title"]',
        'meta[name="twitter:title"]',
      ]) ||
      textOf(document.querySelector("h1")) ||
      document.title ||
      ""
    );
  }

  function getDescription() {
    return metaContent([
      'meta[property="og:description"]',
      'meta[name="description"]',
      'meta[name="twitter:description"]',
    ]);
  }

  function parseJsonLd() {
    const blocks = [];
    document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
      try {
        const raw = script.textContent || "";
        if (!raw.trim()) return;
        const data = JSON.parse(raw);
        if (Array.isArray(data)) blocks.push(...data);
        else if (data && typeof data === "object") {
          if (Array.isArray(data["@graph"])) blocks.push(...data["@graph"]);
          else blocks.push(data);
        }
      } catch {
        /* ignore invalid JSON-LD */
      }
    });
    return blocks;
  }

  function authorFromJsonLd(blocks) {
    for (const item of blocks) {
      if (!item || typeof item !== "object") continue;
      const author = item.author;
      if (!author) continue;
      if (typeof author === "string") return author.trim();
      if (Array.isArray(author)) {
        const names = author
          .map((a) => (typeof a === "string" ? a : a && (a.name || a.alternateName)))
          .filter(Boolean);
        if (names.length) return names.join(", ");
      }
      if (author.name) return String(author.name).trim();
    }
    return "";
  }

  function timeFromJsonLd(blocks) {
    for (const item of blocks) {
      if (!item || typeof item !== "object") continue;
      const t =
        item.datePublished ||
        item.dateCreated ||
        item.uploadDate ||
        item.dateModified;
      if (t) return String(t).trim();
    }
    return "";
  }

  function getAuthor(jsonLd) {
    return (
      metaContent([
        'meta[name="author"]',
        'meta[property="article:author"]',
        'meta[name="byl"]',
        'meta[name="sailthru.author"]',
        'meta[property="og:article:author"]',
      ]) ||
      authorFromJsonLd(jsonLd) ||
      textOf(document.querySelector('[rel="author"], .author, .byline, [itemprop="author"]'))
    );
  }

  function getPublishedTime(jsonLd) {
    const fromMeta = metaContent([
      'meta[property="article:published_time"]',
      'meta[name="publishdate"]',
      'meta[name="pubdate"]',
      'meta[name="publication_date"]',
      'meta[name="date"]',
      'meta[name="DC.date.issued"]',
      'meta[itemprop="datePublished"]',
    ]);
    if (fromMeta) return fromMeta;

    const timeEl = document.querySelector(
      'time[datetime], time[pubdate], [itemprop="datePublished"]'
    );
    if (timeEl) {
      return (
        timeEl.getAttribute("datetime") ||
        timeEl.getAttribute("content") ||
        textOf(timeEl)
      );
    }

    return timeFromJsonLd(jsonLd);
  }

  function getOutline() {
    const headings = [];
    document.querySelectorAll("h1, h2, h3").forEach((h) => {
      if (h.closest("nav, footer, aside")) return;
      const text = textOf(h);
      if (!text) return;
      headings.push({
        level: Number(h.tagName.charAt(1)),
        text,
      });
    });
    return headings;
  }

  function isSkippable(el) {
    if (!el || el.nodeType !== 1) return true;
    if (BLOCKED_TAGS.has(el.tagName)) return true;
    if (SKIP_SECTION.has(el.tagName)) return true;
    const role = (el.getAttribute("role") || "").toLowerCase();
    if (role === "navigation" || role === "contentinfo" || role === "complementary") {
      return true;
    }
    const cls = `${el.className || ""} ${el.id || ""}`.toLowerCase();
    if (
      /(^|[\s_-])(nav|navbar|menu|footer|sidebar|aside|advert|ads|cookie|popup|modal|share|related|comment)([\s_-]|$)/.test(
        cls
      )
    ) {
      return true;
    }
    const style = window.getComputedStyle(el);
    if (style && (style.display === "none" || style.visibility === "hidden")) {
      return true;
    }
    return false;
  }

  function collectText(root) {
    const parts = [];
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) {
        const t = node.textContent.replace(/\s+/g, " ").trim();
        if (t) parts.push(t);
        return;
      }
      if (node.nodeType !== 1) return;
      if (isSkippable(node)) return;
      const tag = node.tagName;
      if (tag === "BR") {
        parts.push("\n");
        return;
      }
      if (tag === "P" || tag === "DIV" || tag === "LI" || /^H[1-6]$/.test(tag)) {
        if (parts.length && !parts[parts.length - 1].endsWith("\n")) {
          parts.push("\n\n");
        }
      }
      for (const child of node.childNodes) walk(child);
      if (tag === "P" || tag === "LI" || /^H[1-6]$/.test(tag)) {
        parts.push("\n\n");
      }
    };
    walk(root);
    return parts
      .join("")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function scoreRoot(el) {
    if (!el) return 0;
    const text = collectText(el);
    const len = text.length;
    const pCount = el.querySelectorAll("p").length;
    return len + pCount * 40;
  }

  function findMainRoot() {
    const candidates = [
      document.querySelector("article"),
      document.querySelector('[role="main"]'),
      document.querySelector("main"),
      document.querySelector("#content, .content, .post-content, .entry-content, .article-content, .post-body"),
    ].filter(Boolean);

    let best = null;
    let bestScore = 0;
    for (const el of candidates) {
      if (isSkippable(el) && el.tagName !== "ARTICLE" && el.tagName !== "MAIN") continue;
      const score = scoreRoot(el);
      if (score > bestScore) {
        bestScore = score;
        best = el;
      }
    }

    if (best && bestScore > 120) return best;

    // Fallback: densest block of paragraphs under body
    let fallback = null;
    let fallbackScore = 0;
    document.querySelectorAll("body *").forEach((el) => {
      if (isSkippable(el)) return;
      if (!["DIV", "SECTION", "ARTICLE", "MAIN"].includes(el.tagName)) return;
      const pCount = el.querySelectorAll(":scope > p").length;
      if (pCount < 2) return;
      const score = scoreRoot(el);
      if (score > fallbackScore) {
        fallbackScore = score;
        fallback = el;
      }
    });

    return fallback || document.body;
  }

  function detectPdfViewer() {
    const path = location.pathname.toLowerCase();
    if (path.endsWith(".pdf")) return true;
    if (document.contentType === "application/pdf") return true;
    if (document.querySelector('embed[type="application/pdf"], object[type="application/pdf"]')) {
      return true;
    }
    // Chrome PDF viewer often has this structure
    if (
      document.querySelector("embed#plugin") &&
      /pdf/i.test(document.title || "")
    ) {
      return true;
    }
    return false;
  }

  const jsonLd = parseJsonLd();
  const bodyRoot = findMainRoot();
  const bodyText = collectText(bodyRoot);

  return {
    ok: true,
    title: getTitle(),
    url: getCanonicalUrl(),
    description: getDescription(),
    author: getAuthor(jsonLd),
    published: getPublishedTime(jsonLd),
    outline: getOutline(),
    body: bodyText,
    isPdf: detectPdfViewer(),
    pageUrl: location.href,
  };
})();
