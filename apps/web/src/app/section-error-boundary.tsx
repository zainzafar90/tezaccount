import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '../components/ui/button';
import { reportClientException } from './client-error-reporter';

export interface SectionErrorBoundaryProps {
  resetKey: string;
  children: ReactNode;
  fallback?: ReactNode;
  onError?: () => void;
}

interface SectionErrorBoundaryState {
  error: Error | null;
}

export class SectionErrorBoundary extends Component<SectionErrorBoundaryProps, SectionErrorBoundaryState> {
  state: SectionErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): SectionErrorBoundaryState {
    return { error };
  }

  componentDidUpdate(prevProps: SectionErrorBoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportClientException({
      source: 'react_boundary',
      error,
      componentStack: info.componentStack ?? undefined,
    });
    this.props.onError?.();
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    if (this.props.fallback !== undefined) {
      return this.props.fallback;
    }

    return (
      <div className="my-8 rounded-lg border border-ui-tag-red-border bg-ui-tag-red-bg p-6 text-center">
        <p className="text-sm font-medium text-ui-tag-red-text">
          This view ran into a rendering issue
        </p>
        <p className="mt-1 text-xs text-ui-tag-red-text">
          {this.state.error.message || 'Please retry or reload to refresh cached scripts.'}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button size="xs" variant="outline" onClick={() => this.setState({ error: null })}>
            <RefreshCw className="size-3.5" /> Retry View
          </Button>
          <Button size="xs" variant="primary" onClick={() => window.location.reload()}>
            Reload App
          </Button>
        </div>
      </div>
    );
  }
}
