import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

// Content Security Policy for built pages: scripts only from this origin
// and jsDelivr (where the Monaco editor loads from), so injected script
// can't run (the login is an HttpOnly cookie script can't read anyway).
// Build-only, because the dev server injects inline scripts.
// frame-ancestors can't be set from a meta tag; X-Frame-Options covers it.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net",
  "font-src 'self' data: https://cdn.jsdelivr.net",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "connect-src 'self' https: wss: http://localhost:8000 ws://localhost:8000",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

// Matches modules from the named packages, with / or \ path separators.
const packages = (...names) => new RegExp(`node_modules[\\\\/](${names.join("|")})[\\\\/]`);

// The app calls its API at /api on its own origin (Vercel and nginx proxy it
// in production); the dev and preview servers forward it to a local backend.
const apiProxy = {
  "/api": { target: "http://localhost:8000", changeOrigin: true, rewrite: (path) => path.replace(/^\/api/, "") },
};

const contentSecurityPolicy = {
  name: "content-security-policy",
  apply: "build",
  transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" }],
};


// Start the current page's code (and Motion, when that page animates) while
// the HTML is still parsing, instead of after the app's own script has run:
// on a phone at 150 ms per round trip, each serial hop is a visible delay.
// A tiny inline script picks the route's chunks from a map built from the
// bundle; the Content Security Policy allows exactly that script by hash.
const ROUTE_PAGES = {
  in: {
    "/": "pages/Overview", "/setup": "pages/InterviewSetup", "/preflight": "pages/PreflightCheck",
    "/interview": "pages/InterviewRoom", "/coding": "pages/CodingRoom", "/replay": "pages/Sessions",
    "/study-plan": "pages/StudyPlanBrowser", "/drill": "pages/Drill", "/settings": "pages/Settings", "/about": "pages/About",
    "/privacy": "pages/PrivacyPolicy", "/terms": "pages/TermsOfService", "/reset-password": "pages/ResetPassword",
  },
  out: {
    "/": "pages/Landing", "/login": "pages/Login", "/signup": "pages/Signup", "/forgot-password": "pages/ForgotPassword",
    "/reset-password": "pages/ResetPassword", "/about": "pages/About", "/privacy": "pages/PrivacyPolicy",
    "/terms": "pages/TermsOfService",
  },
};

// Preloads the Latin Inter file so the first paint can use it (the browser
// would otherwise find it only after downloading and parsing the CSS).
const fontPreload = {
  name: "font-preload",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(_html, ctx) {
      // Both are in the first paint of every page: Inter for text, Bricolage
      // Grotesque for the headline (usually the largest paint).
      return [/inter-latin-opsz-normal.*\.woff2$/, /bricolage-grotesque-latin-wght-normal.*\.woff2$/].map((name) => {
        const file = Object.keys(ctx.bundle || {}).find((f) => name.test(f));
        if (!file) throw new Error(`font-preload: ${name} is missing from the bundle`);
        return { tag: "link", attrs: { rel: "preload", href: "/" + file, as: "font", type: "font/woff2", crossorigin: "" }, injectTo: "head" };
      });
    },
  },
};

