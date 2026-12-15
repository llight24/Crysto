import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/globals.css";
import App from "./App";

interface BoundaryState {
  error: Error | null;
  info: string;
}

class RootErrorBoundary extends Component<
  { children: ReactNode },
  BoundaryState
> {
  state: BoundaryState = { error: null, info: "" };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error, info: "" };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Crysto RootErrorBoundary]", error, info);
    this.setState({ error, info: info.componentStack || "" });
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            padding: 24,
            fontFamily: "monospace",
            color: "#B6424A",
            background: "#FFF0F1",
            height: "100vh",
            overflow: "auto",
            userSelect: "text",
          }}
        >
          <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>
            Crysto 渲染异常
          </h2>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>
            {String(this.state.error.stack || this.state.error.message)}
          </pre>
          {this.state.info && (
            <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, opacity: 0.8 }}>
              {this.state.info}
            </pre>
          )}
        </div>
      );
    }
    return this.props.children;
  }
}

window.addEventListener("error", (e) => {
  console.error("[Crysto window.error]", e.error || e.message);
});

window.addEventListener("unhandledrejection", (e) => {
  console.error("[Crysto unhandledrejection]", e.reason);
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>
);
