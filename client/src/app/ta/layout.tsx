import AppLayout from "@/app/components/AppLayout/AppLayout";
import { NavLinkItem } from "@/app/components/SideNav/SideNav";

const taLinks: NavLinkItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
  { label: "Courses", href: "/student/courses", icon: "courses" },
];

export default function TaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppLayout sectionTitle="Teaching Assistant" links={taLinks}>
      {children}
    </AppLayout>
  );
}

