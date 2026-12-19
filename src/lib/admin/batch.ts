import type { CommitChange } from './types';
import {
  parseGithubProjectsHiddenState,
  serializeGithubProjectsHiddenState,
  type GithubProjectHiddenState,
} from './github-projects';
import { ValidationError } from './validation';

export type BatchEntryKind = 'post' | 'project' | 'book';
export type BatchEntryAction = 'put' | 'delete';
export type BatchVisibilityAction = 'hide' | 'show';

export interface BatchChangeEntry {
  key: string;
  kind: BatchEntryKind;
  action: BatchEntryAction;
  path: string;
  title: string;
  changes: CommitChange[];
  visibilityAction?: BatchVisibilityAction;
}

export interface GithubRepositoryBatchReference {
  id: number;
  fullName: string;
}

export interface GithubProjectBatchEntry {
  kind: BatchEntryKind;
  action: BatchEntryAction;
  githubRepository?: GithubRepositoryBatchReference;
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
  const hideCount = entries.filter(
    (entry) => entry.action === 'put' && entry.visibilityAction === 'hide',
  ).length;
  const showCount = entries.filter(
    (entry) => entry.action === 'put' && entry.visibilityAction === 'show',
  ).length;
  const details = [
    hideCount > 0 ? `隐藏 ${hideCount} 项` : '',
    showCount > 0 ? `恢复显示 ${showCount} 项` : '',
    deletionCount > 0 ? `待删除 ${deletionCount} 项` : '',
  ].filter(Boolean);

  return `将统一提交 ${entries.length} 项内容修改${
    summary ? `（${summary}）` : ''
  }${details.length > 0 ? `，其中${details.join('、')}` : ''}。本次只生成 1 个 Git commit，并触发 1 次 GitHub Actions 部署。继续吗？`;
}

export function buildGithubProjectsHiddenUpdate(
  existingSource: string | null | undefined,
  entries: readonly GithubProjectBatchEntry[],
): string | null {
  const deletedRepositories = entries.flatMap((entry) =>
    entry.kind === 'project' &&
    entry.action === 'delete' &&
    entry.githubRepository
      ? [entry.githubRepository]
      : [],
  );

  if (deletedRepositories.length === 0) {
    return null;
  }

  const hidden = parseGithubProjectsHiddenState(existingSource);
  const byId = new Map(
    hidden.repositories.map((repository) => [repository.id, repository]),
  );
  let changed = false;

  for (const repository of deletedRepositories) {
    const existing = byId.get(repository.id);

    if (!existing || existing.fullName !== repository.fullName) {
      byId.set(repository.id, {
        id: repository.id,
        fullName: repository.fullName,
      });
      changed = true;
    }
  }

  if (!changed) {
    return null;
  }

  const next: GithubProjectHiddenState = {
    version: 1,
    repositories: [...byId.values()].sort((left, right) => left.id - right.id),
  };

  return serializeGithubProjectsHiddenState(next);
}
