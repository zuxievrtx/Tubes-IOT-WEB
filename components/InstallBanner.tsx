"use client";

import { useEffect, useRef, useState } from "react";
import { Icon, primaryBtn } from "./ui";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "nafaslari:install-dismissed";

export default function InstallBanner({ dark }: { dark: boolean }) {
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const standalone =
      matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === "1";
    } catch {}
    if (standalone || dismissed) return;

    // iPadOS reports itself as a Mac; touch support tells them apart.
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (isIos) {
      setIos(true);
      setHidden(false);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
      setHidden(false);
    };
    const onInstalled = () => setHidden(true);
    addEventListener("beforeinstallprompt", onPrompt);
    addEventListener("appinstalled", onInstalled);
    return () => {
      removeEventListener("beforeinstallprompt", onPrompt);
      removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (hidden || (!prompt && !ios)) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
  };
  const install = async () => {
    if (prompt) {
      await prompt.prompt();
      const { outcome } = await prompt.userChoice;
      setPrompt(null);
      if (outcome === "accepted") setHidden(true);
    } else dialog.current?.showModal();
  };

  return (
    <>
      <aside
        aria-label="Pasang aplikasi"
        className={`flex shrink-0 items-center justify-between gap-gutter-sm border-b px-page-margin py-card-gap ${
          dark ? "border-dark-surface-variant bg-dark-surface-variant" : "border-outline-variant bg-light-surface"
        }`}
      >
        <div className="flex min-w-0 items-center gap-gutter-sm">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary text-on-primary">
            <Icon name="install_mobile" />
          </div>
          <div className="min-w-0">
            <p className={`text-label-sm ${dark ? "text-dark-on-surface" : "text-light-on-surface"}`}>Install Aplikasi ke Layar Utama</p>
            <p className={`text-caption ${dark ? "text-dark-on-surface-variant" : "text-light-on-surface-variant"}`}>
              Akses cepat &amp; tetap jalan saat sinyal lemah
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-gutter-xs">
          <button
            type="button"
            onClick={install}
            className={`min-h-8 rounded-full px-card-gap text-label-sm ${dark ? "bg-dark-primary text-dark-on-primary" : "bg-primary text-on-primary"}`}
          >
            {ios ? "Cara Pasang" : "Pasang"}
          </button>
          <button
            type="button"
            aria-label="Tutup banner pasang aplikasi"
            onClick={dismiss}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-full ${
              dark ? "text-dark-on-surface-variant hover:text-dark-on-surface" : "text-light-on-surface-variant hover:bg-light-surface-variant"
            }`}
          >
            <Icon name="close" />
          </button>
        </div>
      </aside>

      <dialog
        ref={dialog}
        aria-labelledby="ios-install-title"
        className="m-auto w-[calc(100%-32px)] max-w-[380px] rounded-xl bg-light-surface p-0 text-light-on-surface backdrop:bg-slate-900/50"
      >
        <div className="flex flex-col gap-card-gap p-gutter-lg">
          <h2 id="ios-install-title" className="text-headline-lg">
            Pasang di iPhone / iPad
          </h2>
          <ol className="flex flex-col gap-card-gap text-body-md">
            <li className="flex items-start gap-gutter-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-container text-label-sm text-on-primary-container">1</span>
              <span>
                Buka halaman ini di <strong>Safari</strong>, lalu ketuk tombol Bagikan <Icon name="ios_share" className="align-[-4px] text-primary" />
              </span>
            </li>
            <li className="flex items-start gap-gutter-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-container text-label-sm text-on-primary-container">2</span>
              <span>
                Pilih <strong>Tambah ke Layar Utama</strong> <Icon name="add_box" className="align-[-4px] text-primary" />
              </span>
            </li>
            <li className="flex items-start gap-gutter-sm">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-container text-label-sm text-on-primary-container">3</span>
              <span>
                Ketuk <strong>Tambah</strong>. NafasLari muncul di layar utama dan bisa dibuka tanpa sinyal.
              </span>
            </li>
          </ol>
          <form method="dialog">
            <button className={primaryBtn}>Mengerti</button>
          </form>
        </div>
      </dialog>
    </>
  );
}
