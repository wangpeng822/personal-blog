import { calculateReadingTime, slugify } from './text';

export interface PostLike {
  id: string;
  body?: string;
  data: {
    title: string;
    pubDate: Date;
    updatedDate?: Date;
    tags: string[];
    featured: boolean;
    draft: boolean;
  };
}

export interface ProjectLike {
  id: string;
  data: {
    title: string;
    featured: boolean;
    draft: boolean;
    order?: number;
    year: string;
    updatedDate?: Date;
  };
}

export interface BookLike {
  id: string;
  data: {
    title: string;
    featured: boolean;
    draft: boolean;
    order?: number;
    year?: string;
    updatedDate?: Date;
  };
}

export interface TagSummary {
  name: string;
  slug: string;
  count: number;
}

function timestamp(value: Date | undefined): number {
  return value ? value.getTime() : 0;
}

function leadingYear(value: string | undefined): number {
  const match = String(value).match(/\d{4}/);
  return match ? Number(match[0]) : 0;
}

export function sortPostsByDate<T extends PostLike>(posts: readonly T[]): T[] {
  return [...posts].sort((first, second) => {
    const dateDelta =
      timestamp(second.data.pubDate) - timestamp(first.data.pubDate);
    return dateDelta !== 0 ? dateDelta : first.id.localeCompare(second.id);
  });
}

export function getPublishedPosts<T extends PostLike>(posts: readonly T[]): T[] {
  return getVisiblePosts(posts);
}

export function getVisiblePosts<T extends PostLike>(
  posts: readonly T[],
  includeDrafts = false,
): T[] {
  const visiblePosts = includeDrafts
    ? posts
    : posts.filter((post) => !post.data.draft);

  return sortPostsByDate(visiblePosts);
}

export function getFeaturedPosts<T extends PostLike>(
  posts: readonly T[],
  limit = 3,
  includeDrafts = false,
): T[] {
  return getVisiblePosts(posts, includeDrafts)
    .filter((post) => post.data.featured)
    .slice(0, limit);
}

export function getReadingTime(post: Pick<PostLike, 'body'>): number {
  return calculateReadingTime(post.body ?? '');
}

export function getPostsByTag<T extends PostLike>(
  posts: readonly T[],
  tagSlug: string,
  includeDrafts = false,
): T[] {
  return getVisiblePosts(posts, includeDrafts).filter((post) =>
    post.data.tags.some((tag) => slugify(tag) === tagSlug),
  );
}

export function getAllTags<T extends PostLike>(
  posts: readonly T[],
  includeDrafts = false,
): TagSummary[] {
  const tagMap = new Map<string, TagSummary>();

  for (const post of getVisiblePosts(posts, includeDrafts)) {
    for (const tag of post.data.tags) {
      const slug = slugify(tag);
      const existing = tagMap.get(slug);

      if (existing) {
        existing.count += 1;
      } else {
        tagMap.set(slug, { name: tag, slug, count: 1 });
      }
    }
  }

  return [...tagMap.values()].sort((first, second) => {
    const countDelta = second.count - first.count;
    return countDelta !== 0 ? countDelta : first.name.localeCompare(second.name);
  });
}

export function getAdjacentPosts<T extends PostLike>(
  posts: readonly T[],
  currentId: string,
  includeDrafts = false,
): { newer?: T; older?: T } {
  const orderedPosts = getVisiblePosts(posts, includeDrafts);
  const currentIndex = orderedPosts.findIndex((post) => post.id === currentId);

  if (currentIndex === -1) {
    return {};
  }

  return {
    newer: orderedPosts[currentIndex - 1],
    older: orderedPosts[currentIndex + 1],
  };
}

export function sortProjects<T extends ProjectLike>(
  projects: readonly T[],
): T[] {
  return [...projects].sort((first, second) => {
    if (first.data.featured !== second.data.featured) {
      return first.data.featured ? -1 : 1;
    }

    const firstOrder = first.data.order ?? Number.MAX_SAFE_INTEGER;
    const secondOrder = second.data.order ?? Number.MAX_SAFE_INTEGER;

    if (firstOrder !== secondOrder) {
      return firstOrder - secondOrder;
    }

    const yearDelta =
      leadingYear(second.data.year) - leadingYear(first.data.year);
    if (yearDelta !== 0) {
      return yearDelta;
    }

    const updatedDelta =
      timestamp(second.data.updatedDate) - timestamp(first.data.updatedDate);
    return updatedDelta !== 0
      ? updatedDelta
      : first.data.title.localeCompare(second.data.title);
  });
}

export function getPublishedProjects<T extends ProjectLike>(
  projects: readonly T[],
): T[] {
  return getVisibleProjects(projects);
}

export function getVisibleProjects<T extends ProjectLike>(
  projects: readonly T[],
  includeDrafts = false,
): T[] {
  const visibleProjects = includeDrafts
    ? projects
    : projects.filter((project) => !project.data.draft);

  return sortProjects(visibleProjects);
}

export function sortBooks<T extends BookLike>(books: readonly T[]): T[] {
  return [...books].sort((first, second) => {
    if (first.data.featured !== second.data.featured) {
      return first.data.featured ? -1 : 1;
    }

    const firstOrder = first.data.order ?? Number.MAX_SAFE_INTEGER;
    const secondOrder = second.data.order ?? Number.MAX_SAFE_INTEGER;

    if (firstOrder !== secondOrder) {
      return firstOrder - secondOrder;
    }

    const yearDelta =
      leadingYear(second.data.year) - leadingYear(first.data.year);
    if (yearDelta !== 0) {
      return yearDelta;
    }

    const updatedDelta =
      timestamp(second.data.updatedDate) - timestamp(first.data.updatedDate);
    return updatedDelta !== 0
      ? updatedDelta
      : first.data.title.localeCompare(second.data.title);
  });
}

export function getPublishedBooks<T extends BookLike>(
  books: readonly T[],
): T[] {
  return getVisibleBooks(books);
}

export function getVisibleBooks<T extends BookLike>(
  books: readonly T[],
  includeDrafts = false,
): T[] {
  const visibleBooks = includeDrafts
    ? books
    : books.filter((book) => !book.data.draft);

  return sortBooks(visibleBooks);
}
