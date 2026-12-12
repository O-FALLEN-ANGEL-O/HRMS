"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "./ui-base";
import { useT } from "@/lib/i18n/client";

export function ThemeToggle() {
  const [dark, setDark] = useState<boolean | null>(null);
  const t = useT();
  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);
  const toggle = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("hrp-theme", next ? "dark" : "light");
    } catch {}
    setDark(next);
  };
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={dark ? t("Switch to light theme") : t("Switch to dark theme")}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}
