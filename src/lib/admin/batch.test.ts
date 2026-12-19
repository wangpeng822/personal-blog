import { describe, expect, it } from 'vitest';
import {
  batchEntryKey,
  buildBatchConfirmation,
  buildBatchCommitMessage,
  buildGithubProjectsHiddenUpdate,
  collectBatchChanges,
  findBatchPut,
  removeBatchEntry,
  upsertBatchEntry,
  type BatchChangeEntry,
} from './batch';

function entry(
  overrides: Partial<BatchChangeEntry> = {},
): BatchChangeEntry {
  return {
    key: batchEntryKey('post', 'src/content/posts/demo.mdx'),
    kind: 'post',
    action: 'put',
    path: 'src/content/posts/demo.mdx',
    title: '示例文章',
    changes: [
      {
        action: 'put',
        path: 'src/content/posts/demo.mdx',
        content: 'demo',
        expectedSha: null,
      },
    ],
    ...overrides,
  };
}

describe('batch queue helpers', () => {
  it('replaces an existing entry with the same key instead of duplicating it', () => {
    const first = entry({ title: '第一次' });
    const second = entry({ title: '第二次' });
    const result = upsertBatchEntry([first], second);

    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe('第二次');
  });

  it('removes the previous key when an item is renamed in the queue', () => {
    const first = entry();
    const renamed = entry({
      key: batchEntryKey('post', 'src/content/posts/renamed.mdx'),
      path: 'src/content/posts/renamed.mdx',
    });
    const result = upsertBatchEntry([first], renamed, first.key);

    expect(result.map((item) => item.path)).toEqual([
      'src/content/posts/renamed.mdx',
    ]);
  });

  it('only finds queued puts and can remove entries by key', () => {
    const put = entry();
    const deletion = entry({
      key: batchEntryKey('post', 'src/content/posts/old.mdx'),
      action: 'delete',
      path: 'src/content/posts/old.mdx',
    });
    const entries = [put, deletion];

    expect(findBatchPut(entries, 'post', put.path)).toBe(put);
    expect(findBatchPut(entries, 'post', deletion.path)).toBeUndefined();
    expect(removeBatchEntry(entries, deletion.key)).toEqual([put]);
  });

  it('flattens every change and rejects conflicting paths across entries', () => {
    const imagePath = 'src/assets/posts/demo.webp';
    const first = entry({
      changes: [
        ...entry().changes,
        {
          action: 'put',
          path: imagePath,
          content: new Uint8Array([1]),
          expectedSha: null,
        },
      ],
    });
    const second = entry({
      key: batchEntryKey('project', 'src/content/projects/demo.mdx'),
      kind: 'project',
      path: 'src/content/projects/demo.mdx',
      changes: [
        {
          action: 'put',
          path: imagePath,
          content: new Uint8Array([2]),
          expectedSha: null,
        },
      ],
    });

    expect(
      collectBatchChanges([
        first,
        entry({
          key: batchEntryKey('book', 'src/content/books/demo.mdx'),
          kind: 'book',
          path: 'src/content/books/demo.mdx',
          changes: [
            {
              action: 'put',
              path: 'src/content/books/demo.mdx',
              content: 'book',
              expectedSha: null,
            },
          ],
        }),
      ]),
    ).toHaveLength(3);
    expect(() => collectBatchChanges([first, second])).toThrow(/同一文件/);
  });

  it('builds one compact commit message with category counts', () => {
    const message = buildBatchCommitMessage([
      entry(),
      entry({
        key: batchEntryKey('book', 'src/content/books/demo.mdx'),
        kind: 'book',
        action: 'delete',
        path: 'src/content/books/demo.mdx',
        title: '示例书籍',
      }),
    ]);

    expect(message).toContain('批量提交 2 项内容修改');
    expect(message).toContain('文章 1、书籍 1');
    expect(message.length).toBeLessThan(100);
  });

  it('explains the single commit and deletion count before batch submission', () => {
    const confirmation = buildBatchConfirmation([
      entry(),
      entry({
        key: batchEntryKey('project', 'src/content/projects/demo.mdx'),
        kind: 'project',
      }),
      entry({
        key: batchEntryKey('book', 'src/content/books/demo.mdx'),
        kind: 'book',
        action: 'delete',
        path: 'src/content/books/demo.mdx',
        title: '示例书籍',
      }),
    ]);

    expect(confirmation).toContain('3 项内容修改');
    expect(confirmation).toContain('文章 1、项目 1、书籍 1');
    expect(confirmation).toContain('待删除 1 项');
    expect(confirmation).toContain('只生成 1 个 Git commit');
    expect(confirmation).toContain('1 次 GitHub Actions 部署');
  });

  it('counts hidden and restored GitHub projects in the batch confirmation', () => {
    const confirmation = buildBatchConfirmation([
      entry({
        key: batchEntryKey('project', 'src/content/projects/hidden.mdx'),
        kind: 'project',
        path: 'src/content/projects/hidden.mdx',
        visibilityAction: 'hide',
      }),
      entry({
        key: batchEntryKey('project', 'src/content/projects/shown.mdx'),
        kind: 'project',
        path: 'src/content/projects/shown.mdx',
        visibilityAction: 'show',
      }),
      entry({
        key: batchEntryKey('post', 'src/content/posts/plain.mdx'),
        path: 'src/content/posts/plain.mdx',
      }),
    ]);

    expect(confirmation).toContain('3 项内容修改');
    expect(confirmation).toContain('隐藏 1 项');
    expect(confirmation).toContain('恢复显示 1 项');
    expect(confirmation).not.toContain('待删除');
  });

  it('merges queued automatic-project deletions into one deterministic hidden list', () => {
    const source = `${JSON.stringify(
      {
        version: 1,
        repositories: [{ id: 99, fullName: 'owner/existing' }],
      },
      null,
      2,
    )}\n`;
    const update = buildGithubProjectsHiddenUpdate(source, [
      {
        kind: 'project',
        action: 'delete',
        githubRepository: { id: 20, fullName: 'owner/twenty' },
      },
      {
        kind: 'project',
        action: 'delete',
        githubRepository: { id: 10, fullName: 'owner/ten' },
      },
      {
        kind: 'project',
        action: 'put',
        githubRepository: { id: 30, fullName: 'owner/thirty' },
      },
      {
        kind: 'post',
        action: 'delete',
        githubRepository: { id: 40, fullName: 'owner/forty' },
      },
    ]);
    const hidden = JSON.parse(update ?? '{}');

    expect(hidden.version).toBe(1);
    expect(hidden.repositories).toEqual([
      { id: 10, fullName: 'owner/ten' },
      { id: 20, fullName: 'owner/twenty' },
      { id: 99, fullName: 'owner/existing' },
    ]);
    expect(update?.endsWith('\n')).toBe(true);
  });

  it('skips hidden-list updates when no automatic project is deleted or already hidden', () => {
    const deletion = [
      {
        kind: 'project' as const,
        action: 'delete' as const,
        githubRepository: { id: 7, fullName: 'owner/seven' },
      },
    ];
    const first = buildGithubProjectsHiddenUpdate(null, deletion);

    expect(first).not.toBeNull();
    expect(buildGithubProjectsHiddenUpdate(first, deletion)).toBeNull();
    expect(
      buildGithubProjectsHiddenUpdate(null, [
        {
          kind: 'project',
          action: 'put',
          githubRepository: { id: 7, fullName: 'owner/seven' },
        },
      ]),
    ).toBeNull();
    expect(() =>
      buildGithubProjectsHiddenUpdate('{"version":1,"repositories":[{}]}', deletion),
    ).toThrow(/无效/);
  });
});
