const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const browser = vm.createContext({ URL });
browser.window = browser;
for (const file of ['assets/vendor/marked.umd.js', 'markdown.js']) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), browser, { filename: file });
}
const { render } = browser.AgentMarkdown;

const markdown = [
  '## 整理结果',
  '',
  '| 事项 | 负责人 |',
  '| --- | --- |',
  '| 核对 | 待确认 |',
  '',
  '- [x] **已核对**',
  '',
  '```html',
  '<b>示例</b>',
  '```'
].join('\n');
const html = render(markdown);
assert.match(html, /<h2>整理结果<\/h2>/);
assert.match(html, /<div class="markdown-table"[^>]*><table>/);
assert.match(html, /<td>待确认<\/td>/);
assert.match(html, /<input [^>]*disabled=""[^>]*type="checkbox"> <strong>已核对<\/strong>/);
assert.match(html, /<pre><code class="language-html">&lt;b&gt;示例&lt;\/b&gt;/);
assert.equal(render('第一行\n第二行'), '<p>第一行<br>第二行</p>\n');
assert.equal(render(''), '');

assert.match(render('文字 <b>粗体</b>。'), /文字 &lt;b&gt;粗体&lt;\/b&gt;。/);
assert.match(render('<div>文字</div>'), /&lt;div&gt;文字&lt;\/div&gt;/);
assert.match(render('文字 <code>用量 &copy; 约定</code>'), /&lt;code&gt;用量 &amp;copy; 约定&lt;\/code&gt;/);
assert.match(render('[来源](https://example.com/?a=1&b=2)'), /href="https:\/\/example\.com\/\?a=1&amp;b=2" target="_blank" rel="noopener noreferrer"/);
assert.equal(render('[历史](/history) [邮箱](mailto:help@example.com)'), '<p>历史 邮箱</p>\n');
const image = render('![示意图](https://example.com/diagram.png)');
assert.match(image, /<a href="https:\/\/example\.com\/diagram\.png"[^>]*>示意图<\/a>/);
assert.doesNotMatch(image, /<img/);

const chineseReport = [
  '# 研究报告',
  '',
  '**材料性质：**本报告依据合成材料。',
  '',
  '先保留**建议先向管理员核实。**现有信息不足以判断成本。',
  '',
  '- **重点（请确认）：**中文条件不应漏掉。',
  '- **处理建议。**Next step depends on confirmation.',
  '- **时间范围：**2027年第一季度。',
  '- **S1｜**合成材料的来源编号。'
].join('\n');
const reportHtml = render(chineseReport);
assert.match(reportHtml, /<strong>材料性质：<\/strong>本报告依据合成材料。/);
assert.match(reportHtml, /先保留<strong>建议先向管理员核实。<\/strong>现有信息不足以判断成本。/);
assert.match(reportHtml, /<strong>重点（请确认）：<\/strong>中文条件/);
assert.match(reportHtml, /<strong>处理建议。<\/strong>Next step/);
assert.match(reportHtml, /<strong>时间范围：<\/strong>2027年/);
assert.match(reportHtml, /<strong>S1｜<\/strong>合成材料的来源编号。/);
assert.doesNotMatch(reportHtml, /\*\*材料性质|核实。\*\*/);

const protectedMarkdown = [
  '```md',
  '**材料性质：**本报告保留代码原文。',
  '```',
  '',
  '    **建议先核实。**现有资料是缩进代码。',
  '',
  '`**材料性质：**本报告` 与 ``**建议先核实。**现有 ` 反引号``。',
  '',
  '\\*\\*材料性质：\\*\\*本报告是转义星号。'
].join('\n');
const protectedHtml = render(protectedMarkdown);
assert.match(protectedHtml, /<pre><code class="language-md">\*\*材料性质：\*\*本报告保留代码原文。/);
assert.match(protectedHtml, /<pre><code>\*\*建议先核实。\*\*现有资料是缩进代码。/);
assert.match(protectedHtml, /<code>\*\*材料性质：\*\*本报告<\/code>/);
assert.match(protectedHtml, /<code>\*\*建议先核实。\*\*现有 ` 反引号<\/code>/);
assert.match(protectedHtml, /\*\*材料性质：\*\*本报告是转义星号。/);
assert.doesNotMatch(protectedHtml, /<strong>/);

const linkedStrong = render('**请核对[来源](https://example.com/path "**标题：**中文")：**本报告仍需确认。');
assert.match(linkedStrong, /<strong>请核对<a href="https:\/\/example\.com\/path"/);
assert.match(linkedStrong, /title="\*\*标题：\*\*中文"/);
assert.match(linkedStrong, /来源<\/a>：<\/strong>本报告/);
const inlineCodeStrong = render('**保留 `**示例：**原文`。**正文继续。');
assert.match(inlineCodeStrong, /<strong>保留 <code>\*\*示例：\*\*原文<\/code>。<\/strong>正文继续。/);
assert.equal(render('[来源](https://example.com/**材料：**中文)'), '<p><a href="https://example.com/**%E6%9D%90%E6%96%99%EF%BC%9A**%E4%B8%AD%E6%96%87" target="_blank" rel="noopener noreferrer">来源</a></p>\n');
assert.equal(render('**普通加粗**和 *斜体*。'), '<p><strong>普通加粗</strong>和 <em>斜体</em>。</p>\n');
assert.doesNotMatch(render('\\**材料性质：**本报告的开头被转义。'), /<strong>/);
const unsafeBold = render('**危险[链接](javascript:alert(1))：**本报告 <img src=x onerror=alert(1)>');
assert.match(unsafeBold, /<strong>危险链接：<\/strong>本报告/);
assert.doesNotMatch(unsafeBold, /href="javascript:|<img|onerror="/);
assert.match(unsafeBold, /&lt;img src=x onerror=alert\(1\)&gt;/);
assert.equal(chineseReport.includes('**材料性质：**本报告'), true, 'display parsing must not rewrite the original downloadable Markdown');

console.log('Markdown renderer checks passed.');
