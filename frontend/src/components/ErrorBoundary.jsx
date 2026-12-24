import React from "react";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("ErrorBoundary caught:", error, info);
    if (window.Sentry?.captureException) {
      window.Sentry.captureException(error, { extra: info });
    }
  }

  handleReload = () => {
    window.location.href = "/";
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "1rem",
          background: "linear-gradient(180deg, #2a1f63, #120d31)",
          color: "#ffffff",
          fontFamily: "'Bricolage Grotesque Variable', system-ui, sans-serif",
          padding: "2rem",
          textAlign: "center",
        }}>
          <h1 style={{ fontSize: "2.75rem", lineHeight: 1, fontWeight: 800, letterSpacing: "-0.04em" }}>Something went wrong</h1>
          <p style={{ color: "#e3dffb", maxWidth: "30rem", fontSize: "1.125rem", lineHeight: 1.6 }}>
            This screen hit an unexpected error. Answers you have already submitted are saved.
          </p>
          <button
            onClick={this.handleReload}
            style={{
              padding: "0.9rem 1.8rem", fontSize: "1rem",
              borderRadius: "999px",
              background: "#ffffff",
              border: 0,
              color: "#1b1938",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Back to home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}