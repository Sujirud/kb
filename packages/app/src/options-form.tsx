import { z } from '@kb/core';
import { useId, type ReactNode } from 'react';
import { labels, type Label } from './exporters/exporter.ts';
import { Stepper } from './stepper.tsx';

/** A group of options under its label. */
export function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="group">
      <legend className="kicker">{label}</legend>
      {children}
    </fieldset>
  );
}

interface CheckProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Whether it refines the choice above it. */
  sub?: boolean;
  disabled?: boolean;
}

export function Check({ label, hint, checked, onChange, sub = false, disabled = false }: CheckProps) {
  return (
    <label className={`check${sub ? ' check-sub' : ''}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}{hint !== undefined && <span className="hint">{hint}</span>}</span>
    </label>
  );
}

interface OptionGroupProps {
  /** A group of an exporter's options; see Exporter.options. */
  schema: z.core.$ZodType;
  value: Record<string, unknown>;
  onChange: (value: Record<string, unknown>) => void;
}

/** How many values of an enum fit side by side on a phone. */
const SIDE_BY_SIDE = 4;

/** The controls of a group of an exporter's options, each made from its schema and its label. */
export function OptionGroup({ schema, value, onChange }: OptionGroupProps) {
  const { shape } = unwrapped(schema) as z.ZodObject;
  return (
    <Group label={labels.get(schema)!.label}>
      {Object.entries(shape).map(([name, option]) => (
        <Option key={name} name={name} schema={option} value={value[name]} onChange={(next) => onChange({ ...value, [name]: next })} />
      ))}
    </Group>
  );
}

function Option({ name, schema, value, onChange }: { name: string; schema: z.core.$ZodType; value: unknown; onChange: (value: unknown) => void }) {
  const text = labels.get(schema);
  if (text === undefined) throw new Error(`The option ${name} has no label.`);
  const type = unwrapped(schema);
  if (type instanceof z.ZodBoolean) return <Check label={text.label} checked={value as boolean} onChange={onChange} />;
  if (type instanceof z.ZodEnum && type.options.length <= SIDE_BY_SIDE) return <Choice {...text} options={type.options.map(String)} value={value as string} onChange={onChange} />;
  if (type instanceof z.ZodNumber && Number.isFinite(type.minValue) && Number.isFinite(type.maxValue)) {
    return <Amount {...text} min={type.minValue!} max={type.maxValue!} value={value as number} onChange={onChange} />;
  }
  throw new Error(`There is no control for the option ${name}.`);
}

/** A few values side by side, of which the reader picks one. */
function Choice({ label, values, options, value, onChange }: Label & { options: string[]; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="row">
      <span className="row-label" id={id}>{label}</span>
      <div className="seg" role="radiogroup" aria-labelledby={id}>
        {options.map((option) => (
          <label key={option}>
            <input type="radio" name={id} checked={option === value} onChange={() => onChange(option)} />
            <span>{values?.[option] ?? option}</span>
          </label>
        ))}
      </div>
    </div>
  );
}

function Amount({ label, unit, min, max, value, onChange }: Label & { min: number; max: number; value: number; onChange: (value: number) => void }) {
  const id = useId();
  return (
    <div className="row row-inline">
      <span className="row-label" id={id}>{label}</span>
      <Stepper labelledBy={id} value={unit === undefined ? String(value) : `${value} ${unit}`} canDecrease={value > min} canIncrease={value < max} onStep={(by) => onChange(value + by)} decreaseLabel={`ลด${label}`} increaseLabel={`เพิ่ม${label}`} />
    </div>
  );
}

/** A schema without the default around it. */
function unwrapped(schema: z.core.$ZodType): z.core.$ZodType {
  return schema instanceof z.ZodDefault || schema instanceof z.ZodPrefault ? unwrapped(schema.unwrap()) : schema;
}
