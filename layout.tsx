import { Shell, type NavItem } from "@/components/shell";
import { logoutAction } from "@/app/actions/auth";
import { requireUser, STAFF } from "@/server/auth";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser(STAFF);
  const nav: NavItem[] = [
    { href: "/dashboard", label: "Home", icon: "home", mobile: true },
    { href: "/diary", label: "Diary", icon: "calendar", mobile: true },
    { href: "/tasks", label: "Tasks", icon: "tasks", mobile: true },
    { href: "/leads", label: "Enquiries", icon: "inbox" },
    { href: "/projects", label: "Projects", icon: "projects", mobile: true },
    { href: "/customers", label: "Customers", icon: "building", mobile: true },
    { href: "/certificates", label: "Certificates", icon: "file" },
    { href: "/schedule", label: "Service schedule", icon: "repeat" },
  ];
  if (user.role === "ADMIN") {
    nav.push(
      { href: "/users", label: "Staff", icon: "users" },
      { href: "/notifications", label: "Notifications", icon: "bell" },
      { href: "/settings", label: "Settings", icon: "settings" },
    );
  }
  return (
    <Shell nav={nav} user={{ name: user.name, role: user.role }} logout={logoutAction} areaLabel="Staff">
      {children}
    </Shell>
  );
}
