// Source guides use upstream line ranges. Recorded output can explain individual fields.
export function fieldGuides(notes, start) {
  return notes.flatMap((note, index) => note ? [{ start: start + index, end: start + index, note }] : []);
}

export function renderGuide(groups, escapeHtml, label) {
  if (!groups.length) return '';
  const items = groups.map(({ start, end, note, translation, isDocument }, index) => {
    const range = start === end ? String(start) : `${start}–${end}`;
    const translated = translation ? `<span class="guide-translation"><b>${isDocument ? '原文译文' : '原注译文'}</b>${escapeHtml(translation)}</span>` : '';
    const explanation = translation ? `<span class="guide-explanation"><b>${isDocument ? '解读' : '代码解读'}</b>${escapeHtml(note)}</span>` : escapeHtml(note);
    return `<li data-line="${start}" data-end="${end}"><button type="button" class="guide-number" data-line="${start}" tabindex="${index ? '-1' : '0'}" title="定位第 ${range} 行"><span class="guide-label">L${range}</span><span class="line-note">${translated}${explanation}</span></button></li>`;
  });
  return `<section class="line-guide" aria-label="${label}"><ol class="guide-lines">${items.join('')}</ol></section>`;
}

export function renderLineGuide(notes, start, escapeHtml) {
  return renderGuide(fieldGuides(notes, start), escapeHtml, '输出说明');
}

export function plainCodeRows(lines, notes, start, escapeHtml) {
  const first = notes.findIndex(Boolean);
  return lines.map((line, i) => {
    const n = start + i;
    const control = notes[i] ? ` data-guide="${n}" role="button" tabindex="${i === first ? '0' : '-1'}" title="查看第 ${n} 行说明"` : '';
    return `<span class="line" data-line="${n}"${control}><span class="line-code">${escapeHtml(line)}</span></span>`;
  }).join('\n');
}
