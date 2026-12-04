(function (root) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escape = value => value.replace(/[&<>"']/g, char => entities[char]);

  function externalLink(href, label, title) {
    if (!/^https?:\/\//i.test(href)) return label;
    let url;
    try {
      url = new URL(href);
    } catch {
      return label;
    }
    const titleAttr = title ? ` title="${escape(title)}"` : '';
    return `<a href="${escape(url.href)}" target="_blank" rel="noopener noreferrer"${titleAttr}>${label}</a>`;
  }

  const parser = new root.marked.Marked({
    gfm: true,
    breaks: true,
    extensions: [{
      name: 'chinesePunctuationStrong',
      level: 'inline',
      start(source) {
        const index = source.indexOf('**');
        return index >= 0 ? index : undefined;
      },
      tokenizer(source) {
        // CommonMark treats punctuation before a closing delimiter followed by
        // a letter as non-closing. Chinese report labels commonly use exactly
        // that form. Recognize only a bounded, single-line inline span here;
        // code blocks/codespans, escapes and link destinations stay with their
        // normal Marked tokenizers instead of rewriting the raw document.
        if (!source.startsWith('**') || !source[2] || /[\s*]/.test(source[2])) return;
        const limit = Math.min(source.length, 2004);
        for (let index = 2; index < limit; index += 1) {
          const char = source[index];
          if (char === '\n' || char === '\r') return;
          if (char === '\\') { index += 1; continue; }
          // Use Marked's pure matching rules to skip protected inline ranges.
          // Stars inside a link destination/title or codespan are not closers.
          let protectedRaw;
          const remaining = source.slice(index, limit);
          if (char === '`') protectedRaw = this.lexer.tokenizer.codespan(remaining)?.raw;
          else if (char === '[' || char === '!') protectedRaw = this.lexer.tokenizer.rules.inline.link.exec(remaining)?.[0];
          else if (char === '<') protectedRaw = this.lexer.tokenizer.rules.inline.tag.exec(remaining)?.[0];
          if (protectedRaw) {
            if (/[\r\n]/.test(protectedRaw)) return;
            index += protectedRaw.length - 1;
            continue;
          }
          if (char !== '*' || source[index + 1] !== '*') continue;
          if (!/[，。；：！？、（）【】《》〈〉「」『』“”‘’〔〕［］｛｝…—｜]/u.test(source[index - 1]) || !/^[\p{L}\p{N}]/u.test(source.slice(index + 2))) return;
          const text = source.slice(2, index);
          return { type: 'strong', raw: source.slice(0, index + 2), text, tokens: this.lexer.inlineTokens(text) };
        }
      }
    }],
    renderer: {
      html({ text, block }) {
        return block ? `<pre>${escape(text)}</pre>\n` : escape(text);
      },
      text(token) {
        // Marked can mark inline text inside raw HTML as already escaped.
        return token.escaped ? escape(token.text) : false;
      },
      link({ href, text, title, tokens, autolink }) {
        const label = autolink ? escape(text) : this.parser.parseInline(tokens);
        return externalLink(href, label, title);
      },
      image({ href, text, title, tokens }) {
        // Keep remote images available as explicit links in the local preview.
        const label = tokens ? this.parser.parseInline(tokens, this.parser.textRenderer) : text;
        return externalLink(href, escape(label || '图片'), title);
      },
      table(token) {
        const table = root.marked.Renderer.prototype.table.call(this, token);
        return `<div class="markdown-table" tabindex="0">${table}</div>\n`;
      }
    }
  });

  root.AgentMarkdown = {
    render(text) {
      if (!text) return '';
      try {
        return parser.parse(text);
      } catch {
        return `<pre>${escape(text)}</pre>`;
      }
    }
  };
})(window);
