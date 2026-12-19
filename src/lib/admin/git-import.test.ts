import { describe, expect, it, vi } from 'vitest';
import {
  GitImportError,
  fetchGitHubProjectDetails,
  mapGitHubRepositoryToProject,
  parseGitHubRepositoryUrl,
} from './git-import';

describe('GitHub repository URL parsing', () => {
  it('accepts HTTPS, dot-git, tree links and SSH links', () => {
    expect(parseGitHubRepositoryUrl('https://github.com/wangpeng822/personal-blog')).toEqual({
      owner: 'wangpeng822',
      repo: 'personal-blog',
      canonicalUrl: 'https://github.com/wangpeng822/personal-blog',
      apiPath: '/repos/wangpeng822/personal-blog',
    });
    expect(parseGitHubRepositoryUrl('https://github.com/owner/repo.git/').repo).toBe('repo');
    expect(parseGitHubRepositoryUrl('https://github.com/owner/repo/tree/main').repo).toBe('repo');
    expect(parseGitHubRepositoryUrl('git@github.com:owner/repo.git').repo).toBe('repo');
  });

  it('rejects lookalike hosts, credentials and malformed paths', () => {
    expect(() =>
      parseGitHubRepositoryUrl('https://github.com.evil.example/owner/repo'),
    ).toThrow(GitImportError);
    expect(() =>
      parseGitHubRepositoryUrl('https://user@github.com/owner/repo'),
    ).toThrow(/只支持/);
    expect(() =>
      parseGitHubRepositoryUrl('https://github.com/only-owner'),
    ).toThrow(/owner/);
    expect(() => parseGitHubRepositoryUrl('not a url')).toThrow(GitImportError);
  });
});

describe('GitHub repository import mapping', () => {
  it('maps repository metadata into a safe project draft', () => {
    const imported = mapGitHubRepositoryToProject({
      name: 'netty-lab',
      full_name: 'wangpeng822/netty-lab',
      description: 'Java and Netty network programming experiments with observability.',
      language: 'Java',
      topics: ['java', 'netty', 'Redis'],
      html_url: 'https://github.com/wangpeng822/netty-lab',
      homepage: 'https://example.com/netty-lab',
      created_at: '2024-02-01T00:00:00Z',
      pushed_at: '2026-12-01T12:00:00Z',
      archived: false,
      stargazers_count: 42,
      forks_count: 5,
      license: { spdx_id: 'MIT' },
    });

    expect(imported.data).toMatchObject({
      title: 'netty-lab',
      type: 'open-source',
      year: '2024—2026',
      role: '维护者',
      status: 'live',
      stack: ['Java', 'netty', 'Redis'],
      accent: 'coral',
      draft: true,
      updatedDate: '2026-12-01',
      links: {
        repo: 'https://github.com/wangpeng822/netty-lab',
        demo: 'https://example.com/netty-lab',
      },
    });
    expect(imported.data.highlights.join(' ')).toContain('42 Stars');
    expect(imported.body).toContain('## 技术栈');
    expect(imported.body).toContain('MIT');
    expect(imported.sourceUrl).toBe('https://github.com/wangpeng822/netty-lab');
  });

  it('publishes automatically synced repositories without changing manual imports', () => {
    const repository = {
      name: 'public-demo',
      full_name: 'wangpeng822/public-demo',
      description: 'A public repository synchronized into the project list.',
      language: 'Python',
      topics: ['agent'],
      html_url: 'https://github.com/wangpeng822/public-demo',
      homepage: '',
      created_at: '2025-01-01T00:00:00Z',
      pushed_at: '2026-01-01T00:00:00Z',
      archived: false,
      stargazers_count: 1,
      forks_count: 0,
      license: null,
    };
    const manual = mapGitHubRepositoryToProject(repository);
    const automatic = mapGitHubRepositoryToProject(repository, {
      autoSync: true,
    });

    expect(manual.data.draft).toBe(true);
    expect(manual.body).toContain('请补充项目背景');
    expect(automatic.data.draft).toBe(false);
    expect(automatic.body).toContain('每日更新');
    expect(automatic.body).not.toContain('取消草稿发布');
  });

  it('creates a useful fallback when description is empty and marks archived', () => {
    const imported = mapGitHubRepositoryToProject({
      name: 'python-agent-kit',
      full_name: 'wangpeng822/python-agent-kit',
      description: '',
      language: 'Python',
      topics: [],
      html_url: 'https://github.com/wangpeng822/python-agent-kit',
      homepage: 'javascript:alert(1)',
      created_at: '2022-01-01T00:00:00Z',
      pushed_at: '2023-01-01T00:00:00Z',
      archived: true,
      stargazers_count: 0,
      forks_count: 0,
      license: null,
    });

    expect(imported.data.summary.length).toBeGreaterThanOrEqual(10);
    expect(imported.data.status).toBe('archived');
    expect(imported.data.links?.demo).toBeUndefined();
    expect(imported.data.stack).toEqual(['Python']);
  });
});

describe('GitHub project detail fetcher', () => {
  it('calls only the parsed api.github.com repository path', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          name: 'personal-blog',
          full_name: 'wangpeng822/personal-blog',
          description: 'A personal blog built with Astro and TypeScript.',
          language: 'TypeScript',
          topics: ['astro'],
          html_url: 'https://github.com/wangpeng822/personal-blog',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const imported = await fetchGitHubProjectDetails(
      'https://github.com/wangpeng822/personal-blog.git',
      fetchMock as unknown as typeof fetch,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.github.com/repos/wangpeng822/personal-blog',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(imported.data.links?.repo).toBe(
      'https://github.com/wangpeng822/personal-blog',
    );
  });

  it('maps missing repositories and API limits to clear errors', async () => {
    await expect(
      fetchGitHubProjectDetails(
        'https://github.com/wangpeng822/missing',
        vi.fn(async () => new Response('', { status: 404 })) as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/未找到/);
    await expect(
      fetchGitHubProjectDetails(
        'https://github.com/wangpeng822/limited',
        vi.fn(async () => new Response('', { status: 403 })) as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/请求限制/);
  });
});
