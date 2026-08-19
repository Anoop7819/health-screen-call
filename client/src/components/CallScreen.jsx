import React, { useEffect, useRef } from "react";
import { useRecorder } from "../hooks/useRecorder.js";
import "./CallScreen.css";

const STATUS_COPY = {
  idle: "Tap start when you're ready.",
  connecting: "Connecting…",
  agent_speaking: "Nora is speaking…",
  listening: "Tap the mic and talk — tap again when you're done.",
  processing: "Nora is thinking…",
  ready_to_end: "That's everything Nora needs. Keep talking or end the call.",
  ended: "Call ended.",
};

export default function CallScreen({ call }) {
  const recorder = useRecorder();
  const transcriptEndRef = useRef(null);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [call.transcript]);

  const micEnabled = ["agent_speaking", "listening", "ready_to_end"].includes(call.status);

  const handleMicTap = async () => {
    if (!micEnabled) return;
    if (recorder.isRecording) {
      const clip = await recorder.stop();
      if (clip) call.sendUserAudio(clip.base64, clip.mime);
      return;
    }
    // Barge-in: cut Nora off if she's still talking when the user starts.
    call.stopAgentAudio();
    await recorder.start();
  };

  const showTranscript = call.transcript.length > 0;

  return (
    <div className="call-screen">
      <div className="ekg-divider" aria-hidden="true">
        <svg viewBox="0 0 400 32" preserveAspectRatio="none">
          <polyline
            points="0,16 90,16 105,16 115,2 125,30 135,16 155,16 170,16 180,6 190,26 200,16 400,16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
        </svg>
      </div>

      {!call.callActive && !showTranscript ? (
        <div className="pre-call">
          <p className="pre-call-copy">
            A short voice screening call — Nora will ask a few questions about how you're feeling,
            then hand a clean summary to your clinician.
          </p>
          <button className="call-button call-button--start" onClick={call.connectAndStart}>
            Start Call
          </button>
        </div>
      ) : (
        <>
          <p className="status-line">{STATUS_COPY[call.status] || ""}</p>

          <div className="call-controls">
            <button
              className={`mic-button ${recorder.isRecording ? "mic-button--recording" : ""}`}
              onClick={handleMicTap}
              disabled={!micEnabled}
              aria-pressed={recorder.isRecording}
              aria-label={recorder.isRecording ? "Stop recording" : "Start speaking"}
            >
              <span className="mic-ring" />
              <MicIcon />
            </button>

            {call.callActive && (
              <button className="call-button call-button--end" onClick={call.endCall}>
                End Call
              </button>
            )}
          </div>

          {recorder.micError && <div className="banner banner--error">{recorder.micError}</div>}
          {call.error && <div className="banner banner--error">{call.error}</div>}

          <div className="transcript" role="log" aria-live="polite">
            {call.transcript.map((turn, i) => (
              <div key={i} className={`transcript-row transcript-row--${turn.role}`}>
                <span className="transcript-label">
                  {turn.role === "assistant" ? "Nora" : "You"}
                </span>
                <span className="transcript-text">{turn.text}</span>
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        </>
      )}
    </div>
  );
}

function MicIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M19 11a7 7 0 0 1-14 0M12 18v3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}
