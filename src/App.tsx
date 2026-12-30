import React, { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import { audioEngine, MusicMode } from "./lib/audioEngine";
import { SplashScreen } from "./components/SplashScreen";
import { AuthScreen } from "./components/AuthScreen";

interface AppUpdate {
  version_code: string;
  title: string;
  summary: string;
  is_mandatory: boolean;
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [isAuthed, setIsAuthed] = useState(false);
  const [musicMode, setMusicMode] = useState<MusicMode>("game_bgm");
  const [latestUpdate, setLatestUpdate] = useState<AppUpdate | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(
    localStorage.getItem("etap_dismissed_update")
  );

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setIsAuthed(Boolean(data.session));
      setSessionReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsAuthed(Boolean(session));
    });

    supabase
      .from("app_updates")
      .select("version_code,title,summary,is_mandatory")
      .order("published_at", { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setLatestUpdate(data as AppUpdate);
      });

    return () => sub.subscription.unsubscribe();
  }, []);

  const handleEnterFromSplash = async () => {
    audioEngine.unlock();
    await audioEngine.loadFromSupabase();
    audioEngine.setMode("game_bgm");
    setShowSplash(false);
  };

  const handleMusicSwitch = (mode: MusicMode) => {
    setMusicMode(mode);
    audioEngine.setMode(mode);
  };

  const dismissUpdate = () => {
    if (!latestUpdate || latestUpdate.is_mandatory) return;
    localStorage.setItem("etap_dismissed_update", latestUpdate.version_code);
    setDismissedVersion(latestUpdate.version_code);
  };

  if (showSplash || !sessionReady) {
    return <SplashScreen onEnter={handleEnterFromSplash} />;
  }

  if (!isAuthed) {
    return <AuthScreen onSuccess={() => setIsAuthed(true)} />;
  }

  const showUpdateBanner =
    latestUpdate && (latestUpdate.is_mandatory || dismissedVersion !== latestUpdate.version_code);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-20">
      {showUpdateBanner && latestUpdate && (
        <div className="bg-amber-500 text-slate-950 px-4 py-3 text-xs flex items-center justify-between gap-3">
          <div>
            <strong>Update {latestUpdate.version_code}: {latestUpdate.title}</strong> — {latestUpdate.summary}
          </div>
          {!latestUpdate.is_mandatory && (
            <button onClick={dismissUpdate} className="font-bold underline shrink-0">
              OK
            </button>
          )}
        </div>
      )}

      <header className="p-4 border-b border-slate-800 flex items-center justify-between">
        <span className="font-extrabold text-amber-400">E-TAP FARM</span>
        <div className="flex items-center gap-1.5 text-xs">
          <button
            onClick={() => handleMusicSwitch("game_bgm")}
            className={`px-2.5 py-1 rounded-lg ${musicMode === "game_bgm" ? "bg-amber-500 text-slate-950 font-bold" : "bg-slate-800"}`}
          >
            BGM
          </button>
          <button
            onClick={() => handleMusicSwitch("playlist")}
            className={`px-2.5 py-1 rounded-lg ${musicMode === "playlist" ? "bg-amber-500 text-slate-950 font-bold" : "bg-slate-800"}`}
          >
            Playlist
          </button>
          <button
            onClick={() => handleMusicSwitch("muted")}
            className={`px-2.5 py-1 rounded-lg ${musicMode === "muted" ? "bg-rose-500 text-white font-bold" : "bg-slate-800"}`}
          >
            Mute
          </button>
        </div>
      </header>

      <main className="p-4 space-y-4">
        <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4">
          <h2 className="font-bold text-amber-300">Handa na ang Core Shell</h2>
          <p className="text-xs text-slate-400 mt-1">
            Naka-wire na ang Splash view, Auth (Gmail + SIM OTP + 👁️ + Forgot), Update Banner, at Dual Audio Engine.
          </p>
        </div>
      </main>
    </div>
  );
}
