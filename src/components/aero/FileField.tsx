import type { InputHTMLAttributes } from "react";

/** Dosya seçme düğmesi. WebKit'in kendi düğmesi arayüz dilinde değil, sistem dilinde yazar; o yüzden gizli. */
export default function FileField({ text, ...input }: { text: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className={`gel gel-white w-full px-5 py-2 text-center text-sm wrap-anywhere focus-within:outline-2 focus-within:outline-[#ffd94a] ${input.disabled ? "opacity-50" : "cursor-pointer"}`}>
      <span dir="auto">{text}</span>
      <input type="file" className="sr-only" {...input} />
    </span>
  );
}
