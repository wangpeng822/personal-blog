import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { mapGitHubRepositoryToProject } from '../src/lib/admin/git-import.ts';
import {
  GITHUB_FULL_NAME_PATTERN,
  GITHUB_PROJECTS_DATA_VERSION,
  parseGithubProjectSyncState,
  parseGithubProjectsHiddenState,
  serializeGithubProjectSyncState,
} from '../src/lib/admin/github-projects.ts';
import {
  parseMarkdownDocument,
  serializeMarkdownDocument,
} from '../src/lib/admin/mdx.ts';
import {
  GITHUB_PROJECTS_HIDDEN_PATH,
  GITHUB_PROJECTS_STATE_PATH,
  PROJECTS_DIRECTORY,
  SLUG_PATTERN,
} from '../src/lib/admin/paths.ts';

const AUTO_MANAGED_FIELDS = [
  'title',
  'summary',
  'type',
  'year',
  'role',
  'status',
  'stack',
  'featured',
  'accent',
  'linkMode',
  'highlights',
  'updatedDate',
  'draft',
];
const PROJECT_PATH_PATTERN =
  /^src\/content\/projects\/([a-z0-9]+(?:-[a-z0-9]+)*)\.(?:md|mdx)$/;
const MAX_REPOSITORY_PAGES = 20;

function projectPath(slug) {
  return `${PROJECTS_DIRECTORY}/${slug}.mdx`;
}

function normalizeBody(value) {
  return value.replace(/\r\n?/g, '\n').trim();
}

function repositoryIdentity(data) {
  const id = data?.githubRepoId;
  const fullName = data?.githubFullName;

  if (
    data?.githubAutoSync !== true ||
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof fullName !== 'string' ||
    !GITHUB_FULL_NAME_PATTERN.test(fullName)
  ) {
    return null;
  }

  return { id, fullName };
}

function slugifyRepositoryName(name, id) {
  let slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-');

  if (!slug) {
    slug = `repo-${id}`;
  }

  if (slug.length > 64) {
    slug = slug.slice(0, 64).replace(/-+$/g, '');
  }

  return SLUG_PATTERN.test(slug) ? slug : `repo-${id}`;
}

function allocateProjectPath(repository, claimedPaths, claimedSlugs) {
  const base = slugifyRepositoryName(repository.name, repository.id);
  let slug = base;

  if (
    claimedSlugs.has(slug) ||
    claimedPaths.has(projectPath(slug))
  ) {
    slug = `${base}-${repository.id}`;
  }

  let candidate = projectPath(slug);
  let suffix = 2;

  while (claimedPaths.has(candidate)) {
    slug = `${base}-${repository.id}-${suffix}`;
    candidate = projectPath(slug);
    suffix += 1;
  }

  claimedPaths.add(candidate);
  claimedSlugs.add(slug);
  return candidate;
}

function claimExistingPath(path, claimedPaths, claimedSlugs) {
  const match = PROJECT_PATH_PATTERN.exec(path);

  if (
    !match ||
    claimedPaths.has(path) ||
    claimedSlugs.has(match[1])
  ) {
    return false;
  }

  claimedPaths.add(path);
  claimedSlugs.add(match[1]);
  return true;
}

function buildManagedProject(repository) {
  const imported = mapGitHubRepositoryToProject(repository, {
    autoSync: true,
  });

  return {
    data: {
      ...imported.data,
      githubRepoId: repository.id,
      githubFullName: repository.full_name,
      githubAutoSync: true,
    },
    body: imported.body,
  };
}

function mergeLinks(currentLinks, previousLinks, nextLinks) {
  const links = { ...(currentLinks ?? {}) };

  if (nextLinks?.repo) {
    links.repo = nextLinks.repo;
  }

  for (const key of ['demo', 'primary', 'article']) {
    if (key === 'repo') {
      continue;
    }

    const currentValue = currentLinks?.[key];
    const previousValue = previousLinks?.[key];
    const nextValue = nextLinks?.[key];
    const currentHas = Object.hasOwn(currentLinks ?? {}, key);
    const previousHas = Object.hasOwn(previousLinks ?? {}, key);
    const untouched =
      currentHas === previousHas &&
      (!currentHas || isDeepStrictEqual(currentValue, previousValue));

    if (!untouched) {
      continue;
    }

    if (nextValue) {
      links[key] = nextValue;
    } else {
      delete links[key];
    }
  }

  return links;
}

