"use client";
import { createContext, useContext } from "react";
import { Cloud, ShieldCheck, ChevronRight } from "lucide-react";

type Access = {
  signed: boolean;
  open: () => void;
  home: string;
  external?: boolean;
};

export const AccountAccess = createContext<Access | null>(null);
export const useAccount = () => useContext(AccountAccess);

export function AccountShortcut() {
  const account = useAccount();
  if (!account) return null;
  const Icon = account.signed ? ShieldCheck : Cloud;
  const label = account.signed ? "Manage private account" : "Sign in to sync";
  return (
    <button
      type="button"
      className="account-entry"
      onClick={account.open}
      title={account.external ? "Sign in to sync in your browser" : label}
      aria-label={label}
    >
      <Icon size={18} />
      <span>{account.signed ? "Account" : "Sign in"}</span>
    </button>
  );
}

export function AccountSettings() {
  const account = useAccount();
  if (!account) return null;
  return (
    <section className="paper preferences account-card">
      <h2>{account.signed ? "Private account" : "Sync across devices"}</h2>
      <p className="hint">
        {account.signed
          ? "Your planner is encrypted before it syncs. Keep your recovery key somewhere private. You’ll need it when you add a device."
          : account.external
            ? "Sign in with Gmail in your browser. Your local entries stay here until you transfer them using Backup & restore."
            : "Open a personal planner with your Gmail account. Your existing entries stay on this device until you choose to transfer them."}
      </p>
      <button className="pref-link" type="button" onClick={account.open}>
        {account.signed ? <ShieldCheck /> : <Cloud />}
        {account.signed ? "Manage account" : "Sign in with Google"}
        <ChevronRight />
      </button>
    </section>
  );
}
