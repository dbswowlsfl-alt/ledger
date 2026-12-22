import { type Dashboard, type PresetSuggestion } from "@/lib/ledger-types";

export type Tab = "today" | "calendar" | "stats" | "settings";

export type PostResult = Dashboard & {
  createdId?: string;
  presetSuggestion?: PresetSuggestion | null;
};

export type ToastState = { key: number; message: string; undoId?: string };

export type PinkCelebrationState = {
  key: number;
  title: string;
  message: string;
  detail?: string;
};
