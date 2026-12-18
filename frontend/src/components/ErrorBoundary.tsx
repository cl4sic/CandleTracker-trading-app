import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[CandleTracker] Unhandled UI error:', error, info.componentStack);
  }

  override render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isEs =
      typeof document !== 'undefined' &&
      document.documentElement.lang.toLowerCase().startsWith('es');

    return (
      <div className="min-h-screen w-full bg-[#0B0E14] text-[#E6EDF3] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#131722] border border-[#2A2E39] shadow-2xl p-6 text-center space-y-4">
          <div className="mx-auto w-11 h-11 rounded-full bg-[#F44336]/15 border border-[#F44336]/40 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5 text-[#EF5350]" />
          </div>
          <div className="space-y-1">
            <h1 className="text-base font-bold text-[#E6EDF3]">
              {isEs
                ? 'CandleTracker encontró un error inesperado'
                : 'CandleTracker encountered an unexpected error'}
            </h1>
            <p className="text-xs text-[#8B949E] leading-relaxed">
              {isEs
                ? 'Tus dibujos, scripts y configuración local siguen a salvo en IndexedDB y SQLite.'
                : 'Your drawings, custom scripts, and workspace data remain safely stored in IndexedDB and SQLite.'}
            </p>
          </div>
          {this.state.errorMessage && (
            <div className="p-2.5 rounded-lg bg-[#0B0E14] border border-[#2A2E39] text-[11px] font-mono text-[#EF5350] break-words">
              {this.state.errorMessage}
            </div>
          )}
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#2962FF] hover:bg-[#1E53E5] text-white cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{isEs ? 'Recargar terminal' : 'Reload terminal'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
