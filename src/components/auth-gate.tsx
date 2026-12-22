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
  recoveryOpen?: boolean;
};

type Mode = "login" | "register" | "recover";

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
  const [recoveryCode, setRecoveryCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function loadMe() {
    const res = await fetch("/api/auth/me");
    const data = (await res.json()) as Me;
    setMe(data);
  }

  useEffect(() => {
    let cancelled = false;
    void loadMe().catch(() => {
      if (!cancelled) setMe({ authenticated: false, recoveryOpen: false });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const endpoint =
        mode === "login"
          ? "/api/auth/login"
          : mode === "register"
            ? "/api/auth/register"
            : "/api/auth/recover";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          username,
          password,
          displayName: displayName || undefined,
          recoveryCode: mode === "recover" ? recoveryCode : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        passwordChanged?: boolean;
      };
      if (!res.ok) {
        setError(
          data.error ??
            (res.status >= 500
              ? "서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요."
              : "요청에 실패했습니다."),
        );
        if (data.passwordChanged) {
          setMode("login");
          setRecoveryCode("");
          setPassword("");
        }
        return;
      }
      if (mode === "recover" && data.passwordChanged) {
        setInfo(
          data.message ??
            "비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.",
        );
        setMode("login");
        setRecoveryCode("");
        setPassword("");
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
          framed ? "bg-white" : "bg-[#F4F5F7]",
        )}
      >
        <Loader2 className="size-6 animate-spin text-[#1F9D6A]" />
      </div>
    );
  }

  if (me.authenticated) {
    return <>{children}</>;
  }

  const canRecover = Boolean(me.recoveryOpen);

  return (
    <div
      className={cn(
        "flex min-h-full flex-1 items-center justify-center",
        framed ? "bg-white p-6" : "bg-[#F4F5F7] px-4 py-8",
      )}
    >
      <div className="w-full max-w-[360px] rounded-[28px] bg-white px-6 py-8 shadow-[0_8px_28px_rgba(25,31,40,0.08)] ring-1 ring-black/[0.03] dark:bg-[#171A21]">
        <p className="text-[26px] font-bold tracking-tight text-[#191F28] dark:text-[#F2F4F6]">
          COTD
        </p>
        <p className="mt-1 text-[12px] font-normal tracking-tight text-[#8B95A1]">
          Consumption of the Day
        </p>
        <p className="mt-2 text-[14px] leading-relaxed text-[#4E5968] dark:text-[#C9CDD2]">
          {mode === "register"
            ? "아이디를 만들면 다른 기기에서도 같은 기록을 볼 수 있습니다."
            : mode === "recover"
              ? "아이디와 복구 코드로 새 비밀번호를 만든 뒤, 다시 로그인해 주세요."
              : "아이디로 로그인하면 웹과 앱에서 같은 COTD를 이어서 씁니다."}
        </p>

        {mode !== "recover" ? (
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl bg-[#F2F4F6] p-1 dark:bg-[#1C212B]">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
                setInfo(null);
              }}
              className={cn(
                "rounded-xl py-2 text-[13px] font-medium",
                mode === "login"
                  ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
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
                setInfo(null);
              }}
              className={cn(
                "rounded-xl py-2 text-[13px] font-medium",
                mode === "register"
                  ? "bg-white text-[#191F28] shadow-sm dark:bg-[#171A21] dark:text-[#F2F4F6]"
                  : "text-[#8B95A1]",
              )}
            >
              가입
            </button>
          </div>
        ) : null}

        <form className="mt-4 space-y-2.5" onSubmit={(e) => void submit(e)}>
          {mode === "register" ? (
            <Input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="이름 (선택)"
              className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none"
              autoComplete="nickname"
            />
          ) : null}
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="아이디"
            className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none"
            autoComplete="username"
            required
          />
          {mode === "recover" ? (
            <Input
              type="password"
              value={recoveryCode}
              onChange={(e) => setRecoveryCode(e.target.value)}
              placeholder="복구 코드 (Secrets에 넣은 값)"
              className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none"
              autoComplete="off"
              required
            />
          ) : null}
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={
              mode === "register"
                ? "비밀번호 (8자 이상)"
                : mode === "recover"
                  ? "새 비밀번호 (8자 이상)"
                  : "비밀번호"
            }
            className="h-11 rounded-xl border-0 bg-[#F2F4F6] text-[14px] shadow-none"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            required
          />
          {error ? (
            <p className="text-[12px] text-[#F04452]">{error}</p>
          ) : null}
          {info ? (
            <p className="text-[12px] text-[#1F9D6A]">{info}</p>
          ) : null}
          <Button
            type="submit"
            disabled={busy}
            className="h-12 w-full rounded-2xl bg-[#2DB87E] text-[15px] font-semibold text-white hover:bg-[#24A06D]"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : mode === "login" ? (
              "로그인"
            ) : mode === "recover" ? (
              "새 비밀번호 설정"
            ) : (
              "가입하고 시작"
            )}
          </Button>
        </form>

        {mode !== "recover" ? (
          <button
            type="button"
            className="mt-4 w-full text-center text-[12px] font-medium text-[#8B95A1] underline-offset-2 hover:text-[#4E5968] hover:underline"
            onClick={() => {
              setMode("recover");
              setError(null);
              setInfo(
                canRecover
                  ? null
                  : "아직 복구 코드가 설정되지 않았어요. 환경변수 ACCOUNT_RECOVERY_CODE를 넣고 다시 배포한 뒤 이용해 주세요.",
              );
              setPassword("");
              setRecoveryCode("");
            }}
          >
            비밀번호를 잊었어요
          </button>
        ) : (
          <button
            type="button"
            className="mt-4 w-full text-center text-[12px] font-medium text-[#8B95A1] underline-offset-2 hover:text-[#4E5968] hover:underline"
            onClick={() => {
              setMode("login");
              setError(null);
              setInfo(null);
              setRecoveryCode("");
              setPassword("");
            }}
          >
            로그인으로 돌아가기
          </button>
        )}
      </div>
    </div>
  );
}
