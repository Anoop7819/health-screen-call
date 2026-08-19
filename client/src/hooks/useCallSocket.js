import { useCallback, useEffect, useRef, useState } from "react";

const WS_URL = import.meta.env.VITE_WS_URL || "ws://localhost:3001/call";

export function useCallSocket() {
  const [status, setStatus] = useState("idle"); // idle | connecting | agent_speaking | listening | processing | ended
  const [transcript, setTranscript] = useState([]); // [{role, text}]
  const [fields, setFields] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const [callActive, setCallActive] = useState(false);

  const wsRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    audioRef.current = new Audio();
    return () => {
      audioRef.current?.pause();
      wsRef.current?.close();
    };
  }, []);

  const playAgentAudio = useCallback((base64Mp3, text) => {
    return new Promise((resolve) => {
      const audio = audioRef.current;
      if (!base64Mp3 || !audio) {
        // No audio available (TTS failed) - fall back to the browser's
        // built-in speech synthesis so the call doesn't go silent, if it exists.
        if (window.speechSynthesis && text) {
          const utter = new SpeechSynthesisUtterance(text);
          utter.onend = resolve;
          utter.onerror = resolve;
          window.speechSynthesis.speak(utter);
        } else {
          resolve();
        }
        return;
      }
      audio.src = `data:audio/mp3;base64,${base64Mp3}`;
      audio.onended = resolve;
      audio.onerror = resolve;
      audio.play().catch(resolve);
    });
  }, []);

  const stopAgentAudio = useCallback(() => {
    audioRef.current?.pause();
    window.speechSynthesis?.cancel();
  }, []);

  const connectAndStart = useCallback(() => {
    setError(null);
    setReport(null);
    setTranscript([]);
    setStatus("connecting");
    setCallActive(true);

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "start" }));
    };

    ws.onmessage = async (event) => {
      const msg = JSON.parse(event.data);

      switch (msg.type) {
        case "ready":
          break;

        case "transcript":
          setTranscript((prev) => [...prev, { role: msg.role, text: msg.text }]);
          break;

        case "agent_message": {
          setTranscript((prev) => [...prev, { role: "assistant", text: msg.text }]);
          if (msg.fields) setFields(msg.fields);
          setStatus("agent_speaking");
          await playAgentAudio(msg.audio, msg.text);
          setStatus(msg.done ? "ready_to_end" : "listening");
          break;
        }

        case "report":
          setReport(msg.report);
          setStatus("ended");
          setCallActive(false);
          break;

        case "error":
          setError(msg.message);
          setStatus((s) => (s === "connecting" ? "idle" : "listening"));
          break;

        default:
          break;
      }
    };

    ws.onerror = () => {
      setError("Lost connection to the call server. Is it running on port 3001?");
      setStatus("idle");
      setCallActive(false);
    };

    ws.onclose = () => {
      wsRef.current = null;
    };
  }, [playAgentAudio]);

  const sendUserAudio = useCallback((base64, mime) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setStatus("processing");
    wsRef.current.send(JSON.stringify({ type: "user_audio", audio: base64, mime }));
  }, []);

  const endCall = useCallback(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "end" }));
    } else {
      setStatus("ended");
      setCallActive(false);
    }
  }, []);

  return {
    status,
    transcript,
    fields,
    report,
    error,
    callActive,
    connectAndStart,
    sendUserAudio,
    endCall,
    stopAgentAudio,
  };
}
