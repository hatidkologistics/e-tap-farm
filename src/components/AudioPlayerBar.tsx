import React, { useState } from "react";
import { audioEngine, MusicMode } from "../lib/audioEngine";

interface Props {
  mode: MusicMode;
  onChangeMode: (m: MusicMode) => void;
}

export const AudioPlayerBar: React.FC<Props> = ({ mode, onChangeMode }) => {
  const [vol, setVol] = useState(() => audioEngine.getVolume());
  const track = audioEngine.getCurrentTrack();

  return (
    <details className="relative">
      <summary className="cursor-pointer list-none rounded-full border border-slate-700 bg-slate-900/95 px-3 py-2 text-[10px] font-bold text-slate-200 shadow-lg">
        ♫ Music · {mode === "game_bgm" ? "BGM" : mode === "playlist" ? "Playlist" : "Muted"}
      </summary>
      <div className="absolute bottom-full left-0 mb-2 w-72 rounded-2xl border border-slate-700 bg-slate-900 p-3 shadow-2xl">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(["game_bgm", "playlist", "muted"] as MusicMode[]).map((m) => (
            <button key={m} type="button" onClick={() => onChangeMode(m)}
              className={`rounded-lg px-2.5 py-1.5 font-semibold ${mode === m ? "bg-amber-500 text-slate-950" : "bg-slate-800 text-slate-300"}`}>
              {m === "game_bgm" ? "Game BGM" : m === "playlist" ? "Playlist" : "Mute"}
            </button>
          ))}
        </div>
        {mode === "playlist" && (
          <div className="mt-2 flex items-center justify-between gap-2 text-xs">
            <button type="button" onClick={() => audioEngine.prevTrack()} className="rounded bg-slate-800 px-2 py-1">Prev</button>
            <span className="truncate text-amber-300">{track?.title || "No MP3"}</span>
            <button type="button" onClick={() => audioEngine.nextTrack()} className="rounded bg-slate-800 px-2 py-1">Next</button>
          </div>
        )}
        <label className="mt-3 flex items-center gap-2 text-[10px] text-slate-400">
          Volume
          <input type="range" min={0} max={1} step={0.05} value={vol}
            onChange={(event) => {
              const next = Number(event.target.value);
              setVol(next);
              audioEngine.setVolume(next);
            }}
            className="min-w-0 flex-1 accent-amber-400" />
        </label>
      </div>
    </details>
  );
};
