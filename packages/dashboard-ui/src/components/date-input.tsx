import * as React from "react";
import { Input } from "@osthelia/dashboard-ui/components/input";

type NativeProps = Omit<React.ComponentProps<"input">, "type" | "value" | "onChange">;

/** Native `date` input (typing, locale format, picker) with the dashboard input look. Value is `YYYY-MM-DD` or an empty string. */
function DateInput({ value, onChange, ...props }: NativeProps & { value: string; onChange: (value: string) => void }) {
  return <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} {...props} />;
}

/** Native `datetime-local` input with the dashboard input look. Value is `YYYY-MM-DDTHH:mm` or an empty string. */
function DateTimeLocalInput({ value, onChange, ...props }: NativeProps & { value: string; onChange: (value: string) => void }) {
  return <Input type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} {...props} />;
}

export { DateInput, DateTimeLocalInput };
