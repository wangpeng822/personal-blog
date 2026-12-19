import type { CommitChange } from './types';
import { ValidationError } from './validation';

export type BatchEntryKind = 'post' | 'project' | 'book';
export type BatchEntryAction = 'put' | 'delete';

export interface BatchChangeEntry {
  key: string;
  kind: BatchEntryKind;
  action: BatchEntryAction;
  path: string;
  title: string;
  changes: CommitChange[];
}

const KIND_LABELS: Record<BatchEntryKind, string> = {
  post: '文章',
  project: '项目',
  book: '书籍',
};

export function batchEntryKey(
  kind: BatchEntryKind,
  path: string,
): string {
  return `${kind}:${path}`;
}

export function findBatchPut<T extends BatchChangeEntry>(
  entries: readonly T[],
  kind: BatchEntryKind,
  path: string,
): T | undefined {
  return entries.find(
    (entry) =>
      entry.kind === kind && entry.action === 'put' && entry.path === path,
  );
}

export function upsertBatchEntry<T extends BatchChangeEntry>(
  entries: readonly T[],
  entry: T,
  replacedKey?: string,
): T[] {
  const next = replacedKey
    ? entries.filter((item) => item.key !== replacedKey)
    : [...entries];
  const index = next.findIndex((item) => item.key === entry.key);

  if (index >= 0) {
    next[index] = entry;
  } else {
    next.push(entry);
  }

  return next;
}

export function removeBatchEntry<T extends BatchChangeEntry>(
  entries: readonly T[],
  key: string,
): T[] {
  return entries.filter((entry) => entry.key !== key);
}

export function collectBatchChanges(
  entries: readonly BatchChangeEntry[],
): CommitChange[] {
  const owners = new Map<string, string>();
  const changes: CommitChange[] = [];

  for (const entry of entries) {
    for (const change of entry.changes) {
      const owner = owners.get(change.path);

      if (owner && owner !== entry.key) {
        throw new ValidationError([
          {
            field: 'batch',
            message: `待提交队列中有多项修改指向同一文件：${change.path}`,
          },
        ]);
      }

      owners.set(change.path, entry.key);
      changes.push(change);
    }
  }

  return changes;
}

export function summarizeBatchKinds(
  entries: readonly BatchChangeEntry[],
): string {
  return (['post', 'project', 'book'] as const)
    .map((kind) => {
      const count = entries.filter((entry) => entry.kind === kind).length;
      return count > 0 ? `${KIND_LABELS[kind]} ${count}` : '';
    })
    .filter(Boolean)
    .join('、');
}

export function buildBatchCommitMessage(
  entries: readonly BatchChangeEntry[],
): string {
  const summary = summarizeBatchKinds(entries);

  return `content(admin): 批量提交 ${entries.length} 项内容修改${
    summary ? `（${summary}）` : ''
  }`;
}

export function buildBatchConfirmation(
  entries: readonly BatchChangeEntry[],
): string {
  const summary = summarizeBatchKinds(entries);
  const deletionCount = entries.filter(
    (entry) => entry.action === 'delete',
  ).length;

  return `将统一提交 ${entries.length} 项内容修改${
    summary ? `（${summary}）` : ''
  }${deletionCount > 0 ? `，其中待删除 ${deletionCount} 项` : ''}。本次只生成 1 个 Git commit，并触发 1 次 GitHub Actions 部署。继续吗？`;
}
