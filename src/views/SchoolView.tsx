import { useI18n } from "../lib/i18n";
import { translateMessage } from "../lib/errors";
import { GraduationCap } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import AeroButton from "../components/aero/AeroButton";
import AeroWindow from "../components/aero/AeroWindow";
import GalleryWindow from "../components/school/GalleryWindow";
import LinksWindow from "../components/school/LinksWindow";
import { ipc, type SchoolProfile, type SchoolTemplate } from "../lib/ipc";

const FIELDS = [
  ["university_name", "school.universityName"],
  ["department", "school.department"],
  ["student_name", "school.studentName"],
] as const;

export default function SchoolView() {
  const { t } = useI18n();
  const [profile, setProfile] = useState<SchoolProfile | null>(null);
  const [form, setForm] = useState<SchoolProfile>({ university_name: "", department: "", student_name: "" });
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  // Şablon yüklenince link penceresi yeniden okusun.
  const [linksVersion, setLinksVersion] = useState(0);

  const show = (p: SchoolProfile) => {
    setProfile(p);
    setForm(p);
  };

  useEffect(() => {
    ipc.getSchoolProfile().then(show, (e) => setError(String(e)));
  }, []);

  const submit = async (template?: SchoolTemplate) => {
    try {
      await ipc.saveSchoolProfile(form);
      // Hazır link adları Rust'tan Türkçe gelir; arayüz dilindeki adıyla kaydedilir.
      for (const l of template ? await ipc.applySchoolTemplate(template) : []) {
        const label = translateMessage(l.label);
        if (label !== l.label) await ipc.updateSchoolLink(l.id, { label, url: l.url, category: l.category, icon: l.icon ?? "" });
      }
      show(await ipc.getSchoolProfile());
      setEditing(false);
      setLinksVersion((v) => v + 1);
      setError("");
    } catch (e) {
      setError(String(e));
    }
  };

  const empty = profile !== null && !Object.values(profile).some(Boolean);

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <AeroWindow title={t(empty ? "school.setup" : "school.title")} icon={<GraduationCap size={15} aria-hidden />} bodyClassName="p-4">
        <h1 dir="auto" className="aero-hero w-fit text-2xl">{profile?.university_name || t("school.heading")}</h1>
        {error && <p role="alert" className="my-2 rounded border border-red-400 bg-red-100 p-2 text-sm text-red-900">{translateMessage(error)}</p>}
        {empty && <p className="text-sm">{t("school.welcome")}</p>}
        {empty || editing ? (
          <form
            className="mt-3 space-y-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div className="grid gap-2 min-[760px]:grid-cols-3">
              {FIELDS.map(([key, label]) => (
                <label key={key} className="block text-sm font-bold">
                  {t(label)}
                  <input dir="auto" className="aero-field mt-1 w-full" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="gel gel-green px-5 py-2 text-sm">{t("common.save")}</button>
              <AeroButton onClick={() => void submit("generic")}>{t("school.generic")}</AeroButton>
              {editing && !empty && <AeroButton variant="white" onClick={() => setEditing(false)}>{t("common.cancel")}</AeroButton>}
            </div>
          </form>
        ) : (
          profile && (
            <div className="flex flex-wrap items-center gap-3">
              <p dir="auto" className="text-sm font-bold">{[profile.department, profile.student_name].filter(Boolean).join(" · ")}</p>
              <AeroButton variant="white" className="ms-auto py-1! text-xs!" onClick={() => setEditing(true)}>{t("school.editProfile")}</AeroButton>
            </div>
          )
        )}
      </AeroWindow>
      <div className="grid items-start gap-4 min-[980px]:grid-cols-2">
        <LinksWindow key={linksVersion} />
        <GalleryWindow />
      </div>
    </div>
  );
}
