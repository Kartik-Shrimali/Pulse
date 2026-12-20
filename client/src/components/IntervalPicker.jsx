import { CircleIcon } from './Alert.jsx';

// "Check every" radios from UI.md 3.8. Each option is a <label> wrapping a
// real radio input, so keyboard arrows, screen readers and clicking the whole
// box all work without extra code.
export default function IntervalPicker({ name, options, value, onChange, error }) {
  const errorId = `${name}-error`;
  return (
    <fieldset aria-describedby={error ? errorId : undefined} className="flex flex-col gap-1.5">
      <legend className="mb-1.5 font-medium text-text">Check every</legend>
      <div className="grid grid-cols-3 gap-2.5">
        {options.map((minutes) => {
          const isSelected = value === minutes;
          return (
            <label
              key={minutes}
              className={[
                // px-2 on phones: three boxes share about 290px at a 390px screen.
                'flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-2 py-[11px] sm:px-3',
                isSelected
                  ? 'border-accent bg-accent-tint font-semibold text-accent-hover'
                  : 'border-border-strong text-text-secondary',
              ].join(' ')}
            >
              <input
                type="radio"
                name={name}
                value={minutes}
                checked={isSelected}
                onChange={() => onChange(minutes)}
                className="accent-accent"
              />
              {minutes} min
            </label>
          );
        })}
      </div>
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 text-[13px] text-danger-text">
          <CircleIcon />
          {error}
        </p>
      )}
    </fieldset>
  );
}
