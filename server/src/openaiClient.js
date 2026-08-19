import OpenAI from "openai";
import { Readable } from "node:stream";

// Lazily constructed so a missing OPENAI_API_KEY doesn't crash the whole
// process at import time - we want the server to boot and serve a clear
// error over the socket instead, per the "fail gracefully" requirement.
let _client = null;
function client() {
  if (!_client) {
    _client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "missing-key" });
  }
  return _client;
}

const CHAT_MODEL = process.env.CHAT_MODEL || "gpt-4o-mini";
const STT_MODEL = process.env.STT_MODEL || "whisper-1";
const TTS_MODEL = process.env.TTS_MODEL || "tts-1";
const TTS_VOICE = process.env.TTS_VOICE || "alloy";

/**
 * Transcribe a base64-encoded audio blob (webm/opus from the browser) to text.
 * Returns "" if the audio is silent/empty/unintelligible rather than throwing,
 * so callers can handle "nothing useful came back" gracefully.
 */
export async function transcribeAudio(base64Audio, mimeType = "audio/webm") {
  if (!base64Audio) return "";
  const buffer = Buffer.from(base64Audio, "base64");
  if (buffer.length < 500) {
    // Too small to plausibly contain speech (e.g. a mic blip) - skip the API call.
    return "";
  }

  const ext = mimeType.includes("mp4") ? "mp4" : mimeType.includes("wav") ? "wav" : "webm";
  const file = await OpenAI.toFile(Readable.from(buffer), `audio.${ext}`, { type: mimeType });

  try {
    const result = await client().audio.transcriptions.create({
      file,
      model: STT_MODEL,
    });
    return (result?.text || "").trim();
  } catch (err) {
    console.error("[STT] transcription failed:", err.message);
    throw err;
  }
}

/**
 * Run one turn of the screening conversation. `messages` is the full chat
 * history (system + prior turns + latest user turn). Returns the parsed JSON
 * object described in promptTemplates.CONVERSATION_SYSTEM_PROMPT.
 */
export async function runConversationTurn(messages) {
  const completion = await client().chat.completions.create({
    model: CHAT_MODEL,
    messages,
    response_format: { type: "json_object" },
    temperature: 0.6,
  });

  const raw = completion.choices?.[0]?.message?.content || "{}";
  return safeParseJson(raw);
}

/**
 * Generate the final structured report from the transcript + collected fields.
 */
export async function generateReportJson(messages) {
  const completion = await client().chat.completions.create({
    model: CHAT_MODEL,
    messages,
    response_format: { type: "json_object" },
    temperature: 0.3,
  });

  const raw = completion.choices?.[0]?.message?.content || "{}";
  return safeParseJson(raw);
}

/**
 * Synthesize speech for a line of text. Returns a base64-encoded MP3, or null
 * if TTS fails (caller should fall back to text-only display).
 */
export async function synthesizeSpeech(text) {
  if (!text) return null;
  try {
    const response = await client().audio.speech.create({
      model: TTS_MODEL,
      voice: TTS_VOICE,
      input: text,
      format: "mp3",
    });
    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer).toString("base64");
  } catch (err) {
    console.error("[TTS] synthesis failed:", err.message);
    return null;
  }
}

function safeParseJson(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    // Model occasionally wraps in fences or adds stray text despite instructions - try to recover.
    const match = raw.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        /* fall through */
      }
    }
    return null;
  }
}
