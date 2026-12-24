import type { ButtonHTMLAttributes } from "react";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "green" | "blue" | "white";
}

export default function AeroButton({ variant = "blue", className = "", ...rest }: Props) {
  return <button type="button" className={`gel gel-${variant} px-5 py-2 text-sm ${className}`} {...rest} />;
}
