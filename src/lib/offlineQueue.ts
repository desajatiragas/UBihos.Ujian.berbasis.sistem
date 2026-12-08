import type { ProctorEventType } from '../types/exam';

const DRAFT_PREFIX = 'zamrad_exam_draft_';
const QUEUE_KEY = 'zamrad_offline_sync_queue_v1';

export interface OfflineExamDraft {
  attemptId: string;
  examId: string;
  answersMap: Record<string, number>;
  violationCount: number;
  lastViolationType?: string;
  faceVerified: boolean;
  faceConfidence?: number;
  faceCheckNote?: string;
  remainingSeconds: number;
  savedAt: string;
  pendingSubmission?: {
    score: number;
    correctCount: number;
    totalQuestions: number;
    submittedAt: string;
  };
}

export interface QueuedProctorLog {
  id: string;
  attemptId: string;
  examId: string;
  examTitle: string;
  studentUid: string;
  studentName: string;
  className: string;
  eventType: ProctorEventType;
  severity: 'info' | 'warning' | 'critical';
  detail: string;
  queuedAt: string;
}

export interface OfflineSyncQueue {
  drafts: OfflineExamDraft[];
  logs: QueuedProctorLog[];
}

export function saveExamDraftLocally(draft: OfflineExamDraft): void {
  try {
    localStorage.setItem(`${DRAFT_PREFIX}${draft.examId}`, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors in restricted frames
  }
}

export function loadExamDraftLocally(examId: string): OfflineExamDraft | null {
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${examId}`);
    if (!raw) return null;
    return JSON.parse(raw) as OfflineExamDraft;
  } catch {
    return null;
  }
}

export function clearExamDraftLocally(examId: string): void {
  try {
    localStorage.removeItem(`${DRAFT_PREFIX}${examId}`);
  } catch {
    // Ignore
  }
}

export function readOfflineQueue(): OfflineSyncQueue {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return { drafts: [], logs: [] };
    const parsed = JSON.parse(raw) as OfflineSyncQueue;
    return {
      drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
      logs: Array.isArray(parsed.logs) ? parsed.logs : [],
    };
  } catch {
    return { drafts: [], logs: [] };
  }
}

export function enqueueOfflineDraft(draft: OfflineExamDraft): number {
  const queue = readOfflineQueue();
  const filtered = queue.drafts.filter((d) => d.attemptId !== draft.attemptId);
  filtered.push(draft);
  const next = { ...queue, drafts: filtered };
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next.drafts.length + next.logs.length;
}

export function enqueueOfflineProctorLog(log: QueuedProctorLog): number {
  const queue = readOfflineQueue();
  const next = { ...queue, logs: [...queue.logs.slice(-49), log] };
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next.drafts.length + next.logs.length;
}

export function clearOfflineQueue(): void {
  try {
    localStorage.removeItem(QUEUE_KEY);
  } catch {
    // Ignore
  }
}

export function getOfflineQueueCount(): number {
  const q = readOfflineQueue();
  return q.drafts.length + q.logs.length;
}
