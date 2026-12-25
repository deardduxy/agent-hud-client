import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeft,
  ChevronRight,
  File,
  FileCode2,
  FileImage,
  Folder,
  FolderOpen,
  LocateFixed,
  RefreshCw,
  X,
} from "lucide-react";
import "./ProjectFiles.css";

type Entry = { name: string; directory: boolean };
type ListResponse = { entries: Entry[]; truncated: boolean };
type PreviewResponse = {
  kind: "text" | "image" | "binary";
  content: string;
  truncated: boolean;
};

type ProjectFilesProps = { root: string | null; t: (key: string) => string };

function joinPath(parent: string, name: string) {
  return parent ? `${parent}/${name}` : name;
}

function isSafeName(name: string) {
  return (
    Boolean(name) && name !== "." && name !== ".." && !/[\\/\0]/.test(name)
  );
}

export function ProjectFiles({ root: initialRoot, t }: ProjectFilesProps) {
  const [root, setRoot] = useState(initialRoot);
  const [version, setVersion] = useState(0);
  const [path, setPath] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    path: string;
    name: string;
    data: PreviewResponse;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const requestSeq = useRef(0);
  const previewSeq = useRef(0);

  const load = useCallback(async () => {
    if (!root) {
      setEntries([]);
      setError(null);
      return;
    }
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const result = await invoke<ListResponse>("workbench_request", {
        method: "project_list",
        params: { root, path },
      });
      if (seq !== requestSeq.current) return;
      setEntries(
        Array.isArray(result?.entries)
          ? result.entries.filter((entry) => isSafeName(entry.name))
          : [],
      );
      setTruncated(Boolean(result?.truncated));
    } catch {
      if (seq === requestSeq.current)
        setError(t("Unable to load project files"));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [path, root, t, version]);

  function navigate(next: string) {
    ++requestSeq.current;
    ++previewSeq.current;
    setPreviewLoading(null);
    setPreview(null);
    setPreviewError(null);
    setEntries([]);
    setTruncated(false);
    setPath(next);
  }

  const choose = async () => {
    try {
      const picked = await invoke<string | null>("workbench_request", {
        method: "project_pick",
        params: {},
      });
      if (!picked) return;
      navigate("");
      setRoot(picked);
      setVersion((v) => v + 1);
    } catch {
      setError(t("Unable to open folder"));
    }
  };

  useEffect(() => {
    void load();
    return () => {
      ++requestSeq.current;
    };
  }, [load]);

  const openPreview = async (entry: Entry) => {
    if (!root || entry.directory || !isSafeName(entry.name)) return;
    const filePath = joinPath(path, entry.name);
    const seq = ++previewSeq.current;
    setPreviewLoading(filePath);
    setPreviewError(null);
    try {
      const data = await invoke<PreviewResponse>("workbench_request", {
        method: "project_preview",
        params: { root, path: filePath },
      });
      if (seq === previewSeq.current)
        setPreview({ path: filePath, name: entry.name, data });
    } catch {
      if (seq === previewSeq.current)
        setPreviewError(t("Unable to preview this file"));
    } finally {
      if (seq === previewSeq.current) setPreviewLoading(null);
    }
  };

  const reveal = async (filePath: string) => {
    if (!root) return;
    try {
      await invoke("workbench_request", {
        method: "project_reveal",
        params: { root, path: filePath },
      });
    } catch {
      setPreviewError(t("Unable to reveal this item"));
    }
  };

  const chooseButton = (
    <button
      type="button"
      className="wb-project-choose"
      onClick={() => void choose()}
    >
      <FolderOpen size={14} />
      {t("Open folder")}
    </button>
  );
  if (!root) {
    return (
      <section className="wb-project-files wb-project-files-empty">
        {chooseButton}
        <span>{error ?? t("No project selected")}</span>
      </section>
    );
  }
  const rootName = root.split(/[\\/]/).filter(Boolean).pop() || root;

  return (
    <section className="wb-project-files" aria-label={t("Project files")}>
      <header className="wb-project-files-header">
        {chooseButton}
        {initialRoot && root !== initialRoot && (
          <button
            type="button"
            className="wb-project-choose"
            onClick={() => {
              navigate("");
              setRoot(initialRoot);
            }}
          >
            {t("Back to project")}
          </button>
        )}
        <button
          type="button"
          className="wb-project-files-icon"
          onClick={() => void load()}
          disabled={loading}
          title={t("Refresh")}
          aria-label={t("Refresh")}
        >
          <RefreshCw size={14} className={loading ? "is-spinning" : ""} />
        </button>
      </header>
      <div className="wb-project-files-path" title={root}>
        <button
          type="button"
          className="wb-project-files-back"
          onClick={() =>
            navigate(
              path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "",
            )
          }
          disabled={!path}
          title={t("Back")}
          aria-label={t("Back")}
        >
          <ArrowLeft size={14} />
        </button>
        <span dir="auto" title={joinPath(root, path)}>
          {path ? joinPath(rootName, path) : rootName}
        </span>
        <button
          type="button"
          className="wb-project-files-mini"
          onClick={() => void reveal(path)}
          title={t("Reveal in Finder")}
          aria-label={t("Reveal in Finder")}
        >
          <LocateFixed size={13} />
        </button>
      </div>
      {error ? (
        <div className="wb-project-files-state is-error">
          <span>{error}</span>
          <button type="button" onClick={() => void load()}>
            {t("Retry")}
          </button>
        </div>
      ) : loading && entries.length === 0 ? (
        <div className="wb-project-files-state">{t("Loading files")}</div>
      ) : entries.length === 0 ? (
        <div className="wb-project-files-state">
          <File size={18} />
          <span>{t("This folder is empty")}</span>
        </div>
      ) : (
        <div className="wb-project-files-list">
          {entries.map((entry) => {
            const entryPath = joinPath(path, entry.name);
            const busy = previewLoading === entryPath;
            return (
              <div className="wb-project-file-row" key={entryPath}>
                <button
                  type="button"
                  className="wb-project-file-main"
                  disabled={busy}
                  onClick={() =>
                    entry.directory
                      ? navigate(entryPath)
                      : void openPreview(entry)
                  }
                  title={entry.name}
                >
                  {busy ? (
                    <RefreshCw size={14} className="is-spinning" />
                  ) : entry.directory ? (
                    <Folder size={15} />
                  ) : (
                    <FileCode2 size={15} />
                  )}
                  <span>{entry.name}</span>
                  {entry.directory && (
                    <ChevronRight
                      size={13}
                      className="wb-project-file-chevron"
                    />
                  )}
                </button>
                <button
                  type="button"
                  className="wb-project-files-mini"
                  onClick={() => void reveal(entryPath)}
                  title={t("Reveal in Finder")}
                  aria-label={t("Reveal in Finder")}
                >
                  <LocateFixed size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      {truncated && (
        <div className="wb-project-files-note">
          {t("Some files are not shown")}
        </div>
      )}
      {previewError && (
        <div className="wb-project-files-preview-error">
          <span>{previewError}</span>
          <button type="button" onClick={() => setPreviewError(null)}>
            {t("Dismiss")}
          </button>
        </div>
      )}
      {preview && (
        <div
          className="wb-project-preview"
          role="dialog"
          aria-label={preview.name}
        >
          <div className="wb-project-preview-header">
            <span title={preview.path}>{preview.name}</span>
            <div>
              <button
                type="button"
                className="wb-project-files-mini"
                onClick={() => void reveal(preview.path)}
                title={t("Reveal in Finder")}
                aria-label={t("Reveal in Finder")}
              >
                <LocateFixed size={13} />
              </button>
              <button
                type="button"
                className="wb-project-files-mini"
                onClick={() => setPreview(null)}
                title={t("Close preview")}
                aria-label={t("Close preview")}
              >
                <X size={14} />
              </button>
            </div>
          </div>
          {preview.data.kind === "text" ? (
            <pre>{preview.data.content}</pre>
          ) : preview.data.kind === "image" &&
            preview.data.content.startsWith("data:") ? (
            <img
              src={preview.data.content}
              alt={preview.name}
              onError={() => {
                setPreview(null);
                setPreviewError(t("Unable to preview this file"));
              }}
            />
          ) : (
            <div className="wb-project-files-state">
              <FileImage size={18} />
              <span>{t("Binary files cannot be previewed")}</span>
            </div>
          )}
          {preview.data.truncated && (
            <div className="wb-project-files-note">
              {t("Preview truncated")}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
