import React, { useState } from "react";
import { supabase } from "../lib/supabase";

interface AuthScreenProps {
  onSuccess: () => void;
}

const normalizePhPhone = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("63")) return `+${digits}`;
  if (digits.startsWith("09")) return `+63${digits.slice(1)}`;
  return raw.trim();
};

export const AuthScreen: React.FC<AuthScreenProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<"login" | "otp" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const logAuthError = async (message: string) => {
    try {
      await supabase.from("system_errors").insert({
        severity: "warn",
        module: "auth",
        error_code: "AUTH_FLOW_ERR",
        message,
      });
    } catch {}
  };

  const reportAuthError = async (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error("Supabase auth request failed:", error);
    setMsg(message);
    await logAuthError(message);
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setMsg("I-check muna ang Rules & User Agreement.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        await reportAuthError(error);
        return;
      }
      onSuccess();
    } catch (error) {
      await reportAuthError(error);
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    if (!acceptedTerms) {
      setMsg("I-check muna ang Rules & User Agreement.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const formatted = normalizePhPhone(phone);
      const { error } = await supabase.auth.signInWithOtp({ phone: formatted });
      if (error) {
        await reportAuthError(error);
        return;
      }
      setOtpSent(true);
      setMsg(`Naipadala ang OTP sa ${formatted}`);
    } catch (error) {
      await reportAuthError(error);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const formatted = normalizePhPhone(phone);
      const { error } = await supabase.auth.verifyOtp({
        phone: formatted,
        token: otpCode,
        type: "sms",
      });
      if (error) {
        await reportAuthError(error);
        return;
      }
      onSuccess();
    } catch (error) {
      await reportAuthError(error);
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
        await reportAuthError(error);
        return;
      }
      setMsg("Naipadala ang password reset link sa Gmail mo.");
    } catch (error) {
      await reportAuthError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-slate-900 border border-amber-500/30 p-6 space-y-5 shadow-2xl">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold text-amber-400">E-TAP FARM</h1>
          <p className="text-xs text-slate-400">Secure Login • Gmail + SIM OTP</p>
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs">
          <button
            type="button"
            onClick={() => { setMode("login"); setMsg(null); }}
            className={`py-2 rounded-xl font-semibold ${mode === "login" ? "bg-amber-500 text-slate-950" : "bg-slate-800"}`}
          >
            Gmail
          </button>
          <button
            type="button"
            onClick={() => { setMode("otp"); setMsg(null); }}
            className={`py-2 rounded-xl font-semibold ${mode === "otp" ? "bg-amber-500 text-slate-950" : "bg-slate-800"}`}
          >
            SIM OTP
          </button>
          <button
            type="button"
            onClick={() => { setMode("forgot"); setMsg(null); }}
            className={`py-2 rounded-xl font-semibold ${mode === "forgot" ? "bg-amber-500 text-slate-950" : "bg-slate-800"}`}
          >
            Forgot
          </button>
        </div>

        {mode === "login" && (
          <form onSubmit={handleEmailAuth} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Gmail address"
              className="w-full rounded-xl bg-slate-800 px-4 py-3 text-sm outline-none border border-slate-700 focus:border-amber-400"
            />
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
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
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-amber-500 py-3 font-bold text-slate-950 disabled:opacity-50"
            >
              {busy ? "Nagla-login..." : "Login"}
            </button>
          </form>
        )}

        {mode === "otp" && (
          <div className="space-y-3">
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09XXXXXXXXX o +639XXXXXXXXX"
              className="w-full rounded-xl bg-slate-800 px-4 py-3 text-sm outline-none border border-slate-700 focus:border-amber-400"
            />
            {!otpSent ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleSendOtp}
                className="w-full rounded-xl bg-amber-500 py-3 font-bold text-slate-950 disabled:opacity-50"
              >
                Ipadala ang SIM OTP
              </button>
            ) : (
              <>
                <input
                  type="text"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="6-digit OTP"
                  className="w-full rounded-xl bg-slate-800 px-4 py-3 text-sm outline-none border border-slate-700 focus:border-amber-400"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleVerifyOtp}
                  className="w-full rounded-xl bg-emerald-500 py-3 font-bold text-slate-950 disabled:opacity-50"
                >
                  Verify & Login
                </button>
              </>
            )}
          </div>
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
              Ipadala ang Reset Link
            </button>
          </form>
        )}

        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={acceptedTerms}
            onChange={(e) => setAcceptedTerms(e.target.checked)}
            className="mt-0.5 accent-amber-400"
          />
          <span>
            Sumasang-ayon ako sa Rules & User Agreement (walang garantisadong ROI, may burn system, at naka-cap ang payouts).
          </span>
        </label>

        {msg && <p className="text-xs text-amber-300 bg-slate-800/80 p-3 rounded-xl">{msg}</p>}
      </div>
    </div>
  );
};
