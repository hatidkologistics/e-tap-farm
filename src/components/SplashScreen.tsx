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
    <div className="fixed inset-0 w-screen h-[100dvh] overflow-hidden touch-none select-none bg-[#0b1220] flex flex-col justify-end items-center">
      <img
        src="/splash-etap-farm.jpg"
        alt="E-TAP FARM Splash"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none select-none"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
      <div className="relative z-10 w-full max-w-md px-6 pb-10 text-center space-y-4">
        <p className="text-sm font-medium text-amber-200 tracking-wide">{statusText}</p>
        <button
          type="button"
          onClick={onEnter}
          className="w-full rounded-2xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 py-3.5 text-slate-950 font-extrabold tracking-wide shadow-lg active:scale-95 transition"
        >
          PASOK SA E-TAP FARM
        </button>
      </div>
    </div>
  );
};
