import path from 'node:path';
import {
  assertValidSlug,
  getCompactDate,
  getToday,
  normalizeProvidedSlug,
  pathExists,
  rootDir,
  toAsciiSlug,
  writeNewFile,
} from './scaffold-utils.mjs';

const [titleArg, slugArg] = process.argv.slice(2);
const title = titleArg?.trim();

if (!title) {
  console.error('用法：npm run new -- "文章标题" [english-slug]');
  console.error('示例：npm run new -- "我的新文章" my-new-post');
  process.exit(1);
}

try {
  let slug = slugArg
    ? normalizeProvidedSlug(slugArg)
    : toAsciiSlug(title);

  if (slug) {
    assertValidSlug(slug);
  } else {
    slug = `post-${getCompactDate()}`;
  }

  const postsDir = path.join(rootDir, 'src', 'content', 'posts');
  let candidateSlug = slug;
  let counter = 2;

  while (await pathExists(path.join(postsDir, `${candidateSlug}.mdx`))) {
    candidateSlug = `${slug}-${counter}`;
    counter += 1;
  }

  const filePath = path.join(postsDir, `${candidateSlug}.mdx`);
  const contents = `---
title: ${JSON.stringify(title)}
description: "在这里填写 50–140 字的文章摘要，用于列表与 SEO 描述。"
pubDate: ${getToday()}
tags: [Engineering]
featured: false
draft: true
---

## 引言

从这里开始写正文。

## 一个小节

写完内容并完成本地预览后，把 \`draft\` 改为 \`false\`，提交并推送到 GitHub 即可发布。
`;

  await writeNewFile(filePath, contents);
  console.log(`已创建草稿：${path.relative(rootDir, filePath)}`);
  console.log(`slug：${candidateSlug}`);
  console.log('下一步：npm run dev，然后访问文章页面预览。');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
