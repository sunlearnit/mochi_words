import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let friendly = error.message || 'Something went wrong.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        friendly = `Sync error (${parsed.operationType}): ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message: friendly };
  }

  componentDidCatch(error: Error) {
    console.error('MochiWords ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#DCEFD3] flex items-center justify-center p-6">
          <div className="max-w-md w-full bento-card p-8 text-center">
            <h1 className="font-display text-2xl font-bold text-[#1A1C1A] mb-2">
              Oops, a page slipped out of place
            </h1>
            <p className="text-sm text-[#626861] mb-6 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-6 py-2.5 rounded-full bg-[#1A1C1A] text-white text-sm font-semibold hover:bg-[#333833] transition-colors cursor-pointer"
            >
              Reload MochiWords
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
