// Unit tests for markdown.mjs (issue #9: Support markdown).
// Seam: pure md(text) -> safe HTML. No DOM, no server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { md, mdBlock } from "../markdown.mjs";

test("backticks render as code and HTML is escaped", () => {
  assert.equal(md("Use `code` here"), "Use <code>code</code> here");
  assert.equal(
    md("<b>hi</b> `a<b`"),
    "&lt;b&gt;hi&lt;/b&gt; <code>a&lt;b</code>"
  );
});

test("asterisks and underscores render bold and italic", () => {
  assert.equal(md("**bold**"), "<strong>bold</strong>");
  assert.equal(md("*italic*"), "<em>italic</em>");
  assert.equal(md("_italic_"), "<em>italic</em>");
  assert.equal(md("**bold `code`**"), "<strong>bold <code>code</code></strong>");
  assert.equal(md("my_variable_name"), "my_variable_name");
  assert.equal(md("a _real_ emphasis"), "a <em>real</em> emphasis");
});

test("emphasis needs non-whitespace at the edges", () => {
  assert.equal(md("2 * 3 * 4 equals 24"), "2 * 3 * 4 equals 24");
  assert.equal(md("** bold**"), "** bold**");
  assert.equal(md("**bold **"), "**bold **");
  assert.equal(md("* italic*"), "* italic*");
  assert.equal(md("*italic *"), "*italic *");
  assert.equal(md("a *real* emphasis"), "a <em>real</em> emphasis");
});

test("links render as anchors, unsafe URLs stay literal", () => {
  assert.equal(
    md("[docs](https://example.com)"),
    '<a href="https://example.com" target="_blank" rel="noopener noreferrer">docs</a>'
  );
  assert.equal(
    md("[x](javascript:alert(1))"),
    "[x](javascript:alert(1))"
  );
  assert.equal(
    md("[x](ftp://example.com/x)"),
    "[x](ftp://example.com/x)"
  );
  assert.equal(
    md("[x](data:text/plain,hi)"),
    "[x](data:text/plain,hi)"
  );
  assert.equal(
    md("`[x](https://example.com)`"),
    '<code>[x](https://example.com)</code>'
  );
});

test("only absolute http and https links render; everything else stays plain text", () => {
  assert.equal(
    md("[docs](https://example.com/a?b=1)"),
    '<a href="https://example.com/a?b=1" target="_blank" rel="noopener noreferrer">docs</a>'
  );
  assert.equal(
    md("[docs](http://example.com)"),
    '<a href="http://example.com" target="_blank" rel="noopener noreferrer">docs</a>'
  );
  // Protocol-relative: would load another origin.
  assert.equal(md("[x](//evil.com)"), "[x](//evil.com)");
  // Relative path: /visual would open the agent's visual unsandboxed.
  assert.equal(md("[x](/visual)"), "[x](/visual)");
  assert.equal(md("[x](#q3)"), "[x](#q3)");
  assert.equal(md("[x](javascript:alert(1))"), "[x](javascript:alert(1))");
  assert.equal(md("[x](data:text/html,hi)"), "[x](data:text/html,hi)");
  assert.equal(md("[x](mailto:a@example.com)"), "[x](mailto:a@example.com)");
});

test("placeholder-shaped input stays literal", () => {
  assert.equal(md("\0LINK7\0 and \0CODE3\0"), "\0LINK7\0 and \0CODE3\0");
});

test("formatting never rewrites link URLs", () => {
  assert.equal(
    md("[guide](https://example.com/_docs_/x)"),
    '<a href="https://example.com/_docs_/x" target="_blank" rel="noopener noreferrer">guide</a>'
  );
  assert.equal(
    md("[**bold** guide](https://example.com)"),
    '<a href="https://example.com" target="_blank" rel="noopener noreferrer"><strong>bold</strong> guide</a>'
  );
});

test("links open in a new tab", () => {
  assert.match(
    md("[docs](https://example.com)"),
    /target="_blank" rel="noopener noreferrer"/
  );
});

test("mdBlock: blank lines split paragraphs; a single newline stays inside one", () => {
  assert.equal(mdBlock("first\n\nsecond\nline"), "<p>first</p><p>second\nline</p>");
  assert.equal(mdBlock(""), "");
  assert.equal(mdBlock(null), "");
});

test("mdBlock: bullet and numbered lists, with inline formatting in the items", () => {
  assert.equal(mdBlock("- a\n- **b**"), "<ul><li>a</li><li><strong>b</strong></li></ul>");
  assert.equal(mdBlock("1. one\n2. two"), "<ol><li>one</li><li>two</li></ol>");
  assert.equal(mdBlock("intro\n- item\nafter"), "<p>intro</p><ul><li>item</li></ul><p>after</p>");
  assert.equal(mdBlock("2 * 3 * 4 equals 24"), "<p>2 * 3 * 4 equals 24</p>");
});

test("mdBlock: fenced code is escaped and never formatted; an unclosed fence runs to the end", () => {
  assert.equal(mdBlock("```\na < b **c**\n```"), "<pre><code>a &lt; b **c**</code></pre>");
  assert.equal(mdBlock("```js\nx"), "<pre><code>x</code></pre>");
});

test("mdBlock: a pipe table needs a header and a rule; rows are cut or padded to the header", () => {
  assert.equal(
    mdBlock("| A | B |\n|---|---|\n| 1 | `2` |\n| only |\n| x | y | z |"),
    '<div class="md-table"><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody>'
    + "<tr><td>1</td><td><code>2</code></td></tr><tr><td>only</td><td></td></tr><tr><td>x</td><td>y</td></tr></tbody></table></div>"
  );
  assert.equal(mdBlock("a | b\nnext"), "<p>a | b\nnext</p>");
  assert.equal(mdBlock("| a \\| b |\n|---|"), '<div class="md-table"><table><thead><tr><th>a | b</th></tr></thead><tbody></tbody></table></div>');
});

test("mdBlock: HTML is escaped in every block", () => {
  const html = mdBlock("<img src=x onerror=1>\n\n- <b>\n\n| <i> |\n|---|\n| <u> |\n\n```\n<s>\n```");
  assert.ok(!/<(img|b|i|u|s)[ >]/.test(html), html);
});
