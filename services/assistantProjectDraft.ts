import type { AssistantToolResult } from './marketplaceAssistant';

const key = 'scp-assistant-project-draft';
const lifetime = 30 * 60 * 1000;

export function saveAssistantProjectDraft(brief: NonNullable<AssistantToolResult['brief']>) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ ...brief, expires: Date.now() + lifetime }));
    return true;
  } catch {
    return false;
  }
}

export function takeAssistantProjectDraft() {
  try {
    const stored = window.sessionStorage.getItem(key);
    window.sessionStorage.removeItem(key);
    const draft = stored ? JSON.parse(stored) : null;
    if (typeof draft?.expires !== 'number' || draft.expires <= Date.now() ||
      typeof draft.description !== 'string' || !draft.description.trim()) return null;
    return {
      description: draft.description.trim().slice(0, 2_000),
      suburb: typeof draft.suburb === 'string' ? draft.suburb.trim().slice(0, 80) : '',
    };
  } catch {
    return null;
  }
}
