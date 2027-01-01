"use client";
import { useRef, useState } from "react";
import "./delete-project.css";

type Props = {
  project: { id: number; projectName: string };
  apiBase: string;
  disabled: boolean;
  current: boolean;
  onRemoved: () => void;
};

export function DeleteProject({
  project,
  apiBase,
  disabled,
  current,
  onRemoved,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const title = "delete-project-" + project.id;
  async function remove() {
    if (disabled || pending.current || !dialog.current?.open) return;
    pending.current = true;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(apiBase + "/" + project.id, {
        method: "DELETE",
        signal: AbortSignal.timeout(20000),
      });
      if (response.status !== 204) throw new Error();
    } catch {
      setError(
        "Deletion could not be confirmed. Refresh the repository list before trying again.",
      );
      return;
    } finally {
      pending.current = false;
      setSaving(false);
    }
    dialog.current?.close();
    onRemoved();
  }
  return (
    <>
      <button
        type="button"
        className="ig-trash"
        disabled={disabled || saving}
        title={"Delete " + project.projectName}
        aria-label={"Delete " + project.projectName + " from ImpactGraph"}
        onClick={() => {
          setError("");
          dialog.current?.showModal();
        }}
      >
        <svg
          aria-hidden="true"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
        </svg>
      </button>
      <dialog
        ref={dialog}
        className="ig-confirm"
        aria-labelledby={title}
        aria-describedby={title + "-detail"}
        onCancel={(e) => {
          if (pending.current) e.preventDefault();
        }}
      >
        <h2 id={title}>Delete {project.projectName}?</h2>
        <small>
          Project #{project.id}
          {current ? " · Current project" : ""}
        </small>
        <p id={title + "-detail"}>
          This permanently removes the project, dependency graph and saved
          comparisons from ImpactGraph. The GitHub repository and local files
          stay intact.
        </p>
        {error && <p role="alert">{error}</p>}
        <div>
          <button
            type="button"
            disabled={saving}
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={disabled || saving || !!error}
            onClick={remove}
          >
            {saving ? "Deleting…" : "Delete project"}
          </button>
        </div>
      </dialog>
    </>
  );
}
