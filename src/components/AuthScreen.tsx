import React, { useState } from "react";
import { supabase } from "../lib/supabase";

interface AuthScreenProps {
  onSuccess: () => void;
}

type AuthMode = "login" | "register" | "forgot";

const authErrorMessage = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  const normalized = message.toLowerCase();

  if (normalized.includes("email not confirmed") || normalized.includes("email_not_confirmed")) {
    return "Hindi pa verified ang Gmail mo. Tingnan ang inbox at i-click ang confirmation link bago mag-login.";
  }
  if (normalized.includes("invalid login credentials") || normalized.includes("invalid_credentials")) {
    return "Mali ang Gmail o password. / Incorrect email or password.";
  }
  if (normalized.includes("user already registered") || normalized.includes("already been registered")) {
    return "May account na para sa Gmail na ito. Mag-login o piliin ang Forgot password.";
  }
  if (normalized.includes("password should be at least")) {
    return "Masyadong maikli ang password. Gumamit ng mas mahabang password.";
  }
  return `Hindi nakumpleto ang request. / Request failed: ${message}`;
};

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const reportAuthError = (error: unknown) => {
    console.error("Supabase auth request failed:", error);
    setMsg(authErrorMessage(error));
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setMsg("I-check muna ang Rules & User Agreement bago magpatuloy.");
      return;
    }

    setBusy(true);
    setMsg(null);
    try {
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              referral_code: referralCode.trim() || null,
              accepted_user_agreement_at: new Date().toISOString(),
            },
          },
        });
        if (error) {
          reportAuthError(error);
          return;
        }
        if (data.session) {
          onSuccess();
        } else {
          setMsg("Account created. I-verify ang Gmail mo gamit ang confirmation link na ipinadala bago mag-login.");
        }
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        reportAuthError(error);
        return;
      }
      onSuccess();
    } catch (error) {
      reportAuthError(error);
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) {
        reportAuthError(error);
        return;
      }
      setMsg("Naipadala ang password reset link sa Gmail mo.");
    } catch (error) {
      reportAuthError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-amber-500/30 p-6 space-y-5 shadow-2xl">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold text-amber-400">E-TAP FARM</h1>
          <p className="text-xs text-slate-400">Secure Gmail Login & Registration</p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs">
          {([
            ["login", "Gmail"],
            ["register", "Register"],
            ["forgot", "Forgot"],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => { setMode(value); setMsg(null); }}
              className={`py-2 rounded-xl font-semibold ${mode === value ? "bg-amber-500 text-slate-950" : "bg-slate-800"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
          <span>SIM OTP</span>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 font-semibold text-amber-300">Coming Soon</span>
        </div>

        {(mode === "login" || mode === "register") && (
          <form onSubmit={handleEmailAuth} className="space-y-3">
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Gmail address"
              className="w-full rounded-xl bg-slate-800 px-4 py-3 text-sm outline-none border border-slate-700 focus:border-amber-400"
            />
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={6}
                autoComplete={mode === "register" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl bg-slate-800 px-4 py-3 pr-12 text-sm outline-none border border-slate-700 focus:border-amber-400"
              />
              <button
                type="button"
                aria-label="Toggle password visibility"
                onClick={() => setShowPassword((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-lg text-amber-300"
              >
                👁️
              </button>
            </div>
            {mode === "register" && (
              <input
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value)}
                placeholder="Referral / Invite Code (optional)"
                autoComplete="off"
                className="w-full rounded-xl bg-slate-800 px-4 py-3 text-sm outline-none border border-slate-700 focus:border-amber-400"
              />
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-amber-500 py-3 font-bold text-slate-950 disabled:opacity-50"
            >
              {busy
                ? (mode === "register" ? "Gumagawa ng account..." : "Nagla-login...")
                : (mode === "register" ? "Create Account" : "Login")}
            </button>
          </form>
        )}

        {mode === "forgot" && (
          <form onSubmit={handleForgotPassword} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Ilagay ang naka-bind na Gmail"
              className="w-full rounded-xl bg-slate-800 px-4 py-3 text-sm outline-none border border-slate-700 focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-amber-500 py-3 font-bold text-slate-950 disabled:opacity-50"
            >
              {busy ? "Nagpapadala..." : "Ipadala ang Reset Link"}
            </button>
          </form>
        )}

        <div className="space-y-2">
          <label className="flex items-start gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              required={mode === "register"}
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 accent-amber-400"
            />
            <span>
              Sumasang-ayon ako sa Rules & User Agreement. E-TAP Farm ay digital simulation/utility, hindi investment;
              walang guaranteed return.
            </span>
          </label>
          <p className="pl-5 text-[11px] leading-relaxed text-slate-400">
            Ang cycle ay umiikot kada 7 araw. Ang payout para lamang sa verified at eligible accounts, may 5% service fee
            at ₱100 minimum withdrawal. Pure F2P credits ay para lang sa engagement, boosts, cosmetics, at discounts;
            redemptions ay capped at variable.
          </p>
        </div>

        {msg && <p role="status" className="text-xs text-amber-300 bg-slate-800/80 p-3 rounded-xl">{msg}</p>}
      </div>
    </div>
  );
};