export function mergeGeneratedProject({
  existingData,
  existingBody,
  previousManaged,
  nextManaged,
}) {
  if (!existingData || !previousManaged) {
    const baseData = existingData ?? nextManaged.data;
    return {
      data: {
        ...baseData,
        links: mergeLinks(
          baseData.links,
          previousManaged?.data.links,
          nextManaged.data.links,
        ),
        githubRepoId: nextManaged.data.githubRepoId,
        githubFullName: nextManaged.data.githubFullName,
        githubAutoSync: true,
      },
      body: existingBody ?? nextManaged.body,
    };
  }

  const data = structuredClone(existingData);

  for (const field of AUTO_MANAGED_FIELDS) {
    const currentValue = data[field];
    const previousValue = previousManaged.data[field];
    const currentHas = Object.hasOwn(data, field);
    const previousHas = Object.hasOwn(previousManaged.data, field);
    const untouched =
      currentHas === previousHas &&
      (!currentHas || isDeepStrictEqual(currentValue, previousValue));

    if (!untouched) {
      continue;
    }

    if (Object.hasOwn(nextManaged.data, field)) {
      data[field] = structuredClone(nextManaged.data[field]);
    } else {
      delete data[field];
    }
  }

  data.links = mergeLinks(
    existingData.links,
    previousManaged.data.links,
    nextManaged.data.links,
  );
  data.githubRepoId = nextManaged.data.githubRepoId;
  data.githubFullName = nextManaged.data.githubFullName;
  data.githubAutoSync = true;

  const body =
    normalizeBody(existingBody ?? '') ===
    normalizeBody(previousManaged.body)
      ? nextManaged.body
      : (existingBody ?? nextManaged.body);

  return { data, body };
}

export function planGithubProjectsSync({
  owner,
  repositories,
  existingFiles,
  previousStateSource,
  hiddenStateSource,
  now = new Date().toISOString(),
}) {
  const previousState = parseGithubProjectSyncState(previousStateSource);
  const hidden = parseGithubProjectsHiddenState(hiddenStateSource);
  const hiddenIds = new Set(hidden.repositories.map((item) => item.id));
  const previousById = new Map(
    (previousState?.repositories ?? []).map((item) => [item.id, item]),
  );
  const sortedRepositories = [...repositories].sort(
    (left, right) => left.id - right.id,
  );

  for (const repository of sortedRepositories) {
    if (
      typeof repository.id !== 'number' ||
      !Number.isSafeInteger(repository.id) ||
      repository.id <= 0 ||
      typeof repository.name !== 'string' ||
      typeof repository.full_name !== 'string' ||
      !GITHUB_FULL_NAME_PATTERN.test(repository.full_name)
    ) {
      throw new Error('GitHub API 返回了无效的仓库记录。');
    }
  }

  const existingEntries = [...existingFiles.entries()]
    .filter(([path]) => /\.(?:md|mdx)$/i.test(path))
    .map(([path, source]) => {
      try {
        const document = parseMarkdownDocument(source);
        return {
          path,
          source,
          document,
          identity: repositoryIdentity(document.data),
        };
      } catch {
        return {
          path,
          source,
          document: null,
          identity: null,
        };
      }
    });
  const manualEntries = existingEntries.filter((entry) => !entry.identity);
  const automaticEntries = existingEntries.filter((entry) => entry.identity);
  const claimedPaths = new Set(manualEntries.map((entry) => entry.path));
  const claimedSlugs = new Set(
    manualEntries.flatMap((entry) => {
      const match = PROJECT_PATH_PATTERN.exec(entry.path);
      return match ? [match[1]] : [];
    }),
  );
  const writes = new Map();
  const deletes = new Set();
  const handledAutomaticPaths = new Set();
  const records = [];
  const currentIds = new Set(sortedRepositories.map((repository) => repository.id));

  for (const repository of sortedRepositories) {
    const previous = previousById.get(repository.id);
    const automaticEntry = automaticEntries.find(
      (entry) => entry.identity.id === repository.id,
    );
    const nextManaged = buildManagedProject(repository);
    let path = null;

    for (const candidate of [automaticEntry?.path, previous?.path]) {
      if (
        candidate &&
        claimExistingPath(candidate, claimedPaths, claimedSlugs)
      ) {
        path = candidate;
        break;
      }
    }

    if (!path) {
      path = allocateProjectPath(repository, claimedPaths, claimedSlugs);
    }

    const currentEntry =
      automaticEntry?.path === path ? automaticEntry : null;

    if (currentEntry) {
      handledAutomaticPaths.add(path);
    }

    if (hiddenIds.has(repository.id)) {
      if (currentEntry) {
        deletes.add(path);
      }
    } else {
      const merged = mergeGeneratedProject({
        existingData: currentEntry?.document?.data,
        existingBody: currentEntry?.document?.body,
        previousManaged: previous?.managed,
        nextManaged,
      });
      const source = serializeMarkdownDocument(merged.data, merged.body);

      if (!currentEntry || source !== currentEntry.source) {
        writes.set(path, source);
      }
    }

    records.push({
      id: repository.id,
      fullName: repository.full_name,
      name: repository.name,
      path,
      htmlUrl: repository.html_url,
      homepage: typeof repository.homepage === 'string' ? repository.homepage : '',
      managed: nextManaged,
    });
  }

  for (const entry of automaticEntries) {
    if (
      !handledAutomaticPaths.has(entry.path) &&
      (!currentIds.has(entry.identity.id) ||
        entry.path !== records.find((record) => record.id === entry.identity.id)?.path)
    ) {
      deletes.add(entry.path);
    }
  }

  const stateChanged =
    !previousState ||
    previousState.owner !== owner ||
    !isDeepStrictEqual(previousState.repositories, records) ||
    writes.size > 0 ||
    deletes.size > 0;
  const state = {
    version: GITHUB_PROJECTS_DATA_VERSION,
    owner,
    syncedAt: stateChanged ? now : previousState.syncedAt,
    repositories: records,
  };

  return {
    state,
    stateChanged,
    writes,
    deletes: [...deletes].sort(),
  };
}

