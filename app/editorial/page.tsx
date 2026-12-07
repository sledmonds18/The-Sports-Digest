"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  GhanaSportArticle,
  SportCategory,
  GHANA_SPORTS_CATEGORIES,
  SPORT_PRESET_IMAGES,
  DiscoverySourceType,
} from "../components/lib/ghanaSportsData";
import {
  GHANA_FEED_REGISTRY,
  getCoverageMatrix,
} from "../components/lib/ghanaFeedRegistry";
import { EDITORIAL_TOKEN_HEADER } from "../components/lib/editorialAuth";
import { INTERNATIONAL_FEED_REGISTRY } from "../components/lib/internationalFeedRegistry";
import { INTERNATIONAL_SPORTS_CATEGORIES } from "../components/lib/internationalSportsData";

type NewsroomArticle = Omit<GhanaSportArticle, "category"> & {
  category: string;
  transferStatus?: "confirmed" | "reported";
  transferType?: "permanent" | "loan" | "free transfer" | "contract extension";
  playerName?: string;
  fromClub?: string;
  toClub?: string;
  transferFee?: string;
  transferWindow?: string;
};

type SourceHealth = {
  id: string;
  name: string;
  publisher: string;
  tier: string;
  status: string;
  httpStatus?: number;
  itemsFound: number;
  itemsFresh: number;
  itemsQueued: number;
  durationMs: number;
  message?: string;
};

type SubscriberStats = {
  total: number;
  active: number;
  unsubscribed: number;
  latestSignupAt: string | null;
  lastDispatch: {
    at: string;
    delivered: number;
    subscriberCount: number;
    headline: string;
  } | null;
  persistentStorage: {
    active: boolean;
    path: string;
    isLoadedFromDisk: boolean;
    writable: boolean;
    ephemeral: boolean;
    lastError: string | null;
  };
};

const EMPTY_FILING = {
  title: "",
  category: "Football",
  author: "",
  excerpt: "",
  content: "",
  image: "",
  sourceName: "",
  sourceUrl: "",
  discoveryType: "field_correspondent" as DiscoverySourceType,
  transferStatus: "reported" as "confirmed" | "reported",
  transferType: "permanent" as "permanent" | "loan" | "free transfer" | "contract extension",
  playerName: "",
  fromClub: "",
  toClub: "",
  transferFee: "",
  transferWindow: "",
};

