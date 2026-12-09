// Small, dependency-free Markdown to HTML renderer, so the app works fully
// offline. It covers the subset a notes app needs: headings, bold, italic,
// strikethrough, inline code, links, bulleted, numbered and checklist
// items, blockquotes, tables, horizontal rules, fenced code blocks and
// paragraphs.

// Rendered code spans and links are swapped for placeholders while the
// emphasis rules run, so those rules cannot reach inside them. U+0000 never
// appears in note text, so a placeholder cannot clash with real content.
const PLACEHOLDER_PATTERN = /\u0000(\d+)\u0000/g;
const INLINE_CODE_PATTERN = /`([^`]+)`/g;
const LINK_PATTERN = /\[([^\]]+)\]\(([^\s)]+)\)/g;
const SAFE_URL_PATTERN = /^(?:https?:|mailto:|#)/i;

const FENCE_OPEN_PATTERN = /^```[\w+#-]*\s*$/;
const FENCE_CLOSE_PATTERN = /^```\s*$/;
const HORIZONTAL_RULE_PATTERN = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const HEADING_PATTERN = /^(#{1,6})\s+(.*)$/;
const BLOCKQUOTE_PATTERN = /^>\s?/;
const TABLE_ROW_PATTERN = /^\|.*\|\s*$/;
const TABLE_SEPARATOR_PATTERN = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/;
const CHECKLIST_ITEM_PATTERN = /^\s*[-*]\s+\[([ xX])\](?:\s+(.*))?$/;
const BULLETED_ITEM_PATTERN = /^\s*[-*]\s+(.*)$/;
const NUMBERED_ITEM_PATTERN = /^\s*\d+\.\s+(.*)$/;
const BLANK_LINE_PATTERN = /^\s*$/;

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderEmphasis(html) {
  return html
    .replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<!\w)__(.+?)__(?!\w)/g, '<strong>$1</strong>')
    .replace(/(?<!\*)\*(?!\*)([^*]+)\*(?!\*)/g, '<em>$1</em>')
    // Underscores inside a word (snake_case_names) are not emphasis.
    .replace(/(?<![\w_])_(?!_)([^_]+)_(?![\w_])/g, '<em>$1</em>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>');
}

function renderInline(text) {
  const renderedParts = [];
  const protect = (html) => {
    renderedParts.push(html);
    return `\u0000${renderedParts.length - 1}\u0000`;
  };

  const html = escapeHtml(text)
    .replace(INLINE_CODE_PATTERN, (_, code) => protect(`<code>${code}</code>`))
    .replace(LINK_PATTERN, (_, label, url) => {
      const href = SAFE_URL_PATTERN.test(url) ? url : '#';
      return protect(`<a href="${href}" target="_blank" rel="noopener noreferrer">${renderEmphasis(label)}</a>`);
    });

  const restorePlaceholders = (value) =>
    value.replace(PLACEHOLDER_PATTERN, (_, index) => restorePlaceholders(renderedParts[Number(index)]));
  return restorePlaceholders(renderEmphasis(html));
}

function splitTableRow(line) {
  return line.split('|').slice(1, -1).map((cell) => cell.trim());
}

function renderTable(headerCells, bodyRows) {
  const header = headerCells.map((cell) => `<th>${renderInline(cell)}</th>`).join('');
  const body = bodyRows
    .map((cells) => `<tr>${cells.map((cell) => `<td>${renderInline(cell)}</td>`).join('')}</tr>`)
    .join('');
  return `<table><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
}

function renderChecklistItem(isChecked, text) {
  const checkedAttribute = isChecked ? ' checked' : '';
  // An empty item gets a <br>: right after the non-editable checkbox the
  // browser cannot hold the caret, and typed text would be lost.
  const content = renderInline(text) || '<br>';
  return `<li class="task-item"><input type="checkbox" contenteditable="false"${checkedAttribute}>${content}</li>`;
}

export function renderMarkdown(source) {
  const lines = (source || '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  let paragraphLines = [];
  let openListTag = null; // 'ul' | 'ol' | null

  function flushParagraph() {
    if (!paragraphLines.length) return;
    // A single line break stays a visible line break, like in most note
    // apps, instead of being folded into a space. Only a blank line starts
    // a new paragraph.
    html.push(`<p>${paragraphLines.map((line) => renderInline(line)).join('<br>')}</p>`);
    paragraphLines = [];
  }

  function closeList() {
    if (!openListTag) return;
    html.push(`</${openListTag}>`);
    openListTag = null;
  }

  function closeOpenBlocks() {
    flushParagraph();
    closeList();
  }

  function addListItem(listTag, itemHtml) {
    flushParagraph();
    if (openListTag !== listTag) {
      closeList();
      html.push(`<${listTag}>`);
      openListTag = listTag;
    }
    html.push(itemHtml);
  }

  let index = 0;
  while (index < lines.length) {
    const line = lines[index];

    if (FENCE_OPEN_PATTERN.test(line)) {
      closeOpenBlocks();
      const codeLines = [];
      index++;
      while (index < lines.length && !FENCE_CLOSE_PATTERN.test(lines[index])) {
        codeLines.push(lines[index]);
        index++;
      }
      html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      index++; // Skips the closing fence.
      continue;
    }

    if (HORIZONTAL_RULE_PATTERN.test(line)) {
      closeOpenBlocks();
      html.push('<hr>');
      index++;
      continue;
    }

    const headingMatch = line.match(HEADING_PATTERN);
    if (headingMatch) {
      closeOpenBlocks();
      const level = headingMatch[1].length;
      html.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`);
      index++;
      continue;
    }

    if (BLOCKQUOTE_PATTERN.test(line)) {
      closeOpenBlocks();
      const quoteLines = [];
      while (index < lines.length && BLOCKQUOTE_PATTERN.test(lines[index])) {
        quoteLines.push(renderInline(lines[index].replace(BLOCKQUOTE_PATTERN, '')));
        index++;
      }
      html.push(`<blockquote>${quoteLines.join('<br>')}</blockquote>`);
      continue;
    }

    const nextLine = lines[index + 1];
    if (TABLE_ROW_PATTERN.test(line) && nextLine !== undefined && TABLE_SEPARATOR_PATTERN.test(nextLine)) {
      closeOpenBlocks();
      const headerCells = splitTableRow(line);
      const bodyRows = [];
      index += 2;
      while (index < lines.length && TABLE_ROW_PATTERN.test(lines[index])) {
        bodyRows.push(splitTableRow(lines[index]));
        index++;
      }
      html.push(renderTable(headerCells, bodyRows));
      continue;
    }

    const checklistMatch = line.match(CHECKLIST_ITEM_PATTERN);
    if (checklistMatch) {
      addListItem('ul', renderChecklistItem(checklistMatch[1].toLowerCase() === 'x', checklistMatch[2] || ''));
      index++;
      continue;
    }

    const bulletedMatch = line.match(BULLETED_ITEM_PATTERN);
    if (bulletedMatch) {
      addListItem('ul', `<li>${renderInline(bulletedMatch[1])}</li>`);
      index++;
      continue;
    }

    const numberedMatch = line.match(NUMBERED_ITEM_PATTERN);
    if (numberedMatch) {
      addListItem('ol', `<li>${renderInline(numberedMatch[1])}</li>`);
      index++;
      continue;
    }

    if (BLANK_LINE_PATTERN.test(line)) {
      closeOpenBlocks();
      index++;
      continue;
    }

    closeList();
    paragraphLines.push(line.trim());
    index++;
  }

  closeOpenBlocks();
  // No separator between blocks: whitespace text nodes between them would
  // only give the editor stray caret positions.
  return html.join('');
}
