import { useEffect, useRef, useState } from "react";
import {
  Keyboard,
  MousePointer2,
  RefreshCw,
  Settings2,
  X,
} from "lucide-react";
import type { ConnectionHealth } from "../proxy/scramjetManager";
import { scramjetManager } from "../proxy/scramjetManager";

type Props = {
  health: ConnectionHealth;
  deadzone: number;
  layout: "xbox" | "nintendo";
  onDeadzoneChange: (value: number) => void;
  onLayoutChange: (value: "xbox" | "nintendo") => void;
  onReconnect: () => void;
  onClose: () => void;
};

type PadState = {
  id: string;
  buttons: boolean[];
  axes: number[];
};

const buttonNames = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu"];

export function StreamHUD({
  health,
  deadzone,
  layout,
  onDeadzoneChange,
  onLayoutChange,
  onReconnect,
  onClose,
}: Props) {
  const [pad, setPad] = useState<PadState | null>(null);
  const [showControls, setShowControls] = useState(false);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [trackpad, setTrackpad] = useState(false);
  const [fps] = useState<number | null>(null);
  const [streamFps, setStreamFps] = useState<number | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    const poll = () => {
      const current = Array.from(navigator.getGamepads()).find(
        (gamepad): gamepad is Gamepad => Boolean(gamepad?.connected),
      );
      if (current) {
        setPad({
          id: current.id,
          buttons: current.buttons.map((button) => button.pressed),
          axes: Array.from(current.axes),
        });
      } else {
        setPad(null);
      }
      pollRef.current = window.requestAnimationFrame(poll);
    };
    pollRef.current = window.requestAnimationFrame(poll);
    return () => {
      if (pollRef.current !== null) cancelAnimationFrame(pollRef.current);
    };
  }, [onClose]);

  useEffect(() => {
    const interval = window.setInterval(
      () => setStreamFps(scramjetManager.readStreamFps()),
      1000,
    );
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.shiftKey && event.key === "Tab") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const normalized = (button: string) =>
    layout === "nintendo"
      ? button === "A"
        ? "B"
        : button === "B"
          ? "A"
          : button === "X"
            ? "Y"
            : button === "Y"
              ? "X"
              : button
      : button;

  return (
    <div className="stream-hud" role="dialog" aria-label="Stream controls">
      <header className="hud-header">
        <div>
          <span className="eyebrow">KASUMI · STREAM HUD</span>
          <strong>{health.connected ? "Stream connected" : "Reconnecting…"}</strong>
        </div>
        <button className="icon-button" onClick={onClose} aria-label="Close HUD">
          <X size={18} />
        </button>
      </header>

      <div className="hud-stats">
        <div><span>WISP PING</span><strong>{health.latency ?? "—"}<small> ms</small></strong></div>
        <div><span>JITTER</span><strong>{health.jitter ?? "—"}<small> ms</small></strong></div>
        <div><span>TRANSPORT</span><strong className="transport-name">{health.transport}</strong></div>
        <div><span>FPS</span><strong>{streamFps ?? fps ?? "—"}</strong></div>
      </div>

      <div className="hud-controller">
        <div className="hud-section-title"><span>CONTROLLER</span><span>{pad ? "CONNECTED" : "NOT DETECTED"}</span></div>
        <p className="controller-name">{pad ? `${controllerType(pad.id)} · ${pad.id}` : "Connect a controller and press any button"}</p>
        {pad && (
          <div className="button-grid">
            {buttonNames.map((button, index) => (
              <span className={pad.buttons[index] ? "button-test active" : "button-test"} key={button}>
                {normalized(button)}
              </span>
            ))}
          </div>
        )}
        {pad && (
          <p className="axis-readout">
            Sticks · {pad.axes.slice(0, 4).map((axis) => axis.toFixed(2)).join(" / ")}
          </p>
        )}
        <div className="hud-options">
          <label>
            Deadzone <b>{Math.round(deadzone * 100)}%</b>
            <input
              type="range"
              min="0"
              max="0.5"
              step="0.01"
              value={deadzone}
              onChange={(event) => onDeadzoneChange(Number(event.target.value))}
            />
          </label>
          <label>
            Button layout
            <select value={layout} onChange={(event) => onLayoutChange(event.target.value as "xbox" | "nintendo")}>
              <option value="xbox">Xbox</option>
              <option value="nintendo">Nintendo (A/B · X/Y swapped)</option>
            </select>
          </label>
        </div>
      </div>

      <div className="hud-tools">
        <button onClick={() => setShowControls((value) => !value)}><Settings2 size={16} /> {showControls ? "Hide controls" : "Touch controls"}</button>
        <button onClick={() => setShowKeyboard((value) => !value)}><Keyboard size={16} /> Remote keyboard</button>
        <button onClick={() => setTrackpad((value) => !value)}><MousePointer2 size={16} /> {trackpad ? "Close trackpad" : "Trackpad mode"}</button>
      </div>

      {showControls && (
        <div className="virtual-pad" aria-label="Virtual controller surface">
          <div className="virtual-dpad">
            {["↑", "←", "●", "→", "↓"].map((key) => (
              <button key={key} aria-label={`D-pad ${key}`} onPointerDown={() => scramjetManager.dispatchKey(({ "↑": "ArrowUp", "↓": "ArrowDown", "←": "ArrowLeft", "→": "ArrowRight" } as Record<string, string>)[key] ?? key, "keydown")} onPointerUp={() => scramjetManager.dispatchKey(({ "↑": "ArrowUp", "↓": "ArrowDown", "←": "ArrowLeft", "→": "ArrowRight" } as Record<string, string>)[key] ?? key, "keyup")}>{key}</button>
            ))}
          </div>
          <div className="virtual-face">
            {["Y", "X", "B", "A"].map((button) => (
              <button key={button} aria-label={`Virtual ${normalized(button)}`} onPointerDown={() => scramjetManager.dispatchKey(({ A: " ", B: "e", X: "r", Y: "q" } as Record<string, string>)[normalized(button)] ?? normalized(button), "keydown")} onPointerUp={() => scramjetManager.dispatchKey(({ A: " ", B: "e", X: "r", Y: "q" } as Record<string, string>)[normalized(button)] ?? normalized(button), "keyup")}>{normalized(button)}</button>
            ))}
          </div>
          <div className="virtual-bumpers"><button>L1</button><button>L2</button><button>R2</button><button>R1</button></div>
          <p>Touch input is forwarded as browser keyboard/pointer events; gamepad-only titles need a native controller.</p>
        </div>
      )}

      {showKeyboard && (
        <div className="remote-keyboard">
          <p>Keyboard input is sent to the focused game frame when browser permissions allow.</p>
          <textarea aria-label="Remote keyboard input" placeholder="Type to send keys to the focused stream…" onKeyDown={(event) => scramjetManager.dispatchKey(event.key, "keydown")} onKeyUp={(event) => scramjetManager.dispatchKey(event.key, "keyup")} />
          <div className="key-row">{["Esc", "Tab", "Ctrl", "Alt", "Space", "Enter", "⌫"].map((key) => <button key={key}>{key}</button>)}</div>
        </div>
      )}

      {trackpad && (
        <div className="trackpad-surface" onPointerMove={(event) => { event.currentTarget.setAttribute("data-moving", "true"); scramjetManager.dispatchPointer("pointermove", event.nativeEvent.offsetX, event.nativeEvent.offsetY); }} onPointerDown={(event) => scramjetManager.dispatchPointer("pointerdown", event.nativeEvent.offsetX, event.nativeEvent.offsetY)} onPointerUp={(event) => scramjetManager.dispatchPointer("pointerup", event.nativeEvent.offsetX, event.nativeEvent.offsetY)}>
          <MousePointer2 size={20} /><span>Trackpad surface · cursor control depends on the active stream</span>
        </div>
      )}

      <footer className="hud-footer">
        <span><span className={health.connected ? "status-dot connected" : "status-dot"} /> {health.connected ? "Wisp transport online" : "Waiting for Wisp"}</span>
        <button className="reconnect-button" onClick={onReconnect}><RefreshCw size={15} /> Reconnect stream</button>
      </footer>
    </div>
  );
}

function controllerType(id: string): string {
  const normalized = id.toLowerCase();
  if (/xbox|xinput|microsoft/.test(normalized)) return "Xbox";
  if (/playstation|dualshock|dualsense|sony/.test(normalized)) return "PlayStation";
  if (/switch|nintendo|pro controller/.test(normalized)) return "Nintendo";
  return "Generic HID";
}
