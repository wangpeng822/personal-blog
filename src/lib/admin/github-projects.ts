import type { ProjectData } from './types';

export const GITHUB_PROJECTS_DATA_VERSION = 1;
export const GITHUB_FULL_NAME_PATTERN =
  /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

export interface GithubProjectManagedSnapshot {
  data: ProjectData;
  body: string;
}

export interface GithubProjectSyncRecord {
  id: number;
  fullName: string;
  name: string;
  path: string;
  htmlUrl: string;
  homepage: string;
  managed: GithubProjectManagedSnapshot;
}

export interface GithubProjectSyncState {
  version: 1;
  owner: string;
  syncedAt: string;
  repositories: GithubProjectSyncRecord[];
}

export interface GithubProjectHiddenRecord {
  id: number;
  fullName: string;
}

export interface GithubProjectHiddenState {
  version: 1;
  repositories: GithubProjectHiddenRecord[];
}

export interface GithubProjectSyncSummary {
  owner: string;
  syncedAt: string;
  repositoryCount: number;
}

export interface GithubProjectSyncRequest {
  version: 1;
  requestedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isRepositoryId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function parseJson(source: string, label: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    throw new Error(`${label}不是有效的 JSON。`);
  }
}

export function createEmptyGithubProjectsHiddenState(): GithubProjectHiddenState {
  return {
    version: GITHUB_PROJECTS_DATA_VERSION,
    repositories: [],
  };
}

export function parseGithubProjectsHiddenState(
  source: string | null | undefined,
): GithubProjectHiddenState {
  if (!source?.trim()) {
    return createEmptyGithubProjectsHiddenState();
  }

  const raw = parseJson(source, 'GitHub 项目隐藏名单');

  if (
    !isRecord(raw) ||
    raw.version !== GITHUB_PROJECTS_DATA_VERSION ||
    !Array.isArray(raw.repositories)
  ) {
    throw new Error('GitHub 项目隐藏名单格式无效。');
  }

  const repositories: GithubProjectHiddenRecord[] = [];
  const seen = new Set<number>();

  for (const item of raw.repositories) {
    if (
      !isRecord(item) ||
      !isRepositoryId(item.id) ||
      typeof item.fullName !== 'string' ||
      !GITHUB_FULL_NAME_PATTERN.test(item.fullName)
    ) {
      throw new Error('GitHub 项目隐藏名单中存在无效的仓库记录。');
    }

    if (!seen.has(item.id)) {
      seen.add(item.id);
      repositories.push({
        id: item.id,
        fullName: item.fullName,
      });
    }
  }

  repositories.sort((left, right) => left.id - right.id);

  return {
    version: GITHUB_PROJECTS_DATA_VERSION,
    repositories,
  };
}

export function serializeGithubProjectsHiddenState(
  state: GithubProjectHiddenState,
): string {
  return `${JSON.stringify(state, null, 2)}\n`;
}

export function parseGithubProjectSyncState(
  source: string | null | undefined,
): GithubProjectSyncState | null {
  if (!source?.trim()) {
    return null;
  }

  const raw = parseJson(source, 'GitHub 项目同步状态');

  if (
    !isRecord(raw) ||
    raw.version !== GITHUB_PROJECTS_DATA_VERSION ||
    typeof raw.owner !== 'string' ||
    typeof raw.syncedAt !== 'string' ||
    !Array.isArray(raw.repositories)
  ) {
    throw new Error('GitHub 项目同步状态格式无效。');
  }

  const repositories: GithubProjectSyncRecord[] = [];
  const seen = new Set<number>();

  for (const item of raw.repositories) {
    if (
      !isRecord(item) ||
      !isRepositoryId(item.id) ||
      typeof item.fullName !== 'string' ||
      !GITHUB_FULL_NAME_PATTERN.test(item.fullName) ||
      typeof item.name !== 'string' ||
      typeof item.path !== 'string' ||
      typeof item.htmlUrl !== 'string' ||
      typeof item.homepage !== 'string' ||
      !isRecord(item.managed) ||
      !isRecord(item.managed.data) ||
      typeof item.managed.body !== 'string'
    ) {
      throw new Error('GitHub 项目同步状态中存在无效的仓库记录。');
    }

    if (!seen.has(item.id)) {
      seen.add(item.id);
      repositories.push({
        id: item.id,
        fullName: item.fullName,
        name: item.name,
        path: item.path,
        htmlUrl: item.htmlUrl,
        homepage: item.homepage,
        managed: {
          data: item.managed.data as unknown as ProjectData,
          body: item.managed.body,
        },
      });
    }
  }

  repositories.sort((left, right) => left.id - right.id);

  return {
    version: GITHUB_PROJECTS_DATA_VERSION,
    owner: raw.owner,
    syncedAt: raw.syncedAt,
    repositories,
  };
}

export function serializeGithubProjectSyncState(
  state: GithubProjectSyncState,
): string {
  return `${JSON.stringify(state, null, 2)}\n`;
}

export function summarizeGithubProjectSync(
  source: string | null | undefined,
): GithubProjectSyncSummary | null {
  try {
    const state = parseGithubProjectSyncState(source);

    if (!state) {
      return null;
    }

    return {
      owner: state.owner,
      syncedAt: state.syncedAt,
      repositoryCount: state.repositories.length,
    };
  } catch {
    return null;
  }
}

export function createGithubProjectSyncRequest(
  requestedAt = new Date().toISOString(),
): string {
  const request: GithubProjectSyncRequest = {
    version: GITHUB_PROJECTS_DATA_VERSION,
    requestedAt,
  };

  return `${JSON.stringify(request, null, 2)}\n`;
}
