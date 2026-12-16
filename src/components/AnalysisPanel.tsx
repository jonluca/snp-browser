import { Component, Suspense, type ReactNode } from "react";

// Failure to load a public asset should leave the open file and other views available.
export class ViewBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div className="surface-panel p-6 text-sm" role="alert">
          <p className="font-semibold">This view could not open.</p>
          <p className="mt-2 text-slate-600">
            You can return to the other views. If you’re offline, reconnect and save any open analysis before reloading.
          </p>
        </div>
      );
    return (
      <Suspense
        fallback={
          <p className="p-6 text-sm text-slate-600" role="status">
            Opening view…
          </p>
        }
      >
        {this.props.children}
      </Suspense>
    );
  }
}
