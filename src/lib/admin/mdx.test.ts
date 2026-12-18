import { describe, expect, it } from 'vitest';
import {
  FrontmatterError,
  getBookExtraFields,
  getPostExtraFields,
  parseMarkdownDocument,
  serializeMarkdownDocument,
} from './mdx';

describe('Markdown frontmatter', () => {
  it('parses Chinese content, arrays, dates and body', () => {
    const source = `---
title: "从零设计同步引擎"
pubDate: 2026-12-18
tags: [Architecture, 本地优先]
featured: true
---

## 第一节

正文内容，带 emoji 🚀。
`;
    const document = parseMarkdownDocument(source);

    expect(document.data).toEqual({
      title: '从零设计同步引擎',
      pubDate: '2026-12-18',
      tags: ['Architecture', '本地优先'],
      featured: true,
    });
    expect(document.body).toBe('## 第一节\n\n正文内容，带 emoji 🚀。\n');
  });

  it('round-trips frontmatter and body without losing Unicode', () => {
    const data = {
      title: '本地优先：离线也能写作',
      description: '包含中文、英文、标点与数组的摘要，用于验证序列化。',
      pubDate: '2026-12-18',
      tags: ['TypeScript', 'Local-first'],
      featured: false,
      draft: true,
    };
    const body = '## 标题\n\n```ts\nconst message = "你好";\n```\n';
    const serialized = serializeMarkdownDocument(data, body);
    const parsed = parseMarkdownDocument(serialized);

    expect(parsed.data).toEqual(data);
    expect(parsed.body).toBe(body);
    expect(serialized).toContain('你好');
  });

  it('supports an empty body and canonical line endings', () => {
    const serialized = serializeMarkdownDocument({ title: '空正文' }, '');
    expect(serialized).toBe('---\ntitle: 空正文\n---\n');
    expect(parseMarkdownDocument(serialized)).toEqual({
      data: { title: '空正文' },
      body: '',
    });
  });

  it('normalizes CRLF input', () => {
    const document = parseMarkdownDocument(
      '---\r\ntitle: 测试\r\n---\r\n\r\n正文\r\n第二行',
    );
    expect(document.data.title).toBe('测试');
    expect(document.body).toBe('正文\n第二行');
  });

  it('rejects files without valid frontmatter', () => {
    expect(() => parseMarkdownDocument('# 没有 frontmatter')).toThrow(
      FrontmatterError,
    );
    expect(() => parseMarkdownDocument('---\ntitle: 未结束\n')).toThrow(
      FrontmatterError,
    );
    expect(() => parseMarkdownDocument('---\n- 这是数组\n---\n')).toThrow(
      FrontmatterError,
    );
  });

  it('keeps unknown fields while separating managed fields', () => {
    const extra = getPostExtraFields({
      title: '标题',
      draft: false,
      canonical: 'https://example.com/post',
      custom: { nested: true },
    });

    expect(extra).toEqual({
      canonical: 'https://example.com/post',
      custom: { nested: true },
    });
  });

  it('preserves unknown fields on book documents', () => {
    expect(
      getBookExtraFields({
        title: '后端笔记',
        pdf: '/files/books/backend-notes.pdf',
        isbn: '978-0-00-000000-0',
        edition: 2,
      }),
    ).toEqual({
      isbn: '978-0-00-000000-0',
      edition: 2,
    });
  });
});
