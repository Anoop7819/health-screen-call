import { v4 as uuidv4 } from "uuid";
import { CONVERSATION_SYSTEM_PROMPT } from "./promptTemplates.js";

// Sessions live in memory only - fine for a take-home / single-instance server.
// Swap for Redis or a DB if this ever needs to survive a restart or run on
// more than one server process.
const sessions = new Map();

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 min idle cleanup

export function createSession() {
  const id = uuidv4();
  const session = {
    id,
    createdAt: Date.now(),
    lastActivity: Date.now(),
    turns: [], // { role: 'user' | 'assistant', text: string }
    fields: {
      name: null,
      mainConcern: null,
      duration: null,
      severity: null,
      relatedSymptoms: [],
      redFlags: [],
    },
    turnCount: 0,
    done: false,
    ended: false,
  };
  sessions.set(id, session);
  return session;
}

export function getSession(id) {
  const session = sessions.get(id);
  if (session) session.lastActivity = Date.now();
  return session;
}

export function endSession(id) {
  const session = sessions.get(id);
  if (session) session.ended = true;
  return session;
}

export function deleteSession(id) {
  sessions.delete(id);
}

/** Build the OpenAI chat `messages` array for the next conversation turn. */
export function buildConversationMessages(session) {
  const stateSummary = JSON.stringify(session.fields);
  const messages = [
    { role: "system", content: CONVERSATION_SYSTEM_PROMPT },
    {
      role: "system",
      content: `Fields collected so far (do not re-ask for anything already filled in unless the caller contradicts it): ${stateSummary}`,
    },
  ];
  for (const turn of session.turns) {
    messages.push({ role: turn.role, content: turn.text });
  }
  return messages;
}

/** Merge a partial field update returned by the LLM into session state. */
export function mergeFields(session, update) {
  if (!update || typeof update !== "object") return;
  const { name, mainConcern, duration, severity, relatedSymptoms, redFlags } = update;
  if (name) session.fields.name = name;
  if (mainConcern) session.fields.mainConcern = mainConcern;
  if (duration) session.fields.duration = duration;
  if (severity) session.fields.severity = severity;
  if (Array.isArray(relatedSymptoms) && relatedSymptoms.length) {
    session.fields.relatedSymptoms = relatedSymptoms;
  }
  if (Array.isArray(redFlags) && redFlags.length) {
    session.fields.redFlags = redFlags;
  }
}

// Periodic sweep of abandoned sessions so memory doesn't grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (now - session.lastActivity > SESSION_TTL_MS) sessions.delete(id);
  }
}, 5 * 60 * 1000).unref();
