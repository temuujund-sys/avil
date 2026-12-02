"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  Building2,
  FileCheck2,
  FileText,
  GitCompareArrows,
  LayoutDashboard,
  ScanSearch,
  ShieldCheck,
} from "lucide-react";

const navigation = [
  { label: "Ерөнхий самбар", href: "/", icon: LayoutDashboard },
  { label: "Байгууллагууд", href: "/organizations", icon: Building2 },
  { label: "Шаардлагын аудит", href: "/transparency-audit", icon: ShieldCheck },
  { label: "Ил тод байдлын шалгалт", href: "/scans", icon: ScanSearch },
  { label: "Илэрсэн зөрүү", href: "/findings", icon: Activity },
  { label: "Байгууллагын харьцуулалт", href: "/comparison", icon: GitCompareArrows },
  { label: "Хуулийн шаардлага", href: "/requirements", icon: FileCheck2 },
  { label: "Хуулийн номын сан", href: "/legal-library", icon: BookOpen },
  { label: "Баримтын шинжилгээ", href: "/document-analysis", icon: FileText },
  { label: "Тайлан", href: "/reports", icon: FileText },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <Link href="/" className="brand" aria-label="Transparency Gap AI нүүр">
        <span className="brand-mark"><ShieldCheck size={21} strokeWidth={2.2} /></span>
        <span className="brand-copy">
          <strong>TRANSPARENCY</strong>
          <span>GAP AI</span>
        </span>
      </Link>

      <div className="nav-caption">ҮНДСЭН ЦЭС</div>
      <nav className="side-nav" aria-label="Үндсэн навигаци">
        {navigation.map(({ label, href, icon: Icon }) => {
          const active = pathname === href || (href !== "/" && pathname.startsWith(href));
          return (
            <Link
              key={href}
              href={href}
              className={`nav-link${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
              aria-label={label}
            >
              <Icon size={18} />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="sidebar-bottom">
        <div className="sidebar-status"><span className="status-dot" />Систем хэвийн</div>
        <p>Ил тод байдлын ажиглалт<br />Монгол Улс · MVP хувилбар</p>
      </div>
    </aside>
  );
}
