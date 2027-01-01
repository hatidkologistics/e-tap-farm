import "./index.css";
import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

interface ErrorBoundaryState {
  error: Error | null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught application rendering error:", error, errorInfo.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main role="alert" className="fixed inset-0 z-[10000] overflow-auto bg-slate-950 p-6 text-slate-100">
          <h1 className="text-lg font-bold text-rose-300">The app encountered an error</h1>
          <pre className="mt-3 whitespace-pre-wrap break-words text-sm">{this.state.error.stack ?? this.state.error.message}</pre>
        </main>
      );
    }
    return this.props.children;
  }
}

function errorMessage(reason: unknown): string {
  if (reason instanceof Error) return reason.stack ?? reason.message;
  if (typeof reason === "string") return reason;
  try {
    return JSON.stringify(reason) ?? String(reason);
  } catch {
    return String(reason);
  }
}

function RuntimeErrorOverlay() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onError = (event: ErrorEvent) => setError(event.error ? errorMessage(event.error) : event.message);
    const onUnhandledRejection = (event: PromiseRejectionEvent) => setError(errorMessage(event.reason));
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);

  if (!error) return null;
  return (
    <aside role="alert" className="fixed inset-x-0 bottom-0 z-[10001] max-h-[45vh] overflow-auto border-t border-rose-400/50 bg-slate-950 p-4 text-slate-100 shadow-2xl">
      <div className="flex items-center justify-between gap-4">
        <strong className="text-rose-300">Runtime error</strong>
        <button type="button" onClick={() => setError(null)} className="rounded bg-slate-800 px-3 py-1 text-sm">Dismiss</button>
      </div>
      <pre className="mt-2 whitespace-pre-wrap break-words text-xs">{error}</pre>
    </aside>
  );
}

const rootElement = document.getElementById("root");
if (!rootElement) {
  const error = document.createElement("p");
  error.setAttribute("role", "alert");
  error.textContent = "Unable to start E-TAP FARM: the page root element is missing.";
  document.body.append(error);
  throw new Error(error.textContent);
}

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
    <RuntimeErrorOverlay />
  </React.StrictMode>
);
