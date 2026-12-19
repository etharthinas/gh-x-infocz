"use client";
import { Desktop, Moon, Sun } from "@phosphor-icons/react";
import { useEffect, useState } from "react";

type Mode = "system" | "light" | "dark";
const NEXT: Record<Mode, Mode> = { system: "light", light: "dark", dark: "system" };
const LABEL: Record<Mode, string> = { system: "시스템", light: "라이트", dark: "다크" };
const ICON = { system: Desktop, light: Sun, dark: Moon };

// <head> 스크립트와 같은 규칙: 저장값이 없거나 system이면 OS 설정을 따른다
function apply(mode: Mode) {
  const dark = mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function ThemeToggle() {
  const [mode, setMode] = useState<Mode | null>(null);
  useEffect(() => {
    let m: Mode = "system";
    try { m = (localStorage.getItem("theme") as Mode) || "system"; } catch {}
    setMode(m);
  }, []);
  useEffect(() => {
    if (mode !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => apply("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [mode]);
  // Ctrl+Shift+L: 지금 보이는 모드의 반대(라이트 ↔ 다크)로 바로 바꾼다
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey || e.key.toLowerCase() !== "l") return;
      e.preventDefault();
      const n: Mode = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      setMode(n); apply(n);
      try { localStorage.setItem("theme", n); } catch {}
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  if (!mode) return null;
  const Icon = ICON[mode];
  return (
    <button
      onClick={() => { const n = NEXT[mode]; setMode(n); apply(n); try { localStorage.setItem("theme", n); } catch {} }}
      title={`화면 모드: ${LABEL[mode]} (눌러서 바꾸기, Ctrl+Shift+L)`}
      className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] text-ink-2 hover:bg-nav-on/60 hover:text-ink"
    >
      <Icon size={17} className="shrink-0" />
      <span className="sb-label hidden sm:inline">{LABEL[mode]}</span>
    </button>
  );
}
