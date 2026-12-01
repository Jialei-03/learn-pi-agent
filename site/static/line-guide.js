// Shared by the static site builder and the interactive JSON replay.
export function renderLineGuide(notes, start, escapeHtml) {
  const first = notes.findIndex(Boolean);
  const items = notes.map((text, i) => {
    if (!text) return '';
    const n = start + i;
    const current = i === first;
    return `<li data-line="${n}"${current ? ' class="is-current"' : ''}><button type="button" class="guide-number" data-line="${n}" tabindex="${current ? '0' : '-1'}" title="定位代码第 ${n} 行"><span class="guide-label">L${n}</span><span class="line-note" data-range="${n}">${escapeHtml(text)}</span></button></li>`;
  });
  return `<section class="line-guide" aria-label="逐行中文注释"><ol class="guide-lines">${items.join('')}</ol></section>`;
}

export function plainCodeRows(lines, notes, start, escapeHtml) {
  const first = notes.findIndex(Boolean);
  return lines.map((line, i) => {
    const n = start + i;
    const control = notes[i] ? ` role="button" tabindex="${i === first ? '0' : '-1'}" title="查看第 ${n} 行注释"` : '';
    return `<span class="line${i === first ? ' is-current' : ''}" data-line="${n}"${control}><span class="line-code">${escapeHtml(line)}</span></span>`;
  }).join('\n');
}
