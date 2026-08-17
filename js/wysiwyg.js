// Serializes the contenteditable editor's DOM back into plain Markdown —
// the inverse of markdown.js's renderMarkdown. note.content (what actually
// gets saved to the .md file) is always derived from this, so the DOM is
// the live view but the Markdown text stays the source of truth on disk.

function serializeInline(node, skipEl) {
  let out = '';
  for (const child of node.childNodes) {
    if (child === skipEl) continue;
    if (child.nodeType === Node.TEXT_NODE) {
      out += child.textContent;
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const tag = child.tagName;
    if (tag === 'BR') {
      out += '\n';
    } else if (tag === 'STRONG' || tag === 'B') {
      out += `**${serializeInline(child)}**`;
    } else if (tag === 'EM' || tag === 'I') {
      out += `*${serializeInline(child)}*`;
    } else if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') {
      out += `~~${serializeInline(child)}~~`;
    } else if (tag === 'CODE') {
      out += `\`${child.textContent}\``;
    } else if (tag === 'A') {
      out += `[${serializeInline(child)}](${child.getAttribute('href') || ''})`;
    } else if (tag === 'INPUT') {
      // checkboxes are handled by the caller (list-item serialization)
    } else {
      out += serializeInline(child);
    }
  }
  return out;
}

function serializeListItem(li, ordered, index) {
  const checkbox = li.querySelector(':scope > input[type="checkbox"]');
  if (checkbox) {
    const mark = checkbox.checked ? 'x' : ' ';
    return `- [${mark}] ${serializeInline(li, checkbox).trim()}`;
  }
  if (ordered) return `${index}. ${serializeInline(li).trim()}`;
  return `- ${serializeInline(li).trim()}`;
}

function serializeList(listEl, ordered) {
  const lines = [];
  let n = 1;
  for (const li of listEl.children) {
    if (li.tagName !== 'LI') continue;
    lines.push(serializeListItem(li, ordered, n));
    n++;
  }
  return lines.join('\n');
}

function serializeBlock(node) {
  const tag = node.tagName;

  if (/^H[1-3]$/.test(tag)) {
    return '#'.repeat(Number(tag[1])) + ' ' + serializeInline(node).trim();
  }
  if (tag === 'UL') return serializeList(node, false);
  if (tag === 'OL') return serializeList(node, true);
  if (tag === 'BLOCKQUOTE') {
    const inner = serializeInline(node).trim();
    return inner.split('\n').map((l) => `> ${l}`).join('\n');
  }
  if (tag === 'PRE') {
    return '```\n' + node.textContent.replace(/\n$/, '') + '\n```';
  }
  if (tag === 'HR') return '---';
  if (tag === 'TABLE') {
    const rows = Array.from(node.querySelectorAll('tr')).map((tr) => {
      const cells = Array.from(tr.children).map((cell) => serializeInline(cell).trim());
      return `| ${cells.join(' | ')} |`;
    });
    if (rows.length) {
      const colCount = node.querySelector('tr').children.length;
      rows.splice(1, 0, `| ${Array(colCount).fill('-').join(' | ')} |`);
    }
    return rows.join('\n');
  }
  if (tag === 'P' || tag === 'DIV') {
    // A lone <br> is just how the browser keeps an empty paragraph
    // focusable — it's a blank line, not a real line break.
    if (node.childNodes.length === 1 && node.firstChild.nodeType === Node.ELEMENT_NODE && node.firstChild.tagName === 'BR') {
      return '';
    }
    return serializeInline(node);
  }
  return serializeInline(node);
}

export function htmlToMarkdown(root) {
  const blocks = [];
  for (const node of root.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent.trim()) blocks.push(node.textContent.trim());
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    blocks.push(serializeBlock(node));
  }
  return blocks.join('\n\n');
}
