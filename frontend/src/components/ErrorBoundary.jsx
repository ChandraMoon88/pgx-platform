import React from "react";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected clinical interface error occurred.",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          data-testid="app-error-boundary"
          style={{
            maxWidth: "620px",
            margin: "3rem auto",
            padding: "2rem",
            borderRadius: "12px",
            border: "1px solid #fecaca",
            backgroundColor: "#fef2f2",
            color: "#991b1b",
            fontFamily: "system-ui, -apple-system, sans-serif",
          }}
        >
          <h1 style={{ marginTop: 0, fontSize: "1.25rem" }}>Unexpected Application Error</h1>
          <p>{this.state.errorMessage}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, errorMessage: "" });
              window.location.assign("/");
            }}
            style={{
              padding: "0.6rem 1.1rem",
              borderRadius: "8px",
              border: "none",
              backgroundColor: "#991b1b",
              color: "#ffffff",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            Return to Home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
