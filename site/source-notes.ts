import { readFileSync } from 'node:fs';

interface SourceLine {
  source: string;
  note: string;
}

// Each row stores the original line alongside its explanation. Chapters can
// quote overlapping ranges and still share the same verified annotation.
const byFile = new Map<string, Map<number, SourceLine>>();
for (const name of ['loop', 'context', 'tools', 'integrations']) {
  const input = readFileSync(new URL(`../course/annotations/${name}.txt`, import.meta.url), 'utf8');
  let file = '';
  for (const line of input.split('\n')) {
    if (!line.trim()) continue;
    if (line.startsWith('@ ')) {
      file = line.slice(2);
      if (byFile.has(file)) throw new Error(`重复的注释文件名：${file}`);
      byFile.set(file, new Map());
      continue;
    }
    // A tab inside the original source line is part of that source.
    const match = /^(\d+)\t(.+)\t([^\t]+)$/.exec(line);
    if (!file || !match) throw new Error(`注释格式错误：${name}.txt · ${line}`);
    const n = Number(match[1]);
    const fileNotes = byFile.get(file)!;
    if (fileNotes.has(n)) throw new Error(`重复的注释：${file}:${n}`);
    fileNotes.set(n, { source: match[2], note: match[3] });
  }
}

export function sourceNotes(file: string, start: number, code: string): string[] {
  const catalog = byFile.get(file);
  return code.split('\n').map((raw, i) => {
    const source = raw.trim();
    if (!source) return '';
    const n = start + i;
    const annotation = catalog?.get(n);
    if (!annotation) throw new Error(`缺少逐行注释：${file}:${n} · ${source}`);
    if (annotation.source !== source) throw new Error(`源码已变更，请核对注释：${file}:${n} · ${source}`);
    return annotation.note;
  });
}
