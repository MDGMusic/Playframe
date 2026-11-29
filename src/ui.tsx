import { useRef, useEffect, type ReactNode, type CSSProperties } from "react";
import { motion } from "motion/react";
import { ChevronDown, X } from "lucide-react";
export function Button({
  children,
  onClick,
  className = "",
  disabled,
  label,
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      className={`button ${className}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
    >
      {children}
    </button>
  );
}
export function Toggle({
  label,
  value,
  onChange,
  hint,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="toggle-row">
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}
export function Select({
  label,
  value,
  values,
  onChange,
}: {
  label: string;
  value: string | number;
  values: (string | { value: string; label: string })[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="select-wrap">
        <select value={value} onChange={(e) => onChange(e.target.value)}>
          {values.map((v) =>
            typeof v === "string" ? (
              <option key={v} value={v}>
                {v}
              </option>
            ) : (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ),
          )}
        </select>
        <ChevronDown size={15} />
      </span>
    </label>
  );
}
export function Range({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="field range-field">
      <span>
        {label}
        <b>
          {Number(value.toFixed(2))}
          {unit}
        </b>
      </span>
      <input
        type="range"
        aria-valuetext={`${Number(value.toFixed(2))}${unit}`}
        style={
          {
            "--range-progress": `${Math.max(0, Math.min(100, (100 * (value - min)) / (max - min)))}%`,
          } as CSSProperties
        }
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}
export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
  className = "",
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const old = document.activeElement as HTMLElement;
    const timer = setTimeout(
      () =>
        ref.current?.querySelector<HTMLElement>("input,button,select")?.focus(),
      30,
    );
    return () => {
      clearTimeout(timer);
      old?.focus();
    };
  }, []);
  return (
    <div
      className="modal-scrim"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`modal ${wide ? "wide" : ""} ${className}`}
        initial={{ opacity: 0, y: 15 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="modal-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <Button
            className="icon-button"
            label="Close dialog"
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}
