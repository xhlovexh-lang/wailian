/**
 * Lightweight Node self-check for Markdown / plain-text formatting helpers.
 * Mirrors popup.js builders without Chrome APIs.
 */

function toMarkdown(data) {
  const lines = [];
  lines.push(`# ${data.title || "无标题"}`);
  lines.push("");
  lines.push(`来源：${data.url || ""}`);
  if (data.author) lines.push(`作者：${data.author}`);
  if (data.published) lines.push(`发布时间：${data.published}`);
  if (data.description) {
    lines.push("");
    lines.push(`> ${String(data.description).replace(/\n/g, "\n> ")}`);
  }
  if (data.outline && data.outline.length) {
    lines.push("");
    lines.push("## 大纲");
    lines.push("");
    for (const h of data.outline) {
      const indent = "  ".repeat(Math.max(0, (h.level || 1) - 1));
      lines.push(`${indent}- ${h.text}`);
    }
  }
  lines.push("");
  lines.push("## 正文");
  lines.push("");
  lines.push(data.body || "");
  lines.push("");
  return lines.join("\n");
}

const sample = {
  title: "示例文章",
  url: "https://example.com/post",
  description: "这是描述",
  author: "张三",
  published: "2026-01-01",
  outline: [
    { level: 1, text: "引言" },
    { level: 2, text: "细节" },
  ],
  body: "正文第一段。\n\n正文第二段。",
};

const md = toMarkdown(sample);
const checks = [
  md.startsWith("# 示例文章"),
  md.includes("来源：https://example.com/post"),
  md.includes("作者：张三"),
  md.includes("## 大纲"),
  md.includes("## 正文"),
  md.includes("正文第一段。"),
];

if (checks.every(Boolean)) {
  console.log("OK: markdown format checks passed");
  console.log("---");
  console.log(md);
  process.exit(0);
} else {
  console.error("FAIL", checks);
  process.exit(1);
}
