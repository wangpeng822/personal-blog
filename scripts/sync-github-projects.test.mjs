import { describe, expect, it } from 'vitest';
import { parseMarkdownDocument, serializeMarkdownDocument } from '../src/lib/admin/mdx.ts';
import { planGithubProjectsSync } from './sync-github-projects.mjs';

const NOW = '2026-12-19T03:00:00.000Z';

function repository(overrides = {}) {
  const name = overrides.name ?? 'sample-project';
  return {
    id: 101,
    name,
    full_name: `owner/${name}`,
    description: 'Public repository description with enough detail.',
    homepage: 'https://example.com/sample',
    language: 'Python',
    topics: ['agent', 'automation'],
    html_url: `https://github.com/owner/${name}`,
    created_at: '2025-01-02T00:00:00Z',
    pushed_at: '2026-12-18T00:00:00Z',
    archived: false,
    stargazers_count: 12,
    forks_count: 2,
    license: { spdx_id: 'MIT' },
    ...overrides,
  };
}

function stateSource(plan) {
  return JSON.stringify(plan.state);
}

describe('GitHub public project sync planning', () => {
  it('creates published MDX projects and is idempotent on the next run', () => {
    const first = planGithubProjectsSync({
      owner: 'owner',
      repositories: [
        repository(),
        repository({
          id: 102,
          name: 'backend-notes',
          full_name: 'owner/backend-notes',
          html_url: 'https://github.com/owner/backend-notes',
          language: 'Java',
          topics: ['redis'],
        }),
      ],
      existingFiles: new Map(),
      previousStateSource: null,
      hiddenStateSource: null,
      now: NOW,
    });

    expect(first.stateChanged).toBe(true);
    expect(first.state.syncedAt).toBe(NOW);
    expect(first.writes.size).toBe(2);
    expect(first.deletes).toEqual([]);
    const samplePath = 'src/content/projects/sample-project.mdx';
    const sampleSource = first.writes.get(samplePath);
    const sample = parseMarkdownDocument(sampleSource);
    expect(sample.data).toMatchObject({
      title: 'sample-project',
      draft: false,
      githubRepoId: 101,
      githubFullName: 'owner/sample-project',
      githubAutoSync: true,
      links: {
        repo: 'https://github.com/owner/sample-project',
        demo: 'https://example.com/sample',
      },
    });

    const second = planGithubProjectsSync({
      owner: 'owner',
      repositories: [
        repository(),
        repository({
          id: 102,
          name: 'backend-notes',
          full_name: 'owner/backend-notes',
          html_url: 'https://github.com/owner/backend-notes',
          language: 'Java',
          topics: ['redis'],
        }),
      ],
      existingFiles: first.writes,
      previousStateSource: stateSource(first),
      hiddenStateSource: null,
      now: '2026-12-20T03:00:00.000Z',
    });

    expect(second.stateChanged).toBe(false);
    expect(second.state.syncedAt).toBe(NOW);
    expect(second.writes.size).toBe(0);
    expect(second.deletes).toEqual([]);
  });

  it('updates repository URLs and untouched metadata while preserving manual edits', () => {
    const first = planGithubProjectsSync({
      owner: 'owner',
      repositories: [repository()],
      existingFiles: new Map(),
      previousStateSource: null,
      hiddenStateSource: null,
      now: NOW,
    });
    const path = 'src/content/projects/sample-project.mdx';
    const original = parseMarkdownDocument(first.writes.get(path));
    const editedData = {
      ...original.data,
      title: '我修改过的项目名称',
      summary: '这是后台手动修改后的项目简介，长度符合要求。',
      draft: true,
    };
    delete editedData.links.demo;
    const editedSource = serializeMarkdownDocument(
      editedData,
      '## 我的手写正文\n\n这部分不能被每日同步覆盖。',
    );
    const next = planGithubProjectsSync({
      owner: 'owner',
      repositories: [
        repository({
          name: 'renamed-repository',
          full_name: 'owner/renamed-repository',
          html_url: 'https://github.com/owner/renamed-repository',
          homepage: 'https://new.example.com/project',
          description: 'Updated repository description from GitHub.',
          stargazers_count: 99,
        }),
      ],
      existingFiles: new Map([[path, editedSource]]),
      previousStateSource: stateSource(first),
      hiddenStateSource: null,
      now: '2026-12-20T03:00:00.000Z',
    });
    const updated = parseMarkdownDocument(next.writes.get(path));

    expect(updated.data.title).toBe('我修改过的项目名称');
    expect(updated.data.summary).toBe('这是后台手动修改后的项目简介，长度符合要求。');
    expect(updated.data.draft).toBe(true);
    expect(updated.data.links.repo).toBe(
      'https://github.com/owner/renamed-repository',
    );
    expect(updated.data.links.demo).toBeUndefined();
    expect(updated.data.githubFullName).toBe('owner/renamed-repository');
    expect(updated.data.highlights.join(' ')).toContain('99 Stars');
    expect(updated.body).toContain('我的手写正文');
    expect(next.state.syncedAt).toBe('2026-12-20T03:00:00.000Z');
  });

  it('deletes hidden public repositories and keeps them suppressed on later runs', () => {
    const first = planGithubProjectsSync({
      owner: 'owner',
      repositories: [repository()],
      existingFiles: new Map(),
      previousStateSource: null,
      hiddenStateSource: null,
      now: NOW,
    });
    const path = 'src/content/projects/sample-project.mdx';
    const hiddenState = {
      version: 1,
      repositories: [{ id: 101, fullName: 'owner/sample-project' }],
    };
    const hiddenRun = planGithubProjectsSync({
      owner: 'owner',
      repositories: [repository()],
      existingFiles: first.writes,
      previousStateSource: stateSource(first),
      hiddenStateSource: JSON.stringify(hiddenState),
      now: NOW,
    });

    expect(hiddenRun.deletes).toEqual([path]);
    expect(hiddenRun.writes.size).toBe(0);

    const nextRun = planGithubProjectsSync({
      owner: 'owner',
      repositories: [repository()],
      existingFiles: new Map(),
      previousStateSource: stateSource(first),
      hiddenStateSource: JSON.stringify(hiddenState),
      now: '2026-12-20T03:00:00.000Z',
    });

    expect(nextRun.writes.size).toBe(0);
    expect(nextRun.deletes).toEqual([]);
    expect(nextRun.stateChanged).toBe(false);
  });

  it('allocates a safe path when a manual project already owns the slug', () => {
    const manualPath = 'src/content/projects/sample-project.mdx';
    const manualSource = '---\ntitle: 手动项目\n---\n\n手动维护。\n';
    const plan = planGithubProjectsSync({
      owner: 'owner',
      repositories: [repository()],
      existingFiles: new Map([[manualPath, manualSource]]),
      previousStateSource: null,
      hiddenStateSource: null,
      now: NOW,
    });

    expect(plan.deletes).toEqual([]);
    expect(plan.writes.has(manualPath)).toBe(false);
    expect(plan.writes.has('src/content/projects/sample-project-101.mdx')).toBe(true);
    expect(plan.state.repositories[0].path).toBe(
      'src/content/projects/sample-project-101.mdx',
    );
  });

  it('removes stale automatic files but never deletes unmanaged project files', () => {
    const stalePath = 'src/content/projects/old-auto.mdx';
    const manualPath = 'src/content/projects/manual.mdx';
    const staleSource = '---\ntitle: Old Auto\ngithubAutoSync: true\ngithubRepoId: 999\ngithubFullName: owner/old-auto\n---\n\nOld.\n';
    const manualSource = '---\ntitle: Manual\n---\n\nManual.\n';
    const plan = planGithubProjectsSync({
      owner: 'owner',
      repositories: [repository()],
      existingFiles: new Map([
        [stalePath, staleSource],
        [manualPath, manualSource],
      ]),
      previousStateSource: null,
      hiddenStateSource: null,
      now: NOW,
    });

    expect(plan.deletes).toContain(stalePath);
    expect(plan.deletes).not.toContain(manualPath);
    expect(plan.writes.has(manualPath)).toBe(false);
  });
});
