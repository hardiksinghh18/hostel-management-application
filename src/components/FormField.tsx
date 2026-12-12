import React from "react";

interface FormFieldProps {
  label?: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
  className?: string;
}

export function FormField({
  label,
  required = false,
  error,
  children,
  className = "",
}: FormFieldProps) {
  return (
    <div className={className}>
      {label && (
        <label className="block text-xs font-medium text-zinc-700 mb-1">
          {label}
          {required && <span className="text-rose-500 ml-0.5">*</span>}
        </label>
      )}
      {children}
      {error && (
        <p role="alert" className="text-[11px] font-medium text-rose-600 mt-1">
          {error}
        </p>
      )}
    </div>
  );
}

export function inputTone(hasError?: string): string {
  return hasError
    ? "border-rose-400 focus:outline-none focus:ring-2 focus:ring-rose-500/15 focus:border-rose-500"
    : "border-zinc-300 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:border-zinc-900";
}
