import React, { useState, useEffect, useRef, Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from "react-router-dom";
import "./App.css";
import { clearRoom } from "./pages/interview/roomState";
import { AUTH_EXPIRED_EVENT, AUTH_SESSION_KEY, clearAuth, endSession, hasSession, loadSavedUser, renewTokenIfDue } from "./lib/api";
import { useTransitionNavigate } from "./lib/navigation";
import { AppChromeContext, RoomBackdrop } from "./components/app/chrome-base";
import LogoMark from "./components/app/LogoMark";
import WakingNotice from "./components/app/WakingNotice";
import AppSmoothScroll, { resetScroll } from "./components/fx/AppSmoothScroll";

// Every route-level page is now code-split. Previously all 13 pages were
// eagerly imported at the top of this file, meaning a first-time visitor
// to Landing downloaded the entire app in one 422 kB gzipped bundle —
// including Monaco (CodingRoom) and every authenticated-only page —
// before ever seeing the hero. Each of these now becomes its own chunk,
// only fetched when the user actually navigates to that route.
// Motion (140 kB) loads only with the pages that animate with it: the
// signed-in app, the landing page, the palette and the expiry notice. Login,
// signup, reset and the legal pages paint without it.
const load = {
  MotionScope: () => import("./components/MotionScope"),
  CommandPaletteLayer: () => import("./components/app/CommandPalette"),
  SessionExpiredToast: () => import("./components/app/SessionExpiredToast"),
  Login: () => import("./pages/Login"),
  Signup: () => import("./pages/Signup"),
  PrivacyPolicy: () => import("./pages/PrivacyPolicy"),
  TermsOfService: () => import("./pages/TermsOfService"),
  Landing: () => import("./pages/Landing"),
  InterviewSetup: () => import("./pages/InterviewSetup"),
  Overview: () => import("./pages/Overview"),
  PreflightCheck: () => import("./pages/PreflightCheck"),
  InterviewRoom: () => import("./pages/InterviewRoom"),
  Sessions: () => import("./pages/Sessions"),
  CodingRoom: () => import("./pages/CodingRoom"),
  ForgotPassword: () => import("./pages/ForgotPassword"),
  About: () => import("./pages/About"),
  ResetPassword: () => import("./pages/ResetPassword"),
  Settings: () => import("./pages/Settings"),
  StudyPlanBrowser: () => import("./pages/StudyPlanBrowser"),
  Drill: () => import("./pages/Drill"),
  Aptitude: () => import("./pages/Aptitude"),
};
const MotionScope = lazy(load.MotionScope);
const CommandPaletteLayer = lazy(load.CommandPaletteLayer);
const SessionExpiredToast = lazy(load.SessionExpiredToast);
const Login = lazy(load.Login);
const Signup = lazy(load.Signup);
const PrivacyPolicy = lazy(load.PrivacyPolicy);
const TermsOfService = lazy(load.TermsOfService);
const Landing = lazy(load.Landing);
const InterviewSetup = lazy(load.InterviewSetup);
const Overview = lazy(load.Overview);
const PreflightCheck = lazy(load.PreflightCheck);
const InterviewRoom = lazy(load.InterviewRoom);
const Sessions = lazy(load.Sessions);
const CodingRoom = lazy(load.CodingRoom);
const ForgotPassword = lazy(load.ForgotPassword);
const About = lazy(load.About);
const ResetPassword = lazy(load.ResetPassword);
const Settings = lazy(load.Settings);
const StudyPlanBrowser = lazy(load.StudyPlanBrowser);
const Drill = lazy(load.Drill);
const Aptitude = lazy(load.Aptitude);

// Start the first page's code (and Motion, if that page animates) at the
// same moment as the app's own code, instead of one after the other: on a
// phone at 150 ms per round trip each serial hop costs a visible delay.
// lazy() reuses the same import, so nothing downloads twice.
const SIGNED_IN_PAGES = {
  "/": "Overview", "/setup": "InterviewSetup", "/preflight": "PreflightCheck", "/interview": "InterviewRoom",
  "/coding": "CodingRoom", "/replay": "Sessions", "/study-plan": "StudyPlanBrowser", "/drill": "Drill", "/aptitude": "Aptitude", "/settings": "Settings",
  "/about": "About", "/privacy": "PrivacyPolicy", "/terms": "TermsOfService", "/reset-password": "ResetPassword",
};
const SIGNED_OUT_PAGES = {
  "/": "Landing", "/login": "Login", "/signup": "Signup", "/forgot-password": "ForgotPassword",
  "/reset-password": "ResetPassword", "/about": "About", "/privacy": "PrivacyPolicy", "/terms": "TermsOfService",
};
(function preloadFirstPage() {
  if (typeof window === "undefined") return;
  const path = window.location.pathname.replace(/\/\d+$/, "").replace(/^\/drill\/.*/, "/drill").replace(/\/$/, "") || "/";
  const signedIn = hasSession();
  const page = (signedIn ? SIGNED_IN_PAGES : SIGNED_OUT_PAGES)[path];
  if (signedIn) load.MotionScope();
  if (page) load[page]();
})();


// Lightweight fallback shown only while a route's chunk is actually being
// fetched over the network — on a warm cache or fast connection this is
// often invisible.
function RouteLoadingFallback() {
  return (
    <div className="h-screen w-full bg-[#1a1344] flex items-center justify-center" role="status" aria-label="Loading">
      <LogoMark size={64} motion="wait" />
    </div>
  );
}

function RequireSession({ sessionData, redirectTo = "/", children }) {
  const navigate = useTransitionNavigate();
  useEffect(() => {
    if (!sessionData?.session_id) {
      navigate(redirectTo, { replace: true });
    }
  }, [sessionData, navigate, redirectTo]);

  if (!sessionData?.session_id) return null;
  return children;
}

function AuthenticatedRoutes({ user, onLogout, onEloUpdate, onUserPatch, sessionData, setSessionData, onOpenCommandPalette }) {
  const location = useLocation();
  const navigate = useTransitionNavigate();
  const chrome = React.useMemo(() => ({ user, onLogout, openPalette: onOpenCommandPalette }), [user, onLogout, onOpenCommandPalette]);

  return (
    <AppChromeContext.Provider value={chrome}>
    <div className="w-full h-full">
      {/* One backdrop behind every signed-in page: soft light behind a
          frosted pane (see "Glass room" in index.css). */}
      <RoomBackdrop />
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes location={location}>
            <Route path="/" element={<Overview user={user} onStartNew={() => navigate("/setup")} onNavigateHistory={() => navigate("/replay")} onStartCoding={() => navigate("/coding")} onNavigateSettings={() => navigate("/settings")} onNavigateStudyPlan={() => navigate("/study-plan")} onEloUpdate={onEloUpdate} />} />
            <Route path="/setup" element={<InterviewSetup user={user} onLogout={onLogout} onGoBack={() => navigate("/")} onStart={(data) => { setSessionData(data); navigate("/preflight"); }} />} />
            <Route path="/preflight" element={<PreflightCheck sessionData={sessionData} onReady={() => navigate("/interview")} onSkip={() => navigate("/interview")} />} />
            <Route path="/interview" element={
              <RequireSession sessionData={sessionData}>
                <InterviewRoom sessionData={sessionData} onFinish={() => navigate(`/replay/${sessionData.session_id}`)} onEloUpdate={onEloUpdate} />
              </RequireSession>
            } />
            <Route path="/coding" element={<CodingRoom sessionId={sessionData?.session_id} user={user} onFinish={() => navigate("/")} onEloUpdate={onEloUpdate} />} />
            {/* /replay is always the list; a finished interview goes straight to its own replay. */}
            <Route path="/replay" element={<Sessions onExit={() => navigate("/")} onSelectSession={(id) => navigate(`/replay/${id}`)} />} />
            <Route path="/replay/:id" element={<SessionReplay onExit={() => navigate("/")} onBackToList={() => navigate("/replay")} />} />
            <Route path="/study-plan" element={<StudyPlanBrowser onGoBack={() => navigate("/")} />} />
            <Route path="/drill/:topic" element={<Drill />} />
            <Route path="/aptitude" element={<Aptitude />} />
            <Route path="/aptitude/:id" element={<Aptitude />} />
            <Route path="/settings" element={<Settings user={user} onLogout={onLogout} onGoBack={() => navigate("/")} onProfileUpdate={onUserPatch} />} />
            <Route path="/about" element={<About onGoBack={() => navigate("/")} onNavigatePrivacy={() => navigate("/privacy")} onNavigateTerms={() => navigate("/terms")} />} />
            {/* A reset link opened while already logged in still works. */}
            <Route path="/reset-password" element={<ResetPassword onAuth={() => navigate("/")} onForgotPassword={() => navigate("/settings")} onBackToHome={() => navigate("/")} />} />
            <Route path="/privacy" element={<PrivacyPolicy onGoBack={() => navigate("/")} />} />
            <Route path="/terms" element={<TermsOfService onGoBack={() => navigate("/")} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
    </div>
    </AppChromeContext.Provider>
  );
}

function UnauthenticatedRoutes({ onAuth }) {
  const location = useLocation();
  const navigate = useTransitionNavigate();

  return (
    <div className="w-full h-full">
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes location={location}>
            {/* Landing loads Motion itself, below the hero (landing/BelowFold). */}
            <Route path="/" element={
              <Landing
                onAuth={onAuth}
                onGetStarted={() => navigate("/signup")}
                onSignIn={() => navigate("/login")}
                onNavigatePrivacy={() => navigate("/privacy")}
                onNavigateTerms={() => navigate("/terms")}
              />
            } />
            <Route path="/login" element={<Login onAuth={onAuth} onSwitchToSignup={() => navigate("/signup")} onForgotPassword={() => navigate("/forgot-password")} onBackToHome={() => navigate("/")} />} />
            <Route path="/forgot-password" element={<ForgotPassword onBackToLogin={() => navigate("/login")} onBackToHome={() => navigate("/")} />} />
            <Route path="/reset-password" element={<ResetPassword onAuth={onAuth} onForgotPassword={() => navigate("/forgot-password")} onBackToHome={() => navigate("/")} />} />
            <Route path="/signup" element={<Signup onAuth={onAuth} onSwitchToLogin={() => navigate("/login")} onBackToHome={() => navigate("/")} />} />
            <Route path="/privacy" element={<PrivacyPolicy onGoBack={() => navigate("/")} />} />
            <Route path="/terms" element={<TermsOfService onGoBack={() => navigate("/")} />} />
            <Route path="/about" element={<About onGoBack={() => navigate("/")} onNavigatePrivacy={() => navigate("/privacy")} onNavigateTerms={() => navigate("/terms")} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
    </div>
  );
}

function SessionReplay({ onExit, onBackToList }) {
  const { id } = useParams();
  return <Sessions sessionId={parseInt(id, 10)} onExit={onExit} onBackToList={onBackToList} />;
}

function AppContent({ user, handleAuth, handleLogout, handleEloUpdate, handleUserPatch, sessionData, setSessionData }) {
  const [cmdOpen, setCmdOpen] = useState(false);
  // The palette's code (and Motion with it) loads the first time it opens.
  const paletteWanted = useRef(false);
  if (cmdOpen) paletteWanted.current = true;
  const openPalette = React.useCallback(() => setCmdOpen(true), []);
  // Warm the palette's chunk once the signed-in page is idle, so even its
  // first open is instant (it stays off the critical path of the paint).
  useEffect(() => {
    if (!user) return undefined;
    const warm = () => { import("./components/app/CommandPalette"); };
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(warm, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(warm, 2000);
    return () => clearTimeout(id);
  }, [user]);
  const navigate = useTransitionNavigate();
  const location = useLocation();
  const lastPath = useRef(location.pathname);
  useEffect(() => {
    if (lastPath.current === location.pathname) return;
    lastPath.current = location.pathname;
    resetScroll();
  }, [location.pathname]);
  // Weighted scrolling on the signed-in pages; the landing page runs its
  // own, and work surfaces (interview, coding, mic check) scroll natively.
  const smoothScroll = Boolean(user) && !/^\/(interview|coding|preflight)/.test(location.pathname);

  // Ctrl/⌘+K opens the "go to" palette — the one global shortcut. Others
  // (⌘D, ⌘G, ⌘Enter, ⌘⇧X…) used to override the browser's own bookmark and
  // find-next keys; the palette reaches every page without them.
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (user) setCmdOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [user]);


  return (
    <>
      <AppSmoothScroll enabled={smoothScroll} />
      <div className="w-full min-h-screen relative z-10">
        {user ? (
          <Suspense fallback={<RouteLoadingFallback />}><MotionScope><AuthenticatedRoutes user={user} onLogout={handleLogout} onEloUpdate={handleEloUpdate} onUserPatch={handleUserPatch} sessionData={sessionData} setSessionData={setSessionData} onOpenCommandPalette={openPalette} /></MotionScope></Suspense>
        ) : (
          <UnauthenticatedRoutes onAuth={handleAuth} />
        )}
      </div>
      {paletteWanted.current && (
        <Suspense fallback={null}>
          <CommandPaletteLayer open={cmdOpen} onClose={() => setCmdOpen(false)} navigate={navigate} onLogout={handleLogout} />
        </Suspense>
      )}
    </>
  );
}

// The active interview session lives in sessionStorage (per-tab, cleared
// when the tab closes). Previously it was React state only, so a refresh
// mid-interview bounced the candidate to the dashboard and orphaned the
// session they were in the middle of.
const SESSION_KEY = "ic_active_session";

function loadActiveSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function persistActiveSession(data) {
  try {
    if (data) sessionStorage.setItem(SESSION_KEY, JSON.stringify(data));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* storage unavailable — session just won't survive a refresh */
  }
}

// Resolved synchronously on first render: an unexpired sign-in restores the
// user immediately; anything else is cleared. This replaces a fixed 400ms
// artificial delay that every page load used to sit through.
function restoreUser() {
  const saved = loadSavedUser();
  if (saved && hasSession()) return saved;
  clearAuth();
  return null;
}

function App() {
  const [user, setUser] = useState(restoreUser);
  const [sessionData, setSessionDataState] = useState(loadActiveSession);
  const [sessionExpired, setSessionExpired] = useState(false);

  const setSessionData = React.useCallback((data) => {
    persistActiveSession(data);
    setSessionDataState(data);
  }, []);

  const handleLogout = React.useCallback(() => {
    endSession();
    persistActiveSession(null);
    clearRoom();
    setSessionDataState(null);
    setUser(null);
  }, []);

  // lib/api fires this on any 401 for a request that carried a token.
  useEffect(() => {
    const onExpired = () => {
      setSessionExpired(true);
      handleLogout();
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [handleLogout]);

  // Keep the day-long login fresh while the app is open.
  const signedIn = Boolean(user);
  useEffect(() => {
    if (!signedIn) return;
    renewTokenIfDue();
    const timer = setInterval(renewTokenIfDue, 30 * 60 * 1000);
    const onVisible = () => { if (document.visibilityState === "visible") renewTokenIfDue(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [signedIn]);

  // Logging in or out in another tab is reflected here too.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== AUTH_SESSION_KEY) return;
      if (!e.newValue) handleLogout();
      else setUser(restoreUser());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [handleLogout]);

  function handleAuth(userData) {
    setSessionExpired(false);
    setUser(userData);
  }

  function handleUserPatch(patch) {
    setUser((prevUser) => {
      if (!prevUser) return prevUser;
      const updated = { ...prevUser, ...patch };
      try { localStorage.setItem("user", JSON.stringify(updated)); } catch { /* non-fatal */ }
      return updated;
    });
  }

  function handleEloUpdate(newElo) {
    handleUserPatch({ elo_rating: newElo });
  }

  return (
    <div className="min-h-screen w-full bg-[#000000] text-slate-200 font-sans selection:bg-indigo-500/30 relative">
      <BrowserRouter>
        <AppContent
          user={user}
          handleAuth={handleAuth}
          handleLogout={handleLogout}
          handleEloUpdate={handleEloUpdate}
          handleUserPatch={handleUserPatch}
          sessionData={sessionData}
          setSessionData={setSessionData}
        />
      </BrowserRouter>
      <WakingNotice />
      {sessionExpired && !user && (
        <Suspense fallback={null}>
          <SessionExpiredToast onDismiss={() => setSessionExpired(false)} />
        </Suspense>
      )}
    </div>
  );
}

export default App;