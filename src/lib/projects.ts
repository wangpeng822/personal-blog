export type ProjectType = 'product' | 'open-source' | 'experiment' | 'client';
export type ProjectStatus = 'live' | 'building' | 'archived';
export type ProjectAccent = 'blue' | 'lime' | 'coral' | 'lavender' | 'ink';
export type ProjectLinkMode = 'internal' | 'external';

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  product: '产品',
  'open-source': '开源项目',
  experiment: '实验项目',
  client: '合作项目',
};

export const PROJECT_TYPE_EN_LABELS: Record<ProjectType, string> = {
  product: 'PRODUCT',
  'open-source': 'OPEN SOURCE',
  experiment: 'EXPERIMENT',
  client: 'CLIENT WORK',
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  live: '已上线',
  building: '持续构建',
  archived: '已归档',
};