// Set NO_EARLY_PRELOAD=1 to build without it (for A/B measurement).
const earlyPreload = {
  name: "early-route-preload",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler(html, ctx) {
      const bundle = ctx.bundle || {};
      const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
      const entry = chunks.find((c) => c.isEntry);
      const already = new Set([entry?.fileName, ...(entry?.imports || [])]);
      const byModule = (suffix) => chunks.find((c) => c.facadeModuleId && c.facadeModuleId.replace(/\\/g, "/").includes(`/src/${suffix}.`));
      const files = (chunk) => {
        const out = new Set();
        const walk = (name) => {
          if (!name || already.has(name) || out.has(name)) return;
          out.add(name);
          (bundle[name]?.imports || []).forEach(walk);
        };
        if (chunk) walk(chunk.fileName);
        return [...out];
      };
      const motion = files(byModule("components/MotionScope"));
      const map = { in: {}, out: {} };
      for (const side of ["in", "out"]) {
        for (const [path, mod] of Object.entries(ROUTE_PAGES[side])) {
          const withMotion = side === "in"; // the landing hero paints without Motion
          map[side][path] = [...new Set([...(withMotion ? motion : []), ...files(byModule(mod))])];
        }
      }
      // Very large chunks (the code editor, charts) are left to load the normal way:
      // a modulepreloaded script is compiled on the main thread, a regular module
      // import streams its compile off-thread, and for multi-MB files that is a
      // multi-second long task on a phone.
      const small = (f) => (bundle[f]?.code?.length ?? 0) < 250_000;
      const preload = Object.fromEntries(Object.entries(map).map(([side, routes]) => [side, Object.fromEntries(Object.entries(routes).map(([p, fs]) => [p, fs.filter(small)]))]));
      const code =
        `(function(){try{var m=${JSON.stringify(preload)};` +
        `var e=Date.parse(localStorage.getItem("session_expires_at")||"");` +
        `var s=!isNaN(e)&&e>Date.now()+3e4?"in":"out";` +
        `var p=location.pathname.replace(/\\/\\d+$/,"").replace(/^\\/drill\\/.*/,"/drill").replace(/\\/$/,"")||"/";` +
        `(m[s][p]||[]).forEach(function(f){var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.href="/"+f;document.head.appendChild(l);});` +
        `}catch(_){}})();`;
      earlyPreload.routeChunks = { entry: [...already].filter(Boolean), routes: map };
      const hash = createHash("sha256").update(code).digest("base64");
      return {
        // The meta tag's content may be serialised with &#39; for the quotes.
        html: html
          .replace("script-src 'self'", `script-src 'self' 'sha256-${hash}'`)
          .replace("script-src &#39;self&#39;", `script-src &#39;self&#39; &#39;sha256-${hash}&#39;`),
        tags: [{ tag: "script", children: code, injectTo: "head" }],
      };
    },
  },
  // The same map, for scripts/check-bundle-budget.mjs (per-route JS budgets in CI).
  writeBundle(options) {
    if (earlyPreload.routeChunks) {
      writeFileSync(join(options.dir, "route-chunks.json"), JSON.stringify(earlyPreload.routeChunks, null, 1));
    }
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), contentSecurityPolicy, fontPreload, ...(process.env.NO_EARLY_PRELOAD ? [] : [earlyPreload])],
  resolve: {
    alias: [
      { find: "@", replacement: fileURLToPath(new URL("./src", import.meta.url)) },
      // Vim keys on the editor already in the page: see monacoShim.js.
      { find: /^monaco-vim$/, replacement: fileURLToPath(new URL("./node_modules/monaco-vim/dist/index.mjs", import.meta.url)) },
      { find: /^monaco-editor\/esm\/vs\/editor\/(editor\.api|common\/commands\/shiftCommand)$/, replacement: fileURLToPath(new URL("./src/pages/coding/monacoShim.js", import.meta.url)) },
    ],
  },
  // Keep the REACT_APP_* names so the existing Vercel environment variables
  // (REACT_APP_API_URL, REACT_APP_WS_URL, REACT_APP_SENTRY_DSN) keep working
  // after the move off Create React App.
  envPrefix: ["VITE_", "REACT_APP_"],
  server: { port: 3000, proxy: apiProxy },
  test: { environment: "jsdom", include: ["src/**/*.test.{js,jsx}", "api/**/*.test.js"] },
  preview: { port: 3000, proxy: apiProxy },
  // The Python worker (landing coding demo) uses top-level await, which only module workers allow.
  worker: { format: "es" },
  build: {
    // Same output folder CRA used, so Vercel / nginx config is unchanged.
    outDir: "build",
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        // Long-lived vendor chunks, by explicit package list: a catch-all
        // function put React and small shared helpers into the chart chunk,
        // so every page (the landing page too) preloaded 365 kB of charts.
        codeSplitting: {
          groups: [
            // Small helpers shared by the app and recharts; left ungrouped
            // they land in the chart chunk and drag it into every page.
            { name: "shared", test: packages("clsx", "tailwind-merge", "use-sync-external-store"), priority: 50 },
            { name: "react", test: packages("react", "react-dom", "react-router", "react-router-dom", "scheduler"), priority: 40 },
            { name: "monaco", test: packages("@monaco-editor", "monaco-editor"), priority: 30 },
            // Recharts and its own dependencies: the overview chart only.
            { name: "charts", test: packages("recharts", "d3-[^\\\\/]+", "victory-vendor", "es-toolkit", "decimal\\.js-light", "internmap",
              "eventemitter3", "immer", "reselect", "redux", "@reduxjs", "react-redux", "redux-thunk"), priority: 20 },
            // GSAP and Lenis serve only the landing page.
            { name: "landing-fx", test: packages("gsap", "@gsap", "lenis"), priority: 20 },
            { name: "motion", test: packages("motion", "framer-motion", "motion-dom", "motion-utils"), priority: 20 },
          ],
        },
      },
    },
  },
});