function resolveOwner() {
  if (process.env.GITHUB_OWNER?.trim()) {
    return process.env.GITHUB_OWNER.trim();
  }

  if (process.env.GITHUB_REPOSITORY?.includes('/')) {
    return process.env.GITHUB_REPOSITORY.split('/')[0];
  }

  const remote = execFileSync('git', ['remote', 'get-url', 'origin'], {
    encoding: 'utf8',
  }).trim();
  const match = /github\.com[/:]([^/]+)\/[^/]+?(?:\.git)?$/.exec(remote);

  if (!match) {
    throw new Error('无法从 Git 远程地址确定 GitHub 用户名，请设置 GITHUB_OWNER。');
  }

  return match[1];
}

async function fetchPublicRepositories(owner, token) {
  const repositories = [];

  for (let page = 1; page <= MAX_REPOSITORY_PAGES; page += 1) {
    const url = new URL(`https://api.github.com/users/${owner}/repos`);
    url.searchParams.set('type', 'owner');
    url.searchParams.set('sort', 'updated');
    url.searchParams.set('per_page', '100');
    url.searchParams.set('page', String(page));
    const response = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'personal-blog-project-sync',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    if (!response.ok) {
      const detail = await response.text();
      throw new Error(
        `读取 GitHub 公共仓库失败（${response.status}）：${detail.slice(0, 300)}`,
      );
    }

    const batch = await response.json();

    if (!Array.isArray(batch)) {
      throw new Error('GitHub API 返回的仓库列表格式无效。');
    }

    repositories.push(
      ...batch.filter(
        (repository) =>
          repository?.private !== true &&
          repository?.owner?.login?.toLowerCase() === owner.toLowerCase(),
      ),
    );

    if (batch.length < 100) {
      break;
    }
  }

  return repositories;
}

function readOptionalFile(path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function readProjectFiles(root) {
  const directory = join(root, PROJECTS_DIRECTORY);
  const files = new Map();

  if (!existsSync(directory)) {
    return files;
  }

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isFile() && /\.(?:md|mdx)$/i.test(entry.name)) {
      files.set(
        `${PROJECTS_DIRECTORY}/${entry.name}`,
        readFileSync(join(directory, entry.name), 'utf8'),
      );
    }
  }

  return files;
}

function applyPlan(root, plan) {
  for (const [path, source] of plan.writes) {
    const absolutePath = join(root, path);
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, source, 'utf8');
  }

  for (const path of plan.deletes) {
    const absolutePath = join(root, path);
    if (existsSync(absolutePath)) {
      unlinkSync(absolutePath);
    }
  }

  if (plan.stateChanged) {
    const statePath = join(root, GITHUB_PROJECTS_STATE_PATH);
    mkdirSync(dirname(statePath), { recursive: true });
    writeFileSync(
      statePath,
      serializeGithubProjectSyncState(plan.state),
      'utf8',
    );
  }
}

async function main() {
  const root = process.cwd();
  const owner = resolveOwner();
  const repositories = await fetchPublicRepositories(
    owner,
    process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
  );
  const plan = planGithubProjectsSync({
    owner,
    repositories,
    existingFiles: readProjectFiles(root),
    previousStateSource: readOptionalFile(
      join(root, GITHUB_PROJECTS_STATE_PATH),
    ),
    hiddenStateSource: readOptionalFile(
      join(root, GITHUB_PROJECTS_HIDDEN_PATH),
    ),
  });

  applyPlan(root, plan);
  console.log(
    `GitHub 项目同步完成：@${owner} 共 ${repositories.length} 个公开仓库，写入 ${plan.writes.size} 个，删除 ${plan.deletes.length} 个，状态发生变化 ${plan.stateChanged ? '是' : '否'}。`,
  );
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';

if (invokedPath === fileURLToPath(import.meta.url)) {
  await main();
}
