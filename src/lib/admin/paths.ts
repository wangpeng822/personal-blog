export const PROFILE_PATH = 'src/data/profile.json';
export const ABOUT_PATH = 'src/content/about/about.mdx';

export const POSTS_DIRECTORY = 'src/content/posts';
export const PROJECTS_DIRECTORY = 'src/content/projects';
export const POST_ASSETS_DIRECTORY = 'src/assets/posts';
export const PROJECT_ASSETS_DIRECTORY = 'src/assets/projects';
export const PROFILE_IMAGES_DIRECTORY = 'public/images/profile';

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CONTENT_PATH_PATTERN =
  /^src\/content\/(posts|projects)\/([a-z0-9]+(?:-[a-z0-9]+)*)\.(md|mdx)$/;
export const RASTER_FILENAME_PATTERN =
  /^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?\.(?:png|jpe?g|webp|avif|gif)$/;
export const PROFILE_AVATAR_FILENAME_PATTERN =
  /^[a-z0-9]+(?:[a-z0-9-]*[a-z0-9])?\.(?:png|jpe?g|webp|avif|gif|svg)$/;

export function isValidSlug(value: string): boolean {
  return SLUG_PATTERN.test(value);
}

export function isManagedTextPath(path: string): boolean {
  return (
    path === PROFILE_PATH ||
    path === ABOUT_PATH ||
    CONTENT_PATH_PATTERN.test(path)
  );
}

export function isAllowedImageWritePath(path: string): boolean {
  const targets = [
    [POST_ASSETS_DIRECTORY, RASTER_FILENAME_PATTERN],
    [PROJECT_ASSETS_DIRECTORY, RASTER_FILENAME_PATTERN],
    [PROFILE_IMAGES_DIRECTORY, RASTER_FILENAME_PATTERN],
  ] as const;

  for (const [directory, filenamePattern] of targets) {
    const prefix = `${directory}/`;

    if (path.startsWith(prefix)) {
      const filename = path.slice(prefix.length);
      return !filename.includes('/') && filenamePattern.test(filename);
    }
  }

  return false;
}

export function isAllowedWritePath(path: string): boolean {
  if (path === PROFILE_PATH || path === ABOUT_PATH) {
    return true;
  }

  return CONTENT_PATH_PATTERN.test(path) || isAllowedImageWritePath(path);
}

export function isAllowedProfileAvatarPath(path: string): boolean {
  const prefix = '/images/profile/';

  if (!path.startsWith(prefix)) {
    return false;
  }

  const filename = path.slice(prefix.length);
  return !filename.includes('/') && PROFILE_AVATAR_FILENAME_PATTERN.test(filename);
}

export function isAllowedPostCoverPath(path: string): boolean {
  const prefix = '../../assets/posts/';

  if (!path.startsWith(prefix)) {
    return false;
  }

  const filename = path.slice(prefix.length);
  return !filename.includes('/') && RASTER_FILENAME_PATTERN.test(filename);
}

export function isAllowedProjectCoverPath(path: string): boolean {
  const prefix = '../../assets/projects/';

  if (!path.startsWith(prefix)) {
    return false;
  }

  const filename = path.slice(prefix.length);
  return !filename.includes('/') && RASTER_FILENAME_PATTERN.test(filename);
}