export default function EditorialDeskPage() {
  const [activeDesk, setActiveDesk] = useState<"ghana" | "international">("ghana");
  const apiBase = activeDesk === "ghana" ? "/api/ghana-sports-news" : "/api/international-sports-news";
  const categories: readonly string[] = activeDesk === "ghana" ? GHANA_SPORTS_CATEGORIES : INTERNATIONAL_SPORTS_CATEGORIES;
  const defaultFilingCategory = activeDesk === "ghana" ? "Football" : "Premier League";
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [passkeyInput, setPasskeyInput] = useState("");
  const [passkeyError, setPasskeyError] = useState("");
  const [isVerifyingPasskey, setIsVerifyingPasskey] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [newsroomToken, setNewsroomToken] = useState("");

  const [articles, setArticles] = useState<NewsroomArticle[]>([]);
  const [activeTab, setActiveTab] = useState<"pending" | "approved">("pending");
  const [selectedSport, setSelectedSport] = useState<string>("All Sports");
  const [editingArticle, setEditingArticle] = useState<NewsroomArticle | null>(null);

  const [editorName, setEditorName] = useState("Shem Bravon Lamptey (Editor-in-Chief)");
  const [verificationNotes, setVerificationNotes] = useState("");
  const [sendBreakingAlert, setSendBreakingAlert] = useState(false);
  // Optional monetization slot: a paying sponsor attached to this dispatch.
  const [sponsorName, setSponsorName] = useState("");
  const [sponsorLine, setSponsorLine] = useState("");
  const [sponsorUrl, setSponsorUrl] = useState("");
  const [isCrawling, setIsCrawling] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [toastMsg, setToastMsg] = useState("");

  const [isFilingOpen, setIsFilingOpen] = useState(false);
  const [filing, setFiling] = useState({ ...EMPTY_FILING });
  const [isFiling, setIsFiling] = useState(false);

  const [sourceHealth, setSourceHealth] = useState<SourceHealth[]>([]);
  const [isCheckingFeeds, setIsCheckingFeeds] = useState(false);
  const [subscriberStats, setSubscriberStats] = useState<SubscriberStats | null>(null);

  const coverageMatrix = useMemo(() => getCoverageMatrix(), []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 4000);
  };

  /** Every newsroom request carries the editorial token. */
  const newsroomHeaders = useMemo(
    () => ({
      "Content-Type": "application/json",
      [EDITORIAL_TOKEN_HEADER]: newsroomToken,
    }),
    [newsroomToken]
  );

  const loadSubscriberStats = async () => {
    try {
      const res = await fetch("/api/newsletter/subscribe", {
        headers: { [EDITORIAL_TOKEN_HEADER]: newsroomToken },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && json.counts) {
          setSubscriberStats(json.counts);
        }
      }
    } catch (err) {
      console.error("Failed to load subscriber stats:", err);
    }
  };

  const loadAllArticles = async () => {
    try {
      const res = await fetch(`${apiBase}?status=all`, {
        headers: { [EDITORIAL_TOKEN_HEADER]: newsroomToken },
      });
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.data)) {
          setArticles(json.data);
        }
      } else if (res.status === 401) {
        showToast("⚠ Editorial passkey rejected. Please sign in again.");
        setIsAuthenticated(false);
      }
    } catch (err) {
      console.error("Failed to load articles:", err);
    }
  };

  useEffect(() => {
    const handleScroll = () => setShowBackToTop(window.scrollY > 320);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      loadAllArticles();
      loadSubscriberStats();
      const refreshInterval = window.setInterval(loadAllArticles, 60_000);
      return () => window.clearInterval(refreshInterval);
    }
  }, [isAuthenticated, newsroomToken, activeDesk]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const entered = passkeyInput.trim();
    if (!entered) {
      setPasskeyError("Enter your newsroom passkey.");
      return;
    }

    // Check the key against the server before unlocking the dashboard. The
    // client gate is only a speed bump; the API makes the real decision.
    // Verifying up front stops a wrong key from silently failing on the first
    // queue request, which made the desk look broken on mobile.
    setIsVerifyingPasskey(true);
    setPasskeyError("");

    try {
      const res = await fetch(`${apiBase}?status=all`, {
        headers: { [EDITORIAL_TOKEN_HEADER]: entered },
      });

      if (res.status === 401) {
        setPasskeyError(
          "That passkey was rejected. Use the key configured for this site, or ask the Editor-in-Chief."
        );
        return;
      }

      if (!res.ok) {
        setPasskeyError("The newsroom could not be reached. Try again.");
        return;
      }

      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setArticles(json.data as NewsroomArticle[]);
      }

      setNewsroomToken(entered);
      setIsAuthenticated(true);
    } catch {
      setPasskeyError(
        "The newsroom could not be reached. Check your connection and try again."
      );
    } finally {
      setIsVerifyingPasskey(false);
    }
  };

  const handleSignOut = () => {
    setIsAuthenticated(false);
    setNewsroomToken("");
    setPasskeyInput("");
    setArticles([]);
    setSourceHealth([]);
    setSubscriberStats(null);
  };

  // Filtered views
  const pendingQueue = useMemo(
    () => articles.filter((a) => a.status === "pending"),
    [articles]
  );

  const approvedLive = useMemo(
    () => articles.filter((a) => a.status === "approved"),
    [articles]
  );

  const currentTabArticles = useMemo(() => {
    const list = activeTab === "pending" ? pendingQueue : approvedLive;
    if (selectedSport === "All Sports" || selectedSport === "All International") return list;
    return list.filter((a) => a.category === selectedSport);
  }, [activeTab, pendingQueue, approvedLive, selectedSport]);

  // Action: Upload Image File from Computer
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingArticle) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { [EDITORIAL_TOKEN_HEADER]: newsroomToken },
        body: formData,
      });

      const data = await res.json();
      if (res.ok && data.success && data.url) {
        setEditingArticle({ ...editingArticle, image: data.url });
        showToast("✓ Image uploaded from your computer successfully!");
      } else {
        showToast(data.error || "⚠ Failed to upload image.");
      }
    } catch {
      showToast("⚠ Error uploading image file.");
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  // Action: Approve & Publish
  const handleApprove = async (
    articleId: string,
    customNotes?: string,
    updates?: Partial<NewsroomArticle>
  ) => {
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: newsroomHeaders,
        body: JSON.stringify({
          action: "approve",
          articleId,
          editorName,
          notes:
            customNotes ||
            verificationNotes ||
            "Verified by Sports Digest Editorial Desk before publication.",
          updates:
            updates ||
            (editingArticle?.id === articleId
              ? {
                  title: editingArticle.title,
                  excerpt: editingArticle.excerpt,
                  category: editingArticle.category,
                  image: editingArticle.image,
                  transferStatus: editingArticle.transferStatus,
                  transferType: editingArticle.transferType,
                  playerName: editingArticle.playerName,
                  fromClub: editingArticle.fromClub,
                  toClub: editingArticle.toClub,
                  transferFee: editingArticle.transferFee,
                  transferWindow: editingArticle.transferWindow,
                }
              : undefined),
        }),
      });

      if (res.ok) {
        if (sendBreakingAlert && editingArticle) {
          try {
            const alertRes = await fetch("/api/newsletter/breaking-alert", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                [EDITORIAL_TOKEN_HEADER]: newsroomToken,
              },
              body: JSON.stringify({
                title: editingArticle.title,
                excerpt: editingArticle.excerpt,
                category: editingArticle.category,
                author: editorName,
                slug: editingArticle.slug,
                sponsor: sponsorName.trim()
                  ? {
                      name: sponsorName.trim(),
                      line: sponsorLine.trim(),
                      url: sponsorUrl.trim(),
                    }
                  : undefined,
              }),
            });
            const alertData = await alertRes.json().catch(() => null);

            if (alertRes.ok && alertData?.success) {
              showToast(
                `✓ Published live! Breaking bulletin reached ${alertData.subscribersReached} subscriber${alertData.subscribersReached === 1 ? "" : "s"}.`
              );
              await loadSubscriberStats();
            } else {
              showToast(
                `⚠ Published live, but the bulletin dispatch failed: ${alertData?.error || res.statusText}`
              );
            }
          } catch {
            showToast("✓ Published live, but the bulletin dispatch could not be sent.");
          }
        } else {
          showToast("✓ Article approved and published live to The Sports Digest!");
        }

        setEditingArticle(null);
        setVerificationNotes("");
        setSendBreakingAlert(false);
        setSponsorName("");
        setSponsorLine("");
        setSponsorUrl("");
        await loadAllArticles();
      }
    } catch {
      showToast("⚠ Failed to approve article.");
    }
  };

  // Action: Save Edits & Image (without changing publication status)
  const handleSaveEdits = async () => {
    if (!editingArticle) return;
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: newsroomHeaders,
        body: JSON.stringify({
          action: "update",
          articleId: editingArticle.id,
          updates: {
            title: editingArticle.title,
            excerpt: editingArticle.excerpt,
            category: editingArticle.category,
            image: editingArticle.image,
            transferStatus: editingArticle.transferStatus,
            transferType: editingArticle.transferType,
            playerName: editingArticle.playerName,
            fromClub: editingArticle.fromClub,
            toClub: editingArticle.toClub,
            transferFee: editingArticle.transferFee,
            transferWindow: editingArticle.transferWindow,
          },
        }),
      });

      if (res.ok) {
        showToast("✓ Article edits and image saved successfully!");
        setEditingArticle(null);
        await loadAllArticles();
      } else {
        showToast("⚠ Failed to save edits.");
      }
    } catch {
      showToast("⚠ Failed to save edits.");
    }
  };

  // Action: Reject Story
  const handleReject = async (articleId: string) => {
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: newsroomHeaders,
        body: JSON.stringify({
          action: "reject",
          articleId,
          notes: "Unverified claims or failed primary corroboration.",
        }),
      });

      if (res.ok) {
        showToast("✕ Story rejected and removed from publishing queue.");
        setEditingArticle(null);
        await loadAllArticles();
      }
    } catch {
      showToast("⚠ Failed to reject article.");
    }
  };

  // Action: Trigger Background Crawler Scan
  const handleRunCrawler = async () => {
    setIsCrawling(true);
    try {
      const res = await fetch(activeDesk === "ghana" ? "/api/cron/ingest" : apiBase, {
        method: activeDesk === "ghana" ? "GET" : "POST",
        ...(activeDesk === "international" ? { body: JSON.stringify({ action: "run_crawler" }), headers: newsroomHeaders } : {}),
        ...(activeDesk === "ghana" ? { headers: { [EDITORIAL_TOKEN_HEADER]: newsroomToken } } : {}),
      });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.sourceHealth)) {
          setSourceHealth(json.sourceHealth);
        }
        showToast(
          `🤖 Automated Crawler: ${json.newStoriesQueued ?? json.added ?? 0} new wire stories discovered!`
        );
        await loadAllArticles();
      } else if (res.status === 401) {
        showToast("⚠ Editorial passkey rejected. Please sign in again.");
        setIsAuthenticated(false);
      }
    } catch {
      showToast("⚠ Crawler scan encountered an issue.");
    } finally {
      setIsCrawling(false);
    }
  };

  // Action: Verify every monitored feed without creating stories
  const handleCheckFeeds = async () => {
    setIsCheckingFeeds(true);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: newsroomHeaders,
        body: JSON.stringify({ action: "check_feeds" }),
      });
      if (res.ok) {
        const json = await res.json();
        setSourceHealth(Array.isArray(json.sourceHealth) ? json.sourceHealth : []);
        const healthy = (json.sourceHealth || []).filter(
          (entry: SourceHealth) => entry.status === "ok"
        ).length;
        showToast(
          `🔍 Feed check complete: ${healthy}/${(json.sourceHealth || []).length} sources responding.`
        );
      } else if (res.status === 401) {
        showToast("⚠ Editorial passkey rejected. Please sign in again.");
        setIsAuthenticated(false);
      }
    } catch {
      showToast("⚠ Feed check failed.");
    } finally {
      setIsCheckingFeeds(false);
    }
  };

  // Action: File a story manually (the editorial half of hybrid collection)
  const handleFileStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!filing.title.trim() || !filing.excerpt.trim()) {
      showToast("⚠ A headline and an excerpt are required.");
      return;
    }

    setIsFiling(true);
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: newsroomHeaders,
        body: JSON.stringify({
          action: "submit_story",
          title: filing.title,
          category: filing.category,
          author: filing.author || editorName,
          excerpt: filing.excerpt,
          content: filing.content,
          image: filing.image,
          sourceName: filing.sourceName || "Sports Digest News Desk",
          sourceUrl: filing.sourceUrl,
          discoveryType: filing.discoveryType,
          transferStatus: filing.transferStatus,
          transferType: filing.transferType,
          playerName: filing.playerName,
          fromClub: filing.fromClub,
          toClub: filing.toClub,
          transferFee: filing.transferFee,
          transferWindow: filing.transferWindow,
        }),
      });

      const json = await res.json();

      if (res.ok && json.success) {
        showToast("✓ Story filed into the verification queue.");
        setFiling({ ...EMPTY_FILING, category: defaultFilingCategory });
        setIsFilingOpen(false);
        setActiveTab("pending");
        await loadAllArticles();
      } else if (res.status === 401) {
        showToast("⚠ Editorial passkey rejected. Please sign in again.");
        setIsAuthenticated(false);
      } else {
        showToast(json.message || "⚠ Could not file the story.");
      }
    } catch {
      showToast("⚠ Could not file the story.");
    } finally {
      setIsFiling(false);
    }
  };

  // Action: Reset Staging
  const handleReset = async () => {
    if (!confirm(activeDesk === "ghana" ? "Reset Ghana articles back to the initial verified seed state?" : "Clear all international newsroom articles?")) return;
    try {
      const res = await fetch(apiBase, {
        method: "POST",
        headers: newsroomHeaders,
        body: JSON.stringify({ action: "reset" }),
      });
      if (res.ok) {
        showToast(activeDesk === "ghana" ? "✓ Ghana newsroom reset to clean seed state." : "✓ International queue cleared.");
        await loadAllArticles();
      }
    } catch {
      showToast("⚠ Failed to reset newsroom.");
    }
  };

  // ==========================================
  // PASSKEY GATE / LOGIN SCREEN
  // ==========================================
  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-black text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-8 shadow-2xl">
          <div className="flex items-center gap-2 mb-2">
            <span className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse" />
            <p className="text-xs font-bold uppercase tracking-widest text-red-500">
              The Sports Digest
            </p>
          </div>

          <h1 className="text-2xl font-black">Editorial Desk Access</h1>
          <p className="mt-2 text-xs text-zinc-400">
            Publishing Policy: Editorial approval is required before any story goes
            live. Enter your newsroom passkey to manage queues.
          </p>

          <form onSubmit={handleLogin} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                Editorial Passkey
              </label>
              <input
                type="password"
                placeholder="Enter your newsroom passkey"
                value={passkeyInput}
                onChange={(e) => setPasskeyInput(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-white placeholder-zinc-500 focus:border-red-500 focus:outline-none"
              />
              {passkeyError && (
                <p className="mt-1.5 text-xs text-red-400">{passkeyError}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isVerifyingPasskey}
              className="w-full rounded-xl bg-red-600 py-3 font-bold text-white transition hover:bg-red-500 disabled:cursor-wait disabled:opacity-60"
            >
              {isVerifyingPasskey ? "Checking passkey…" : "Enter Editorial Desk →"}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-zinc-900 flex justify-between items-center text-xs text-zinc-500">
            <span>Need access? Ask the Editor-in-Chief.</span>
            <Link href="/" className="text-zinc-400 hover:text-white">
              Back to Site
            </Link>
          </div>
        </div>
      </main>
    );
  }

  // ==========================================
  // EDITORIAL DESK DASHBOARD
  // ==========================================
  return (
    <main className="min-h-screen bg-black text-white selection:bg-red-600 selection:text-white">
      {/* TOAST NOTIFICATION */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 rounded-xl border border-red-500/40 bg-zinc-900 px-5 py-3 text-sm font-semibold text-white shadow-2xl backdrop-blur">
          {toastMsg}
        </div>
      )}

      {/* TOP NAV BAR */}
      <header className="border-b border-zinc-800 bg-zinc-950 px-4 py-4 sm:px-6">
        <div className="mx-auto max-w-7xl">
          {/* TITLE + UTILITY ACTIONS */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="shrink-0 rounded bg-red-600/20 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-red-500">
                Newsroom Desk
              </span>
              <h1 className="min-w-0 text-base font-black leading-tight tracking-tight sm:text-xl">
                {activeDesk === "ghana" ? "Ghana" : "International"} Editorial Verification & Publishing Control
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-[11px] font-semibold text-zinc-300 transition hover:border-red-500 hover:text-red-400"
              >
                Public Site ↗
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                title="Lock the newsroom"
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-[11px] font-semibold text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
              >
                🔒 Lock Desk
              </button>
            </div>
          </div>

          {/* PRIMARY TOOLBAR — clear hierarchy, wraps neatly on phones */}
          <div className="mt-4 flex flex-col gap-3 border-t border-zinc-800/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <button
                type="button"
                onClick={() => setIsFilingOpen((open) => !open)}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-500/40 bg-red-600/10 px-3.5 py-2.5 text-xs font-bold text-red-200 transition hover:bg-red-600 hover:text-white sm:py-2"
                title="File a story manually from a correspondent, federation desk or press release"
              >
                <span>✍️ File Story</span>
              </button>

              <button
                type="button"
                onClick={handleCheckFeeds}
                disabled={isCheckingFeeds}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2.5 text-xs font-bold text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:opacity-50 sm:py-2"
                title="Check that every monitored source is reachable"
              >
                <span>{isCheckingFeeds ? "Checking..." : "🔍 Check Feeds"}</span>
              </button>

              <button
                type="button"
                onClick={handleRunCrawler}
                disabled={isCrawling}
                className="col-span-2 inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2.5 text-xs font-bold text-zinc-200 transition hover:border-zinc-500 hover:text-white disabled:opacity-50 sm:col-span-1 sm:py-2"
              >
                <span>{isCrawling ? "Scanning Feeds..." : "⚡ Run Crawler Now"}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center justify-center gap-2 self-start rounded-lg border border-zinc-800 bg-zinc-900/60 px-3.5 py-2 text-[11px] font-semibold text-zinc-500 transition hover:border-amber-500 hover:text-amber-400 sm:self-auto"
              title="Reset newsroom to seed state"
            >
              ↺ Reset Staging
            </button>
          </div>
        </div>
        <div className="desk-scroll mx-auto mt-4 flex max-w-7xl gap-2 pb-2">
          {(["ghana", "international"] as const).map((desk) => <button key={desk} type="button" onClick={() => { setActiveDesk(desk); setSelectedSport(desk === "ghana" ? "All Sports" : "All International"); setFiling({ ...EMPTY_FILING, category: desk === "ghana" ? "Football" : "Premier League" }); setSourceHealth([]); }} className={`rounded-lg px-4 py-2 text-xs font-black uppercase tracking-wider ${activeDesk === desk ? "bg-red-600 text-white" : "border border-zinc-700 text-zinc-400"}`}>{desk} desk</button>)}
          <button
            type="button"
            onClick={() => { setActiveDesk("international"); setSelectedSport("Baseball"); setActiveTab("pending"); setSourceHealth([]); }}
            className={`rounded-lg border px-4 py-2 text-xs font-black uppercase tracking-wider transition ${activeDesk === "international" && selectedSport === "Baseball" ? "border-red-500/50 bg-red-500/15 text-red-300" : "border-zinc-700 text-zinc-300 hover:border-red-500/50 hover:text-red-300"}`}
          >
            ⚾ Baseball Desk
          </button>
          <button
            type="button"
            onClick={() => { setActiveDesk("international"); setSelectedSport("Baseball"); setFiling({ ...EMPTY_FILING, category: "Baseball" }); setIsFilingOpen(true); setSourceHealth([]); }}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-300 transition hover:border-red-500 hover:text-white"
          >
            ✍️ File Baseball Story
          </button>
          <button
            type="button"
            onClick={() => { setSelectedSport("Transfers"); setActiveTab("pending"); }}
            className={`rounded-lg border px-4 py-2 text-xs font-black uppercase tracking-wider transition ${selectedSport === "Transfers" ? "border-amber-500/50 bg-amber-500/15 text-amber-300" : "border-zinc-700 text-zinc-300 hover:border-amber-500/50 hover:text-amber-300"}`}
          >
            Transfer Desk · {articles.filter((article) => article.category === "Transfers" && article.status === "pending").length} pending
          </button>
          <button
            type="button"
            onClick={() => { setSelectedSport("Boxing"); setActiveTab("pending"); }}
            className={`rounded-lg border px-4 py-2 text-xs font-black uppercase tracking-wider transition ${selectedSport === "Boxing" ? "border-red-500/50 bg-red-500/15 text-red-300" : "border-zinc-700 text-zinc-300 hover:border-red-500/50 hover:text-red-300"}`}
          >
            Boxing Desk · {articles.filter((article) => article.category === "Boxing" && article.status === "pending").length} pending
          </button>
          <button
            type="button"
            onClick={() => { setActiveDesk("international"); setSelectedSport("Formula 1"); setActiveTab("pending"); }}
            className={`rounded-lg border px-4 py-2 text-xs font-black uppercase tracking-wider transition ${activeDesk === "international" && selectedSport === "Formula 1" ? "border-red-500/50 bg-red-500/15 text-red-300" : "border-zinc-700 text-zinc-300 hover:border-red-500/50 hover:text-red-300"}`}
          >
            Formula 1 Desk · {articles.filter((article) => article.category === "Formula 1" && article.status === "pending").length} pending
          </button>
          <button
            type="button"
            onClick={() => { setActiveDesk("ghana"); setSelectedSport("Volleyball"); setActiveTab("pending"); }}
            className={`rounded-lg border px-4 py-2 text-xs font-black uppercase tracking-wider transition ${activeDesk === "ghana" && selectedSport === "Volleyball" ? "border-red-500/50 bg-red-500/15 text-red-300" : "border-zinc-700 text-zinc-300 hover:border-red-500/50 hover:text-red-300"}`}
          >
            Ghana Volleyball Desk
          </button>
          <button
            type="button"
            onClick={() => { setActiveDesk("international"); setSelectedSport("Volleyball"); setActiveTab("pending"); }}
            className={`rounded-lg border px-4 py-2 text-xs font-black uppercase tracking-wider transition ${activeDesk === "international" && selectedSport === "Volleyball" ? "border-red-500/50 bg-red-500/15 text-red-300" : "border-zinc-700 text-zinc-300 hover:border-red-500/50 hover:text-red-300"}`}
          >
            International Volleyball Desk
          </button>
          <button
            type="button"
            onClick={() => { setFiling({ ...EMPTY_FILING, category: "Transfers" }); setIsFilingOpen(true); }}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-300 transition hover:border-red-500 hover:text-white"
          >
            File Transfer
          </button>
          <button
            type="button"
            onClick={() => { setFiling({ ...EMPTY_FILING, category: "Boxing" }); setIsFilingOpen(true); }}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-300 transition hover:border-red-500 hover:text-white"
          >
            File Boxing Story
          </button>
          <button
            type="button"
            onClick={() => { setActiveDesk("international"); setSelectedSport("Formula 1"); setFiling({ ...EMPTY_FILING, category: "Formula 1" }); setIsFilingOpen(true); }}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-300 transition hover:border-red-500 hover:text-white"
          >
            File F1 News
          </button>
          <button
            type="button"
            onClick={() => { setActiveDesk("ghana"); setSelectedSport("Volleyball"); setFiling({ ...EMPTY_FILING, category: "Volleyball" }); setIsFilingOpen(true); }}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-300 transition hover:border-red-500 hover:text-white"
          >
            File Volleyball News
          </button>
          <button
            type="button"
            onClick={() => { setActiveDesk("international"); setSelectedSport("Volleyball"); setFiling({ ...EMPTY_FILING, category: "Volleyball" }); setIsFilingOpen(true); }}
            className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-zinc-300 transition hover:border-red-500 hover:text-white"
          >
            File International Volleyball News
          </button>
        </div>
      </header>

      {/* STATS & AUTOMATION HEALTH */}
      <section className="border-b border-zinc-900 bg-zinc-950/50 px-6 py-5">
        <div className="mx-auto grid max-w-7xl gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Pending Verification
            </p>
            <p className="mt-1 text-2xl font-black text-amber-400">
              {pendingQueue.length}{" "}
              <span className="text-xs font-normal text-zinc-500">stories waiting</span>
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Approved & Live
            </p>
            <p className="mt-1 text-2xl font-black text-emerald-400">
              {approvedLive.length}{" "}
              <span className="text-xs font-normal text-zinc-500">publicly live</span>
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Storage Engine
            </p>
            <p className="mt-1 text-sm font-bold text-white flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>Persistent JSON Disk Store</span>
            </p>
            <p className="text-[11px] text-zinc-500">data/{activeDesk === "ghana" ? "ghana" : "international"}-sports-news.json</p>
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              Automated Crawler
            </p>
            <p className="mt-1 text-sm font-bold text-white flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Daily Scheduled · Manual Scan Available</span>
            </p>
            <p className="text-[11px] text-zinc-500">
              {activeDesk === "ghana" ? GHANA_FEED_REGISTRY.length : INTERNATIONAL_FEED_REGISTRY.length} Monitored Sources · {activeDesk === "ghana" ? `${coverageMatrix.filter((entry) => entry.covered).length}/${coverageMatrix.length} Sports Covered` : `${INTERNATIONAL_SPORTS_CATEGORIES.length - 1} Categories Covered`}
            </p>
          </div>

          {/* SUBSCRIBER BULLETIN BOARD — digest list size and the last dispatch's reach */}
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              📧 Breaking Bulletin Reach
            </p>
            <p className="mt-1 text-2xl font-black text-red-400">
              {subscriberStats ? subscriberStats.active : "—"}{" "}
              <span className="text-xs font-normal text-zinc-500">
                active subscribers
              </span>
            </p>
            {subscriberStats?.lastDispatch ? (
              <p className="mt-1 text-[11px] text-zinc-500">
                Last bulletin reached{" "}
                <strong className="text-zinc-300">
                  {subscriberStats.lastDispatch.delivered}
                </strong>{" "}
                reader{subscriberStats.lastDispatch.delivered === 1 ? "" : "s"} on{" "}
                {new Date(subscriberStats.lastDispatch.at).toLocaleString("en-GB", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            ) : (
              <p className="mt-1 text-[11px] text-zinc-500">
                No bulletin dispatched yet — tick 🚨 when approving a story.
              </p>
            )}
            {subscriberStats && subscriberStats.unsubscribed > 0 && (
              <p className="text-[11px] text-zinc-600">
                {subscriberStats.unsubscribed} opted out ·{" "}
                {subscriberStats.persistentStorage.writable
                  ? "list saved to subscribers.json"
                  : "⚠ storage read-only, list is in-memory"}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* MANUAL STORY FILING (the editorial half of hybrid collection) */}
      {isFilingOpen && (
        <section className="border-b border-zinc-800 bg-zinc-950 px-6 py-6">
          <form
            onSubmit={handleFileStory}
            className="mx-auto max-w-5xl rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-white">
                  File a Story into the Verification Queue
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Field correspondents, federation desks and press releases enter
                  the same queue as automated discoveries. Nothing is published
                  until an editor approves it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFilingOpen(false)}
                className="rounded-lg border border-zinc-800 px-3 py-1.5 text-xs text-zinc-400 hover:border-zinc-600 hover:text-white"
              >
                Close ✕
              </button>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Headline
                </label>
                <input
                  type="text"
                  value={filing.title}
                  onChange={(e) => setFiling({ ...filing, title: e.target.value })}
                  placeholder="Hearts of Oak edge Basake Holy Stars to go top of the GPL"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white placeholder-zinc-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Sport Category
                </label>
                <select
                  value={filing.category}
                  onChange={(e) =>
                    setFiling({
                      ...filing,
                      category: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
                >
                  {categories.filter((c) => c !== "All Sports" && c !== "All International").map(
                    (sport) => (
                      <option key={sport} value={sport}>
                        {sport}
                      </option>
                    )
                  )}
                </select>
              </div>

              {filing.category === "Transfers" && (
                <div className="md:col-span-2 rounded-xl border border-zinc-800 bg-black/40 p-4">
                  <p className="mb-3 text-xs font-black uppercase tracking-wider text-red-400">Transfer details · verify before approval</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select value={filing.transferStatus} onChange={(e) => setFiling({ ...filing, transferStatus: e.target.value as "confirmed" | "reported" })} className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"><option value="reported">Reported / Rumour</option><option value="confirmed">Confirmed by club or player</option></select>
                    <select value={filing.transferType} onChange={(e) => setFiling({ ...filing, transferType: e.target.value as typeof filing.transferType })} className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"><option value="permanent">Permanent transfer</option><option value="loan">Loan</option><option value="free transfer">Free transfer</option><option value="contract extension">Contract extension</option></select>
                    <input value={filing.playerName} onChange={(e) => setFiling({ ...filing, playerName: e.target.value })} placeholder="Player name" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white" />
                    <input value={filing.fromClub} onChange={(e) => setFiling({ ...filing, fromClub: e.target.value })} placeholder="From club (optional)" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white" />
                    <input value={filing.toClub} onChange={(e) => setFiling({ ...filing, toClub: e.target.value })} placeholder="To club (optional)" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white" />
                    <input value={filing.transferFee} onChange={(e) => setFiling({ ...filing, transferFee: e.target.value })} placeholder="Fee (state undisclosed if unknown)" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white" />
                    <input value={filing.transferWindow} onChange={(e) => setFiling({ ...filing, transferWindow: e.target.value })} placeholder="Window / season" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white sm:col-span-2" />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Discovery Channel
                </label>
                <select
                  value={filing.discoveryType}
                  onChange={(e) =>
                    setFiling({
                      ...filing,
                      discoveryType: e.target.value as DiscoverySourceType,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
                >
                  <option value="field_correspondent">Field Correspondent</option>
                  <option value="federation_dispatch">Federation Dispatch</option>
                  <option value="press_release">Press Release</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Byline
                </label>
                <input
                  type="text"
                  value={filing.author}
                  onChange={(e) => setFiling({ ...filing, author: e.target.value })}
                  placeholder={editorName}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Primary Source Name
                </label>
                <input
                  type="text"
                  value={filing.sourceName}
                  onChange={(e) =>
                    setFiling({ ...filing, sourceName: e.target.value })
                  }
                  placeholder="Ghana Football Association Match Commissioner"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Primary Source URL
                </label>
                <input
                  type="url"
                  value={filing.sourceUrl}
                  onChange={(e) =>
                    setFiling({ ...filing, sourceUrl: e.target.value })
                  }
                  placeholder="https://..."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Image URL
                </label>
                <input
                  type="text"
                  value={filing.image}
                  onChange={(e) => setFiling({ ...filing, image: e.target.value })}
                  placeholder="Leave blank to use a category preset"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Standfirst / Excerpt
                </label>
                <textarea
                  rows={2}
                  value={filing.excerpt}
                  onChange={(e) => setFiling({ ...filing, excerpt: e.target.value })}
                  placeholder="One or two sentences that carry the story."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
                />
              </div>

              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-bold text-zinc-300">
                  Body (separate paragraphs with a blank line)
                </label>
                <textarea
                  rows={6}
                  value={filing.content}
                  onChange={(e) => setFiling({ ...filing, content: e.target.value })}
                  placeholder="Paste the verified copy here."
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="submit"
                disabled={isFiling}
                className="rounded-lg bg-red-600 px-5 py-2 text-xs font-bold text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                {isFiling ? "Filing..." : "→ File Into Verification Queue"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* SOURCE HEALTH & COVERAGE MATRIX */}
      <section className="border-b border-zinc-900 bg-zinc-950/40 px-6 py-6">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-white">
                Monitored Source Registry & Coverage
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                {activeDesk === "ghana" ? "Every Ghanaian discipline must have at least one live source." : "International competition feeds are scanned for recent stories. Leads stay in the queue until verified and approved."}
                Run “Check Feeds” to verify reachability right now.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(activeDesk === "ghana" ? coverageMatrix.map((entry) => ({ sport: entry.sport, sourceCount: entry.sourceCount, covered: entry.covered, sources: entry.sources })) : INTERNATIONAL_SPORTS_CATEGORIES.slice(1).map((category) => ({ sport: category, sourceCount: INTERNATIONAL_FEED_REGISTRY.filter((feed) => feed.category === category).length, covered: INTERNATIONAL_FEED_REGISTRY.some((feed) => feed.category === category), sources: INTERNATIONAL_FEED_REGISTRY.filter((feed) => feed.category === category).map((feed) => feed.name) }))).map((entry) => (
                <span
                  key={entry.sport}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    entry.covered
                      ? "border-emerald-500/30 bg-emerald-950/40 text-emerald-300"
                      : "border-red-500/40 bg-red-950/40 text-red-300"
                  }`}
                  title={`${entry.sourceCount} source(s): ${entry.sources.join(", ")}`}
                >
                  {entry.sport} · {entry.sourceCount}
                </span>
              ))}
            </div>
          </div>

          {sourceHealth.length > 0 && (
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {sourceHealth.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-zinc-200">
                      {entry.name}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500">
                      {entry.tier.replace("_", " ")} · {entry.itemsFresh} fresh /{" "}
                      {entry.itemsFound} items
                    </p>
                    {entry.message && (
                      <p className="truncate text-[11px] text-amber-400">
                        {entry.message}
                      </p>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                      entry.status === "ok"
                        ? "bg-emerald-500/15 text-emerald-400"
                        : entry.status === "empty"
                          ? "bg-amber-500/15 text-amber-400"
                          : "bg-red-500/15 text-red-400"
                    }`}
                  >
                    {entry.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* QUEUE TABS & SPORT FILTER */}
      <section className="mx-auto max-w-7xl px-6 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("pending")}
              className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
                activeTab === "pending"
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Verification Queue ({pendingQueue.length})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("approved")}
              className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
                activeTab === "approved"
                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              Live Approved Articles ({approvedLive.length})
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-zinc-400">Filter Sport:</span>
            <select
              value={selectedSport}
              onChange={(e) => setSelectedSport(e.target.value)}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white focus:outline-none"
            >
              {categories.map((sport) => (
                <option key={sport} value={sport}>
                  {sport}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* ARTICLES LIST */}
      <section className="mx-auto max-w-7xl px-6 py-6">
        {currentTabArticles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-950 p-12 text-center text-zinc-400">
            <p className="text-base font-semibold">
              {activeTab === "pending"
                ? "No stories currently pending verification in this category."
                : "No live approved stories in this category."}
            </p>
            {activeTab === "pending" && (
              <button
                type="button"
                onClick={handleRunCrawler}
                className="mt-4 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-500"
              >
                ⚡ Run Automated Wire Crawler
              </button>
            )}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {currentTabArticles.map((article) => (
              <div
                key={article.id}
                className={`flex min-w-0 flex-col justify-between rounded-xl border p-5 ${
                  article.status === "pending"
                    ? "border-amber-500/30 bg-zinc-950"
                    : "border-zinc-800 bg-zinc-900/60"
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-bold uppercase tracking-wider text-[10px] ${
                        article.status === "pending"
                          ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                          : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                      }`}
                    >
                      {article.category} · {article.status.toUpperCase()}
                    </span>
                    <span className="min-w-0 text-[11px] text-zinc-500 truncate max-w-[200px]">
                      {article.discoverySource.sourceName}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3.5">
                    {article.image && <div className="relative aspect-[16/10] w-full min-w-0 sm:w-36 sm:h-24 shrink-0 overflow-hidden rounded-lg bg-zinc-900 border border-zinc-800">
                      <img
                        src={article.image}
                        alt={article.title}
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.parentElement?.remove();
                        }}
                      />
                    </div>}

                    <div className="flex-1 min-w-0">
                      <h3 className="text-sm font-bold text-white leading-snug line-clamp-2">
                        {article.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-400 line-clamp-2">
                        {article.excerpt}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3.5 rounded-lg border border-zinc-800/80 bg-black/40 p-2.5 text-[11px] text-zinc-400 space-y-1">
                    <p className="truncate">
                      <strong className="text-zinc-300">Channel:</strong>{" "}
                      {article.discoverySource.type.replace("_", " ")}
                    </p>
                    {article.editorialVerification && (
                      <p className="line-clamp-1">
                        <strong className="text-zinc-300">Editorial Notes:</strong>{" "}
                        {article.editorialVerification.editorialNotes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3.5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                  <span className="min-w-0 text-[11px] text-zinc-500 truncate">
                    By {article.author}
                  </span>

                  <div className="flex flex-wrap items-center justify-end gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => setEditingArticle(article)}
                      className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:border-zinc-500 hover:text-white"
                    >
                      Inspect / Edit ✎
                    </button>

                    {article.status === "pending" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleReject(article.id)}
                          className="rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs text-red-400 hover:bg-red-950/30"
                          title="Reject story"
                        >
                          ✕ Reject
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApprove(article.id)}
                          className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-bold text-white shadow hover:bg-red-500"
                        >
                          ✓ Publish Live
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleReject(article.id)}
                        className="rounded-lg border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-500 hover:border-red-500 hover:text-red-400"
                        title="Unpublish or archive story"
                      >
                        Unpublish
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* INSPECT / EDIT MODAL SUITE */}
      {editingArticle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-6 sm:p-8 text-white shadow-2xl">
            <button
              type="button"
              onClick={() => setEditingArticle(null)}
              className="absolute top-5 right-5 flex h-8 w-8 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-sm text-zinc-300 hover:text-white"
            >
              ✕
            </button>

            <span className="rounded bg-red-600/20 px-2.5 py-1 text-xs font-bold uppercase text-red-400">
              Editorial Verification Suite
            </span>

            <h2 className="mt-3 text-xl font-black">Review & Verify Story</h2>

            <div className="mt-5 space-y-4 text-xs">
              <div>
                <label className="block font-bold text-zinc-300 mb-1">Headline</label>
                <input
                  type="text"
                  value={editingArticle.title}
                  onChange={(e) =>
                    setEditingArticle({ ...editingArticle, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-zinc-300 mb-1">Sport Category</label>
                <select
                  value={editingArticle.category}
                  onChange={(e) =>
                    setEditingArticle({
                      ...editingArticle,
                      category: e.target.value,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
                >
                  {categories.filter((c) => c !== "All Sports" && c !== "All International").map(
                    (sport) => (
                      <option key={sport} value={sport}>
                        {sport}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label className="block font-bold text-zinc-300 mb-1">Excerpt</label>
                <textarea
                  rows={3}
                  value={editingArticle.excerpt}
                  onChange={(e) =>
                    setEditingArticle({ ...editingArticle, excerpt: e.target.value })
                  }
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"
                />
              </div>

              {editingArticle.category === "Transfers" && (
                <div className="rounded-xl border border-zinc-800 bg-black/40 p-4">
                  <p className="mb-3 font-black uppercase tracking-wider text-red-400">Transfer details</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select value={editingArticle.transferStatus || "reported"} onChange={(e) => setEditingArticle({ ...editingArticle, transferStatus: e.target.value as "confirmed" | "reported" })} className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"><option value="reported">Reported / Rumour</option><option value="confirmed">Confirmed by club or player</option></select>
                    <select value={editingArticle.transferType || "permanent"} onChange={(e) => setEditingArticle({ ...editingArticle, transferType: e.target.value as NonNullable<NewsroomArticle["transferType"]> })} className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white"><option value="permanent">Permanent transfer</option><option value="loan">Loan</option><option value="free transfer">Free transfer</option><option value="contract extension">Contract extension</option></select>
                    <input value={editingArticle.playerName || ""} onChange={(e) => setEditingArticle({ ...editingArticle, playerName: e.target.value })} placeholder="Player name" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white" />
                    <input value={editingArticle.fromClub || ""} onChange={(e) => setEditingArticle({ ...editingArticle, fromClub: e.target.value })} placeholder="From club" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white" />
                    <input value={editingArticle.toClub || ""} onChange={(e) => setEditingArticle({ ...editingArticle, toClub: e.target.value })} placeholder="To club" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white" />
                    <input value={editingArticle.transferFee || ""} onChange={(e) => setEditingArticle({ ...editingArticle, transferFee: e.target.value })} placeholder="Fee" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white" />
                    <input value={editingArticle.transferWindow || ""} onChange={(e) => setEditingArticle({ ...editingArticle, transferWindow: e.target.value })} placeholder="Window / season" className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white sm:col-span-2" />
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block font-bold text-zinc-300">
                    Story Image & Media
                  </label>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/10 px-3 py-1 text-[11px] font-bold text-red-400 hover:bg-red-600 hover:text-white transition">
                    <span>{isUploading ? "⏳ Uploading..." : "📁 Upload from Computer"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      disabled={isUploading}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Live Image Preview */}
                {editingArticle.image && <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 mb-2.5">
                  <img
                    src={editingArticle.image}
                    alt={editingArticle.title}
                    className="h-full w-full object-cover"
                    onError={(e) => {
                      e.currentTarget.parentElement?.remove();
                    }}
                  />
                  <div className="absolute bottom-2 right-2 rounded-md bg-black/80 px-2 py-0.5 text-[10px] font-semibold text-zinc-300 backdrop-blur">
                    {isUploading ? "Uploading new photo..." : "Live Preview"}
                  </div>
                </div>}

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Or paste external image URL..."
                    value={editingArticle.image || ""}
                    onChange={(e) =>
                      setEditingArticle({ ...editingArticle, image: e.target.value })
                    }
                    className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
                  />
                  {editingArticle.image && (
                    <button
                      type="button"
                      onClick={() => setEditingArticle({ ...editingArticle, image: "" })}
                      className="shrink-0 rounded-lg border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-300 hover:border-red-500 hover:text-white"
                    >
                      Remove image
                    </button>
                  )}
                  <label className="cursor-pointer shrink-0 inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 hover:border-zinc-500 hover:text-white transition">
                    <span>{isUploading ? "..." : "Browse PC"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      disabled={isUploading}
                      className="hidden"
                    />
                  </label>
                </div>

                {/* Preset Chips */}
                {SPORT_PRESET_IMAGES[editingArticle.category as Exclude<SportCategory, "All Sports">] && (
                  <div className="mt-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                      Or select from curated {editingArticle.category} graphics:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {SPORT_PRESET_IMAGES[editingArticle.category as Exclude<SportCategory, "All Sports">].map((preset) => (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() =>
                            setEditingArticle({ ...editingArticle, image: preset.url })
                          }
                          className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                            editingArticle.image === preset.url
                              ? "border-red-500 bg-red-600/20 text-white font-bold"
                              : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-white"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-zinc-300 mb-1">
                  Editor-in-Chief Verification Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="Record verification checklist (e.g. Primary source confirmed with match commissioner / GFA dispatch)."
                  value={
                    verificationNotes ||
                    editingArticle.editorialVerification?.editorialNotes ||
                    ""
                  }
                  onChange={(e) => setVerificationNotes(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white placeholder-zinc-500"
                />
              </div>

              <div className="rounded-lg border border-zinc-800 bg-black/60 p-3 space-y-1 text-zinc-400">
                <p>
                  <strong className="text-zinc-300">Origin:</strong>{" "}
                  {editingArticle.discoverySource.type.replace("_", " ")} (
                  {editingArticle.discoverySource.sourceName})
                </p>
                {editingArticle.discoverySource.sourceUrl && (
                  <p>
                    <strong className="text-zinc-300">Source Link:</strong>{" "}
                    <a
                      href={editingArticle.discoverySource.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-red-400 hover:underline"
                    >
                      {editingArticle.discoverySource.sourceUrl}
                    </a>
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-zinc-800/60">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendBreakingAlert}
                    onChange={(e) => setSendBreakingAlert(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 text-red-600 focus:ring-0"
                  />
                  <span className="text-xs font-bold text-red-400 flex items-center gap-1.5">
                    <span>🚨</span>
                    <span>Dispatch Breaking Email Bulletin to Subscribers (via Resend)</span>
                  </span>
                </label>
                <p className="mt-1 pl-6 text-[10px] text-zinc-500">
                  Emails every active subscriber from the digest list (falls back to
                  the newsroom inbox if the list is still empty).
                </p>
                {sendBreakingAlert && (
                  <div className="mt-3 ml-6 rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 grid gap-2">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-amber-400/90">
                      ✦ Sponsor slot (optional monetization)
                    </p>
                    <input
                      type="text"
                      value={sponsorName}
                      onChange={(e) => setSponsorName(e.target.value)}
                      placeholder="Sponsor name, e.g. BetPawa Ghana"
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={sponsorLine}
                      onChange={(e) => setSponsorLine(e.target.value)}
                      placeholder="Tagline, e.g. Odds that celebrate every goal"
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={sponsorUrl}
                      onChange={(e) => setSponsorUrl(e.target.value)}
                      placeholder="Link, e.g. https://example.com/offer"
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/60 focus:outline-none"
                    />
                    <p className="text-[10px] text-zinc-500">
                      Leave blank for an unsponsored bulletin. When filled, the email
                      carries a clearly-labelled “SPONSORED” block.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-zinc-800 flex flex-wrap justify-between items-center gap-3">
              <button
                type="button"
                onClick={() => handleReject(editingArticle.id)}
                className="rounded-lg border border-red-500/40 px-3.5 py-2 text-xs font-semibold text-red-400 hover:bg-red-950/30"
              >
                ✕ Reject / Archive
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveEdits}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-bold text-zinc-200 hover:border-zinc-500 hover:text-white"
                >
                  💾 Save Edits
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleApprove(
                      editingArticle.id,
                      verificationNotes || editingArticle.editorialVerification?.editorialNotes,
                      {
                        title: editingArticle.title,
                        excerpt: editingArticle.excerpt,
                        category: editingArticle.category,
                        image: editingArticle.image,
                        transferStatus: editingArticle.transferStatus,
                        transferType: editingArticle.transferType,
                        playerName: editingArticle.playerName,
                        fromClub: editingArticle.fromClub,
                        toClub: editingArticle.toClub,
                        transferFee: editingArticle.transferFee,
                        transferWindow: editingArticle.transferWindow,
                      }
                    )
                  }
                  className="rounded-lg bg-red-600 px-5 py-2 text-xs font-bold text-white hover:bg-red-500"
                >
                  ✓ Verify & Publish Live
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showBackToTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Back to top"
          title="Back to top"
          className="fixed bottom-20 right-5 z-40 flex h-11 w-11 items-center justify-center rounded-full border border-red-500/60 bg-red-600 text-lg font-bold text-white shadow-lg shadow-black/40 transition hover:bg-red-500 focus:outline-none focus:ring-2 focus:ring-red-400 sm:bottom-6 sm:right-6"
        >
          ↑
        </button>
      )}
    </main>
  );
}
