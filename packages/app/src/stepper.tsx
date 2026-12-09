interface StepperProps {
  /** The id of the label that names the value. */
  labelledBy: string;
  value: string;
  canDecrease: boolean;
  canIncrease: boolean;
  onStep: (by: -1 | 1) => void;
  decreaseLabel: string;
  increaseLabel: string;
}

/**
 * A number in a fixed range, changed one step at a time. A button at the end of the range is only marked
 * disabled, so it keeps focus when the reader presses it up to that end.
 */
export function Stepper({ labelledBy, value, canDecrease, canIncrease, onStep, decreaseLabel, increaseLabel }: StepperProps) {
  return (
    <div className="stepper" role="group" aria-labelledby={labelledBy}>
      <button type="button" aria-label={decreaseLabel} aria-disabled={!canDecrease} onClick={() => canDecrease && onStep(-1)}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={increaseLabel} aria-disabled={!canIncrease} onClick={() => canIncrease && onStep(1)}>+</button>
    </div>
  );
}
