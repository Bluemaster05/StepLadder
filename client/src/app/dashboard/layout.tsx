import DashboardHeader from "./header/header";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div>
      <DashboardHeader />
      <main>{children}</main>
    </div>
  );
}
