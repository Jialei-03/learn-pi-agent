import { readFileSync } from 'node:fs';

export interface SourceGuide {
  start: number;
  end: number;
  note: string;
  translation?: string;
  isDocument?: boolean;
}

// A single upstream range can be quoted in several chapters.
const byFile = new Map<string, SourceGuide[]>();
for (const name of ['loop', 'context', 'tools', 'integrations']) {
  const input = readFileSync(new URL(`../course/annotations/${name}.guide`, import.meta.url), 'utf8');
  let guides: SourceGuide[] | undefined;
  for (const line of input.split('\n')) {
    if (!line.trim()) continue;
    if (line.startsWith('@ ')) {
      const file = line.slice(2).trim();
      if (byFile.has(file)) throw new Error(`重复的源码文件：${file}`);
      guides = [];
      byFile.set(file, guides);
      continue;
    }
    const [range, note, translation, ...extra] = line.split('\t');
    const match = /^(\d+)(?:-(\d+))?$/.exec(range);
    if (!guides || !match || !note?.trim() || extra.length) throw new Error(`讲解格式错误：${name}.guide · ${line}`);
    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (start <= (guides.at(-1)?.end ?? 0) || end < start) throw new Error(`讲解范围错误：${name}.guide · ${range}`);
    guides.push({ start, end, note, translation });
  }
}

export function sourceNotes(file: string, start: number, end: number): SourceGuide[] {
  // A translation is shown only alongside the complete source range it describes.
  return (byFile.get(file) ?? [])
    .filter(guide => start <= guide.start && guide.end <= end)
    .map(guide => ({ ...guide, isDocument: file.endsWith('.md') }));
}
