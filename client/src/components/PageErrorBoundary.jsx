import { Component } from 'react';
import ErrorState from './ErrorState.jsx';

// Catches a page that throws while rendering, mainly a lazy-loaded page
// whose file could not be downloaded (offline, or a new deploy replaced it).
// Without this the whole app would go blank. Error boundaries must be class
// components: React has no hook for catching render errors.
export default class PageErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.error('Page failed to load', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorState
          className="px-5 sm:px-8"
          message="Could not load this page. Check your connection and try again."
          // A full reload fetches the current files, which also fixes the
          // "new deploy removed the old file" case.
          onRetry={() => window.location.reload()}
        />
      );
    }
    return this.props.children;
  }
}
