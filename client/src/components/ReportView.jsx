import React from "react";
import "./ReportView.css";

const QUALITY_LABEL = {
  complete: "Complete",
  partial: "Partial",
  minimal: "Minimal",
};

export default function ReportView({ report, onStartNew }) {
  const hasRedFlags = report.redFlags && report.redFlags.length > 0;

  return (
    <div className="report">
      <div className="report-header">
        <div>
          <p className="report-eyebrow">Screening Summary</p>
          <h1 className="report-title">{report.callerName}</h1>
        </div>
        <span className={`quality-badge quality-badge--${report.callQuality}`}>
          {QUALITY_LABEL[report.callQuality] || "Unknown"}
        </span>
      </div>

      {hasRedFlags && (
        <div className="red-flag-banner">
          <strong>Flagged for follow-up:</strong> {report.redFlags.join("; ")}
        </div>
      )}

      <div className="report-grid">
        <ReportField label="Main concern" value={report.mainConcern} />
        <ReportField label="Duration" value={report.duration} />
        <ReportField label="Severity" value={report.severity} />
        <ReportField label="Recommended follow-up" value={report.recommendedFollowUp} />
      </div>

      {report.relatedSymptoms && report.relatedSymptoms.length > 0 && (
        <div className="report-section">
          <p className="report-section-label">Related symptoms</p>
          <div className="chip-row">
            {report.relatedSymptoms.map((symptom, i) => (
              <span className="chip" key={i}>
                {symptom}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="report-section">
        <p className="report-section-label">Summary</p>
        <p className="report-summary">{report.summary}</p>
      </div>

      <button className="new-call-button" onClick={onStartNew}>
        Start a new call
      </button>
    </div>
  );
}

function ReportField({ label, value }) {
  return (
    <div className="report-field">
      <p className="report-field-label">{label}</p>
      <p className="report-field-value">{value}</p>
    </div>
  );
}
