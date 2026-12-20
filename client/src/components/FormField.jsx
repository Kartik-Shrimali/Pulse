import { CircleIcon } from './Alert.jsx';

// A labelled input from UI.md 3.7. The error and helper text are linked with
// aria-describedby so a screen reader reads them with the field.
//
// Only one message shows at a time: when there is an error, the helper text
// is hidden, because the error already says what the field needs.
// suffix is a unit shown inside the field on the right ("seconds").
export default function FormField({
  id,
  label,
  error,
  helper,
  suffix,
  optional = false,
  inputClassName = '',
  ...inputProps
}) {
  const errorId = `${id}-error`;
  const helperId = `${id}-helper`;
  const showHelper = Boolean(helper) && !error;
  const describedBy = [error && errorId, showHelper && helperId, suffix && `${id}-suffix`]
    .filter(Boolean)
    .join(' ') || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-text">
        {label}
        {optional && <span className="font-normal text-text-muted"> (optional)</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy}
          className={[
            'w-full rounded-lg border bg-bg px-3.5 py-[11px] text-text placeholder:text-text-muted',
            error ? 'border-danger' : 'border-border-strong focus:border-accent',
            suffix ? 'pr-24' : '',
            inputClassName,
          ].join(' ')}
          {...inputProps}
        />
        {suffix && (
          <span
            id={`${id}-suffix`}
            className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-text-muted"
          >
            {suffix}
          </span>
        )}
      </div>
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 text-[13px] text-danger-text">
          <CircleIcon />
          {error}
        </p>
      )}
      {showHelper && (
        <p id={helperId} className="text-[12px] text-text-muted">
          {helper}
        </p>
      )}
    </div>
  );
}
