import profileData from './profile.json';

export type SocialIcon = 'github' | 'x' | 'mail' | 'rss';

export interface SocialLink {
  label: string;
  url: string;
  icon: SocialIcon;
  handle?: string;
}

export interface TimelineItem {
  period: string;
  title: string;
  organization: string;
  description: string;
}

export interface FocusItem {
  label: string;
  value: string;
}

export interface ProfileData {
  name: string;
  englishName: string;
  initials: string;
  role: string;
  location: string;
  timezone: string;
  availability: string;
  since: string;
  email: string;
  avatar: string;
  shortBio: string;
  heroBio: string;
  aboutLead: string;
  aboutBio: string;
  skills: string[];
  focus: FocusItem[];
  timeline: TimelineItem[];
  socials: SocialLink[];
}

export const profile = profileData as unknown as ProfileData;

export const externalSocials = profile.socials.filter((social) =>
  social.url.startsWith('http'),
);
