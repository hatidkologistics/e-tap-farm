import React from "react";

interface Props {
  coins: number;
  rewardCredits: number;
  bTokens: number;
  isSuperAdmin: boolean;
  activeTab: string;
  onSelectTab: (tab: string) => void;
}

export const LayoutHUD: React.FC<Props> = ({
  coins,
  rewardCredits,
  bTokens,
  isSuperAdmin,
  activeTab,
  onSelectTab,
}) => {
  const tabs = [
    "estate",
    "guild",
    "market",
    "events",
    "wallet",
    "friends",
    "settings",
    ...(isSuperAdmin ? ["admin"] : []),
  ];

  return (
    <details className="relative">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold capitalize text-slate-100">
        {activeTab} <span aria-hidden="true">⌄</span>
      </summary>
      <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl border border-slate-700 bg-slate-900 p-3 shadow-2xl">
        <div className="mb-3 grid grid-cols-3 gap-2 text-[10px]">
          <div className="rounded-lg bg-slate-950 p-2">
            <span className="text-slate-400">SPcoin</span>
            <strong className="mt-0.5 block text-amber-400">{coins.toFixed(0)}</strong>
          </div>
          <div className="rounded-lg bg-slate-950 p-2">
            <span className="text-slate-400">RC🪙</span>
            <strong className="mt-0.5 block text-emerald-400">{rewardCredits.toFixed(2)}</strong>
          </div>
          <div className="rounded-lg bg-slate-950 p-2">
            <span className="text-slate-400">B💎</span>
            <strong className="mt-0.5 block text-sky-400">{bTokens.toFixed(0)}</strong>
          </div>
        </div>
        <nav className="grid grid-cols-2 gap-1.5 text-xs" aria-label="Game views">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={(event) => {
                onSelectTab(t);
                const menu = event.currentTarget.closest("details");
                if (menu) menu.open = false;
              }}
              className={`rounded-lg px-3 py-2 capitalize font-semibold ${
                activeTab === t ? "bg-amber-500 text-slate-950" : "bg-slate-800 text-slate-300"
              }`}
            >
              {t}
            </button>
          ))}
        </nav>
      </div>
    </details>
  );
};
