"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/server/actions/auth";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { navItems } from "@/config/navigation";
import { cn } from "@/lib/utils";
import { Role } from "@prisma/client";
import { LogOut, Menu, X } from "lucide-react";

interface HeaderProps {
  user: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
    role: string;
  };
  schoolName?: string;
}

export function Header({ user, schoolName = "Glory Schools" }: HeaderProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const role = user.role as Role;
  const filteredItems = navItems.filter((item) => item.roles.includes(role));

  const initials = user.name
    ? user.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "U";

  return (
    <>
      <header className="sticky top-0 z-40 flex h-16 items-center gap-4 border-b border-border bg-ivory/90 px-4 backdrop-blur md:px-6">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="md:hidden text-navy"
          aria-label="Open menu"
          onClick={() => setOpen(true)}
        >
          <Menu className="h-5 w-5" />
        </Button>

        <p className="md:hidden font-display text-base font-semibold text-navy">
          {schoolName}
        </p>

        <div className="flex-1" />

        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium leading-none text-navy">{user.name}</p>
            <p className="text-xs text-muted-foreground capitalize">
              {user.role.toLowerCase()}
            </p>
          </div>

          <Avatar className="h-9 w-9 border border-gold/40">
            <AvatarImage src={user.image || undefined} alt={user.name || ""} />
            <AvatarFallback className="bg-gold/20 text-navy text-xs font-semibold">
              {initials}
            </AvatarFallback>
          </Avatar>

          <form action={logoutAction}>
            <Button type="submit" variant="ghost" size="icon" title="Sign out">
              <LogOut className="h-4 w-4" />
            </Button>
          </form>
        </div>
      </header>

      <nav className="md:hidden sticky top-16 z-30 flex gap-2 overflow-x-auto border-b bg-ivory px-3 py-2">
        {filteredItems.map((item) => {
          const isActive =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              target={item.external ? "_blank" : undefined}
              rel={item.external ? "noopener noreferrer" : undefined}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium",
                isActive
                  ? "bg-gold text-navy border-gold"
                  : "bg-card text-navy border-border"
              )}
            >
              {item.title}
            </Link>
          );
        })}
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-navy/50"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <div className="absolute left-0 top-0 h-full w-72 overflow-y-auto bg-navy p-4 text-ivory shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-display text-lg font-semibold">{schoolName}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="text-ivory hover:bg-white/10 hover:text-ivory"
                onClick={() => setOpen(false)}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
            <div className="space-y-1">
              {filteredItems.map((item) => {
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    target={item.external ? "_blank" : undefined}
                    rel={item.external ? "noopener noreferrer" : undefined}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-3 text-sm font-medium",
                      isActive ? "bg-gold text-navy" : "text-ivory/80"
                    )}
                  >
                    <item.icon className="h-4 w-4" />
                    {item.title}
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
