import { describe, expect, it } from 'vitest';
import { parseMarkdownDocument, serializeMarkdownDocument } from './mdx';
import { setProjectDraftInSource } from './project-visibility';

function projectSource(draft: boolean): string {
  return serializeMarkdownDocument(
    {
      title: '示例项目',
      summary: '一段项目简介',
      draft,
      githubRepoId: 101,
      githubAutoSync: true,
      customField: 'keep-me',
    },
    '## 正文\n\n保留手写内容。\n',
  );
}

describe('project visibility source helper', () => {
  it('flips only the draft flag and keeps frontmatter fields and body', () => {
    const source = projectSource(false);
    const hidden = setProjectDraftInSource(source, true);
    const hiddenDocument = parseMarkdownDocument(hidden);

    expect(hiddenDocument.data.draft).toBe(true);
    expect(hiddenDocument.data.title).toBe('示例项目');
    expect(hiddenDocument.data.githubRepoId).toBe(101);
    expect(hiddenDocument.data.customField).toBe('keep-me');
    expect(hiddenDocument.body).toBe(parseMarkdownDocument(source).body);

    const shownDocument = parseMarkdownDocument(
      setProjectDraftInSource(hidden, false),
    );

    expect(shownDocument.data.draft).toBe(false);
    expect(shownDocument.data.customField).toBe('keep-me');
    expect(shownDocument.body).toBe(hiddenDocument.body);
  });

  it('rejects sources without frontmatter', () => {
    expect(() => setProjectDraftInSource('# 没有 frontmatter', true)).toThrow();
  });
});
