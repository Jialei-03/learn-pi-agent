// 第 0 章直接调用 Pi 的 read 工具，展示实际读取的文本。
import { resolve } from 'node:path';
import { createReadTool } from '@earendil-works/pi-coding-agent';

const piRoot = process.env.PI_SRC ?? resolve(import.meta.dirname, '../../../pi-v1.5.0');
const read = createReadTool(piRoot);
const result = await read.execute('local-read', {
  path: 'packages/coding-agent/package.json',
  limit: 3,
});
for (const block of result.content) {
  if (block.type === 'text') console.log(block.text);
}
