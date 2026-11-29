import { useEffect, useState } from "react";
import { ArrowRight, FolderOpen, Play, Plus } from "lucide-react";
import { artUrl } from "./bridge";
import type { Entry, Theme } from "./types";
import "./console-home.css";
import { ControllerBadge } from "./ControllerProfile";

export default function ConsoleHome({
  platform = "WINDOWS",
  games,
  allGames,
  apps,
  theme,
  onOpen,
  onPlay,
  onDiscover,
  onAdd,
  onLibrary,
  busy,
}: {
  platform?: "WINDOWS" | "CHROME";
  games: Entry[];
  allGames?: Entry[];
  theme?: Theme;
  apps: Entry[];
  onOpen: (e: Entry) => void;
  onPlay: (e: Entry) => void;
  onDiscover: () => void;
  onAdd: () => void;
  onLibrary: () => void;
  busy: boolean;
}) {
  const [active, setActive] = useState("");
  const [section, setSection] = useState("recent");
  const sections = (theme?.sections || ["recent"]).filter(
    (s) =>
      ["recent", "favorites", "all"].includes(s) &&
      !theme?.hiddenSections.includes(s),
  );
  const currentSection = sections.includes(section) ? section : sections[0];
  const shown =
    currentSection === "favorites"
      ? (allGames || games).filter((g) => g.favorite)
      : currentSection === "all"
        ? allGames || games
        : currentSection === "recent"
          ? games
          : [];
  const current = shown.find((e) => e.id === active) || shown[0];
  useEffect(() => {
    if (!active && games[0]) setActive(games[0].id);
  }, [games, active]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <div className="console-home">
      {current?.hero && !theme?.backgroundImage && (
        <img
          className="console-backdrop"
          key={current.id}
          src={artUrl(current.hero)}
          alt=""
        />
      )}
      <div className="console-backdrop-shade" />
      <div className="console-topline">
        <div>
          <span className="console-eyebrow">
            YOUR LIBRARY <i /> {String(games.length).padStart(2, "0")} TITLES
          </span>
          <h1>
            Jump back in<span className="heading-slashes">//</span>
          </h1>
          <div className="home-section-tabs">
            {sections.map((s) => (
              <button
                key={s}
                aria-pressed={s === currentSection}
                onClick={() => setSection(s)}
              >
                {
                  (
                    {
                      recent: games.some((g) => g.lastPlayed || g.lastOpened)
                        ? "Recent"
                        : "Your games",
                      favorites: "Favorites",
                      all: "All games",
                    } as Record<string, string>
                  )[s]
                }
              </button>
            ))}
          </div>
        </div>
        <button onClick={onLibrary}>
          View library <ArrowRight size={19} />
        </button>
      </div>
      <div className="console-games" aria-label="Recent games">
        {shown.map((game, i) => (
          <button
            key={game.id}
            aria-label={`Open ${game.name}`}
            className={`console-game ${current?.id === game.id ? "chosen" : ""}`}
            onFocus={() => setActive(game.id)}
            onMouseEnter={() => setActive(game.id)}
            onClick={() => onOpen(game)}
          >
            {game.cover ? (
              <img src={artUrl(game.cover)} alt={game.name} />
            ) : (
              <span className="console-missing">
                {game.icon && <img src={artUrl(game.icon)} alt="" />}
                <strong>{game.name}</strong>
                <small>Choose artwork in Manage</small>
              </span>
            )}
            <span className="console-card-label">{game.name}</span>
            <ControllerBadge entry={game} />
            <span className="console-platform">
              {game.demo ? "DEMO" : game.source.toUpperCase()}
            </span>
            <span className="console-card-number">
              {String(i + 1).padStart(2, "0")}
            </span>
          </button>
        ))}
        <button className="console-add" onClick={onAdd}>
          <Plus size={42} />
          <span>Add a game</span>
        </button>
      </div>
      {current ? (
        <section className="console-selection">
          <div>
            <span className="console-source">
              <i />
              {current.demo
                ? "DEMO ARTWORK"
                : current.source.toUpperCase()}{" "}
              <span>/</span> {current.demo ? "PREVIEW" : "READY TO PLAY"}
            </span>
            <h2>{current.name}</h2>
            <p>
              {current.description ||
                (platform === "CHROME"
                  ? "Launch your imported ROM or open this web game in Chrome."
                  : "Your next session starts here. Launch straight from your installed library.")}
            </p>
          </div>
          <div className="console-actions">
            <button
              className="console-play"
              disabled={busy || current.demo}
              onClick={() => onPlay(current)}
            >
              <Play size={24} fill="currentColor" />
              {busy ? "Launching…" : "Play"}
              <ArrowRight size={22} />
            </button>
            <button onClick={() => onOpen(current)}>
              Game details <ArrowRight size={20} />
            </button>
          </div>
          <div className="console-selection-meta">
            <span>
              {current.lastPlayed
                ? "LAST SESSION"
                : current.lastOpened
                  ? "LAST OPENED"
                  : "LIBRARY STATUS"}
              <strong>
                {current.lastPlayed || current.lastOpened
                  ? new Date(
                      current.lastPlayed || current.lastOpened!,
                    ).toLocaleDateString()
                  : platform === "CHROME"
                    ? "IN YOUR LIBRARY"
                    : "INSTALLED LOCALLY"}
              </strong>
            </span>
            <span>
              PLATFORM<strong>{platform}</strong>
            </span>
          </div>
        </section>
      ) : (
        <section className="console-selection console-empty">
          <div>
            <span className="console-source">Library</span>
            <h2>Your games, ready to play.</h2>
            <p>
              {platform === "CHROME"
                ? "Add web games or import a local ROM to get started."
                : "Connect installed Steam, Epic and Windows games."}
            </p>
          </div>
          <button className="console-play" disabled={busy} onClick={onDiscover}>
            <FolderOpen size={23} />
            {busy
              ? "Connecting…"
              : platform === "CHROME"
                ? "Add web game"
                : "Find installed games"}
          </button>
        </section>
      )}
      <section
        className="console-apps"
        hidden={!!theme?.hiddenSections.includes("apps")}
      >
        <div className="console-apps-heading">
          <div>
            <h2>
              Quick launch<span className="heading-slashes">//</span>
            </h2>
          </div>
          <span>{String(apps.length).padStart(2, "0")} CONNECTED APPS</span>
        </div>
        <div className="console-app-row">
          {apps.map((app) => (
            <button
              key={app.id}
              aria-label={`Launch ${app.name}`}
              className={app.cover ? "app-has-art" : ""}
              onClick={() => onPlay(app)}
              disabled={busy}
            >
              {app.cover && (
                <img
                  className="app-card-art"
                  src={artUrl(app.cover)}
                  alt=""
                  onError={(e) => {
                    e.currentTarget.hidden = true;
                  }}
                />
              )}
              {app.icon || app.cover ? (
                <img src={artUrl(app.icon || app.cover)} alt="" />
              ) : (
                <span className="console-app-letter">
                  {app.name.slice(0, 1)}
                </span>
              )}
              <span>{app.name}</span>
              <ArrowRight className="app-launch-arrow" size={16} />
            </button>
          ))}
          <button onClick={onDiscover} disabled={busy}>
            <Plus size={26} />
            <span>
              {platform === "CHROME" ? "Add web game" : "Connect apps"}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
}
