import {
  LayoutDashboard, Users, GraduationCap, UserSquare2, CalendarCheck, Wallet, Book, BookOpen,
  Settings, Bell, ClipboardList, BarChart3, Printer, School, KeyRound, BookMarked, Library, Trophy,
  MessageSquare, Globe, ListChecks, BadgeCheck, IdCard, FileText, HeartHandshake, ClipboardCheck, ShieldCheck, HardDrive, CalendarRange,
} from "lucide-react";
import { Role } from "@prisma/client";

export const SCHOOL_WEBSITE_URL =
  process.env.NEXT_PUBLIC_SCHOOL_WEBSITE_URL || "https://glory-schools-okuku.netlify.app";

export type NavItem = {
  title: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Role[];
  external?: boolean;
};

export const navItems: NavItem[] = [
  { title: "Dashboard", href: "/dashboard", icon: LayoutDashboard, roles: ["ADMIN", "MANAGER", "TEACHER", "LIBRARIAN", "ACCOUNTANT", "STAFF", "REGISTRAR"] },
  { title: "Users", href: "/dashboard/users", icon: Users, roles: ["ADMIN"] },
  { title: "My Children", href: "/dashboard/my-children", icon: HeartHandshake, roles: ["PARENT"] },
  { title: "My Report Card", href: "/dashboard/my-results", icon: FileText, roles: ["STUDENT"] },
  { title: "Student Logins", href: "/dashboard/student-logins", icon: KeyRound, roles: ["ADMIN", "MANAGER"] },
  { title: "Parent Logins", href: "/dashboard/parent-logins", icon: KeyRound, roles: ["ADMIN", "MANAGER"] },
  { title: "Student ID Cards", href: "/dashboard/student-id-cards", icon: IdCard, roles: ["ADMIN", "MANAGER", "REGISTRAR"] },
  { title: "Classes", href: "/dashboard/classes", icon: School, roles: ["ADMIN", "MANAGER", "REGISTRAR"] },
  { title: "Subjects", href: "/dashboard/subjects", icon: BookMarked, roles: ["ADMIN", "MANAGER"] },
  { title: "Work Hub", href: "/dashboard/work-hub", icon: ClipboardCheck, roles: ["ADMIN", "MANAGER"] },
  { title: "Students", href: "/dashboard/students", icon: GraduationCap, roles: ["ADMIN", "MANAGER", "TEACHER", "REGISTRAR"] },
  { title: "Staff", href: "/dashboard/staff", icon: UserSquare2, roles: ["ADMIN", "MANAGER"] },
  { title: "Attendance", href: "/dashboard/attendance", icon: CalendarCheck, roles: ["ADMIN", "MANAGER", "TEACHER", "REGISTRAR"] },
  { title: "Attendance Summary", href: "/dashboard/attendance/summary", icon: ListChecks, roles: ["ADMIN", "MANAGER", "TEACHER", "REGISTRAR"] },
  { title: "Fees", href: "/dashboard/fees", icon: Wallet, roles: ["ADMIN", "ACCOUNTANT"] },
  { title: "Start of Term", href: "/dashboard/term-setup", icon: CalendarRange, roles: ["ADMIN", "ACCOUNTANT"] },
  { title: "Fee Clearance", href: "/dashboard/fees/clearance", icon: BadgeCheck, roles: ["ADMIN", "ACCOUNTANT"] },
  { title: "Exams", href: "/dashboard/exams", icon: ClipboardList, roles: ["ADMIN", "MANAGER", "TEACHER"] },
  { title: "Exams by Class", href: "/dashboard/exams/by-class", icon: ClipboardList, roles: ["ADMIN", "MANAGER", "TEACHER"] },
  { title: "Print Exam", href: "/dashboard/exams/print", icon: Printer, roles: ["ADMIN", "MANAGER", "TEACHER"] },
  { title: "Bulk Exam Import", href: "/dashboard/exams/bulk-import", icon: FileText, roles: ["ADMIN", "MANAGER"] },
  { title: "Quick Mark", href: "/dashboard/quick-mark", icon: ListChecks, roles: ["ADMIN", "MANAGER", "TEACHER"] },
  { title: "Results", href: "/dashboard/results", icon: Trophy, roles: ["ADMIN", "MANAGER", "TEACHER"] },
  { title: "Report Cards", href: "/dashboard/report-cards", icon: FileText, roles: ["ADMIN", "MANAGER"] },
  { title: "Message Parents", href: "/dashboard/messages", icon: MessageSquare, roles: ["ADMIN", "MANAGER"] },
  { title: "Reports", href: "/dashboard/reports", icon: BarChart3, roles: ["ADMIN", "MANAGER"] },
  { title: "Library", href: "/dashboard/library", icon: Book, roles: ["ADMIN", "MANAGER", "LIBRARIAN", "TEACHER"] },
  { title: "Learning Library", href: "/dashboard/learning-library", icon: Library, roles: ["ADMIN", "MANAGER", "TEACHER", "STUDENT", "REGISTRAR"] },
  { title: "Materials", href: "/dashboard/materials", icon: BookOpen, roles: ["ADMIN", "MANAGER", "TEACHER", "STUDENT", "PARENT"] },
  { title: "Notifications", href: "/dashboard/notifications", icon: Bell, roles: ["ADMIN", "MANAGER", "TEACHER", "STUDENT", "PARENT", "LIBRARIAN", "ACCOUNTANT", "STAFF", "REGISTRAR"] },
  { title: "School Website", href: SCHOOL_WEBSITE_URL, icon: Globe, external: true, roles: ["ADMIN", "MANAGER", "TEACHER", "STUDENT", "PARENT", "LIBRARIAN", "ACCOUNTANT", "STAFF", "REGISTRAR"] },
  { title: "Two-Step Login", href: "/dashboard/two-step", icon: ShieldCheck, roles: ["ADMIN", "MANAGER"] },
  { title: "Change Password", href: "/dashboard/change-password", icon: KeyRound, roles: ["ADMIN", "MANAGER", "REGISTRAR", "TEACHER", "STUDENT", "PARENT", "LIBRARIAN", "ACCOUNTANT", "STAFF"] },
  { title: "File Storage", href: "/dashboard/storage", icon: HardDrive, roles: ["ADMIN"] },
  { title: "Settings", href: "/dashboard/settings", icon: Settings, roles: ["ADMIN"] },
];
