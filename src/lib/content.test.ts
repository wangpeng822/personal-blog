import { describe, expect, it } from 'vitest';
import {
  getAllTags,
  getAdjacentPosts,
  getFeaturedPosts,
  getPostsByTag,
  getPublishedBooks,
  getPublishedPosts,
  getPublishedProjects,
  getVisibleBooks,
  getVisiblePosts,
  getVisibleProjects,
  sortBooks,
  type BookLike,
  sortProjects,
  type PostLike,
  type ProjectLike,
} from './content';

function makePost(
  id: string,
  pubDate: string,
  overrides: Partial<PostLike['data']> = {},
): PostLike {
  return {
    id,
    data: {
      title: id,
      pubDate: new Date(pubDate),
      tags: ['Engineering'],
      featured: false,
      draft: false,
      ...overrides,
    },
  };
}

function makeProject(
  id: string,
  overrides: Partial<ProjectLike['data']> = {},
): ProjectLike {
  return {
    id,
    data: {
      title: id,
      featured: false,
      draft: false,
      year: '2025',
      ...overrides,
    },
  };
}

function makeBook(
  id: string,
  overrides: Partial<BookLike['data']> = {},
): BookLike {
  return {
    id,
    data: {
      title: id,
      featured: false,
      draft: false,
      year: '2025',
      ...overrides,
    },
  };
}

describe('post helpers', () => {
  const posts = [
    makePost('older', '2026-01-10', { tags: ['Architecture', 'Rust'] }),
    makePost('draft', '2026-03-01', { draft: true }),
    makePost('newer', '2026-03-10', {
      featured: true,
      tags: ['Architecture'],
    }),
    makePost('middle', '2026-02-10', { featured: true }),
  ];

  it('filters drafts and sorts newest first', () => {
    expect(getPublishedPosts(posts).map((post) => post.id)).toEqual([
      'newer',
      'middle',
      'older',
    ]);
  });

  it('includes drafts when explicitly requested for local preview', () => {
    expect(getVisiblePosts(posts, true).map((post) => post.id)).toEqual([
      'newer',
      'draft',
      'middle',
      'older',
    ]);
    const tags = getAllTags(posts, true);
    expect(tags[0]).toMatchObject({
      name: 'Architecture',
      count: 2,
    });
    expect(tags.find((tag) => tag.name === 'Engineering')).toMatchObject({
      count: 2,
    });
    expect(
      getPostsByTag(posts, 'engineering', true).map((post) => post.id),
    ).toEqual(['draft', 'middle']);
  });

  it('can calculate adjacency around a draft during local preview', () => {
    const adjacent = getAdjacentPosts(posts, 'draft', true);
    expect(adjacent.newer?.id).toBe('newer');
    expect(adjacent.older?.id).toBe('middle');
  });

  it('returns featured posts up to the limit', () => {
    expect(getFeaturedPosts(posts, 1).map((post) => post.id)).toEqual(['newer']);
  });

  it('aggregates and filters tags by slug', () => {
    const tags = getAllTags(posts);
    expect(tags[0]).toMatchObject({
      name: 'Architecture',
      slug: 'architecture',
      count: 2,
    });
    expect(getPostsByTag(posts, 'architecture').map((post) => post.id)).toEqual([
      'newer',
      'older',
    ]);
  });

  it('finds newer and older adjacent posts', () => {
    const adjacent = getAdjacentPosts(posts, 'middle');
    expect(adjacent.newer?.id).toBe('newer');
    expect(adjacent.older?.id).toBe('older');
  });
});

describe('project helpers', () => {
  const projects = [
    makeProject('regular-new', { year: '2026' }),
    makeProject('featured-second', { featured: true, order: 2, year: '2026' }),
    makeProject('featured-first', { featured: true, order: 1, year: '2024' }),
    makeProject('hidden', { featured: true, order: 0, draft: true }),
    makeProject('regular-old', { year: '2023' }),
  ];

  it('filters drafts and sorts by featured, order and year', () => {
    expect(getPublishedProjects(projects).map((project) => project.id)).toEqual([
      'featured-first',
      'featured-second',
      'regular-new',
      'regular-old',
    ]);
  });

  it('includes draft projects when explicitly requested for local preview', () => {
    expect(getVisibleProjects(projects, true)[0]?.id).toBe('hidden');
  });

  it('sorts featured projects by order without mutating the input', () => {
    const sorted = sortProjects(projects);
    expect(sorted[0]?.id).toBe('hidden');
    expect(projects[0]?.id).toBe('regular-new');
  });
});

describe('book helpers', () => {
  const books = [
    makeBook('regular-new', { year: '2026' }),
    makeBook('featured-second', { featured: true, order: 2, year: '2026' }),
    makeBook('featured-first', { featured: true, order: 1, year: '2024' }),
    makeBook('hidden', { featured: true, order: 0, draft: true }),
    makeBook('regular-old', { year: '2023' }),
  ];

  it('filters drafts and sorts books by featured, order and year', () => {
    expect(getPublishedBooks(books).map((book) => book.id)).toEqual([
      'featured-first',
      'featured-second',
      'regular-new',
      'regular-old',
    ]);
  });

  it('includes draft books for local preview and never mutates input', () => {
    expect(getVisibleBooks(books, true)[0]?.id).toBe('hidden');
    expect(sortBooks(books)[0]?.id).toBe('hidden');
    expect(books[0]?.id).toBe('regular-new');
  });
});
