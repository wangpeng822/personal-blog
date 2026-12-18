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
  console.error('用法：npm run new:project -- "作品名称" [english-slug]');
  console.error('示例：npm run new:project -- "我的新作品" my-new-project');
  process.exit(1);
}

try {
  let slug = slugArg
    ? normalizeProvidedSlug(slugArg)
    : toAsciiSlug(title);

  if (slug) {
    assertValidSlug(slug);
  } else {
    slug = `project-${getCompactDate()}`;
  }

  const projectsDir = path.join(rootDir, 'src', 'content', 'projects');
  let candidateSlug = slug;
  let counter = 2;

  while (await pathExists(path.join(projectsDir, `${candidateSlug}.mdx`))) {
    candidateSlug = `${slug}-${counter}`;
    counter += 1;
  }

  const filePath = path.join(projectsDir, `${candidateSlug}.mdx`);
  const year = new Date().getFullYear();
  const contents = `---
title: ${JSON.stringify(title)}
summary: "用一句话说明这个作品解决了什么问题，至少十个字符。"
type: product
year: ${year}
role: 独立开发
status: building
stack: [TypeScript]
featured: false
order: 10
accent: blue
linkMode: internal
# links:
#   demo: https://example.com
#   repo: https://github.com/your-username/your-project
highlights:
  - 用一句话描述这个作品最重要的亮点
updatedDate: ${getToday()}
draft: true
---

## 项目背景

说明这个作品为什么存在，以及它要解决的具体问题。

## 我的角色

说明你承担的角色与负责的部分。

## 核心方案

写下关键设计、技术取舍与实现过程。

## 结果与复盘

记录项目成果、数据反馈与下一步计划。
`;

  await writeNewFile(filePath, contents);
  console.log(`已创建作品草稿：${path.relative(rootDir, filePath)}`);
  console.log(`slug：${candidateSlug}`);
  console.log('下一步：填写 frontmatter，完成后把 draft 改为 false 或删除该行。');
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
