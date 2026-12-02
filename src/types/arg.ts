export type NodeType = 'trailhead' | 'lore' | 'puzzle' | 'hive' | 'climax';

export type MatrixCategory = 'web' | 'telephony' | 'print' | 'physical' | 'cipher';

export type MilestoneStatus = 'planned' | 'staged' | 'live' | 'solved';

export type MiniGameKind = 'frequency' | 'hexgrid' | 'terminal';

export interface ArgAsset {
  id: string;
  name: string;
  kind: 'image' | 'audio' | 'video';
  url: string;
  source: 'local' | 'drive' | 'github' | 'tts' | 'connector' | 'url';
  mimeType?: string;
  sizeLabel?: string;
  linkedNodeId?: string;
  createdAt: string;
  notes?: string;
}

export interface ArgNode {
  id: string;
  type: NodeType;
  title: string;
  channel: string;
  desc: string;
  solution: string;
  solutionHash?: string;
  solutionSalt?: string;
  isHashed?: boolean;
  encryptedNotes?: string;
  x: number;
  y: number;
  next: string[];
  imgQuery?: string;
  imageUrl?: string;
  audio?: string;
  videoUrl?: string;
  matrix: MatrixCategory;
  status?: MilestoneStatus;
  assignee?: string;
  miniGame?: MiniGameKind;
  _duration?: number;
  _startTime?: number;
}

export interface TimelineEvent {
  id: string;
  nodeId: string;
  title: string;
  channel: string;
  owner: string;
  status: MilestoneStatus;
  scheduledAt: string;
  updatedAt: string;
  progressPct: number;
  notes: string;
}

export interface SocialDispatch {
  id: string;
  author: string;
  handle: string;
  platform: 'Discord' | 'Reddit' | 'Bluesky' | 'X' | 'Puppetmaster';
  content: string;
  linkedNodeId?: string;
  engagementCount: number;
  pinned?: boolean;
  timestamp: string;
}

export interface PushNotificationItem {
  id: string;
  title: string;
  message: string;
  category: 'clue' | 'timeline' | 'social' | 'gmail' | 'system' | 'minigame';
  severity: 'info' | 'success' | 'warning' | 'alert';
  timestamp: string;
  read: boolean;
  actor?: string;
}

export interface TeamMemberPresence {
  clientId: string;
  name: string;
  role: string;
  color: string;
  activeTab: string;
  selectedNodeId?: string | null;
  lastSeen: number;
}

export interface CannedResponseTemplate {
  id: string;
  name: string;
  triggerKeywords: string;
  subject: string;
  body: string;
  delayMinutes: number;
  active: boolean;
  sentCount: number;
}

export interface ScheduledReplyJob {
  id: string;
  recipient: string;
  subject: string;
  body: string;
  templateName: string;
  scheduledFor: string;
  status: 'scheduled' | 'ready' | 'sent' | 'cancelled';
}

export interface ArgArchiveCaseStudy {
  id: string;
  title: string;
  year: number;
  creator: string;
  scale: string;
  templateId?: 'beast' | 'gamechanger' | 'doom' | 'woodcreek';
  summary: string;
  rabbitHole: string;
  coreMechanics: string[];
  escapeRoomTakeaway: string;
  referenceUrl: string;
  referenceLabel: string;
}

export interface MiniGameChallenge {
  id: string;
  kind: MiniGameKind;
  title: string;
  briefing: string;
  linkedNodeId?: string;
  rewardClue: string;
  plaintextAnswer: string;
  solutionHash?: string;
  solutionSalt?: string;
  isHashed: boolean;
  solvedCount: number;
}

export interface EncryptedVaultBundle {
  version: 1;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  salt: string;
  iv: string;
  ciphertext: string;
  exportedAt: string;
}
