import React from "react";
import CallScreen from "./components/CallScreen.jsx";
import ReportView from "./components/ReportView.jsx";
import { useCallSocket } from "./hooks/useCallSocket.js";
import "./App.css";

export default function App() {
  const call = useCallSocket();

  const handleStartNew = () => {
    window.location.reload();
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="wordmark">
          <span className="wordmark-mark" aria-hidden="true">
            +
          </span>
          <span className="wordmark-text">Nora</span>
          <span className="wordmark-tag">Intake Line</span>
        </div>
        <div className={`status-pill status-pill--${call.callActive ? "live" : "idle"}`}>
          <span className="status-dot" />
          {call.callActive ? "Live call" : "Not connected"}
        </div>
      </header>

      <main className="app-main">
        {call.report ? (
          <ReportView report={call.report} onStartNew={handleStartNew} />
        ) : (
          <CallScreen call={call} />
        )}
      </main>

      <footer className="app-footer">
        Screening summaries are generated for clinician review and are not a diagnosis.
      </footer>
    </div>
  );
}
