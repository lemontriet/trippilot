import type { InputHTMLAttributes, ReactNode } from "react";
import { ChevronDown } from "lucide-react";

/** Label, control, and a hint or error message underneath. */
export function Field({ id, label, hint, error, children }: {
  id: string; label: string; hint?: string; error?: string; children: ReactNode;
}) {
  return (
    <div className={`field${error ? " has-error" : ""}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p className="field-msg error" id={`${id}-msg`} role="alert">{error}</p>
      ) : hint ? (
        <p className="field-msg" id={`${id}-msg`}>{hint}</p>
      ) : null}
    </div>
  );
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  id: string; icon?: ReactNode; suffix?: string; invalid?: boolean;
};

export function TextInput({ id, icon, suffix, invalid, className, ...rest }: InputProps) {
  const cls = ["input", icon ? "with-icon" : "", suffix ? "with-suffix" : "", className ?? ""].join(" ").trim();
  return (
    <div className="control">
      {icon && <span className="adorn" aria-hidden="true">{icon}</span>}
      <input id={id} className={cls} aria-invalid={invalid || undefined} aria-describedby={`${id}-msg`} {...rest} />
      {/* <bdi> isolates the code's direction without moving the span, which dir="ltr" on it would do. */}
      {suffix && <span className="suffix"><bdi>{suffix}</bdi></span>}
    </div>
  );
}

export function Select({ id, value, onChange, children }: {
  id: string; value: string; onChange: (v: string) => void; children: ReactNode;
}) {
  return (
    <div className="control">
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>{children}</select>
      <ChevronDown className="chev" size={18} aria-hidden="true" />
    </div>
  );
}

/** Segmented control: one option selected at a time. */
export function Seg<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
