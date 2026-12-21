import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Studio UI error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0E1013] text-[#ECEFF4] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#14171C] border border-[#262B34] rounded-md p-6 space-y-4">
            <h1 className="text-base font-bold text-[#ECEFF4]">Something went wrong</h1>
            <p className="text-xs text-[#949DA9] leading-relaxed">{this.state.message}</p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 text-xs font-semibold bg-[#E5A00D] hover:bg-[#F2B632] text-[#0E1013] rounded-md cursor-pointer"
              >
                Reload Studio
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 text-xs font-medium bg-[#0E1013] hover:bg-[#1C2027] border border-[#262B34] text-[#ECEFF4] rounded-md cursor-pointer"
              >
                Try Again
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
