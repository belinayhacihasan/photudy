import { useI18n } from "../../lib/i18n";
import { useState } from "react";
import AeroButton from "../aero/AeroButton";

/** İki tıkla silme: ilk tık onay ister, odak kaybında vazgeçer. */
export default function DeleteButton({ label, onConfirm }: { label: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  const { t } = useI18n();
  return (
    <AeroButton
      variant="white"
      className="px-3! py-1! text-xs! text-red-700!"
      aria-label={t("common.deleteNamed", { name: label })}
      onBlur={() => setArmed(false)}
      onClick={(e) => {
        // WebKit tıklanan butona odak vermez; blur için elle ver.
        e.currentTarget.focus();
        if (armed) onConfirm();
        setArmed(!armed);
      }}
    >
      {t(armed ? "common.confirmDelete" : "common.delete")}
    </AeroButton>
  );
}
