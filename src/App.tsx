import React, { useEffect, useState } from "react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";
import { audioEngine, MusicMode } from "./lib/audioEngine";
import { getCurrentUserProfile, isSuperAdmin } from "./lib/adminGuard";
import { SplashScreen } from "./components/SplashScreen";
import { AuthScreen } from "./components/AuthScreen";
import { AudioPlayerBar } from "./components/AudioPlayerBar";
import { UpdateBanner } from "./components/UpdateBanner";
import { LayoutHUD } from "./components/LayoutHUD";
import { CharacterHeader } from "./components/CharacterHeader";
import { LiveChatBox } from "./components/LiveChatBox";
import { MarketPage } from "./pages/MarketPage";
import { EventsPage } from "./pages/EventsPage";
import { WalletPage } from "./pages/WalletPage";
import { FriendVisitPage } from "./pages/FriendVisitPage";
import { SettingsPage } from "./pages/SettingsPage";
import { AdminDashboard } from "./pages/AdminDashboard";
import { loadWallet } from "./lib/wallet";
import { MissionsPanel } from "./components/MissionsPanel";
import { EstateCanvas } from "./components/EstateCanvas";
import { GuildHousePage } from "./pages/GuildHousePage";

interface AppUpdate {
  version_code: string;
  title: string;
  summary: string;
  is_mandatory: boolean;
}

function getDismissedVersion(): string | null {
  try {
    return window.localStorage.getItem("etap_dismissed_update");
  } catch {
    return null;
  }
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [sessionReady, setSessionReady] = useState(false);
  const [isAuthed, setIsAuthed] = useState(false);
  const [adminAccess, setAdminAccess] = useState(false);
  const [profile, setProfile] = useState<{ username: string; role: string } | null>(null);
  const [tab, setTab] = useState("estate");
  const [musicMode, setMusicMode] = useState<MusicMode>("game_bgm");
  const [wallet, setWallet] = useState({ coins: 0, reward_credits: 0, b_tokens: 0 });
  const [latestUpdate, setLatestUpdate] = useState<AppUpdate | null>(null);
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(getDismissedVersion);

  const refreshWallet = async () => {
    const w = await loadWallet();
    setWallet({ coins: w.coins, reward_credits: w.reward_credits, b_tokens: w.b_tokens });
  };

  const hydrateUser = async () => {
    const prof = await getCurrentUserProfile();
    const { data: authData } = await supabase.auth.getUser();
    const currentProfile = authData.user && prof?.id === authData.user.id ? prof : null;
    const authorizedAdmin = isSuperAdmin(currentProfile);
    setAdminAccess(authorizedAdmin);
    if (!authorizedAdmin) setTab((current) => (current === "admin" ? "estate" : current));
    setProfile(currentProfile ? { username: currentProfile.username, role: currentProfile.role } : null);
    if (currentProfile) {
      await refreshWallet();
    }
  };

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let hydrateTimer: number | null = null;
    supabase.auth.getSession().then(async ({ data }) => {
      const authed = Boolean(data.session);
      setIsAuthed(authed);
      if (authed) await hydrateUser();
      setSessionReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const authed = Boolean(session);
      setIsAuthed(authed);
      setAdminAccess(false);
      setProfile(null);
      setTab("estate");
      if (hydrateTimer !== null) window.clearTimeout(hydrateTimer);
      if (authed) hydrateTimer = window.setTimeout(() => { void hydrateUser(); }, 0);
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

    return () => {
      if (hydrateTimer !== null) window.clearTimeout(hydrateTimer);
      sub.subscription.unsubscribe();
    };
  }, []);

  const handleEnterFromSplash = async () => {
    audioEngine.unlock();
    await audioEngine.loadFromSupabase();
    audioEngine.setMode("game_bgm");
    setShowSplash(false);
  };

  if (!isSupabaseConfigured) {
    return (
      <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <section role="alert" className="w-full max-w-xl rounded-2xl border border-amber-500/40 bg-slate-900 p-6 shadow-2xl">
          <h1 className="text-xl font-extrabold text-amber-300">Supabase configuration required</h1>
          <p className="mt-3 text-sm text-slate-200">
            Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the Vercel project environment, then redeploy.
          </p>
        </section>
      </main>
    );
  }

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

  const navigate = (nextTab: string) => {
    if (nextTab === "admin" && !adminAccess) return;
    if (nextTab === "farm" || nextTab === "city" || nextTab === "livestock") {
      setTab("estate");
      return;
    }
    setTab(nextTab);
  };

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100">
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/95 px-3 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="shrink-0 text-sm font-extrabold text-amber-400">E-TAP FARM</h1>
          {adminAccess && (
            <span className="hidden rounded bg-amber-500/20 px-2 py-0.5 text-[9px] text-amber-300 sm:inline">
              SUPER ADMIN
            </span>
          )}
          <CharacterHeader
            username={profile?.username ?? "Farmer"}
            role={profile?.role ?? "player"}
            onNavigate={navigate}
          />
        </div>
        <LayoutHUD
          coins={wallet.coins}
          rewardCredits={wallet.reward_credits}
          bTokens={wallet.b_tokens}
          isSuperAdmin={adminAccess}
          activeTab={tab}
          onSelectTab={navigate}
        />
      </header>

      {showUpdate && latestUpdate && (
        <div className="fixed right-2 top-16 z-40">
          <UpdateBanner
            versionCode={latestUpdate.version_code}
            title={latestUpdate.title}
            summary={latestUpdate.summary}
            isMandatory={latestUpdate.is_mandatory}
            onDismiss={() => {
              try {
                window.localStorage.setItem("etap_dismissed_update", latestUpdate.version_code);
              } catch {
                // Keep the current-session dismissal even when browser storage is unavailable.
              }
              setDismissedVersion(latestUpdate.version_code);
            }}
          />
        </div>
      )}

      <main
        className={
          tab === "estate"
            ? "min-h-dvh px-2 pb-20 pt-16"
            : "mx-auto min-h-dvh max-w-5xl space-y-4 px-3 pb-20 pt-20 sm:px-5"
        }
      >
        {tab === "estate" && (
          <EstateCanvas onWalletChange={refreshWallet} onOpenGuildHouse={() => navigate("guild")} />
        )}
        {tab === "guild" && (
          <GuildHousePage onWalletChange={refreshWallet} onOpenEstate={() => navigate("estate")} />
        )}
        {tab === "market" && <MarketPage />}
        {tab === "events" && <EventsPage />}
        {tab === "wallet" && <WalletPage onWalletChange={refreshWallet} />}
        {tab === "friends" && <FriendVisitPage />}
        {tab === "settings" && <SettingsPage />}
        {tab === "admin" && adminAccess && <AdminDashboard />}
      </main>

      <div className="fixed bottom-3 left-3 z-40 flex max-w-[calc(100vw-6rem)] gap-2">
        <AudioPlayerBar
          mode={musicMode}
          onChangeMode={(m) => {
            setMusicMode(m);
            audioEngine.setMode(m);
          }}
        />
        <MissionsPanel />
      </div>
      <LiveChatBox isSuperAdmin={adminAccess} />
    </div>
  );
}
