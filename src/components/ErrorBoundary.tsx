import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const isModuleLoadError =
        /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(
          this.state.message,
        );
      return (
        <div className="min-h-screen gd-ocean-canvas text-[#091929] flex items-center justify-center px-6 py-16">
          <div className="gd-glass-card max-w-md w-full p-8">
            <h1 className="text-xl font-semibold text-white mb-2">
              {isModuleLoadError ? 'Page update available' : 'Something went wrong'}
            </h1>
            <p className="text-sm text-[#CBD5E1] mb-6 leading-relaxed">
              {isModuleLoadError
                ? 'This page could not finish loading after a brief connection interruption or update. Reload to fetch the latest version.'
                : 'We ran into a display error while loading this page. Refreshing usually resolves it.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm gd-btn-primary cursor-pointer"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
