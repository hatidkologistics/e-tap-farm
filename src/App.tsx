import React, { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import { audioEngine, MusicMode } from "./lib/audioEngine";
import { getCurrentUserProfile, isSuperAdmin } from "./lib/adminGuard";
import { SplashScreen } from "./components/SplashScreen";
import { AuthScreen } from "./components/AuthScreen";
import { AudioPlayerBar } from "./components/AudioPlayerBar";
import { UpdateBanner } from "./components/UpdateBanner";
import { LayoutHUD } from "./components/LayoutHUD";
import { CharacterHeader } from "./components/CharacterHeader";
import { LiveChatBox } from "./components/LiveChatBox";
import { FarmPage } from "./pages/FarmPage";
import { CityPage } from "./pages/CityPage";
import { MarketPage } from "./pages/MarketPage";
import { EventsPage } from "./pages/EventsPage";
import { WalletPage } from "./pages/WalletPage";
import { FriendVisitPage } from "./pages/FriendVisitPage";
import { SettingsPage } from "./pages/SettingsPage";
import { AdminDashboard } from "./pages/AdminDashboard";
import { loadWallet } from "./lib/wallet";
import { MissionsPanel } from "./components/MissionsPanel";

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
  const [adminAccess, setAdminAccess] = useState(false);
  const [profile, setProfile] = useState<{ username: string; role: string } | null>(null);
  const [tab, setTab] = useState("farm");
  const [musicMode, setMusicMode] = useState<MusicMode>("game_bgm");
  const [wallet, setWallet] = useState({ coins: 0, reward_credits: 0, bvs: 0 });
  const [latestUpdate, setLatestUpdate] = useState<AppUpdate | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(
    localStorage.getItem("etap_dismissed_update")
  );

  const hydrateUser = async () => {
    const prof = await getCurrentUserProfile();
    setAdminAccess(isSuperAdmin(prof));
    setProfile(prof ? { username: prof.username, role: prof.role } : null);
    if (prof) {
      const w = await loadWallet();
      setWallet({
        coins: w.coins,
        reward_credits: w.reward_credits,
        bvs: 0,
      });
    }
  };

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      const authed = Boolean(data.session);
      setIsAuthed(authed);
      if (authed) await hydrateUser();
      setSessionReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, session) => {
      const authed = Boolean(session);
      setIsAuthed(authed);
      if (authed) await hydrateUser();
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

  if (showSplash || !sessionReady) {
    return <SplashScreen onEnter={handleEnterFromSplash} />;
  }

  if (!isAuthed) {
    return (
      <AuthScreen
        onSuccess={async () => {
          setIsAuthed(true);
          await hydrateUser();
        }}
      />
    );
  }

  const showUpdate =
    latestUpdate && (latestUpdate.is_mandatory || dismissedVersion !== latestUpdate.version_code);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-10">
      {showUpdate && latestUpdate && (
        <UpdateBanner
          versionCode={latestUpdate.version_code}
          title={latestUpdate.title}
          summary={latestUpdate.summary}
          isMandatory={latestUpdate.is_mandatory}
          onDismiss={() => {
            localStorage.setItem("etap_dismissed_update", latestUpdate.version_code);
            setDismissedVersion(latestUpdate.version_code);
          }}
        />
      )}

      <div className={`mx-auto space-y-4 p-4 ${tab === "farm" || tab === "city" ? "max-w-5xl" : "max-w-xl"}`}>
        <div className="flex items-center justify-between">
          <h1 className="font-extrabold text-amber-400 text-lg">E-TAP FARM</h1>
          {adminAccess && <span className="text-[11px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">SUPER ADMIN</span>}
        </div>

        <AudioPlayerBar
          mode={musicMode}
          onChangeMode={(m) => {
            setMusicMode(m);
            audioEngine.setMode(m);
          }}
        />

        <CharacterHeader
          username={profile?.username ?? "Farmer"}
          role={profile?.role ?? "player"}
          onNavigate={setTab}
        />

        <LayoutHUD
          coins={wallet.coins}
          rewardCredits={wallet.reward_credits}
          bvs={wallet.bvs}
          isSuperAdmin={adminAccess}
          activeTab={tab}
          onSelectTab={setTab}
        />

        <MissionsPanel />
        {tab === "farm" && <FarmPage />}
        {tab === "city" && <CityPage />}
        {tab === "market" && <MarketPage />}
        {tab === "events" && <EventsPage />}
        {tab === "wallet" && <WalletPage />}
        {tab === "friends" && <FriendVisitPage />}
        {tab === "settings" && <SettingsPage />}
        {tab === "admin" && adminAccess && <AdminDashboard />}

        <LiveChatBox isSuperAdmin={adminAccess} />
      </div>
    </div>
  );
}
