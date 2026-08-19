import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "node:http";
import { WebSocketServer } from "ws";

import { transcribeAudio, runConversationTurn, synthesizeSpeech } from "./openaiClient.js";
import {
  createSession,
  getSession,
  endSession,
  deleteSession,
  buildConversationMessages,
  mergeFields,
} from "./sessionManager.js";
import { buildReport } from "./reportGenerator.js";

const PORT = process.env.PORT || 3001;

if (!process.env.OPENAI_API_KEY) {
  console.warn(
    "[warn] OPENAI_API_KEY is not set. Copy server/.env.example to server/.env and add your key."
  );
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/health", (_req, res) => res.json({ ok: true }));

const server = createServer(app);
const wss = new WebSocketServer({ server, path: "/call" });

const GREETING_TEXT =
  "Hi, I'm Nora, your virtual intake assistant. Before your visit, I just need to ask a few quick questions about how you're feeling. Could I start with your name?";

wss.on("connection", (ws) => {
  let session = null;

  const send = (payload) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
  };

  ws.on("message", async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return send({ type: "error", message: "Malformed message." });
    }

    try {
      switch (msg.type) {
        case "start": {
          session = createSession();
          send({ type: "ready", sessionId: session.id });

          const audio = await safeSynthesize(GREETING_TEXT);
          session.turns.push({ role: "assistant", text: GREETING_TEXT });
          send({
            type: "agent_message",
            text: GREETING_TEXT,
            audio,
            done: false,
            fields: session.fields,
          });
          break;
        }

        case "user_audio": {
          if (!session || session.ended) {
            return send({ type: "error", message: "No active call session." });
          }
          await handleUserAudio(session, msg, send);
          break;
        }

        case "end": {
          if (!session) return send({ type: "error", message: "No active call session." });
          endSession(session.id);
          const report = await buildReport(session);
          send({ type: "report", report });
          deleteSession(session.id);
          session = null;
          break;
        }

        default:
          send({ type: "error", message: `Unknown message type: ${msg.type}` });
      }
    } catch (err) {
      console.error("[ws] unhandled error:", err);
      send({
        type: "error",
        message: "Something went wrong on our end. You can try that again, or end the call.",
      });
    }
  });

  ws.on("close", () => {
    if (session) deleteSession(session.id);
  });
});

async function handleUserAudio(session, msg, send) {
  let transcript = "";
  try {
    transcript = await transcribeAudio(msg.audio, msg.mime);
  } catch {
    return send({
      type: "agent_message",
      text: "Sorry, I had trouble hearing that. Could you say it again?",
      audio: await safeSynthesize("Sorry, I had trouble hearing that. Could you say it again?"),
      done: false,
      fields: session.fields,
      transcriptIssue: "stt_error",
    });
  }

  if (!transcript) {
    const fallback = "I didn't quite catch that - could you repeat it?";
    return send({
      type: "agent_message",
      text: fallback,
      audio: await safeSynthesize(fallback),
      done: false,
      fields: session.fields,
      transcriptIssue: "empty",
    });
  }

  session.turns.push({ role: "user", text: transcript });
  send({ type: "transcript", role: "user", text: transcript });

  const messages = buildConversationMessages(session);

  let result;
  try {
    result = await runConversationTurn(messages);
  } catch (err) {
    console.error("[llm] turn failed:", err.message);
    result = null;
  }

  if (!result || !result.reply) {
    const fallback =
      "Sorry, I lost my train of thought for a second. Could you tell me a bit more about that?";
    session.turns.push({ role: "assistant", text: fallback });
    return send({
      type: "agent_message",
      text: fallback,
      audio: await safeSynthesize(fallback),
      done: false,
      fields: session.fields,
      transcriptIssue: "llm_error",
    });
  }

  mergeFields(session, result.fields);
  session.turnCount += 1;
  session.done = Boolean(result.done);
  session.turns.push({ role: "assistant", text: result.reply });

  const audio = await safeSynthesize(result.reply);
  send({
    type: "agent_message",
    text: result.reply,
    audio,
    done: session.done,
    fields: session.fields,
  });
}

async function safeSynthesize(text) {
  try {
    return await synthesizeSpeech(text);
  } catch (err) {
    console.error("[tts] failed:", err.message);
    return null;
  }
}

server.listen(PORT, () => {
  console.log(`Health screening server listening on http://localhost:${PORT}`);
  console.log(`WebSocket endpoint: ws://localhost:${PORT}/call`);
});
