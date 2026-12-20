import Alert from './Alert.jsx';
import Button from './Button.jsx';

// Error state from UI.md 3.11: an Alert with a short message and a
// secondary "Try again" button.
export default function ErrorState({ message, onRetry, className = '' }) {
  return (
    <div className={`mx-auto flex max-w-[420px] flex-col items-center gap-4 py-16 ${className}`}>
      <Alert className="w-full">{message}</Alert>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
