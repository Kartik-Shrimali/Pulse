import { CircleIcon } from './Alert.jsx';

// A labelled input from UI.md 3.7. The error and helper text are linked with
// aria-describedby so a screen reader reads them with the field.
export default function FormField({
  id,
  label,
  error,
  helper,
  optional = false,
  inputClassName = '',
  ...inputProps
}) {
  const errorId = `${id}-error`;
  const helperId = `${id}-helper`;
  const describedBy = [error && errorId, helper && helperId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-text">
        {label}
        {optional && <span className="font-normal text-text-muted"> (optional)</span>}
      </label>
      <input
        id={id}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        className={[
          'w-full rounded-lg border bg-bg px-3.5 py-[11px] text-text',
          error ? 'border-danger' : 'border-border-strong focus:border-accent',
          inputClassName,
        ].join(' ')}
        {...inputProps}
      />
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 text-[13px] text-danger-text">
          <CircleIcon />
          {error}
        </p>
      )}
      {helper && (
        <p id={helperId} className="text-[12px] text-text-muted">
          {helper}
        </p>
      )}
    </div>
  );
}
