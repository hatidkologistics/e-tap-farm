import React from "react";

interface Props {
  versionCode: string;
  title: string;
  summary: string;
  isMandatory: boolean;
  onDismiss: () => void;
}

export const UpdateBanner: React.FC<Props> = ({ versionCode, title, summary, isMandatory, onDismiss }) => (
  <details className="relative">
    <summary className="ml-auto w-fit cursor-pointer list-none rounded-full border border-amber-400/40 bg-slate-900 px-3 py-2 text-[10px] font-bold text-amber-200 shadow-lg">
      🔔 Update {versionCode}
    </summary>
    <div className="absolute right-0 top-full mt-2 w-[min(22rem,calc(100vw-1rem))] rounded-2xl border border-amber-400/30 bg-slate-900 p-3 text-xs shadow-2xl">
      <strong className="text-amber-200">{title}</strong>
      <p className="mt-1 text-slate-300">{summary}</p>
      {isMandatory ? (
        <p className="mt-2 text-[10px] font-semibold text-amber-200">This update is mandatory.</p>
      ) : (
        <button type="button" onClick={onDismiss} className="mt-2 rounded-lg bg-slate-800 px-3 py-1.5 font-bold text-slate-200">
          Dismiss update
        </button>
      )}
    </div>
  </details>
);
