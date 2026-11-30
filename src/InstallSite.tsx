import { useEffect, useState, useRef } from "react";
import {
  ArrowUpRight,
  Check,
  Download,
  Gamepad2,
  HardDrive,
  Layers,
  MonitorPlay,
  Plus,
  X,
} from "lucide-react";
import "./install-site.css";
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
const systems = [
  "NES",
  "Super Nintendo",
  "Game Boy / Color",
  "Game Boy Advance",
  "Genesis / 32X",
  "Nintendo 64",
  "Nintendo DS",
  "PlayStation",
  "Atari 2600",
];
export default function InstallSite() {
  const dialog = useRef<HTMLElement>(null);
  const [prompt, setPrompt] = useState<InstallEvent | null>(null),
    [guide, setGuide] = useState(false),
    [installed, setInstalled] = useState(
      localStorage.getItem("playframe-installed") === "yes",
    ),
    [installing, setInstalling] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const offer = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallEvent);
      setInstalled(false);
    };
    const done = () => {
      localStorage.setItem("playframe-installed", "yes");
      setInstalled(true);
      setGuide(false);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", offer);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", offer);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  useEffect(() => {
    if (!guide) return;
    const previous = document.activeElement as HTMLElement | null;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGuide(false);
      if (e.key === "Tab") {
        const items = dialog.current?.querySelectorAll<HTMLElement>(
          "button:not([disabled]),a[href]",
        );
        if (!items?.length) return;
        const first = items[0],
          last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("keydown", close);
      previous?.focus();
    };
  }, [guide]);
  const install = async () => {
    if (installed) {
      location.href = "/?app";
      return;
    }
    if (!prompt) {
      setGuide(true);
      return;
    }
    setInstalling(true);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
        localStorage.setItem("playframe-installed", "yes");
      }
      setPrompt(null);
    } catch (e) {
      setError(String(e));
      setGuide(true);
    } finally {
      setInstalling(false);
    }
  };
  return (
    <div className="product-site">
      <header className="product-nav">
        <a href="#" className="product-brand">
          <img src="/pwa/icon-192.png" alt="" />
          Playframe
        </a>
        <nav aria-label="Product navigation">
          <a href="#experience">Experience</a>
          <a href="#play">Built-in play</a>
          <a href="#questions">Questions</a>
        </nav>
        <button
          className="product-install small"
          onClick={() => void install()}
          disabled={installing}
        >
          {installed ? "Open Playframe" : "Install Playframe"}
        </button>
      </header>
      <main>
        <section className="product-hero">
          <span className="product-eyebrow">PLAYFRAME FOR CHROMEOS</span>
          <h1>
            Your library.
            <br />
            <span>A bigger stage.</span>
          </h1>
          <p>
            A beautiful home for the games you love.
            <br className="product-desktop-break" /> The Playframe experience,
            in an app of its own.
          </p>
          <div className="product-hero-actions">
            <button
              className="product-install"
              onClick={() => void install()}
              disabled={installing}
            >
              <Download size={19} />
              {installing
                ? "Installing…"
                : installed
                  ? "Open Playframe"
                  : "Install Playframe"}
            </button>
            <a className="product-text-link" href="/?app">
              Explore the app
            </a>
          </div>
          <small>For ChromeOS · Free to install · No account required</small>
          <div className="product-showcase">
            <div className="product-window-bar">
              <span />
              <span />
              <span />
              <i>Playframe</i>
            </div>
            <img
              src="/pwa/dashboard-preview.webp"
              alt="Playframe’s blue desktop interface with large game covers, selected-game details and quick launch"
              fetchPriority="high"
            />
          </div>
          <p className="product-caption">
          Example library with official game artwork. Game availability varies by platform.
          </p>
        </section>
        <section className="product-experience" id="experience">
          <div className="product-section-intro">
            <span className="product-eyebrow">
              FAMILIAR. DOWN TO THE DETAILS.
            </span>
            <h2>
              All your favorites.
              <br />
              One unmistakable home.
            </h2>
            <p>
              The desktop interface you know, brought to your Chromebook. Big
              artwork, sharp blue accents and a library that feels like yours.
            </p>
          </div>
          <div className="product-features">
            <article>
              <Layers />
              <h3>Your collection, composed.</h3>
              <p>
                Browse genres, pin favorites and jump back into recently played
                games. The same library views and game details as desktop.
              </p>
            </article>
            <article>
              <Gamepad2 />
              <h3>However you play.</h3>
              <p>
                Keyboard, touch or a standard gamepad. Open web games or play
                your own supported ROMs with built-in console engines.
              </p>
            </article>
            <article>
              <HardDrive />
              <h3>Progress stays close.</h3>
              <p>
                Local saves, exportable checkpoints and your own artwork. Your
                ROMs, BIOS files and save states stay on your device.
              </p>
            </article>
          </div>
        </section>
        <section className="product-play" id="play">
          <div>
            <span className="product-eyebrow">THE CLASSICS. BUILT IN.</span>
            <h2>
              A little nostalgia.
              <br />A lot to play.
            </h2>
            <p>
              Bring your own game files. Playframe takes care of the player,
              with nine console engines ready when you need them.
            </p>
            <div className="product-console-list">
              {systems.map((s) => (
                <span key={s}>
                  <Check size={15} />
                  {s}
                </span>
              ))}
            </div>
            <p className="product-footnote">
              No games or BIOS files are included. Compatibility and performance
              vary by game and device. Open each console online once before
              playing offline.
            </p>
          </div>
          <div
            className="product-save-visual"
            aria-label="Local game session features"
          >
            <div className="product-icon-orbit">
              <img src="/pwa/icon-512.png" alt="Playframe" />
            </div>
            <div className="product-session-row">
              <MonitorPlay />
              <span>
                Built-in console player
                <small>Launch directly from your library</small>
              </span>
              <Check />
            </div>
            <div className="product-session-row">
              <HardDrive />
              <span>
                Local save states
                <small>Save, restore, export. Keep playing.</small>
              </span>
              <Check />
            </div>
            <div className="product-session-row">
              <Gamepad2 />
              <span>
                Your choice of controls
                <small>Keyboard, gamepad and touch</small>
              </span>
              <Check />
            </div>
          </div>
        </section>
        <section className="product-faq" id="questions">
          <div>
            <span className="product-eyebrow">GOOD TO KNOW</span>
            <h2>
              A few things,
              <br />
              before you play.
            </h2>
          </div>
          <div>
            {[
              [
                "How do I install it?",
                "Select Install Playframe and confirm Chrome’s installation dialog. If the button shows instructions, use Chrome’s menu → Cast, save, and share → Install page as app. Once installed, open Playframe from your Chromebook launcher. It starts directly in your dashboard.",
              ],
              [
                "Is this the same as the Windows app?",
                "The dashboard, library, game details, appearance and layout settings use the same interface and components as the Windows app. ChromeOS supports web games and local ROMs. Windows executable launching, Android app detection, system overlays and hardware temperature readings are not available in Chrome.",
              ],
              [
                "Can I play offline?",
                "The dashboard is available after offline setup finishes. Open a console game online once to cache its engine, then use it offline. Web games have their own internet requirements. Keep exported copies of important saves; clearing browser data removes local files.",
              ],
              [
                "Will my current library stay?",
                "Yes. This update keeps the existing ChromeOS library, artwork, ROMs and saves on the same website address and in the same Chrome profile. Nothing from your Windows library is uploaded or shared automatically.",
              ],
              [
                "What about Windows?",
                "Windows 10/11 x64 users can download the separate Windows installer from GitHub. That build includes Playframe’s native desktop features. The installer is unsigned, so Windows may display a warning.",
              ],
            ].map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus size={18} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="product-final">
          <img src="/pwa/icon-192.png" alt="" />
          <h2>Make room for play.</h2>
          <p>Your next session starts here.</p>
          <button
            className="product-install"
            onClick={() => void install()}
            disabled={installing}
          >
            {installed ? "Open Playframe" : "Install Playframe"}
          </button>
          <a href="/?app">Open dashboard in Chrome</a>
        </section>
      </main>
      <footer className="product-footer">
        <strong>Playframe</strong>
        <span>Made for your library.</span>
        <a
          href="https://github.com/MDGMusic/Playframe"
          target="_blank"
          rel="noreferrer"
        >
          Source & releases
        </a>
        <a href="https://github.com/MDGMusic/Playframe/releases/download/v0.6.0/Playframe_0.6.0_x64-setup.exe">
          Download for Windows
        </a>
      </footer>
      {guide && (
        <div
          className="product-dialog-backdrop"
          onClick={() => setGuide(false)}
        >
          <section
            ref={dialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-title"
            className="product-dialog"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              autoFocus
              className="product-close"
              aria-label="Close install instructions"
              onClick={() => setGuide(false)}
            >
              <X />
            </button>
            <img src="/pwa/icon-192.png" alt="" />
            <h2 id="install-title">Install Playframe</h2>
            <p>
              Open this page in Chrome on your Chromebook. Choose the install
              icon in the address bar, or:
            </p>
            <div className="product-install-path">
              Chrome menu <span>Cast, save, and share</span>
              <strong>Install page as app</strong>
            </div>
            <p>
              Confirm Install. Playframe will appear in your launcher and open
              directly to your game library.
            </p>
            <p className="product-footnote">
              If your school or work manages this Chromebook, installation may
              be restricted. You can still open the dashboard in Chrome when
              access is allowed.
            </p>
            {error && <p role="alert">{error}</p>}
            <a className="product-install" href="/?app">
              Open dashboard
            </a>
          </section>
        </div>
      )}
    </div>
  );
}
