import AppLayout from "@/app/components/AppLayout/AppLayout";
import { NavLinkItem } from "@/app/components/SideNav/SideNav";

const dashboardLinks: NavLinkItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
  { label: "My Courses", href: "/student/courses", icon: "courses" },
  { label: "My Assignments", href: "/student/assignments", icon: "assignments" },
];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AppLayout sectionTitle="Dashboard" links={dashboardLinks}>
      {children}
    </AppLayout>
  );
}
