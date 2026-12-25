import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Nama bagian untuk pesan error. */
  label?: string;
}

interface State {
  error: Error | null;
}

/**
 * Error Boundary — mencegah satu komponen yang crash membuat seluruh
 * aplikasi jadi layar hitam. Error ditampilkan sebagai pesan yang bisa
 * dibaca pengguna + tombol reset.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Log ke console agar mudah di-debug lewat DevTools.
    console.error("[ErrorBoundary]", this.props.label ?? "", error, info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-lg border border-red-700/50 bg-red-950/20 p-4 text-sm">
          <p className="font-semibold text-red-400">
            Terjadi kesalahan{this.props.label ? ` di ${this.props.label}` : ""}
          </p>
          <p className="mt-1 font-mono text-xs text-muted-foreground break-all">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={this.reset}
            className="mt-3 rounded-md bg-secondary px-3 py-1.5 text-xs font-semibold hover:bg-secondary/80"
          >
            Coba lagi
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
