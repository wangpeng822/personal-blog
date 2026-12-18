import { spawnSync } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const distDir = join(rootDir, 'dist');

function hasPagefindRoot(directory) {
  if (!existsSync(directory)) {
    return false;
  }

  for (const name of readdirSync(directory)) {
    const filePath = join(directory, name);

    if (statSync(filePath).isDirectory()) {
      if (hasPagefindRoot(filePath)) {
        return true;
      }
    } else if (
      filePath.endsWith('.html') &&
      readFileSync(filePath, 'utf8').includes('data-pagefind-body')
    ) {
      return true;
    }
  }

  return false;
}

if (!hasPagefindRoot(distDir)) {
  console.log('未发现带 data-pagefind-body 的已发布内容，跳过 Pagefind 索引生成。');
  process.exit(0);
}

const runner = join(
  rootDir,
  'node_modules',
  'pagefind',
  'lib',
  'runner',
  'bin.cjs',
);
const result = spawnSync(
  process.execPath,
  [runner, '--site', distDir],
  {
    cwd: rootDir,
    stdio: 'inherit',
  },
);

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);
