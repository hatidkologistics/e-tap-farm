import React from "react";

interface SplashScreenProps {
  onEnter: () => void;
  statusText?: string;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  onEnter,
  statusText = "Naglo-load ang E-TAP FARM...",
}) => {
  return (
    <div className="fixed inset-0 w-screen h-[100dvh] overflow-hidden touch-none select-none bg-[#0b1220]">
      <img
        src="/icon-192.jpg"
        alt="E-TAP FARM Splash"
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
      <div className="absolute inset-0 z-10 flex items-center justify-center px-6 text-center">
        <div className="w-full max-w-md space-y-4">
          <p className="text-sm font-medium tracking-wide text-amber-200">{statusText}</p>
          <button
            type="button"
            onClick={onEnter}
            className="w-full rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 py-3.5 font-extrabold tracking-wide text-slate-950 shadow-lg transition active:scale-95"
          >
            PASOK SA E-TAP FARM
          </button>
        </div>
      </div>
    </div>
  );
};
