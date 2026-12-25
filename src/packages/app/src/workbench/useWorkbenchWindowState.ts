import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { toast } from "sonner";

export type WorkbenchViewMode = "workbench" | "workflows" | "settings";

/** Manages main-window navigation (including tray/HUD settings page handoff) and responsive split caps. */
export function useWorkbenchWindowState() {
  const [viewMode, setViewMode] = useState<WorkbenchViewMode>("workbench");
  const [settingsPage, setSettingsPage] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [splitIds, setSplitIds] = useState<string[]>([]);
  const [winWidth, setWinWidth] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth : 1280,
  );

  useEffect(() => {
    const onResize = () => setWinWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const maxSplits = winWidth < 980 ? 0 : winWidth < 1360 ? 1 : 2;
    setSplitIds((prev) =>
      prev.length > maxSplits ? prev.slice(-maxSplits) : prev,
    );
  }, [winWidth]);

  useEffect(() => {
    if (!isTauri()) return;
    const win = getCurrentWebviewWindow();
    const openPage = (page: string | null | undefined) => {
      if (!page) return;
      setSettingsPage(page);
      setViewMode("settings");
    };
    const unlistenPage = win.listen<string>("settings:page", (event) => {
      openPage(event.payload);
    });
    const unlistenWb = win.listen("workbench:show", () => {
      setSettingsPage(null);
      setViewMode("workbench");
    });
    void invoke<string | null>("take_settings_page")
      .then(openPage)
      .catch(() => {});
    return () => {
      void unlistenPage.then((fn) => fn());
      void unlistenWb.then((fn) => fn());
    };
  }, []);

  const toggleSplit = (id: string) => {
    const maxSplits = winWidth < 980 ? 0 : winWidth < 1360 ? 1 : 2;
    if (maxSplits === 0) {
      toast.info("当前窗口较窄，请拉宽窗口后再开启多 Agent 分屏");
      return;
    }
    setSplitIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (winWidth < 1200) setSidebarOpen(false);
      return [...prev.slice(-(maxSplits - 1)), id];
    });
  };

  return {
    viewMode,
    setViewMode,
    settingsPage,
    setSettingsPage,
    sidebarOpen,
    setSidebarOpen,
    winWidth,
    splitIds,
    setSplitIds,
    toggleSplit,
  };
}
