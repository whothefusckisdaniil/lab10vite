import { Component, type ReactNode } from 'react';
import { reportError } from '../../analytics/errors';
import { isChunkLoadError, reloadForNewBuild } from '../../staleBuild';

/**
 * A crash inside the match recap (an unexpected OpenDota response, an old
 * cached model…) shows a message with a way out instead of a blank page.
 * Lives in the main chunk: it must work even when the recap chunk fails.
 * A chunk of an old build that is gone after a deploy is no crash: the page
 * reloads for the new build, and the cached matches stay.
 * `onReset` replaces the default way out (clear the cached matches, reload).
 */
export class MatchErrorBoundary extends Component<
  { children: ReactNode; text: string; reset: string; onReset?: () => void },
  { error: boolean }
> {
  state = { error: false };

  static getDerivedStateFromError() {
    return { error: true };
  }

  componentDidCatch(error: unknown) {
    if (isChunkLoadError(error) && reloadForNewBuild()) return;
    console.error(error);
    reportError('boundary', error);
  }

  private reset = () => {
    if (this.props.onReset) { this.props.onReset(); return; }
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith('lp.matches')) localStorage.removeItem(k);
    } catch { /* storage blocked */ }
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="notice mx-auto mt-6 max-w-3xl flex-col !items-start gap-3" role="alert">
        <span className="text-ink">{this.props.text}</span>
        <button type="button" onClick={this.reset} className="btn btn-accent btn-sm">{this.props.reset}</button>
      </div>
    );
  }
}
