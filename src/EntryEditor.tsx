import { isChromeApp } from "./platform";
import { checkedWebUrl } from "./webStorage";
import { useState, type SyntheticEvent } from "react";
import {
  Check,
  FolderOpen,
  ImagePlus,
  Trash2,
  X,
  ChevronDown,
} from "lucide-react";
import { bridge, artUrl } from "./bridge";
import { Button, Modal, Select } from "./ui";
import type { Entry, EntryKind } from "./types";
import { GENRES, gameGenres, categoryGenres } from "./library";
import ControllerProfile from "./ControllerProfile";
const img = (path?: string, fallback = "/art/hero.jpg") =>
  path ? artUrl(path) : fallback;
const unavailableArt =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500"><rect width="800" height="500" fill="#192019"/><text x="400" y="250" fill="#819475" text-anchor="middle" font-family="Segoe UI,Arial" font-size="18" letter-spacing="4">ARTWORK UNAVAILABLE</text></svg>',
  );
const onArtworkError = (event: SyntheticEvent<HTMLImageElement>) => {
  const element = event.currentTarget;
  if (element.dataset.failed) return;
  element.dataset.failed = "true";
  element.src = unavailableArt;
};
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export default function EntryEditor({
  editor,
  collectionNames,
  onClose,
  onSave,
  onDelete,
  notify,
}: {
  editor: { entry: Entry; fresh: boolean };
  collectionNames: string[];
  onClose: () => void;
  onSave: (entry: Entry) => void;
  onDelete: (id: string) => void;
  notify: (message: string) => void;
}) {
  const [draft, setDraft] = useState<Entry>(structuredClone(editor.entry));
  const [args, setArgs] = useState(editor.entry.args.join("\n"));
  const [categories, setCategories] = useState(
    (editor.entry.categories.length
      ? editor.entry.categories
      : gameGenres(editor.entry).filter((g) => g !== "Uncategorized")
    ).join(", "),
  );
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const patch = (p: Partial<Entry>) => setDraft((s) => ({ ...s, ...p }));
  const pickArt = async (type: "cover" | "hero" | "icon") => {
    setPicking(true);
    try {
      const path = await bridge.chooseArtwork();
      if (path) patch({ [type]: path });
    } catch (e) {
      notify(errorText(e));
    } finally {
      setPicking(false);
    }
  };
  const save = () => {
    if (!draft.name.trim()) {
      setError("Give this entry a name.");
      return;
    }
    if (!draft.target.trim()) {
      setError("Select an executable, shortcut, or supported launcher URI.");
      return;
    }
    if (draft.target.length > 4096 || draft.name.length > 200) {
      setError("The name or target is too long.");
      return;
    }
    if (isChromeApp && !draft.webRomId) {
      try {
        checkedWebUrl(draft.target);
      } catch (e) {
        setError(String(e));
        return;
      }
    }
    onSave({
      ...draft,
      name: draft.name.trim(),
      target: draft.target.trim(),
      args: args.split("\n").filter(Boolean),
      genres: categoryGenres(categories.split(",")),
      categories: categories
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean),
    });
  };
  return (
    <Modal
      title={
        editor.fresh
          ? draft.kind === "app"
            ? "An essential, within reach."
            : "Make room for adventure."
          : `Make ${draft.name} yours.`
      }
      subtitle={
        editor.fresh
          ? isChromeApp
            ? "Add an HTTPS web game or website, then choose your artwork."
            : "Choose a Windows executable or shortcut. We’ll take it from here."
          : "Artwork, organization, and launch settings."
      }
      onClose={onClose}
      wide
    >
      <div className="entry-editor">
        <div className="artwork-editor">
          <button
            disabled={picking}
            onClick={() => void pickArt("cover")}
            className="cover-picker"
          >
            {draft.cover ? (
              <img
                onError={onArtworkError}
                src={img(draft.cover)}
                alt="Cover preview"
              />
            ) : (
              <span className="editor-no-art">
                {draft.name ? draft.name.slice(0, 2).toUpperCase() : "+"}
              </span>
            )}
            <span>
              <ImagePlus size={19} />
              Change cover
            </span>
          </button>
          <button
            disabled={picking}
            onClick={() => void pickArt("hero")}
            className="banner-picker"
          >
            {draft.hero || draft.cover ? (
              <img
                onError={onArtworkError}
                src={img(draft.hero || draft.cover)}
                alt="Banner preview"
              />
            ) : (
              <span className="editor-no-art banner">
                YOUR WORLD, YOUR ARTWORK
              </span>
            )}
            <span>
              <ImagePlus size={19} />
              Change hero banner
            </span>
          </button>
          <Button disabled={picking} onClick={() => void pickArt("icon")}>
            <ImagePlus size={16} />
            {draft.icon ? "Replace icon" : "Add custom icon"}
          </Button>
          {draft.icon && (
            <img
              onError={onArtworkError}
              className="custom-icon-preview"
              src={img(draft.icon)}
              alt="Custom icon"
            />
          )}
        </div>
        <div className="entry-fields">
          <div className="two-col">
            <label className="field">
              <span>Name</span>
              <input
                aria-label="Entry name"
                value={draft.name}
                maxLength={200}
                onChange={(e) => patch({ name: e.target.value })}
                placeholder="Your next favorite"
              />
            </label>
            <Select
              label="Type"
              value={draft.kind}
              values={[
                { value: "game", label: "Game" },
                { value: "app", label: "Application" },
              ]}
              onChange={(v) => patch({ kind: v as EntryKind })}
            />
          </div>
          <label className="field">
            <span>
              {isChromeApp
                ? draft.webRomId
                  ? "Imported ROM"
                  : "Game or website address"
                : "Launch target"}
            </span>
            <span className="input-with-button">
              <input
                aria-label={isChromeApp ? "Game address" : "Launch target"}
                readOnly={isChromeApp && !!draft.webRomId}
                value={draft.target}
                onChange={(e) => patch({ target: e.target.value })}
                placeholder={
                  isChromeApp
                    ? "https://example.com/game"
                    : "C:\\Games\\YourGame.exe"
                }
              />
              <Button
                label="Browse executable or shortcut"
                disabled={isChromeApp}
                onClick={() =>
                  void (async () => {
                    try {
                      const path = await bridge.chooseTarget();
                      if (path)
                        patch({
                          target: path,
                          name:
                            draft.name ||
                            path
                              .split(/[\\/]/)
                              .pop()
                              ?.replace(/\.(exe|lnk|url)$/i, "") ||
                            "",
                        });
                    } catch (e) {
                      notify(errorText(e));
                    }
                  })()
                }
              >
                <FolderOpen size={18} />
              </Button>
            </span>
          </label>
          <label className="field">
            <span>Description</span>
            <textarea
              aria-label="Description"
              value={draft.description}
              maxLength={isChromeApp ? 1200 : 5000}
              rows={3}
              onChange={(e) => patch({ description: e.target.value })}
              placeholder="A few words about this world…"
            />
          </label>
          {draft.kind === "game" && (
            <fieldset className="genre-editor">
              <legend>Game genres</legend>
              <p>Choose all that fit. Games appear in each selected section.</p>
              <div>
                {GENRES.map((genre) => {
                  const selected = categoryGenres(
                    categories.split(","),
                  ).includes(genre);
                  return (
                    <button
                      type="button"
                      key={genre}
                      aria-pressed={selected}
                      onClick={() => {
                        const values = categories
                          .split(",")
                          .map((v) => v.trim())
                          .filter(Boolean);
                        setCategories(
                          (selected
                            ? values.filter(
                                (v) => !categoryGenres([v]).includes(genre),
                              )
                            : [...values, genre]
                          ).join(", "),
                        );
                      }}
                    >
                      {genre}
                      {selected && <Check size={14} />}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}
          <label className="field">
            <span>
              Categories <small>Separate with commas</small>
            </span>
            <input
              value={categories}
              onChange={(e) => setCategories(e.target.value)}
              placeholder="Adventure, Indie, Co-op"
            />
          </label>
          {collectionNames.length > 0 && (
            <div className="field">
              <span>Collections</span>
              <div className="collection-checkboxes">
                {collectionNames.map((c) => (
                  <label key={c}>
                    <input
                      type="checkbox"
                      checked={draft.collections.includes(c)}
                      onChange={(e) =>
                        patch({
                          collections: e.target.checked
                            ? [...draft.collections, c]
                            : draft.collections.filter((v) => v !== c),
                        })
                      }
                    />
                    {c}
                  </label>
                ))}
              </div>
            </div>
          )}
          {!isChromeApp && (
            <details className="advanced-settings">
              <summary>
                Advanced launch settings <ChevronDown size={15} />
              </summary>
              <label className="field">
                <span>
                  Arguments{" "}
                  <small>One argument per line, no extra shell quoting</small>
                </span>
                <textarea
                  aria-label="Launch arguments"
                  value={args}
                  onChange={(e) => setArgs(e.target.value)}
                  rows={3}
                  placeholder="--fullscreen"
                />
              </label>
              <label className="field">
                <span>
                  Working directory <small>Optional</small>
                </span>
                <input
                  value={draft.workingDir || ""}
                  onChange={(e) => patch({ workingDir: e.target.value })}
                  placeholder="Use the executable directory"
                />
              </label>
              {draft.kind === "game" && (
                <label className="field">
                  <span>
                    Session tracking executable <small>Optional override</small>
                  </span>
                  <div className="input-with-button">
                    <input
                      aria-label="Session tracking executable"
                      placeholder="Detect automatically"
                      value={draft.trackingTarget || ""}
                      onChange={(e) =>
                        patch({ trackingTarget: e.target.value })
                      }
                    />
                    <Button
                      onClick={() =>
                        void bridge
                          .chooseTarget()
                          .then((path) => {
                            if (path) patch({ trackingTarget: path });
                          })
                          .catch((e) => notify(errorText(e)))
                      }
                    >
                      Browse
                    </Button>
                  </div>
                </label>
              )}
              <div className="info-note">
                Steam and Epic games use their installation folders for
                tracking. If a launcher cannot be matched, choose the actual
                game executable below.
              </div>
            </details>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="modal-actions">
        {!editor.fresh ? (
          <div className="delete-action">
            <Button
              className="danger"
              onClick={() =>
                deleteConfirm ? onDelete(draft.id) : setDeleteConfirm(true)
              }
            >
              <Trash2 size={16} />
              {deleteConfirm ? "Confirm removal" : "Remove from library"}
            </Button>
            {deleteConfirm && (
              <small>
                {isChromeApp
                  ? "Removes the imported copy and its saves from this profile. Original files are untouched."
                  : "This does not uninstall the application."}
              </small>
            )}
          </div>
        ) : (
          <Button onClick={onClose}>Cancel</Button>
        )}
        <Button className="primary" onClick={save}>
          <Check size={17} />
          {editor.fresh ? "Add to library" : "Save changes"}
        </Button>
      </div>
    </Modal>
  );
}
