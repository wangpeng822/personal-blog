import { describe, expect, it } from 'vitest';
import {
  createGithubProjectSyncRequest,
  parseGithubProjectSyncState,
  parseGithubProjectsHiddenState,
  serializeGithubProjectSyncState,
  serializeGithubProjectsHiddenState,
  summarizeGithubProjectSync,
  type GithubProjectSyncState,
} from './github-projects';

describe('GitHub project sync state', () => {
  it('parses, deduplicates and sorts the hidden repository list', () => {
    const parsed = parseGithubProjectsHiddenState(
      JSON.stringify({
        version: 1,
        repositories: [
          { id: 20, fullName: 'owner/twenty' },
          { id: 10, fullName: 'owner/ten' },
          { id: 20, fullName: 'owner/twenty' },
        ],
      }),
    );

    expect(parsed.repositories).toEqual([
      { id: 10, fullName: 'owner/ten' },
      { id: 20, fullName: 'owner/twenty' },
    ]);
    expect(parseGithubProjectsHiddenState(null).repositories).toEqual([]);
    expect(
      parseGithubProjectsHiddenState(
        serializeGithubProjectsHiddenState(parsed),
      ),
    ).toEqual(parsed);
  });

  it('rejects malformed or unsafe hidden repository records', () => {
    expect(() =>
      parseGithubProjectsHiddenState(
        '{"version":1,"repositories":[{"id":1,"fullName":"../escape"}]}',
      ),
    ).toThrow(/无效/);
    expect(() =>
      parseGithubProjectsHiddenState('{"version":2,"repositories":[]}'),
    ).toThrow(/格式无效/);
    expect(() => parseGithubProjectsHiddenState('not json')).toThrow(/JSON/);
  });

  it('round-trips sync snapshots and exposes only safe summary fields', () => {
    const state: GithubProjectSyncState = {
      version: 1,
      owner: 'owner',
      syncedAt: '2026-12-19T03:00:00.000Z',
      repositories: [
        {
          id: 7,
          fullName: 'owner/demo',
          name: 'demo',
          path: 'src/content/projects/demo.mdx',
          htmlUrl: 'https://github.com/owner/demo',
          homepage: '',
          managed: {
            data: {
              title: 'demo',
              summary: 'A generated project summary for testing.',
              type: 'open-source',
              year: '2026',
              role: '维护者',
              status: 'live',
              stack: ['TypeScript'],
              featured: false,
              accent: 'blue',
              linkMode: 'internal',
              highlights: ['主语言：TypeScript'],
              draft: false,
            },
            body: '## 项目概览\n',
          },
        },
      ],
    };
    const source = serializeGithubProjectSyncState(state);

    expect(parseGithubProjectSyncState(source)).toEqual(state);
    expect(summarizeGithubProjectSync(source)).toEqual({
      owner: 'owner',
      syncedAt: '2026-12-19T03:00:00.000Z',
      repositoryCount: 1,
    });
    expect(parseGithubProjectSyncState('')).toBeNull();
    expect(summarizeGithubProjectSync('{"version":1}')).toBeNull();
  });

  it('creates a minimal manual sync request payload', () => {
    const source = createGithubProjectSyncRequest(
      '2026-12-19T05:30:00.000Z',
    );

    expect(JSON.parse(source)).toEqual({
      version: 1,
      requestedAt: '2026-12-19T05:30:00.000Z',
    });
    expect(source.endsWith('\n')).toBe(true);
  });
});
