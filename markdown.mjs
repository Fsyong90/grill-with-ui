// Minimal markdown renderer for grill-with-ui (issue #9).
// Zero dependencies, no build step. Escape first, then add safe tags.
// This module is the testable seam. page.html inlines the same function.
export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]);
}

function formatInline(text) {
  return text
    .replace(/\*\*(?!\s)([^*]+?)(?<!\s)\*\*/g, (_, b) => `<strong>${b}</strong>`)
    .replace(/(?<!\*)\*(?!\s)([^*]+?)(?<!\s)\*(?!\*)/g, (_, i) => `<em>${i}</em>`)
    .replace(/(^|\W)_([^_]+?)_(\W|$)/g, (_, pre, i, post) => `${pre}<em>${i}</em>${post}`);
}

export function md(text) {
  const escaped = esc(text);
  // Protect code spans first so ** and * inside code stay literal.
  const codes = [];
  const noCode = escaped.replace(/`([^`\n]+?)`/g, (_, code) => {
    codes.push(`<code>${code}</code>`);
    return `\0CODE${codes.length - 1}\0`;
  });
  // Build links next, formatting the label but keeping the URL literal.
  // The finished <a> tags are stashed like code spans so bold/italic
  // never rewrites the href (e.g. https://example.com/_docs_/x).
  const links = [];
  const withLinks = noCode.replace(/\[([^\]]+?)\]\(([^)\s]+?)\)/g, (m, label, url) =>
    isSafeUrl(url)
      ? (() => {
          links.push(
            `<a href="${url}" target="_blank" rel="noopener noreferrer">${formatInline(label)}</a>`
          );
          return `\0LINK${links.length - 1}\0`;
        })()
      : m
  );
  const formatted = formatInline(withLinks);
  // Content is already escaped, so this injects only our safe tags.
  return formatted
    .replace(/\0LINK(\d+)\0/g, (m, n) => links[Number(n)] ?? m)
    .replace(/\0CODE(\d+)\0/g, (m, n) => codes[Number(n)] ?? m);
}

// Only absolute http(s) links render. Relative paths (/visual would open the
// agent's visual unsandboxed), protocol-relative //host, #fragments, and every
// other scheme stay plain text.
function isSafeUrl(url) {
  return /^https?:\/\/[^\s"'<>]+$/.test(url);
}

// Block markdown for the long fields (a question's body, an agent's reply in a
// thread): paragraphs split on blank lines, "- " / "* " bullet lists, "1. "
// numbered lists, ``` fenced code and pipe tables (a header row, a |---|---|
// rule, then rows). Inline formatting goes through md(), so everything is still
// escaped first. Anything else (headings, quotes) stays plain text in its paragraph.
const BULLET = /^\s*[-*]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
const FENCE = /^\s*```/;
const TABLE_RULE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const cellsOf = (line) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
const tableAt = (lines, i) => lines[i].includes("|") && i + 1 < lines.length && lines[i + 1].includes("|") && TABLE_RULE.test(lines[i + 1]);
export function mdBlock(text) {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (FENCE.test(line)) {
      const code = [];
      for (i++; i < lines.length && !/^\s*```\s*$/.test(lines[i]); i++) code.push(lines[i]);
      i++; // the closing fence (or the end of the text)
      out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
      continue;
    }
    if (tableAt(lines, i)) {
      const head = cellsOf(lines[i]);
      const rows = [];
      for (i += 2; i < lines.length && lines[i].trim() && lines[i].includes("|"); i++) rows.push(cellsOf(lines[i]));
      // Every row is cut or padded to the header's width, so the table stays a rectangle.
      const tr = (cells, tag) => `<tr>${head.map((_, c) => `<${tag}>${md(cells[c] ?? "")}</${tag}>`).join("")}</tr>`;
      out.push(`<div class="md-table"><table><thead>${tr(head, "th")}</thead><tbody>${rows.map((r) => tr(r, "td")).join("")}</tbody></table></div>`);
      continue;
    }
    const list = BULLET.test(line) ? ["ul", BULLET] : NUMBER.test(line) ? ["ol", NUMBER] : null;
    if (list) {
      const [tag, re] = list;
      const items = [];
      for (; i < lines.length && re.test(lines[i]); i++) items.push(`<li>${md(lines[i].match(re)[1])}</li>`);
      out.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }
    const para = [];
    for (; i < lines.length && lines[i].trim() && !FENCE.test(lines[i]) && !BULLET.test(lines[i]) && !NUMBER.test(lines[i]) && !tableAt(lines, i); i++) para.push(lines[i]);
    out.push(`<p>${md(para.join("\n"))}</p>`);
  }
  return out.join("");
}
