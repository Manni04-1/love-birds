import { useState } from 'react';


import type { DateInputProps } from '@/components/date-input';
import { useColorScheme } from '@/lib/scheme';
import { useColors } from '@/lib/theme';

/** The browser's own date or time box: type it, or click the little calendar. */
export function DateInput({ label, value, mode, min, max, onChange }: DateInputProps) {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  const saved = value ? (mode === 'time' ? value.slice(0, 5) : value) : '';
  // What's typed so far. Half a year ("0002") is a real date to the browser, so it isn't passed on.
  const [text, setText] = useState(saved);
  const [last, setLast] = useState(saved);
  const [focused, setFocused] = useState(false);
  if (saved !== last) {
    setLast(saved);
    setText(saved);
  }
  return (
    <input
      type={mode}
      aria-label={label}
      value={text}
      min={min}
      max={max ?? (mode === 'date' ? '9999-12-31' : undefined)}
      onChange={(e) => {
        const v = e.target.value;
        setText(v);
        if (!v) return;
        if (mode === 'time') return onChange(`${v.slice(0, 5)}:00`);
        if (v < '1900' || (min && v < min) || (max && v > max)) return;
        onChange(v);
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setText(saved);
      }}
      style={{
        boxSizing: 'border-box',
        width: '100%',
        minHeight: 50,
        border: `1.5px solid ${focused ? c.accent : c.line}`,
        borderRadius: 14,
        padding: '0 14px',
        fontSize: 16,
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        outline: 'none',
        backgroundColor: c.surface,
        color: value ? c.ink : c.muted,
        colorScheme: dark ? 'dark' : 'light',
      }}
    />
  );
}
