/*
 * VideoShowcase island — a self-contained, framework-free inline player mounted into the SSR marketing
 * page. Built by esbuild into build/islands/video-showcase.js (IIFE), OUTSIDE the CRA webpack graph.
 *
 * Contract with the SSR renderer (_VideoShowcase.cshtml):
 *   <div data-island="video-showcase"
 *        data-props='{"heading":..,"items":[{"id","title","posterUrl"}]}'
 *        data-playback-base="https://api.myhub.com.pl"></div>
 * The props carry NO playback token — the signed HLS descriptor is fetched at PLAY time from
 * {playbackBase}/Playback/{id} (promo-gated: 200 for a promo film, 403 otherwise). hls.js is NOT in this
 * bundle; it is pulled from /islands/hls.min.js only on the first play.
 */

interface ShowcaseItem { id: string; title: string; posterUrl?: string | null; }
interface ShowcaseProps { heading?: string | null; items: ShowcaseItem[]; }

declare global { interface Window { Hls?: any; } }

// Load the hls.js UMD lazily (kept out of the initial island bundle). Resolves window.Hls.
let hlsPromise: Promise<any> | null = null;
function loadHls(): Promise<any> {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (hlsPromise) return hlsPromise;
  hlsPromise = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/islands/hls.min.js";
    s.async = true;
    s.onload = () => resolve(window.Hls);
    s.onerror = () => reject(new Error("failed to load hls.js"));
    document.head.appendChild(s);
  });
  return hlsPromise;
}

async function play(card: HTMLElement, item: ShowcaseItem, playbackBase: string): Promise<void> {
  card.setAttribute("aria-busy", "true");
  let url: string;
  try {
    // Fetch the signed descriptor at play time. Anonymous (no credentials): only promo/public films 200.
    const res = await fetch(`${playbackBase}/Playback/${encodeURIComponent(item.id)}`, { mode: "cors" });
    if (!res.ok) throw new Error(`playback ${res.status}`);
    const data = await res.json();
    url = data.url;
    if (!url) throw new Error("no url");
  } catch {
    card.removeAttribute("aria-busy");
    const err = document.createElement("div");
    err.className = "vs-error";
    err.textContent = "This film isn't available to play right now.";
    card.appendChild(err);
    return;
  }

  const video = document.createElement("video");
  video.className = "vs-video";
  video.controls = true;
  video.playsInline = true;
  video.setAttribute("poster", item.posterUrl || "");
  card.innerHTML = "";
  card.appendChild(video);
  card.removeAttribute("aria-busy");

  const isHls = url.indexOf(".m3u8") !== -1;
  const nativeHls = video.canPlayType("application/vnd.apple.mpegurl");
  if (isHls && !nativeHls) {
    try {
      const Hls = await loadHls();
      if (Hls && Hls.isSupported()) {
        // LANDING-HERO-WEIGHT: this island is an EMBED player on SSR marketing pages (/showcase,
        // /about), NOT the library /player/:id. Cap its network cost — start on the lowest rung
        // (startLevel:0), cap the rung to the rendered element size (capLevelToPlayerSize re-evaluates
        // on resize/fullscreen so quality rises when the element grows), and hold only ~8 s of buffer
        // ahead rather than eagerly pulling a whole 1080p walkthrough. maxMaxBufferLength:8 is the HARD
        // cap — maxBufferLength alone is only the target, so on a fast CDN the buffer grows toward the
        // 600 s default and a short promo buffers nearly whole.
        const hls = new Hls({
          abrEwmaDefaultEstimate: 600000,
          capLevelToPlayerSize: true,
          maxBufferLength: 8,
          maxMaxBufferLength: 8,
          startLevel: 0,
        });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else {
        video.src = url;
      }
    } catch {
      video.src = url; // best effort
    }
  } else {
    video.src = url;
  }
  void video.play().catch(() => { /* autoplay may be blocked; controls remain */ });
}

function mount(el: HTMLElement): void {
  let props: ShowcaseProps;
  try {
    props = JSON.parse(el.dataset.props || '{"items":[]}');
  } catch {
    return;
  }
  const items = Array.isArray(props.items) ? props.items : [];
  const playbackBase = (el.dataset.playbackBase || "").replace(/\/+$/, "");
  if (items.length === 0) return;

  // Count-aware layout: a single film gets one large centered player (vs-single); 2+ get a responsive
  // grid (vs-grid). Both keep 16:9 posters (object-fit: cover, styled in the marketing layout CSS).
  const grid = document.createElement("div");
  grid.className = items.length === 1 ? "vs-single" : "vs-grid";
  for (const item of items) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "vs-card";
    if (item.posterUrl) {
      const img = document.createElement("img");
      img.src = item.posterUrl;
      img.alt = item.title || "";
      img.loading = "lazy";
      card.appendChild(img);
    }
    const cap = document.createElement("span");
    cap.className = "vs-title";
    cap.textContent = item.title || "";
    card.appendChild(cap);
    card.addEventListener("click", () => { void play(card, item, playbackBase); }, { once: true });
    grid.appendChild(card);
  }
  el.appendChild(grid);
}

function init(): void {
  const nodes = document.querySelectorAll<HTMLElement>('[data-island="video-showcase"]');
  nodes.forEach(mount);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}

export {};
