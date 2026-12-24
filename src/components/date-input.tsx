export type DateInputProps = {
  label: string;
  /** YYYY-MM-DD for dates, HH:MM:SS for times. */
  value: string | null;
  mode: 'date' | 'time';
  min?: string;
  max?: string;
  onChange: (value: string) => void;
};

/** Only computers use this (date-input.web.tsx). Phones open their own date and time pickers. */
export function DateInput(_props: DateInputProps) {
  return null;
}
