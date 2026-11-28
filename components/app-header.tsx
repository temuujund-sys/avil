"use client";

import { usePathname } from "next/navigation";
import { Bell, ChevronRight } from "lucide-react";

const titles: Record<string, string> = {
  "/": "Ерөнхий самбар",
  "/organizations": "Байгууллагууд",
  "/scans": "Ил тод байдлын шалгалт",
  "/findings": "Илэрсэн зөрүү",
  "/comparison": "Байгууллагын харьцуулалт",
  "/requirements": "Хуулийн шаардлага",
  "/legal-library": "Хуулийн номын сан",
  "/document-analysis": "Баримтын шинжилгээ",
  "/reports": "Тайлан",
};

export function AppHeader() {
  const pathname = usePathname();
  const title = titles[pathname] ?? "Transparency Gap AI";

  return (
    <header className="topbar">
      <div className="breadcrumb"><span>Transparency Gap AI</span><ChevronRight size={14} /><strong>{title}</strong></div>
      <div className="topbar-right">
        <span className="environment-badge"><span className="status-dot" />MVP орчин</span>
        <button className="icon-button" type="button" aria-label="Мэдэгдэл"><Bell size={18} /></button>
        <div className="profile-avatar" aria-label="Зочин хэрэглэгч">З</div>
      </div>
    </header>
  );
}
