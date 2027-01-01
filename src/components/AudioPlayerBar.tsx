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
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
      <div className="flex items-center gap-1.5">
        {(["game_bgm", "playlist", "muted"] as MusicMode[]).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onChangeMode(m)}
            className={`px-2.5 py-1 rounded-lg font-semibold ${
              mode === m ? "bg-amber-500 text-slate-950" : "bg-slate-800 text-slate-300"
            }`}
          >
            {m === "game_bgm" ? "Game BGM" : m === "playlist" ? "Playlist" : "Mute"}
          </button>
        ))}
      </div>

      {mode === "playlist" && (
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => audioEngine.prevTrack()} className="px-2 py-1 rounded bg-slate-800">Prev</button>
          <span className="truncate max-w-[120px] text-amber-300">{track?.title || "No MP3"}</span>
          <button type="button" onClick={() => audioEngine.nextTrack()} className="px-2 py-1 rounded bg-slate-800">Next</button>
        </div>
      )}

      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={vol}
        onChange={(e) => {
          const next = Number(e.target.value);
          setVol(next);
          audioEngine.setVolume(next);
        }}
        className="w-20 accent-amber-400"
      />
    </div>
  );
};
