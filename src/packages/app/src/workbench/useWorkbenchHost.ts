import { useCallback, useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { toast } from "sonner";
import type {
  AttachedImage,
  ClientModelsRow,
  WorkbenchExchange,
  WorkbenchModels,
  WorkbenchTargets,
} from "./types";

const MODELS_TTL_MS = 60_000;

export function useWorkbenchHost(
  active: boolean,
  revision: number,
  selectedSessionId: string | null,
  selectedSessionSource?: string | null,
) {
  const [targets, setTargets] = useState<WorkbenchTargets>({
    sessions: [],
    starts: [],
  });
  const [modelsByClient, setModelsByClient] = useState<
    Record<string, ClientModelsRow>
  >({});
  const [exchanges, setExchanges] = useState<WorkbenchExchange[]>([]);

  const [modelsLoading, setModelsLoading] = useState(true);
  const modelsFetchedAtRef = useRef(0);
  const modelsInFlightRef = useRef(false);
  const exchangeSeqRef = useRef(0);

  const reloadTargets = useCallback(() => {
    if (!isTauri()) return;
    void invoke<WorkbenchTargets>("workbench_request", {
      method: "targets",
      params: {},
    })
      .then((res) => {
        if (res) setTargets(res);
      })
      .catch(() => {});
  }, []);

  const reloadModels = useCallback((force = false) => {
    if (!isTauri() || modelsInFlightRef.current) return;
    const now = Date.now();
    if (!force && now - modelsFetchedAtRef.current < MODELS_TTL_MS) return;
    modelsInFlightRef.current = true;
    void invoke<WorkbenchModels>("workbench_request", {
      method: "models",
      params: { force },
    })
      .then((res) => {
        if (!res?.clients) return;
        const map: Record<string, ClientModelsRow> = {};
        for (const row of res.clients) map[row.client] = row;
        modelsFetchedAtRef.current = Date.now();
        setModelsByClient(map);
      })
      .catch(() => {})
      .finally(() => {
        modelsInFlightRef.current = false;
        setModelsLoading(false);
      });
  }, []);

  const reloadTargetsAndModels = useCallback(
    (forceModels = false) => {
      reloadTargets();
      reloadModels(forceModels);
    },
    [reloadTargets, reloadModels],
  );

  // Refresh targets on session revisions, but keep models cached (P1-14).
  useEffect(() => {
    if (!active) return;
    reloadTargets();
  }, [active, revision, reloadTargets]);

  useEffect(() => {
    if (!active) return;
    reloadModels(false);
  }, [active, reloadModels]);

  // Sequence-guarded exchange fetch with (client, sessionId) identity (P2-4).
  useEffect(() => {
    const seq = ++exchangeSeqRef.current;
    if (!isTauri() || !active || !selectedSessionId) {
      setExchanges([]);
      return;
    }
    void invoke<{ exchanges?: WorkbenchExchange[] }>("workbench_request", {
      method: "exchanges",
      params: {
        client: selectedSessionSource || undefined,
        sessionId: selectedSessionId,
      },
    })
      .then((res) => {
        if (exchangeSeqRef.current === seq) {
          setExchanges(res?.exchanges ?? []);
        }
      })
      .catch(() => {
        if (exchangeSeqRef.current === seq) setExchanges([]);
      });
  }, [active, selectedSessionId, selectedSessionSource, revision]);

  const sendToSession = useCallback(
    async (
      client: string,
      sessionId: string,
      opts: {
        text: string;
        model?: string;
        reasoningEffort?: string;
        permission?: string;
      },
    ): Promise<boolean> => {
      if (!isTauri()) {
        toast.error("发送消息需要在原生桌面客户端中运行");
        return false;
      }
      try {
        const res = await invoke<{ state?: string; reason?: string | null }>(
          "workbench_request",
          {
            method: "send",
            params: {
              text: opts.text,
              target: {
                kind: "session",
                client,
                sessionId,
                model: opts.model,
                reasoningEffort: opts.reasoningEffort,
                permission: opts.permission,
              },
            },
          },
        );
        if (res?.state === "refused" || res?.state === "expired") {
          toast.error(res.reason || `消息未能送达（${res.state}）`);
          return false;
        }
        if (res?.state === "uncertain") {
          toast.warning(
            res.reason || "消息投递状态不确定，请在目标客户端中确认是否已收到",
          );
          reloadTargets();
          return true;
        }
        toast.success(res?.reason || "消息已发送");
        reloadTargets();
        return true;
      } catch (failure) {
        toast.error(String(failure));
        return false;
      }
    },
    [reloadTargets],
  );

  const startSession = useCallback(
    async (opts: {
      client: string;
      folder: string;
      text: string;
      model?: string;
      reasoningEffort?: string;
      permission?: string;
    }): Promise<string | null> => {
      if (!isTauri()) {
        toast.error("新建会话需要在原生桌面客户端中运行");
        return null;
      }
      try {
        const res = await invoke<{
          state?: string;
          reason?: string | null;
          sessionId?: string | null;
        }>("workbench_request", {
          method: "send",
          params: {
            text: opts.text,
            target: {
              kind: "new",
              client: opts.client,
              folder: opts.folder,
              model: opts.model,
              reasoningEffort: opts.reasoningEffort,
              permission: opts.permission,
            },
          },
        });
        if (res?.state === "refused" || res?.state === "expired") {
          toast.error(res.reason || `无法启动新会话（${res.state}）`);
          return null;
        }
        if (res?.state === "uncertain") {
          toast.warning(
            res.reason || "新会话启动回执不确定，请稍候检查会话列表",
          );
          reloadTargets();
          return res?.sessionId ?? "";
        }
        toast.success("新会话已启动");
        reloadTargets();
        return res?.sessionId ?? "";
      } catch (failure) {
        toast.error(String(failure));
        return null;
      }
    },
    [reloadTargets],
  );

  const saveImage = useCallback(async (file: File): Promise<AttachedImage | null> => {
    if (!isTauri()) return null;
    try {
      const previewUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      const res = await invoke<{ path?: string }>("workbench_request", {
        method: "save_image",
        params: { dataBase64: previewUrl.split(",")[1], mimeType: file.type, fileName: file.name },
      });
      return res?.path
        ? { id: crypto.randomUUID(), path: res.path, previewUrl, name: file.name }
        : null;
    } catch (failure) {
      toast.error(String(failure));
      return null;
    }
  }, []);

  return {
    targets,
    modelsByClient,
    modelsLoading,
    exchanges,
    reloadTargets,
    reloadModels,
    reloadTargetsAndModels,
    sendToSession,
    startSession,
    saveImage,
  };
}
