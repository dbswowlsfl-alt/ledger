"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Me = {
  authenticated: boolean;
  name?: string;
  username?: string;
};

type Mode = "login" | "register";

export function AuthGate({
  children,
  framed,
}: {
  children: React.ReactNode;
  framed: boolean;
}) {
  const [me, setMe] = useState<Me | null>(null);
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadMe() {
    const res = await fetch("/api/auth/me");
    const data = (await res.json()) as Me;
    setMe(data);
  }

  useEffect(() => {
    let cancelled = false;
    void loadMe().catch(() => {
      if (!cancelled) setMe({ authenticated: false });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        mode === "login" ? "/api/auth/login" : "/api/auth/register",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username,
            password,
            displayName: displayName || undefined,
          }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(
          data.error ??
            (res.status >= 500
              ? "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요."
              : "요청에 실패했습니다."),
        );
        return;
      }
      window.location.reload();
      return;
    } catch {
      setError("네트워크 오류입니다.");
    } finally {
      setBusy(false);
    }
  }

  if (!me) {
    return (
      <div
        className={cn(
          "flex min-h-full flex-1 items-center justify-center",
          "bg-white dark:bg-[#0E1117]",
        )}
      >
        <Loader2 className="size-6 animate-spin text-[var(--ledger-accent-text)]" />
      </div>
    );
  }

  if (me.authenticated) {
    return <>{children}</>;
  }

  return (
    <div
      className={cn(
        "flex min-h-full flex-1 items-center justify-center",
        framed ? "bg-white p-6 dark:bg-[#0E1117]" : "bg-white px-4 py-8 dark:bg-[#0E1117]",
      )}
    >
      <div className="w-full max-w-[360px] rounded-[28px] bg-white px-6 py-8 shadow-[0_8px_28px_rgba(25,31,40,0.08)] ring-1 ring-black/[0.04] dark:border dark:border-[#27303D] dark:bg-[#161B24]">
        <p className="text-[26px] font-extrabold tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
          COTD
        </p>
        <p className="mt-1 text-[12px] font-medium tracking-tight text-[#8B95A1]">
          Consumption of the Day
        </p>
        <p className="mt-2 text-[14px] leading-relaxed text-[#4E5968] dark:text-[#C9CDD2]">
          {mode === "register"
            ? "아이디를 만들면 다른 기기에서도 같은 기록을 볼 수 있습니다."
            : "아이디로 로그인하면 웹과 앱에서 같은 COTD를 이어서 씁니다."}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1 dark:bg-[#1B222D]">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={cn(
              "rounded-xl py-2 text-[13px] font-semibold",
              mode === "login"
                ? "bg-white text-[#191F28] shadow-sm dark:bg-[#1B222D] dark:text-[#E8EDF2]"
                : "text-[#8B95A1]",
            )}
          >
            로그인
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={cn(
              "rounded-xl py-2 text-[13px] font-semibold",
              mode === "register"
                ? "bg-white text-[#191F28] shadow-sm dark:bg-[#1B222D] dark:text-[#E8EDF2]"
                : "text-[#8B95A1]",
            )}
          >
            가입
          </button>
        </div>

        <form className="mt-4 space-y-2.5" onSubmit={(e) => void submit(e)}>
          {mode === "register" ? (
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="이름 (선택)"
              className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none dark:bg-[#1B222D]"
              autoComplete="nickname"
            />
          ) : null}
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="아이디"
            className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none dark:bg-[#1B222D]"
            autoComplete="username"
            required
          />
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "register" ? "비밀번호 (8자 이상)" : "비밀번호"}
            className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none dark:bg-[#1B222D]"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
          />
          {error ? (
            <p className="text-[12px] text-[#F04452]">{error}</p>
          ) : null}
          <Button
            type="submit"
            disabled={busy}
            className="h-12 w-full rounded-2xl bg-[var(--ledger-primary)] text-[15px] font-bold text-[var(--ledger-primary-fg)] hover:bg-[var(--ledger-primary-press)]"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : mode === "login" ? (
              "로그인"
            ) : (
              "가입하고 시작"
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
