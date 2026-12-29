import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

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
    return {
      hasError: true,
      message: error?.message || 'Something went wrong while rendering this view.',
    };
  }

  override componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught error:', error);
  }

  override render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string };
        if (parsed.error && parsed.operationType) {
          displayMsg = `Cloud sync permission error during ${parsed.operationType}: ${parsed.error}`;
        }
      } catch {
        // Plain message
      }
      return (
        <div className="bg-white border border-red-200 rounded-xl p-6 text-center max-w-lg mx-auto my-6">
          <div className="w-11 h-11 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle size={22} />
          </div>
          <h3 className="font-display font-semibold text-base text-slate-900">Unable to display section</h3>
          <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{displayMsg}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-4 h-9 px-4 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5"
          >
            <RotateCcw size={14} />
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
