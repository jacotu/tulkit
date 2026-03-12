import { Component, type ErrorInfo, type ReactNode } from 'react';

type AppErrorBoundaryProps = {
  children: ReactNode;
  onReturnToSafety?: () => void;
  title?: string;
  description?: string;
  returnLabel?: string;
  reloadLabel?: string;
};

type AppErrorBoundaryState = {
  hasError: boolean;
  message: string;
};

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unknown rendering error.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('AppErrorBoundary caught an error:', error, errorInfo);
    }
  }

  private handleReload = () => {
    if (typeof window !== 'undefined') window.location.reload();
  };

  private handleReturn = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReturnToSafety?.();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const title = this.props.title ?? 'tool crashed';
    const description =
      this.props.description ??
      'This tool failed to render. You can return to tools safely, or reload the app.';
    const returnLabel = this.props.returnLabel ?? 'return to tools';
    const reloadLabel = this.props.reloadLabel ?? 'reload app';

    return (
      <div
        className="absolute inset-0 flex items-center justify-center p-[20px]"
        style={{
          backgroundColor: 'var(--color-bg-main)',
          backdropFilter: 'blur(18px) saturate(140%)',
          WebkitBackdropFilter: 'blur(18px) saturate(140%)',
        }}
      >
        <div
          className="w-full max-w-[560px] rounded-squircle-lg p-[22px] space-y-[12px]"
          style={{
            border: '1px solid var(--surface-border-strong)',
            backgroundColor: 'var(--panel-shell-strong-bg)',
            boxShadow: 'var(--shadow-elevated)',
            backdropFilter: 'var(--surface-elevated-filter)',
            WebkitBackdropFilter: 'var(--surface-elevated-filter)',
          }}
        >
          <h2
            style={{
              margin: 0,
              fontFamily: "'Visual', sans-serif",
              fontWeight: 600,
              fontSize: '32px',
              lineHeight: '1',
              color: 'var(--color-text-strong)',
              textTransform: 'lowercase',
            }}
          >
            {title}
          </h2>
          <p
            style={{
              margin: 0,
              fontFamily: "var(--font-ui)",
              fontFeatureSettings: "var(--font-features)",
              fontSize: '14px',
              lineHeight: '20px',
              color: 'var(--color-text-soft)',
            }}
          >
            {description}
          </p>
          {this.state.message && (
            <p
              style={{
                margin: 0,
                fontFamily: "var(--font-ui)",
                fontFeatureSettings: "var(--font-features)",
                fontSize: '13px',
                lineHeight: '18px',
                color: 'var(--color-text-muted)',
              }}
            >
              {this.state.message}
            </p>
          )}
          <div className="flex items-center gap-[8px] flex-wrap">
            <button
              type="button"
              onClick={this.handleReturn}
              className="rounded-squircle-md px-[14px] py-[8px]"
              style={{
                border: '1px solid oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.4)',
                backgroundColor: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62) / 0.24)',
                color: 'oklch(var(--ui-accent-l, 0.8555) var(--ui-accent-c, 0.1224) var(--ui-accent-hue, 164.62))',
                fontFamily: "var(--font-ui)",
                fontFeatureSettings: "var(--font-features)",
                fontSize: '14px',
              }}
            >
              {returnLabel}
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded-squircle-md px-[14px] py-[8px]"
              style={{
                border: '1px solid var(--surface-border-strong)',
                backgroundColor: 'var(--panel-soft-bg)',
                color: 'var(--color-text-strong)',
                fontFamily: "var(--font-ui)",
                fontFeatureSettings: "var(--font-features)",
                fontSize: '14px',
              }}
            >
              {reloadLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
