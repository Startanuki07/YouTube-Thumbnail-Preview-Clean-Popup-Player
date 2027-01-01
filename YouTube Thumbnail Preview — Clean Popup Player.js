// ==UserScript==
// @name         YouTube Thumbnail Preview — Clean Popup Player
// @name:zh-TW   YouTube 縮圖預覽 — 淨化彈窗播放器
// @name:zh-CN   YouTube 缩略图预览 — 净化弹窗播放器
// @name:ja      YouTube サムネイルプレビュー — クリーンポップアッププレイヤー
// @name:ko      YouTube 썸네일 미리보기 — 클린 팝업 플레이어
// @name:es      YouTube Vista Previa de Miniatura — Reproductor Emergente Limpio
// @name:pt-BR   YouTube Pré-visualização de Miniatura — Reprodutor Popup Limpo
// @name:fr      YouTube Aperçu des Miniatures — Lecteur Popup Épuré
// @namespace    https://greasyfork.org/en/users/1575945-star-tanuki07
// @homepageURL  https://github.com/Startanuki07
// @version      2.1.2.3
// @license      MIT
// @author       Star_tanuki07
// @icon         https://www.youtube.com/s/desktop/3748dff5/img/favicon_48.png
// @match        https://www.youtube.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        unsafeWindow
// @connect      youtube.com
// @connect      googleapis.com
// @connect      translate.googleapis.com
// @connect      sponsor.ajay.app
// 💡 Uses SponsorBlock data licensed under CC BY-NC-SA 4.0 from https://sponsor.ajay.app/.
// 💡 API attribution per SponsorBlock license — see https://wiki.sponsor.ajay.app/w/API_Docs
// @description        Adds ▶ preview and 💬 comment buttons to YouTube thumbnails; opens a clean, overlay-free popup player that can skip sponsor segments automatically using the SponsorBlock API.
// @description:zh-TW  為 YouTube 縮圖新增 ▶ 預覽與 💬 留言按鈕，以淨化彈窗播放器播放影片（移除疊加層），並可借助 SponsorBlock API 自動跳過贊助片段。
// @description:zh-CN  为 YouTube 缩略图添加 ▶ 预览和 💬 评论按钮，以净化弹窗播放器播放（移除叠加层），并可借助 SponsorBlock API 自动跳过赞助片段。
// @description:ja     YouTubeサムネイルに ▶ プレビューと 💬 コメントボタンを追加し、オーバーレイを除去したクリーンなポップアップで再生。SponsorBlock API を利用したスポンサー区間の自動スキップにも対応。
// @description:ko     YouTube 썸네일에 ▶ 미리보기·💬 댓글 버튼을 추가하고 오버레이를 제거한 클린 팝업 플레이어로 재생하며, SponsorBlock API로 스폰서 구간을 자동으로 건너뛸 수 있습니다.
// @description:es     Agrega botones ▶ de vista previa y 💬 de comentarios a las miniaturas de YouTube; abre un reproductor emergente limpio sin superposiciones que puede omitir automáticamente los segmentos de patrocinio mediante la API de SponsorBlock.
// @description:pt-BR  Adiciona botões ▶ de pré-visualização e 💬 de comentários às miniaturas do YouTube; abre um reprodutor popup limpo sem sobreposições que pode pular automaticamente os segmentos de patrocínio usando a API do SponsorBlock.
// @description:fr     Ajoute des boutons ▶ de prévisualisation et 💬 de commentaires aux miniatures YouTube ; ouvre un lecteur popup épuré sans superpositions qui peut ignorer automatiquement les segments sponsorisés grâce à l'API de SponsorBlock.
// ==/UserScript==


(function () {
  "use strict";

  const CleanupManager = {
    observers: [],
    timers: [],
    listeners: [],

    addObserver(observer) {
      this.observers.push(observer);
    },

    addTimer(timerId) {
      this.timers.push(timerId);
    },

    addListener(element, event, handler, options) {
      this.listeners.push({ element, event, handler, options });
      element.addEventListener(event, handler, options);
    },

    removeListener(element, event, handler) {
      const idx = this.listeners.findIndex(
        (e) => e.element === element && e.event === event && e.handler === handler
      );
      if (idx !== -1) this.listeners.splice(idx, 1);
      element.removeEventListener(event, handler);
    },

    cleanup() {
      this.observers.forEach(obs => obs.disconnect());
      this.timers.forEach(id => clearInterval(id));
      this.listeners.forEach(({ element, event, handler, options }) => {
        element.removeEventListener(event, handler, options);
      });
      this.observers = [];
      this.timers = [];
      this.listeners = [];
    }
  };

  window.addEventListener('pagehide', (e) => { if (!e.persisted) CleanupManager.cleanup(); });

  const _ttPolicy = (() => {
    if (typeof trustedTypes === 'undefined' || !trustedTypes.createPolicy) return null;
    try { return trustedTypes.createPolicy('ytcpp-html', { createHTML: s => s }); }
    catch (_) { return null; }
  })();
  const setHTML = (el, val) => { el.innerHTML = _ttPolicy ? _ttPolicy.createHTML(val) : val; };

  const Z = Object.freeze({
    thumbBtn: 2147483000,
    mini: 2147483100,
    popup: 2147483200,
    transition: 2147483300,
    pageToast: 2147483400,
    panel: 2147483500,
    dialog: 2147483600,
  });

  function applyPlayerQuality(player, value) {
    let target = value;
    if (value === "auto" || value === "default") {
      const levels = player.getAvailableQualityLevels ? Array.from(player.getAvailableQualityLevels()) : [];
      if (levels.includes("hd1080")) target = "hd1080";
      else if (levels.includes("hd720")) target = "hd720";
      else target = levels.find((l) => l !== "auto" && l !== "highres") || "default";
    }
    if (target === "default") {
      if (player.setPlaybackQuality) player.setPlaybackQuality("default");
      return;
    }
    if (player.setPlaybackQualityRange) player.setPlaybackQualityRange(target, target);
    if (player.setPlaybackQuality) player.setPlaybackQuality(target);
  }

  function applyReplayHold(player, video, hold) {
    try {
      if (player?.pauseVideo && player?.playVideo) {
        if (!hold) return player.playVideo();
        if (!player.getVideoData?.()?.isLive) player.seekTo?.(0, true);
        player.pauseVideo();
      } else if (video) {
        if (!hold) return video.play()?.catch?.(() => {});
        if (Number.isFinite(video.duration)) video.currentTime = 0;
        video.pause();
      }
    } catch (_) {}
  }

  function createSponsorSession(env) {
    let segments = [];
    let sponsorVideoId = null;
    let notify = true;
    let isTest = false;
    let strings = {};
    const fill = (tpl, params = {}) =>
      Object.entries(params).reduce((s, [k, v]) => s.replaceAll(`\${${k}}`, v), String(tpl || ""));
    let lastSkipAt = 0;

    const isAdShowing = () => {
      const root = env.root();
      return !!(root.querySelector(".ad-showing") || root.classList?.contains("ad-showing"));
    };

    let markerObserver = null;
    let pendingPaint = null;
    const clearMarkers = () => {
      try {
        env.root().querySelectorAll(".yt-cpp-sb-marker").forEach((el) => el.remove());
      } catch (_) {}
    };
    const stopMarkerObserver = () => {
      if (markerObserver) { markerObserver.disconnect(); markerObserver = null; }
    };
    const hexToRgba = (hex, alpha) => {
      const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || ""));
      if (!m) return "rgba(255, 170, 0, 0.55)";
      const r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    };
    const paintMarkers = () => {
      if (!pendingPaint) return true;
      try {
        if (isAdShowing()) return false;
        const container = env.root().querySelector(".ytp-progress-bar-container");
        const total = Number(env.duration());
        if (!container || !Number.isFinite(total) || total <= 0) return false;
        clearMarkers();
        const bg = hexToRgba(pendingPaint.color, 0.55);
        for (const seg of pendingPaint.list) {
          if (!(seg.end > seg.start)) continue;
          const startPct = Math.max(0, Math.min(100, (seg.start / total) * 100));
          const widthPct = Math.max(0, Math.min(100 - startPct, ((seg.end - seg.start) / total) * 100));
          const marker = document.createElement("div");
          marker.className = "yt-cpp-sb-marker";
          marker.style.cssText = `
            position: absolute; top: 0; bottom: 0; left: ${startPct}%; width: ${widthPct}%;
            background: ${bg}; pointer-events: none; z-index: 45;
            border-radius: 1px;
          `;
          container.appendChild(marker);
        }
        pendingPaint = null;
        stopMarkerObserver();
        return true;
      } catch (_) { return false; }
    };
    const renderMarkers = (list, color) => {
      stopMarkerObserver();
      clearMarkers();
      pendingPaint = list.length ? { list, color } : null;
      if (paintMarkers()) return;
      markerObserver = new MutationObserver(() => paintMarkers());
      const root = env.root();
      markerObserver.observe(root.body || root, { childList: true, subtree: true });
    };

    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

    let toastEl = null;
    let toastTimer = null;
    const NOTICE_SEEN_KEY = "ytSbNoticeSeen";
    const noticeSeen = () => { try { return !!GM_getValue(NOTICE_SEEN_KEY, false); } catch (_) { return true; } };
    const toast = (text, ms = 2400, opts) => {
      try {
        const host = document.fullscreenElement || env.toastHost();
        if (!host) return;
        const persistent = !!(opts && opts.persistent) && !noticeSeen();
        if (!toastEl || !toastEl.isConnected) {
          toastEl = document.createElement("div");
          toastEl.id = "yt-cpp-sb-toast";
          toastEl.style.cssText = `
            position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
            background: rgba(20, 20, 20, 0.72); color: #fff; padding: 6px 14px;
            border-radius: 8px; font-size: 12px; font-weight: 500; max-width: 90vw;
            backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
            border: 1px solid rgba(255, 255, 255, 0.12);
            z-index: 2147483647; opacity: 0;
            transition: opacity 0.25s ease; white-space: nowrap;
            overflow: hidden; text-overflow: ellipsis;
            display: flex; align-items: center; gap: 8px;
          `;
        }
        if (toastEl.parentNode !== host) host.appendChild(toastEl);
        toastEl.textContent = "";
        toastEl.style.pointerEvents = persistent ? "auto" : "none";
        toastEl.style.whiteSpace = persistent ? "normal" : "nowrap";
        toastEl.style.maxWidth = persistent ? "360px" : "90vw";
        const textSpan = document.createElement("span");
        textSpan.textContent = text;
        textSpan.style.cssText = persistent
          ? "overflow-wrap:break-word;"
          : "overflow:hidden;text-overflow:ellipsis;";
        toastEl.appendChild(textSpan);
        if (persistent) {
          const closeBtn = document.createElement("span");
          closeBtn.textContent = "✕";
          closeBtn.setAttribute("role", "button");
          closeBtn.setAttribute("aria-label", strings.dismiss || "");
          closeBtn.style.cssText = `
            flex-shrink: 0; cursor: pointer; opacity: 0.7; font-size: 13px;
            line-height: 1; padding: 2px 2px 2px 4px;
          `;
          closeBtn.onmouseenter = () => { closeBtn.style.opacity = "1"; };
          closeBtn.onmouseleave = () => { closeBtn.style.opacity = "0.7"; };
          closeBtn.onclick = (e) => {
            e.stopPropagation();
            try { GM_setValue(NOTICE_SEEN_KEY, true); } catch (_) {}
            clearTimeout(toastTimer);
            if (toastEl) toastEl.style.opacity = "0";
          };
          toastEl.appendChild(closeBtn);
        }
        toastEl.style.opacity = "0";
        void toastEl.offsetWidth;
        toastEl.style.opacity = "1";
        clearTimeout(toastTimer);
        if (!persistent) {
          toastTimer = setTimeout(() => { if (toastEl) toastEl.style.opacity = "0"; }, ms);
        }
      } catch (_) {}
    };

    const notice = (text, fallbackMs) => {
      if (document.fullscreenElement) { toast(text, fallbackMs); return; }
      try { env.notifyPage(text); } catch (_) { toast(text, fallbackMs); }
    };

    const applySegments = (data) => {
      const curId = env.replyVideoId();
      if (data.videoId && curId && data.videoId !== curId) return;
      segments = data.value;
      sponsorVideoId = data.videoId || curId || null;
      notify = data.notify !== false;
      isTest = data.status === "test";
      strings = data.strings || {};
      lastSkipAt = 0;
      renderMarkers(segments, data.markerColor);
      if (!notify) return;
      const n = data.value.length;
      if (data.status === "test" && n) {
        toast(fill(strings.test, { a: fmt(data.value[0].start), b: fmt(data.value[0].end) }), 3500);
      } else if (data.status === "ok" && n) {
        const total = Math.round(data.value.reduce((sum, s) => sum + (s.end - s.start), 0));
        const noticeText = fill(strings.ok, { n, t: total });
        if (noticeSeen()) notice(noticeText, 3500);
        else toast(noticeText, 3500, { persistent: true });
      } else if (data.status === "none") {
        notice(fill(strings.none), 3000);
      } else if (data.status === "error") {
        notice(fill(strings.error, { http: data.http ? ` (HTTP ${data.http})` : "" }), 3500);
      }
    };

    const onTimeupdate = (ev) => {
      if (!segments.length || isAdShowing()) return;
      paintMarkers();
      if (performance.now() - lastSkipAt < 300) return;
      const curId = env.playingVideoId();
      if (sponsorVideoId && curId && curId !== sponsorVideoId) return;
      const video = ev && ev.target && ev.target.tagName === "VIDEO" ? ev.target : env.root().querySelector("video");
      if (!video) return;
      const t = video.currentTime;
      const maxTime = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : Infinity;
      for (const seg of segments) {
        if (t >= seg.start && t < seg.end) {
          lastSkipAt = performance.now();
          video.currentTime = Math.min(seg.end, maxTime);
          if (notify) {
            try {
              const text = fill(strings.skipped, { tag: isTest ? "[TEST] " : "", a: fmt(seg.start), b: fmt(seg.end) });
              if (document.fullscreenElement) toast(text); else env.skipped(text);
            } catch (_) {}
          }
          break;
        }
      }
    };

    const reset = () => {
      segments = [];
      sponsorVideoId = null;
      pendingPaint = null;
      stopMarkerObserver();
      clearMarkers();
      clearTimeout(toastTimer);
      if (toastEl) { toastEl.remove(); toastEl = null; }
    };

    return { applySegments, onTimeupdate, reset };
  }

  const attachFullscreenClose = ({ findPlayer, getLabel, onClose }) => {
    let button = null;
    let style = null;
    CleanupManager.addListener(document, "fullscreenchange", () => {
      button?.remove();
      button = null;
      const fs = document.fullscreenElement;
      const player = fs && findPlayer(fs);
      if (!player) return;
      if (!style) {
        style = document.createElement("style");
        style.textContent = `
          .yt-cpp-fs-close {
            position: absolute; top: 14px; right: 14px; z-index: 2147483647;
            display: flex; align-items: center; justify-content: center;
            width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
            background: rgba(0,0,0,0.55); color: #fff; font: 18px/1 Arial, sans-serif;
            cursor: pointer; opacity: 0.75; transition: opacity 0.15s, background 0.15s;
          }
          .yt-cpp-fs-close:hover { background: rgba(204,0,0,0.9); opacity: 1; }
          .ytp-autohide .yt-cpp-fs-close { opacity: 0; pointer-events: none; }
        `;
        document.head.appendChild(style);
      }
      button = document.createElement("button");
      button.type = "button";
      button.className = "yt-cpp-fs-close";
      button.textContent = "✖";
      button.title = getLabel();
      button.setAttribute("aria-label", button.title);
      for (const type of ["mousedown", "mouseup", "pointerdown", "pointerup", "touchstart", "touchend", "dblclick"]) {
        button.addEventListener(type, (e) => e.stopPropagation());
      }
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        onClose();
      });
      player.appendChild(button);
    });
  };

  if (window.self !== window.top) {
    const ID = "embedded-youtube-fix";

    const isOwnPlayer = (() => {
      try {
        if (window.name === "ytcpp-own-player") return true;
        return new URLSearchParams(location.search).get("ytcpp") === "1";
      } catch (_) {
        return false;
      }
    })();
    let _adHintText = "If the ⚙️ menu fails to open, please check your ad-blocker's filter lists.";
    if (isOwnPlayer) {
      document.documentElement.classList.add("yt-cpp-own");
    }
    else if (!/^\/(embed|shorts|watch|live|v)(\/|$)/.test(location.pathname)) {
      return;
    }

    const style = document.createElement("style");
    style.textContent = `
    #masthead-container, ytd-masthead, #secondary, #related,
    #below, ytd-watch-metadata, ytd-playlist-panel-renderer, #chat-container,
    tp-yt-paper-toast, yt-notification-action-renderer, yt-confirm-dialog-renderer,
    ytd-single-option-survey-renderer, ytd-upsell-dialog-renderer,
    ytd-mealbar-promo-renderer, ytd-enforcement-message-view-model,
    snackbar-container,
    #splash-screen, ytd-watch-skeleton, .watch-skeleton, #skeleton,
    .ytp-cards-button, .ytp-cards-teaser, .ytp-cards-button-icon,
    button[aria-label*="カード"], button[aria-label*="Card"],
    .yt-spec-button-shape-next--overlay,
    .ytp-pause-overlay, .ytp-watermark { display: none !important; }
    #comments:not(ytd-engagement-panel-section-list-renderer *),
    ytd-comments:not(ytd-engagement-panel-section-list-renderer *) { display: none !important; }
    .html5-video-player { overflow: visible !important; }
    #ytd-player { overflow: visible !important; }
    video[style*="top: -"] { top: -9999px !important; }
    .ytp-settings-menu { max-height: 260px !important; overflow-y: auto !important; bottom: 60px !important; z-index: 2147483647 !important; position: absolute !important; pointer-events: auto !important; }
    .ytp-settings-button { pointer-events: auto !important; z-index: 2147483647 !important; }
    ytd-app, body, html { background: #000 !important; overflow: hidden !important; }
    #page-manager, #columns, #primary, ytd-watch-flexy, #player-container-outer, #player-container-inner { margin: 0 !important; padding: 0 !important; max-width: 100% !important; }
    .html5-video-player { width: 100vw !important; height: 100vh !important; }
    ytd-reel-video-renderer #overlay, ytd-reel-player-overlay-renderer, ytd-reel-player-header-renderer, ytd-shorts-player-controls, ytd-reel-player-endpoint, #shorts-player-controls, ytd-shorts .ytd-reel-player-overlay-renderer, ytd-reel-video-renderer .overlay, #reel-player-overlay-renderer, .ytd-reel-player-overlay-renderer, ytd-shorts-bottom-action-bar-renderer { display: none !important; opacity: 0 !important; pointer-events: none !important; visibility: hidden !important; }
    .yt-cpp-own .ytp-unmute { display: none !important; }
    .yt-cpp-no-endscreen .html5-endscreen, .yt-cpp-no-endscreen .ytp-ce-element,
    .yt-cpp-no-endscreen .ytp-fullscreen-grid { display: none !important; }
    `;
    if (document.head) {
      document.head.appendChild(style);
    } else {
      const rootObserver = new MutationObserver(() => {
        if (document.head) { document.head.appendChild(style); rootObserver.disconnect(); }
      });
      rootObserver.observe(document.documentElement, { childList: true });
    }

    if (isOwnPlayer) {

    const _sbCurrentVideoId = () => {
      try {
        const m = location.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{6,})/);
        return m ? m[1] : new URLSearchParams(location.search).get("v");
      } catch (_) { return null; }
    };
    const _sbSession = createSponsorSession({
      root: () => document,
      duration: () => document.querySelector(".ytp-progress-bar")?.getAttribute("aria-valuemax"),
      replyVideoId: _sbCurrentVideoId,
      playingVideoId: _sbCurrentVideoId,
      toastHost: () => document.body,
      notifyPage: (text) => window.parent.postMessage(JSON.stringify({ type: "SB_NOTICE", text }), "*"),
      skipped: (text) => window.parent.postMessage(JSON.stringify({ type: "SB_SKIPPED", text }), "*"),
    });
    document.addEventListener("timeupdate", _sbSession.onTimeupdate, true);

    let _pendingRate = null;
    let _fsCloseAttached = false;
    const _applyPendingRate = (video) => {
      if (_pendingRate === null || !video || document.querySelector(".ad-showing")) return;
      video.playbackRate = _pendingRate;
      if (video.currentTime > 0) _pendingRate = null;
    };
    document.addEventListener("timeupdate", (e) => _applyPendingRate(e.target), true);

    const _pause = () => {
      const player = document.getElementById("movie_player");
      if (player?.pauseVideo) player.pauseVideo();
      else document.querySelector("video")?.pause();
    };

    window.addEventListener("message", (e) => {
      if (e.data === ID) {
        e.stopImmediatePropagation();
        if (document.querySelector(".ytp-error")) e.source?.postMessage(ID, e.origin);
        return;
      }
      if (e.source !== window.parent) return;
      try {
        const data = JSON.parse(e.data);
        const video = document.querySelector("video");
        const player = document.getElementById("movie_player");
        if (data.type === "SET_SPEED") { _pendingRate = data.value; _applyPendingRate(video); }
        if (data.type === "PAUSE") {
          _pause();
          if (!(video?.currentTime > 0)) document.addEventListener("playing", _pause, { capture: true, once: true });
        }
        if (data.type === "SET_END_SCREEN") document.documentElement.classList.toggle("yt-cpp-no-endscreen", !data.value);
        if (data.type === "SPONSOR_SEGMENTS" && Array.isArray(data.value)) {
          if (data.strings?.adHint) _adHintText = data.strings.adHint;
          _sbSession.applySegments(data);
        }
        if (data.type === "GET_QUALITY" && player?.getAvailableQualityLevels) {
          window.parent.postMessage(JSON.stringify({ type: "QUALITY_LIST", levels: player.getAvailableQualityLevels(), current: player.getPlaybackQuality() }), "*");
        }
        if (data.type === "SET_QUALITY" && player) applyPlayerQuality(player, data.value);
        if (data.type === "SET_REPLAY_HOLD") applyReplayHold(player, video, !!data.value);
        if (data.type === "ENABLE_FS_CLOSE" && !_fsCloseAttached) {
          _fsCloseAttached = true;
          attachFullscreenClose({
            findPlayer: (fs) => fs.matches(".html5-video-player") ? fs
              : Array.from(fs.querySelectorAll(".html5-video-player")).find((el) => el.clientWidth > 0) || null,
            getLabel: () => String(data.value || "Close"),
            onClose: () => window.parent.postMessage(JSON.stringify({ type: "CLOSE_POPUP" }), "*"),
          });
        }
      } catch (err) {}
    });

    try {
      window.parent.postMessage(JSON.stringify({ type: "SB_READY", videoId: _sbCurrentVideoId() }), "*");
    } catch (_) {}

    const _unmuteVideo = () => {
      const v = document.querySelector("video");
      if (v) { v.muted = false; }
      const player = document.getElementById("movie_player");
      if (player && player.unMute) { player.unMute(); }
    };

    const _notifyCanPlay = () => {
      setTimeout(() => {
        try { window.parent.postMessage("__YT_CANPLAY__", "*"); } catch (_) {}
      }, 150);
    };

    window.addEventListener("message", (ev) => {
      if (ev.source !== window.parent) return;
      if (ev.data === "__YT_UNMUTE__") _unmuteVideo();
    });

    const _waitForVideo = () => {
      const video = document.querySelector("video");
      if (video) {
        if (video.readyState >= 3 && video.currentTime > 0) {
          _notifyCanPlay();
        } else {
          video.addEventListener("playing", _notifyCanPlay, { once: true });
        }
      }
    };
    const _videoWatcher = new MutationObserver(() => {
      if (document.querySelector("video")) { _videoWatcher.disconnect(); _waitForVideo(); }
    });
    if (document.querySelector("video")) _waitForVideo();
    else _videoWatcher.observe(document.body || document.documentElement, { childList: true, subtree: true });
    }

    const protectMenu = (menu) => {
      if (menu.__ytProtecting) return;
      menu.__ytProtecting = true;

      const ac = new AbortController();
      const { signal } = ac;
      const block = (e) => {
        if (!menu.contains(e.target)) {
          e.stopImmediatePropagation();
          e.stopPropagation();
        }
      };
      const opts = { capture: true, signal };
      menu.addEventListener("mouseleave",   (e) => e.stopImmediatePropagation(), opts);
      menu.addEventListener("mouseout",     (e) => e.stopImmediatePropagation(), opts);
      menu.addEventListener("pointerleave", (e) => e.stopImmediatePropagation(), opts);
      window.addEventListener("blur",       (e) => e.stopImmediatePropagation(), opts);
      document.addEventListener("mousedown",  block, opts);
      document.addEventListener("pointerdown", block, opts);

      const closeWatcher = new MutationObserver(() => {
        if (menu.style.display === "none" || !menu.isConnected) {
          ac.abort();
          menu.__ytProtecting = false;
          closeWatcher.disconnect();
        }
      });
      closeWatcher.observe(menu, { attributes: true, attributeFilter: ["style"] });
    };

    const handleDialogGuard = () => {
      const dialog = document.querySelector("tp-yt-paper-toast, yt-notification-action-renderer, yt-confirm-dialog-renderer");
      if (dialog) {
        const closeBtn = dialog.querySelector("#close-button button, #close-button");
        const btn = dialog.querySelector("button, #confirm-button, yt-button-renderer");
        if (closeBtn) { closeBtn.click(); } else if (btn) { btn.click(); }
        dialog.style.setProperty("display", "none", "important");
      }
    };

    const OVERLAY_SELECTORS = [
      "ytd-reel-player-overlay-renderer", "ytd-reel-player-header-renderer",
      "ytd-shorts-player-controls", "ytd-shorts-bottom-action-bar-renderer", "#shorts-player-controls",
    ].join(", ");
    const forceHideOverlays = () => {
      document.querySelectorAll(OVERLAY_SELECTORS).forEach(el => {
        el.style.setProperty("display", "none", "important");
        el.style.setProperty("opacity", "0", "important");
        el.style.setProperty("visibility", "hidden", "important");
        el.style.setProperty("pointer-events", "none", "important");
      });
      document.querySelectorAll("ytd-reel-video-renderer #overlay, ytd-reel-video-renderer .overlay").forEach(el => {
        el.style.setProperty("display", "none", "important");
      });
    };

    let _menuEl = null, _guardRaf = 0;
    const guardObserver = new MutationObserver(() => {
      if (!_menuEl || !_menuEl.isConnected) _menuEl = document.querySelector(".ytp-settings-menu");
      if (_menuEl && _menuEl.style.display !== "none") protectMenu(_menuEl);
      if (_guardRaf) return;
      _guardRaf = requestAnimationFrame(() => {
        _guardRaf = 0;
        handleDialogGuard();
        forceHideOverlays();
      });
    });
    CleanupManager.addObserver(guardObserver);
    guardObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    forceHideOverlays();

    let _toastTimer = null;
    let _settingsClickCount = 0;
    let _settingsClickResetTimer = null;

    const clickHintHandler = (e) => {
      if (e.target.closest(".ytp-settings-button")) {
        _settingsClickCount++;

        clearTimeout(_settingsClickResetTimer);
        _settingsClickResetTimer = setTimeout(() => {
          _settingsClickCount = 0;
        }, 3000);

        if (_settingsClickCount < 2) return;
        let toast = document.getElementById("yt-adblock-hint-toast");
        if (!toast) {
          toast = document.createElement("div");
          toast.id = "yt-adblock-hint-toast";
          toast.style.cssText = `
            position: fixed; bottom: 75px; left: 50%; transform: translateX(-50%);
            background: rgba(45, 45, 45, 0.65); color: #fff; padding: 10px 18px;
            border-radius: 8px; font-size: 13px; font-weight: 500;
            backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
            box-shadow: 0 4px 12px rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1);
            z-index: 2147483647; pointer-events: none; opacity: 0;
            transition: opacity 0.3s cubic-bezier(0.25, 0.8, 0.25, 1); white-space: nowrap;
          `;
          document.body.appendChild(toast);
        }

        toast.textContent = _adHintText;
        toast.style.opacity = "0";
        void toast.offsetWidth;
        toast.style.opacity = "1";

        clearTimeout(_toastTimer);
        _toastTimer = setTimeout(() => {
          if (toast) toast.style.opacity = "0";
        }, 4000);
      }
    };
    CleanupManager.addListener(document, "click", clickHintHandler, { capture: true });

    return;
  }

  const DEFAULTS = {
    ytLanguage: "en",
    ytThumbButtonSize: 24,
    ytThumbFontSize: 16,
    ytThumbOpacity: 0.7,
    ytButtonSpacing: 12,
    ytButtonsAlwaysVisible: false,
    ytShowPlayBtn: true,
    ytShowCommentBtn: true,
    ytOverlayOpacity: 0.85,
    ytPopupButtonsHoverOnly: false,
    ytPopupOptionsExpanded: false,
    ytPopupBarInside: false,
    ytPopupTileOrder: "qualityBtn,speedBtn,resizeBtn",
    ytPopupSymbolSize: 24,
    ytPopupSymbolOpacity: 0.8,
    ytPlayerSizeIndex: 1,
    yt_comment_api_key: "",
    ytTransitionEnabled: false,
    ytTransitionStyle: "scan",
    ytTransitionDelay: 600,
    ytSponsorBlockEnabled: true,
    ytSponsorBlockNotify: true,
    ytSponsorBlockTestMode: false,
    ytSponsorBlockMarkerColor: "#ffaa00",
    ytDirectPlayer: true,
    ytShowEndScreen: true,
  };

  const getCfg = (key) => {
    try {
      const val = GM_getValue(key, DEFAULTS[key]);
      return val !== undefined ? val : DEFAULTS[key];
    } catch (e) {
      return DEFAULTS[key];
    }
  };

  try {
    if (!GM_getValue("ytMigr_testModeOff", false)) {
      if (GM_getValue("ytSponsorBlockTestMode", false) === true) GM_setValue("ytSponsorBlockTestMode", false);
      GM_setValue("ytMigr_testModeOff", true);
    }
  } catch (_) {}

  const LANG_DICT = {
    panel_title: {
      en: "YouTube Preview Console",
      "zh-TW": "YouTube 預覽控制台",
      "zh-CN": "YouTube 预览控制台",
      ja: "YouTube プレビューコンソール",
      ko: "YouTube 미리보기 콘솔",
      es: "Consola de Vista Previa de YouTube",
      "pt-BR": "Console de Visualização do YouTube",
      fr: "Console de Prévisualisation YouTube",
    },
    btn_settings: {
      en: "Button Settings (Live)",
      "zh-TW": "按鈕設定 (即時)",
      "zh-CN": "按钮设置 (实时)",
      ja: "ボタン設定 (リアルタイム)",
      ko: "버튼 설정 (실시간)",
      es: "Configuración de botones (En vivo)",
      "pt-BR": "Configurações de botões (Ao vivo)",
      fr: "Paramètres des boutons (En direct)",
    },
    size: { en: "Size", "zh-TW": "大小", "zh-CN": "大小", ja: "サイズ", ko: "크기", es: "Tamaño", "pt-BR": "Tamanho", fr: "Taille" },
    font: { en: "Font", "zh-TW": "字體", "zh-CN": "字体", ja: "フォント", ko: "글꼴", es: "Fuente", "pt-BR": "Fonte", fr: "Police" },
    opacity: { en: "Opacity", "zh-TW": "透明", "zh-CN": "透明度", ja: "透明度", ko: "불투명도", es: "Opacidad", "pt-BR": "Opacidade", fr: "Opacité" },
    spacing: { en: "Spacing", "zh-TW": "間距", "zh-CN": "间距", ja: "間隔", ko: "간격", es: "Espaciado", "pt-BR": "Espaçamento", fr: "Espacement" },
    refresh_note: {
      en: "(Refresh required for Layout/Spacing)",
      "zh-TW": "(間距/排列修改後需刷新)",
      "zh-CN": "(修改间距/排列后需刷新)",
      ja: "(レイアウト/間隔の変更後はリフレッシュが必要)",
      ko: "(레이아웃/간격 변경 후 새로고침 필요)",
      es: "(Actualización requerida para Diseño/Espaciado)",
      "pt-BR": "(Atualização necessária para Layout/Espaçamento)",
      fr: "(Actualisation requise pour Disposition/Espacement)",
    },
    always_visible: {
      en: "Always Visible",
      "zh-TW": "常駐顯示",
      "zh-CN": "常驻显示",
      ja: "常時表示",
      ko: "항상 표시",
      es: "Siempre visible",
      "pt-BR": "Sempre visível",
      fr: "Toujours visible",
    },
    show_play_btn: {
      en: "Show ▶ Play button",
      "zh-TW": "顯示 ▶ 播放按鈕",
      "zh-CN": "显示 ▶ 播放按钮",
      ja: "▶ 再生ボタンを表示",
      ko: "▶ 재생 버튼 표시",
      es: "Mostrar botón ▶ Reproducir",
      "pt-BR": "Mostrar botão ▶ Reproduzir",
      fr: "Afficher le bouton ▶ Lire",
    },
    show_comment_btn: {
      en: "Show 💬 Comment button",
      "zh-TW": "顯示 💬 留言按鈕",
      "zh-CN": "显示 💬 评论按钮",
      ja: "💬 コメントボタンを表示",
      ko: "💬 댓글 버튼 표시",
      es: "Mostrar botón 💬 Comentarios",
      "pt-BR": "Mostrar botão 💬 Comentários",
      fr: "Afficher le bouton 💬 Commentaires",
    },
    sponsorblock: {
      en: "SponsorBlock",
      "zh-TW": "SponsorBlock 贊助片段",
      "zh-CN": "SponsorBlock 赞助片段",
      ja: "SponsorBlock（スポンサー区間）",
      ko: "SponsorBlock（스폰서 구간）",
      es: "SponsorBlock",
      "pt-BR": "SponsorBlock",
      fr: "SponsorBlock",
    },
    sponsorblock_enable: {
      en: "Skip sponsor segments",
      "zh-TW": "跳過贊助片段",
      "zh-CN": "跳过赞助片段",
      ja: "スポンサー区間をスキップ",
      ko: "스폰서 구간 건너뛰기",
      es: "Omitir segmentos de patrocinio",
      "pt-BR": "Pular segmentos de patrocínio",
      fr: "Ignorer les segments sponsorisés",
    },
    sponsorblock_hint: {
      en: "Fully automatic — segments are skipped as playback reaches them, no action needed. Simplified: sponsor category only, via public SponsorBlock API. Videos without submitted segments are unaffected.",
      "zh-TW": "完全自動：播放到片段時會自動跳過，不需要你做任何操作。簡化版：僅 sponsor（贊助）分類，透過 SponsorBlock 公開 API。未被標記過的影片不受影響。",
      "zh-CN": "完全自动：播放到片段时会自动跳过，无需你做任何操作。简化版：仅 sponsor（赞助）分类，通过 SponsorBlock 公开 API。未被标记过的视频不受影响。",
      ja: "完全自動：再生がその区間に達すると自動的にスキップされ、操作は不要です。簡易版：sponsor（スポンサー）区分のみ、SponsorBlock 公開 API 経由。未登録の動画には影響しません。",
      ko: "완전 자동: 재생이 해당 구간에 도달하면 자동으로 건너뛰며, 별도 조작이 필요 없습니다. 간소화 버전: sponsor(스폰서) 카테고리만, SponsorBlock 공개 API 사용. 제출된 구간이 없는 영상은 영향받지 않습니다.",
      es: "Totalmente automático: los segmentos se omiten al llegar a ellos, sin necesidad de acción. Simplificado: solo categoría sponsor, vía API pública de SponsorBlock. Los videos sin segmentos enviados no se ven afectados.",
      "pt-BR": "Totalmente automático: os segmentos são pulados ao serem alcançados, sem necessidade de ação. Simplificado: apenas categoria sponsor, via API pública do SponsorBlock. Vídeos sem segmentos enviados não são afetados.",
      fr: "Entièrement automatique : les segments sont ignorés dès qu'ils sont atteints, aucune action requise. Simplifié : catégorie sponsor uniquement, via l'API publique SponsorBlock. Les vidéos sans segments soumis ne sont pas affectées.",
    },
    sponsorblock_notify: {
      en: "Show SponsorBlock notices",
      "zh-TW": "顯示 SponsorBlock 提示",
      "zh-CN": "显示 SponsorBlock 提示",
      ja: "SponsorBlock の通知を表示",
      ko: "SponsorBlock 알림 표시",
      es: "Mostrar avisos de SponsorBlock",
      "pt-BR": "Mostrar avisos do SponsorBlock",
      fr: "Afficher les notifications SponsorBlock",
    },
    sponsorblock_marker_color: {
      en: "Marked segment color",
      "zh-TW": "已標記片段顏色",
      "zh-CN": "已标记片段颜色",
      ja: "マーク区間の色",
      ko: "표시된 구간 색상",
      es: "Color del segmento marcado",
      "pt-BR": "Cor do segmento marcado",
      fr: "Couleur du segment marqué",
    },
    sponsorblock_marker_color_hint: {
      en: "Color of the sponsor segment overlay on the progress bar. Opacity is fixed; only the hue is customizable.",
      "zh-TW": "進度條上贊助片段色塊的顏色。透明度固定不可調，僅色相可自訂。",
      "zh-CN": "进度条上赞助片段色块的颜色。透明度固定不可调，仅色相可自定义。",
      ja: "再生バー上のスポンサー区間オーバーレイの色です。不透明度は固定で、色相のみ変更できます。",
      ko: "재생바에 표시되는 스폰서 구간 오버레이 색상입니다. 불투명도는 고정이며 색상만 바꿀 수 있습니다.",
      es: "Color de la superposición del segmento de patrocinio en la barra de progreso. La opacidad es fija; solo se puede personalizar el tono.",
      "pt-BR": "Cor da sobreposição do segmento de patrocínio na barra de progresso. A opacidade é fixa; apenas o tom pode ser personalizado.",
      fr: "Couleur de la superposition du segment sponsorisé sur la barre de progression. L'opacité est fixe ; seule la teinte est personnalisable.",
    },
    sponsorblock_test: {
      en: "🧪 Test mode (fake segment)",
      "zh-TW": "🧪 測試模式（假片段）",
      "zh-CN": "🧪 测试模式（假片段）",
      ja: "🧪 テストモード（疑似区間）",
      ko: "🧪 테스트 모드(가짜 구간)",
      es: "🧪 Modo de prueba (segmento falso)",
      "pt-BR": "🧪 Modo de teste (segmento falso)",
      fr: "🧪 Mode test (faux segment)",
    },
    sponsorblock_test_hint: {
      en: "Injects a fake sponsor segment (0:03–0:06) into every video, so you can verify skipping works without finding a flagged video. Turn it off when done.",
      "zh-TW": "在每部影片注入一段假的贊助片段（0:03–0:06），不必找到已被標記的影片，就能驗證跳過功能是否運作。測試完請記得關閉。",
      "zh-CN": "在每个视频注入一段假的赞助片段（0:03–0:06），无需找到已被标记的视频，就能验证跳过功能是否正常。测试完请记得关闭。",
      ja: "すべての動画に疑似スポンサー区間（0:03–0:06）を挿入し、登録済みの動画を探さなくてもスキップ動作を確認できます。確認後はオフにしてください。",
      ko: "모든 영상에 가짜 스폰서 구간(0:03–0:06)을 삽입해, 표시된 영상을 찾지 않아도 건너뛰기가 작동하는지 확인할 수 있습니다. 확인 후 꺼 주세요.",
      es: "Inserta un segmento de patrocinio falso (0:03–0:06) en cada video para comprobar que la omisión funciona sin buscar un video marcado. Desactívalo al terminar.",
      "pt-BR": "Insere um segmento de patrocínio falso (0:03–0:06) em cada vídeo para verificar se o salto funciona sem precisar achar um vídeo marcado. Desative ao terminar.",
      fr: "Insère un faux segment sponsorisé (0:03–0:06) dans chaque vidéo pour vérifier que l'ignorance fonctionne sans chercher une vidéo marquée. Désactivez-le une fois terminé.",
    },
    direct_player: {
      en: "Direct Playback",
      "zh-TW": "直接播放",
      "zh-CN": "直接播放",
      ja: "直接再生",
      ko: "직접 재생",
      es: "Reproducción directa",
      "pt-BR": "Reprodução direta",
      fr: "Lecture directe",
    },
    direct_player_hint: {
      en: "Faster: plays without loading a second YouTube page. Watch, Shorts and live pages, and failed playback, still use the iframe player. Press Save to apply.",
      "zh-TW": "較快：不必再載入一個 YouTube 頁面。觀看頁、Shorts、直播頁，以及播放失敗時，仍使用 iframe 播放器。按「儲存」後生效。",
      "zh-CN": "更快：无需再加载一个 YouTube 页面。观看页、Shorts、直播页，以及播放失败时，仍使用 iframe 播放器。点击“保存”后生效。",
      ja: "高速：YouTube ページをもう一つ読み込まずに再生します。視聴ページ、Shorts、ライブのページと再生失敗時は iframe プレーヤーを使います。「保存」で反映されます。",
      ko: "더 빠름: YouTube 페이지를 하나 더 불러오지 않고 재생합니다. 시청·Shorts·라이브 페이지와 재생 실패 시에는 iframe 플레이어를 사용합니다. ‘저장’을 누르면 적용됩니다.",
      es: "Más rápido: reproduce sin cargar otra página de YouTube. Las páginas de video, Shorts y directos, y los fallos de reproducción, usan el reproductor iframe. Pulsa Guardar para aplicar.",
      "pt-BR": "Mais rápido: reproduz sem carregar outra página do YouTube. Páginas de vídeo, Shorts e ao vivo, e falhas de reprodução, usam o reprodutor iframe. Clique em Salvar para aplicar.",
      fr: "Plus rapide : lit sans charger une seconde page YouTube. Les pages vidéo, Shorts et en direct, ainsi que les échecs de lecture, utilisent le lecteur iframe. Cliquez sur Enregistrer pour appliquer.",
    },
    player_settings: {
      en: "Player Settings (Live)",
      "zh-TW": "播放器設定 (即時)",
      "zh-CN": "播放器设置 (实时)",
      ja: "プレイヤー設定 (リアルタイム)",
      ko: "플레이어 설정 (실시간)",
      es: "Configuración del reproductor (En vivo)",
      "pt-BR": "Configurações do reprodutor (Ao vivo)",
      fr: "Paramètres du lecteur (En direct)",
    },
    bg_density: { en: "BG Density", "zh-TW": "黑幕濃度", "zh-CN": "黑幕浓度", ja: "背景濃度", ko: "배경 밀도", es: "Densidad de fondo", "pt-BR": "Densidade de fundo", fr: "Densité d'arrière-plan" },
    options_expand: { en: "Show all options", "zh-TW": "平鋪所有選項", "zh-CN": "平铺所有选项", ja: "すべてのオプションを表示", ko: "모든 옵션 펼치기", es: "Mostrar todas las opciones", "pt-BR": "Mostrar todas as opções", fr: "Afficher toutes les options" },
    btns_hover_only: { en: "Show player buttons only on edge hover", "zh-TW": "播放器按鈕僅在滑鼠移到邊緣時顯示", "zh-CN": "播放器按钮仅在鼠标移到边缘时显示", ja: "端にカーソルを置いた時のみボタンを表示", ko: "가장자리에 마우스를 올릴 때만 버튼 표시", es: "Botones solo al apuntar al borde", "pt-BR": "Botões só ao apontar para a borda", fr: "Boutons uniquement au survol du bord" },
    pin_buttons: { en: "Keep buttons visible", "zh-TW": "固定顯示按鈕", "zh-CN": "固定显示按钮", ja: "ボタンを常に表示", ko: "버튼 항상 표시", es: "Mantener botones visibles", "pt-BR": "Manter botões visíveis", fr: "Toujours afficher les boutons" },
    end_screen: { en: "Show end screens and recommendations", "zh-TW": "顯示片尾推薦與結束畫面", "zh-CN": "显示片尾推荐与结束画面", ja: "終了画面とおすすめ動画を表示", ko: "최종 화면 및 추천 동영상 표시", es: "Ver pantalla final y sugerencias", "pt-BR": "Mostrar telas finais e recomendações", fr: "Écran de fin et suggestions" },
    dock_bar: { en: "Drag or click to move the options in or out of the player", "zh-TW": "拖曳或點擊：將選項列移入／移出播放器", "zh-CN": "拖动或点击：将选项栏移入／移出播放器", ja: "ドラッグまたはクリックでプレーヤー内外へ移動", ko: "드래그 또는 클릭: 옵션을 플레이어 안/밖으로 이동", es: "Arrastra o haz clic para mover las opciones dentro o fuera del reproductor", "pt-BR": "Arraste ou clique para mover as opções para dentro ou fora do player", fr: "Glissez ou cliquez pour placer les options dans ou hors du lecteur" },
    icon_size: { en: "Icon Size", "zh-TW": "符號大小", "zh-CN": "图标大小", ja: "アイコンサイズ", ko: "아이콘 크기", es: "Tamaño de icono", "pt-BR": "Tamanho do ícone", fr: "Taille de l'icône" },
    icon_opacity: {
      en: "Icon Opacity",
      "zh-TW": "符號透明",
      "zh-CN": "图标透明度",
      ja: "アイコン透明度",
      ko: "아이콘 불투명도",
      es: "Opacidad del icono",
      "pt-BR": "Opacidade do ícone",
      fr: "Opacité de l'icône",
    },
    reset: { en: "Reset", "zh-TW": "重置", "zh-CN": "重置", ja: "リセット", ko: "초기화", es: "Restablecer", "pt-BR": "Redefinir", fr: "Réinitialiser" },
    save: {
      en: "Save & Refresh",
      "zh-TW": "儲存並刷新",
      "zh-CN": "保存并刷新",
      ja: "保存してリフレッシュ",
      ko: "저장 후 새로고침",
      es: "Guardar y actualizar",
      "pt-BR": "Salvar e atualizar",
      fr: "Enregistrer et actualiser",
    },
    confirm_reset: {
      en: "Reset to defaults?",
      "zh-TW": "恢復預設?",
      "zh-CN": "恢复默认?",
      ja: "デフォルトに戻しますか?",
      ko: "기본값으로 초기화할까요?",
      es: "¿Restablecer a valores predeterminados?",
      "pt-BR": "Redefinir para padrões?",
      fr: "Réinitialiser aux valeurs par défaut ?",
    },
    reset_delete_api_key: {
      en: "Also delete my saved API Key",
      "zh-TW": "同時刪除已儲存的 API Key",
      "zh-CN": "同时删除已保存的 API Key",
      ja: "保存済みの APIキーも削除する",
      ko: "저장된 API 키도 삭제",
      es: "Eliminar también mi clave API guardada",
      "pt-BR": "Excluir também minha chave API salva",
      fr: "Supprimer aussi ma clé API enregistrée",
    },
    reset_keep_note: {
      en: "Language and player size are not changed.",
      "zh-TW": "語言與播放器尺寸不會被重置。",
      "zh-CN": "语言与播放器尺寸不会被重置。",
      ja: "言語とプレーヤーのサイズは変更されません。",
      ko: "언어와 플레이어 크기는 변경되지 않습니다.",
      es: "El idioma y el tamaño del reproductor no se modifican.",
      "pt-BR": "O idioma e o tamanho do reprodutor não são alterados.",
      fr: "La langue et la taille du lecteur ne sont pas modifiées.",
    },

    close: {
      en: "Close (Esc)",
      "zh-TW": "關閉 (Esc)",
      "zh-CN": "关闭 (Esc)",
      ja: "閉じる (Esc)",
      ko: "닫기 (Esc)",
      es: "Cerrar (Esc)",
      "pt-BR": "Fechar (Esc)",
      fr: "Fermer (Échap)",
    },
    resize: { en: "Toggle Size", "zh-TW": "切換大小", "zh-CN": "切换大小", ja: "サイズ切替", ko: "크기 전환", es: "Cambiar tamaño", "pt-BR": "Alternar tamanho", fr: "Changer la taille" },
    speed: { en: "Speed", "zh-TW": "播放速度", "zh-CN": "播放速度", ja: "速度", ko: "재생 속도", es: "Velocidad", "pt-BR": "Velocidade", fr: "Vitesse" },
    quality: { en: "Quality", "zh-TW": "解析度", "zh-CN": "分辨率", ja: "画質", ko: "해상도", es: "Calidad", "pt-BR": "Qualidade", fr: "Qualité" },
    widescreen: {
      en: "Widescreen (Fit)",
      "zh-TW": "寬螢幕 (Fit)",
      "zh-CN": "宽屏 (Fit)",
      ja: "ワイドスクリーン (Fit)",
      ko: "와이드스크린 (Fit)",
      es: "Pantalla ancha (Ajustar)",
      "pt-BR": "Tela larga (Ajustar)",
      fr: "Écran large (Ajuster)",
    },

    c_preview: {
      en: "Comments Preview",
      "zh-TW": "留言預覽",
      "zh-CN": "评论预览",
      ja: "コメントプレビュー",
      ko: "댓글 미리보기",
      es: "Vista previa de comentarios",
      "pt-BR": "Pré-visualização de comentários",
      fr: "Aperçu des commentaires",
    },
    c_sort: { en: "Sort", "zh-TW": "排序", "zh-CN": "排序", ja: "並び替え", ko: "정렬", es: "Ordenar", "pt-BR": "Ordenar", fr: "Trier" },
    c_relevance: { en: "Top", "zh-TW": "熱門", "zh-CN": "热门", ja: "人気順", ko: "인기순", es: "Popular", "pt-BR": "Popular", fr: "Populaire" },
    c_time: { en: "Newest", "zh-TW": "最新", "zh-CN": "最新", ja: "新着順", ko: "최신순", es: "Más reciente", "pt-BR": "Mais recente", fr: "Plus récent" },
    c_count: { en: "Count", "zh-TW": "數量", "zh-CN": "数量", ja: "件数", ko: "개수", es: "Cantidad", "pt-BR": "Quantidade", fr: "Nombre" },
    c_trans: { en: "Translate", "zh-TW": "翻譯", "zh-CN": "翻译", ja: "翻訳", ko: "번역", es: "Traducir", "pt-BR": "Traduzir", fr: "Traduire" },
    c_search: {
      en: "Search comments...",
      "zh-TW": "搜尋留言...",
      "zh-CN": "搜索评论...",
      ja: "コメント検索...",
      ko: "댓글 검색...",
      es: "Buscar comentarios...",
      "pt-BR": "Pesquisar comentários...",
      fr: "Rechercher des commentaires...",
    },
    c_loading: { en: "Loading...", "zh-TW": "載入中...", "zh-CN": "加载中...", ja: "読み込み中...", ko: "로딩 중...", es: "Cargando...", "pt-BR": "Carregando...", fr: "Chargement..." },
    c_no_comments: {
      en: "No comments",
      "zh-TW": "無留言",
      "zh-CN": "暂无评论",
      ja: "コメントなし",
      ko: "댓글 없음",
      es: "Sin comentarios",
      "pt-BR": "Sem comentários",
      fr: "Aucun commentaire",
    },
    c_api: { en: "⚙️ API", "zh-TW": "⚙️ API", "zh-CN": "⚙️ API", ja: "⚙️ API", ko: "⚙️ API", es: "⚙️ API", "pt-BR": "⚙️ API", fr: "⚙️ API" },
    c_err_parse: {
      en: "Parse Error",
      "zh-TW": "解析錯誤",
      "zh-CN": "解析错误",
      ja: "解析エラー",
      ko: "파싱 오류",
      es: "Error de análisis",
      "pt-BR": "Erro de análise",
      fr: "Erreur d'analyse",
    },
    c_err_net: {
      en: "Network Error",
      "zh-TW": "網絡錯誤",
      "zh-CN": "网络错误",
      ja: "ネットワークエラー",
      ko: "네트워크 오류",
      es: "Error de red",
      "pt-BR": "Erro de rede",
      fr: "Erreur réseau",
    },

    api_title: {
      en: "API Key Setup",
      "zh-TW": "API Key 設定",
      "zh-CN": "API Key 设置",
      ja: "APIキー設定",
      ko: "API 키 설정",
      es: "Configuración de clave API",
      "pt-BR": "Configuração de chave API",
      fr: "Configuration de la clé API",
    },
    api_desc: {
      en: "Enter Google YouTube Data API v3 Key",
      "zh-TW": "請輸入 Google YouTube Data API v3 Key",
      "zh-CN": "请输入 Google YouTube Data API v3 Key",
      ja: "Google YouTube Data API v3 キーを入力してください",
      ko: "Google YouTube Data API v3 키를 입력하세요",
      es: "Ingrese la clave de API de YouTube Data v3 de Google",
      "pt-BR": "Insira a chave de API do Google YouTube Data v3",
      fr: "Entrez la clé API Google YouTube Data v3",
    },
    api_del: { en: "Delete", "zh-TW": "刪除", "zh-CN": "删除", ja: "削除", ko: "삭제", es: "Eliminar", "pt-BR": "Excluir", fr: "Supprimer" },
    api_apply: {
      en: "Get API Key",
      "zh-TW": "申請 API Key",
      "zh-CN": "申请 API Key",
      ja: "APIキーを取得",
      ko: "API 키 발급",
      es: "Obtener clave API",
      "pt-BR": "Obter chave API",
      fr: "Obtenir une clé API",
    },
    api_deleted_msg: {
      en: "API Key Deleted",
      "zh-TW": "API Key 已刪除",
      "zh-CN": "API Key 已删除",
      ja: "APIキーが削除されました",
      ko: "API 키가 삭제되었습니다",
      es: "Clave API eliminada",
      "pt-BR": "Chave API excluída",
      fr: "Clé API supprimée",
    },
    api_show: {
      en: "Show API Key",
      "zh-TW": "顯示 API Key",
      "zh-CN": "显示 API Key",
      ja: "APIキーを表示",
      ko: "API 키 표시",
      es: "Mostrar clave API",
      "pt-BR": "Mostrar chave API",
      fr: "Afficher la clé API",
    },
    api_hide: {
      en: "Hide API Key",
      "zh-TW": "隱藏 API Key",
      "zh-CN": "隐藏 API Key",
      ja: "APIキーを非表示",
      ko: "API 키 숨기기",
      es: "Ocultar clave API",
      "pt-BR": "Ocultar chave API",
      fr: "Masquer la clé API",
    },

    lang_switch_title: {
      en: "Switch Language",
      "zh-TW": "切換語言",
      "zh-CN": "切换语言",
      ja: "言語を切り替える",
      ko: "언어 전환",
      es: "Cambiar idioma",
      "pt-BR": "Mudar idioma",
      fr: "Changer de langue",
    },
    lang_switch_msg: {
      en: "Switch interface language to: ",
      "zh-TW": "將介面語言切換為：",
      "zh-CN": "将界面语言切换为：",
      ja: "インターフェース言語を切り替えます：",
      ko: "인터페이스 언어를 전환합니다：",
      es: "Cambiar el idioma de la interfaz a: ",
      "pt-BR": "Mudar o idioma da interface para: ",
      fr: "Changer la langue de l'interface en : ",
    },
    lang_switch_confirm: {
      en: "Switch & Refresh",
      "zh-TW": "切換並刷新",
      "zh-CN": "切换并刷新",
      ja: "切り替えてリフレッシュ",
      ko: "전환 후 새로고침",
      es: "Cambiar y actualizar",
      "pt-BR": "Mudar e atualizar",
      fr: "Changer et actualiser",
    },
    lang_switch_cancel: {
      en: "Cancel",
      "zh-TW": "取消",
      "zh-CN": "取消",
      ja: "キャンセル",
      ko: "취소",
      es: "Cancelar",
      "pt-BR": "Cancelar",
      fr: "Annuler",
    },
    lang_top_group: {
      en: "⭐ Recent",
      "zh-TW": "⭐ 常用",
      "zh-CN": "⭐ 常用",
      ja: "⭐ よく使う",
      ko: "⭐ 자주 사용",
      es: "⭐ Recientes",
      "pt-BR": "⭐ Recentes",
      fr: "⭐ Récents",
    },
    mini_play: {
      en: "▶️ Mini",
      "zh-TW": "▶️ 小窗",
      "zh-CN": "▶️ 小窗",
      ja: "▶️ ミニ",
      ko: "▶️ 미니",
      es: "▶️ Mini",
      "pt-BR": "▶️ Mini",
      fr: "▶️ Mini",
    },
    transition_anim: {
      en: "Transition Animation",
      "zh-TW": "過渡動畫",
      "zh-CN": "过渡动画",
      ja: "トランジションアニメーション",
      ko: "전환 애니메이션",
      es: "Animación de transición",
      "pt-BR": "Animação de transição",
      fr: "Animation de transition",
    },
    transition_style: {
      en: "Style",
      "zh-TW": "風格",
      "zh-CN": "风格",
      ja: "スタイル",
      ko: "스타일",
      es: "Estilo",
      "pt-BR": "Estilo",
      fr: "Style",
    },
    ts_scan: {
      en: "Cinematic Scan",
      "zh-TW": "電影掃描",
      "zh-CN": "电影扫描",
      ja: "シネマスキャン",
      ko: "시네마 스캔",
      es: "Escaneo Cinemático",
      "pt-BR": "Scan Cinematográfico",
      fr: "Scan Cinématique",
    },
    ts_burst: {
      en: "Particle Burst",
      "zh-TW": "粒子爆發",
      "zh-CN": "粒子爆发",
      ja: "パーティクルバースト",
      ko: "파티클 버스트",
      es: "Explosión de Partículas",
      "pt-BR": "Explosão de Partículas",
      fr: "Explosion de Particules",
    },
    ts_mono: {
      en: "Minimal Mono",
      "zh-TW": "極簡純色",
      "zh-CN": "极简纯色",
      ja: "ミニマルモノ",
      ko: "미니멀 모노",
      es: "Mono Minimalista",
      "pt-BR": "Mono Minimalista",
      fr: "Mono Minimaliste",
    },
    ts_glass: {
      en: "Liquid Glass",
      "zh-TW": "流體玻璃",
      "zh-CN": "流体玻璃",
      ja: "リキッドグラス",
      ko: "리퀴드 글라스",
      es: "Vidrio Líquido",
      "pt-BR": "Vidro Líquido",
      fr: "Verre Liquide",
    },
    transition_off: {
      en: "Off",
      "zh-TW": "關閉",
      "zh-CN": "关闭",
      ja: "オフ",
      ko: "끄기",
      es: "Desactivado",
      "pt-BR": "Desativado",
      fr: "Désactivé",
    },
    ts_wave: {
      en: "Sound Wave",
      "zh-TW": "音波律動",
      "zh-CN": "音波律动",
      ja: "サウンドウェーブ",
      ko: "사운드 웨이브",
      es: "Onda de Sonido",
      "pt-BR": "Onda Sonora",
      fr: "Onde Sonore",
    },
    ts_orbit: {
      en: "Orbit Rings",
      "zh-TW": "星環軌道",
      "zh-CN": "星环轨道",
      ja: "オービットリング",
      ko: "궤도 링",
      es: "Anillos Orbitales",
      "pt-BR": "Anéis Orbitais",
      fr: "Anneaux Orbitaux",
    },
    ts_horizon: {
      en: "Neon Horizon",
      "zh-TW": "霓虹地平線",
      "zh-CN": "霓虹地平线",
      ja: "ネオンホライズン",
      ko: "네온 호라이즌",
      es: "Horizonte Neón",
      "pt-BR": "Horizonte Neon",
      fr: "Horizon Néon",
    },
    ts_warp: {
      en: "Warp Drive",
      "zh-TW": "星際躍遷",
      "zh-CN": "星际跃迁",
      ja: "ワープドライブ",
      ko: "워프 드라이브",
      es: "Salto Estelar",
      "pt-BR": "Salto Estelar",
      fr: "Saut Spatial",
    },
    transition_delay: {
      en: "UI Settle Wait (ms)",
      "zh-TW": "UI 穩定等待 (ms)",
      "zh-CN": "UI 稳定等待 (ms)",
      ja: "UI 安定待機 (ms)",
      ko: "UI 안정 대기 (ms)",
      es: "Espera de estabilización UI (ms)",
      "pt-BR": "Espera de estabilização UI (ms)",
      fr: "Délai de stabilisation UI (ms)",
    },
    player_side_hint: {
      en: "💡 When player is open, panel shifts to the left for easy adjustments",
      "zh-TW": "💡 開啟播放器後，面板會自動移至左側以便即時調整",
      "zh-CN": "💡 开启播放器后，面板会自动移至左侧以便实时调整",
      ja: "💡 プレイヤーが開いているとき、パネルは左側に移動して調整しやすくします",
      ko: "💡 플레이어가 열리면 패널이 왼쪽으로 이동하여 쉽게 조정할 수 있습니다",
      es: "💡 Cuando el reproductor está abierto, el panel se desplaza a la izquierda para facilitar los ajustes",
      "pt-BR": "💡 Quando o player estiver aberto, o painel se move para a esquerda para facilitar os ajustes",
      fr: "💡 Lorsque le lecteur est ouvert, le panneau se déplace à gauche pour faciliter les réglages",
    },
    status_buffering: {
      en: "BUFFERING",
      "zh-TW": "緩衝中",
      "zh-CN": "缓冲中",
      ja: "バッファリング中",
      ko: "버퍼링 중",
      es: "ALMACENANDO EN BÚFER",
      "pt-BR": "CARREGANDO",
      fr: "MISE EN MÉMOIRE TAMPON",
    },
    status_initializing: {
      en: "INITIALIZING",
      "zh-TW": "初始化中",
      "zh-CN": "初始化中",
      ja: "初期化中",
      ko: "초기화 중",
      es: "INICIALIZANDO",
      "pt-BR": "INICIALIZANDO",
      fr: "INITIALISATION",
    },
    sb_test: {
      en: "🧪 SponsorBlock TEST: fake segment ${a}–${b} active",
      "zh-TW": "🧪 SponsorBlock 測試：假片段 ${a}–${b} 已啟用",
      "zh-CN": "🧪 SponsorBlock 测试：假片段 ${a}–${b} 已启用",
      ja: "🧪 SponsorBlock テスト：ダミー区間 ${a}–${b} が有効です",
      ko: "🧪 SponsorBlock 테스트: 가짜 구간 ${a}–${b} 적용 중",
      es: "🧪 SponsorBlock PRUEBA: segmento ficticio ${a}–${b} activo",
      "pt-BR": "🧪 SponsorBlock TESTE: segmento falso ${a}–${b} ativo",
      fr: "🧪 SponsorBlock TEST : segment factice ${a}–${b} actif",
    },
    sb_ok: {
      en: "🛡️ SponsorBlock: ${n} sponsor segment(s) (${t}s) will be skipped automatically — no action needed",
      "zh-TW": "🛡️ SponsorBlock：本片有 ${n} 段贊助內容（共 ${t} 秒），會自動跳過，不需任何操作",
      "zh-CN": "🛡️ SponsorBlock：本片有 ${n} 段赞助内容（共 ${t} 秒），将自动跳过，无需任何操作",
      ja: "🛡️ SponsorBlock：スポンサー区間 ${n} 件（計 ${t} 秒）を自動でスキップします。操作は不要です",
      ko: "🛡️ SponsorBlock: 스폰서 구간 ${n}개(총 ${t}초)를 자동으로 건너뜁니다. 따로 할 일은 없습니다",
      es: "🛡️ SponsorBlock: ${n} segmento(s) patrocinado(s) (${t} s) se omitirán automáticamente; no tienes que hacer nada",
      "pt-BR": "🛡️ SponsorBlock: ${n} trecho(s) patrocinado(s) (${t}s) serão pulados automaticamente; não é preciso fazer nada",
      fr: "🛡️ SponsorBlock : ${n} segment(s) sponsorisé(s) (${t} s) seront ignorés automatiquement, rien à faire",
    },
    sb_none: {
      en: "🛡️ SponsorBlock: no segments for this video",
      "zh-TW": "🛡️ SponsorBlock：這支影片沒有片段資料",
      "zh-CN": "🛡️ SponsorBlock：这个视频没有片段数据",
      ja: "🛡️ SponsorBlock：この動画の区間データはありません",
      ko: "🛡️ SponsorBlock: 이 동영상에는 구간 정보가 없습니다",
      es: "🛡️ SponsorBlock: no hay segmentos para este video",
      "pt-BR": "🛡️ SponsorBlock: não há trechos para este vídeo",
      fr: "🛡️ SponsorBlock : aucun segment pour cette vidéo",
    },
    sb_error: {
      en: "🛡️ SponsorBlock: API unavailable${http}",
      "zh-TW": "🛡️ SponsorBlock：API 無法連線${http}",
      "zh-CN": "🛡️ SponsorBlock：API 无法连接${http}",
      ja: "🛡️ SponsorBlock：API を利用できません${http}",
      ko: "🛡️ SponsorBlock: API를 사용할 수 없습니다${http}",
      es: "🛡️ SponsorBlock: API no disponible${http}",
      "pt-BR": "🛡️ SponsorBlock: API indisponível${http}",
      fr: "🛡️ SponsorBlock : API indisponible${http}",
    },
    sb_skipped: {
      en: "⏭ ${tag}Skipped sponsor ${a} → ${b}",
      "zh-TW": "⏭ ${tag}已跳過贊助片段 ${a} → ${b}",
      "zh-CN": "⏭ ${tag}已跳过赞助片段 ${a} → ${b}",
      ja: "⏭ ${tag}スポンサー区間をスキップしました ${a} → ${b}",
      ko: "⏭ ${tag}스폰서 구간 건너뜀 ${a} → ${b}",
      es: "⏭ ${tag}Patrocinio omitido ${a} → ${b}",
      "pt-BR": "⏭ ${tag}Patrocínio pulado ${a} → ${b}",
      fr: "⏭ ${tag}Sponsor ignoré ${a} → ${b}",
    },
    adblock_hint: {
      en: "If the ⚙️ menu fails to open, please check your ad-blocker's filter lists.",
      "zh-TW": "如果 ⚙️ 選單打不開，請檢查廣告攔截器的過濾清單。",
      "zh-CN": "如果 ⚙️ 菜单打不开，请检查广告拦截器的过滤列表。",
      ja: "⚙️ メニューが開かない場合は、広告ブロッカーのフィルタリストを確認してください。",
      ko: "⚙️ 메뉴가 열리지 않으면 광고 차단기의 필터 목록을 확인하세요.",
      es: "Si el menú ⚙️ no se abre, revisa las listas de filtros de tu bloqueador de anuncios.",
      "pt-BR": "Se o menu ⚙️ não abrir, verifique as listas de filtros do seu bloqueador de anúncios.",
      fr: "Si le menu ⚙️ ne s'ouvre pas, vérifiez les listes de filtres de votre bloqueur de publicités.",
    },
    save_done: {
      en: "✅ Saved!",
      "zh-TW": "✅ 已儲存！",
      "zh-CN": "✅ 已保存！",
      ja: "✅ 保存しました！",
      ko: "✅ 저장됨！",
      es: "✅ ¡Guardado!",
      "pt-BR": "✅ Salvo!",
      fr: "✅ Enregistré !",
    },
    save_countdown: {
      en: "(Refreshing in ${n}s)",
      "zh-TW": "（${n}s 後刷新）",
      "zh-CN": "（${n}s 后刷新）",
      ja: "（${n}秒後にリフレッシュ）",
      ko: "（${n}초 후 새로고침）",
      es: "(Actualizando en ${n}s)",
      "pt-BR": "(Atualizando em ${n}s)",
      fr: "(Actualisation dans ${n}s)",
    },
    copy_url: {
      en: "Copy URL",
      "zh-TW": "複製連結",
      "zh-CN": "复制链接",
      ja: "URLをコピー",
      ko: "URL 복사",
      es: "Copiar URL",
      "pt-BR": "Copiar URL",
      fr: "Copier l'URL",
    },
    speed_normal: {
      en: "Normal", "zh-TW": "正常", "zh-CN": "正常", ja: "標準", ko: "보통",
      es: "Normal", "pt-BR": "Normal", fr: "Normal",
    },
  };

  const SUPPORTED_LANGS = ["en", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "fr"];
  const LANG_LABELS = {
    en: "English",
    "zh-TW": "繁體中文",
    "zh-CN": "简体中文",
    ja: "日本語",
    ko: "한국어",
    es: "Español",
    "pt-BR": "Português (BR)",
    fr: "Français",
  };
  const LANG_FLAGS = {
    en: "🇺🇸", "zh-TW": "🇹🇼", "zh-CN": "🇨🇳",
    ja: "🇯🇵", ko: "🇰🇷", es: "🇪🇸", "pt-BR": "🇧🇷", fr: "🇫🇷",
  };

  const _savedLang = getCfg("ytLanguage");
  const currentLang = SUPPORTED_LANGS.includes(_savedLang) ? _savedLang : "en";
  const txt = (key) => LANG_DICT[key]?.[currentLang] ?? LANG_DICT[key]?.["en"] ?? key;
  const txtF = (key, params) => {
    let s = txt(key);
    for (const [k, v] of Object.entries(params)) {
      s = s.replaceAll(`\${${k}}`, v);
    }
    return s;
  };

  let _activeLangEscHandler = null;

  function showLangSwitchDialog(targetLang, onConfirm, onCancel) {
    document.getElementById("yt-lang-switch-overlay")?.remove();
    if (_activeLangEscHandler) {
      document.removeEventListener("keydown", _activeLangEscHandler);
      _activeLangEscHandler = null;
    }

    const overlay = document.createElement("div");
    overlay.id = "yt-lang-switch-overlay";
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: ${Z.dialog};
      background: rgba(0, 0, 0, 0.82);
      display: flex; align-items: center; justify-content: center;
      animation: ytLangFadeIn 0.18s ease;
    `;

    if (!document.getElementById("yt-lang-switch-style")) {
      const ks = document.createElement("style");
      ks.id = "yt-lang-switch-style";
      ks.textContent = `
        @keyframes ytLangFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes ytLangSlideUp {
          from { opacity: 0; transform: translateY(18px) scale(0.97); }
          to   { opacity: 1; transform: translateY(0)   scale(1);    }
        }
        #yt-lang-switch-dialog button:hover { filter: brightness(1.15); }
      `;
      document.head.appendChild(ks);
    }

    const targetLabel = LANG_LABELS[targetLang] || targetLang;

    const dialog = document.createElement("div");
    dialog.id = "yt-lang-switch-dialog";
    dialog.style.cssText = `
      background: #1e1e1e; color: #fff; border-radius: 14px;
      padding: 32px 36px; min-width: 300px; max-width: 420px;
      box-shadow: 0 8px 48px rgba(0,0,0,0.85);
      display: flex; flex-direction: column; gap: 20px;
      animation: ytLangSlideUp 0.22s cubic-bezier(.25,.8,.25,1);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      border: 1px solid #333;
    `;

    const FLAG = LANG_FLAGS;

    const titleRow = document.createElement("div");
    titleRow.style.cssText = "display:flex; align-items:center; gap:10px;";
    const globeSpan = document.createElement("span");
    globeSpan.style.cssText = "font-size:26px; line-height:1;";
    globeSpan.textContent = "🌐";
    const titleSpan = document.createElement("span");
    titleSpan.style.cssText = "font-size:18px; font-weight:700; color:#3ea6ff;";
    titleSpan.textContent = txt("lang_switch_title");
    titleRow.appendChild(globeSpan);
    titleRow.appendChild(titleSpan);

    const msgRow = document.createElement("div");
    msgRow.style.cssText = "font-size:15px; color:#ccc; line-height:1.6;";
    msgRow.appendChild(document.createTextNode(txt("lang_switch_msg")));
    const flagSpan = document.createElement("span");
    flagSpan.style.cssText = "font-size:22px; margin-left:4px;";
    flagSpan.textContent = FLAG[targetLang] || "🌐";
    const labelStrong = document.createElement("strong");
    labelStrong.style.cssText = "color:#fff; margin-left:4px;";
    labelStrong.textContent = targetLabel;
    msgRow.appendChild(flagSpan);
    msgRow.appendChild(labelStrong);

    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex; gap:12px; justify-content:flex-end; margin-top:4px;";
    const cancelBtn = document.createElement("button");
    cancelBtn.id = "yt-lang-cancel";
    cancelBtn.textContent = txt("lang_switch_cancel");
    cancelBtn.style.cssText = "padding:8px 20px;border-radius:6px;border:1px solid #555;background:#333;color:#ccc;cursor:pointer;font-size:14px;transition:filter 0.15s;";
    const confirmBtn = document.createElement("button");
    confirmBtn.id = "yt-lang-confirm";
    confirmBtn.textContent = txt("lang_switch_confirm");
    confirmBtn.style.cssText = "padding:8px 20px;border-radius:6px;border:none;background:#3ea6ff;color:#000;cursor:pointer;font-size:14px;font-weight:700;transition:filter 0.15s;";
    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(confirmBtn);

    dialog.appendChild(titleRow);
    dialog.appendChild(msgRow);
    dialog.appendChild(btnRow);

    overlay.appendChild(dialog);
    document.body.appendChild(overlay);

    const clearEsc = () => {
      document.removeEventListener("keydown", escHandler);
      _activeLangEscHandler = null;
    };
    const escHandler = (e) => {
      if (e.key === "Escape") {
        overlay.remove();
        onCancel?.();
        clearEsc();
      }
    };
    document.addEventListener("keydown", escHandler);
    _activeLangEscHandler = escHandler;

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) {
        overlay.remove();
        onCancel?.();
        clearEsc();
      }
    });

    dialog.querySelector("#yt-lang-cancel").onclick = () => {
      overlay.remove();
      onCancel?.();
      clearEsc();
    };

    dialog.querySelector("#yt-lang-confirm").onclick = () => {
      const confirmBtnEl = dialog.querySelector("#yt-lang-confirm");
      confirmBtnEl.disabled = true;
      confirmBtnEl.textContent = "⏳ ...";
      clearEsc();

      GM_setValue("ytLanguage", targetLang);
      setTimeout(() => {
        overlay.remove();
        onConfirm?.();
        window.location.reload();
      }, 600);
    };
  }

  function showResetDialog(hasApiKey, onConfirm) {
    document.getElementById("yt-reset-dialog-overlay")?.remove();

    const overlay = document.createElement("div");
    overlay.id = "yt-reset-dialog-overlay";
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: ${Z.dialog};
      background: rgba(0, 0, 0, 0.82);
      display: flex; align-items: center; justify-content: center;
    `;

    const dialog = document.createElement("div");
    dialog.id = "yt-reset-dialog";
    dialog.style.cssText = `
      background: #1e1e1e; color: #fff; border-radius: 14px;
      padding: 28px 32px; min-width: 300px; max-width: 420px;
      box-shadow: 0 8px 48px rgba(0,0,0,0.85);
      display: flex; flex-direction: column; gap: 14px;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      border: 1px solid #333;
    `;

    const titleEl = document.createElement("div");
    titleEl.style.cssText = "font-size:18px; font-weight:700; color:#3ea6ff;";
    titleEl.textContent = "↺ " + txt("reset");

    const msgEl = document.createElement("div");
    msgEl.style.cssText = "font-size:15px; color:#ccc; line-height:1.6;";
    msgEl.textContent = txt("confirm_reset");

    const noteEl = document.createElement("div");
    noteEl.style.cssText = "font-size:12px; color:#888; line-height:1.5;";
    noteEl.textContent = txt("reset_keep_note");

    dialog.appendChild(titleEl);
    dialog.appendChild(msgEl);
    dialog.appendChild(noteEl);

    let keyCheck = null;
    if (hasApiKey) {
      const keyLabel = document.createElement("label");
      keyLabel.style.cssText = "display:flex; align-items:center; gap:8px; font-size:13px; color:#ddd; cursor:pointer;";
      keyCheck = document.createElement("input");
      keyCheck.type = "checkbox";
      keyCheck.checked = false;
      const keyText = document.createElement("span");
      keyText.textContent = txt("reset_delete_api_key");
      keyLabel.appendChild(keyCheck);
      keyLabel.appendChild(keyText);
      dialog.appendChild(keyLabel);
    }

    const btnRow = document.createElement("div");
    btnRow.style.cssText = "display:flex; gap:12px; justify-content:flex-end; margin-top:4px;";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.textContent = txt("lang_switch_cancel");
    cancelBtn.style.cssText = "padding:8px 20px;border-radius:6px;border:1px solid #555;background:#333;color:#ccc;cursor:pointer;font-size:14px;";
    const confirmBtn = document.createElement("button");
    confirmBtn.type = "button";
    confirmBtn.textContent = txt("reset");
    confirmBtn.style.cssText = "padding:8px 20px;border-radius:6px;border:none;background:#3ea6ff;color:#000;cursor:pointer;font-size:14px;font-weight:700;";
    btnRow.appendChild(cancelBtn);
    btnRow.appendChild(confirmBtn);
    dialog.appendChild(btnRow);

    function close() {
      document.removeEventListener("keydown", onKey, true);
      overlay.remove();
    }
    function onKey(e) {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
    }
    document.addEventListener("keydown", onKey, true);

    overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
    cancelBtn.onclick = close;
    confirmBtn.onclick = () => {
      const deleteApiKey = !!(keyCheck && keyCheck.checked);
      close();
      onConfirm(deleteApiKey);
    };

    overlay.appendChild(dialog);
    document.body.appendChild(overlay);
    cancelBtn.focus();
  }

  let API_KEY = getCfg("yt_comment_api_key");
  const COMMENT_API = "https://www.googleapis.com/youtube/v3/commentThreads";

  const LANG_LABEL_MAP = {
    "zh-TW":"繁體中文","zh-CN":"简体中文","ja":"日本語","ko":"한국어","mn":"Монгол",
    "th":"ภาษาไทย","vi":"Tiếng Việt","id":"Bahasa Indonesia","ms":"Bahasa Melayu",
    "tl":"Filipino","km":"ភាសាខ្មែរ","lo":"ພາສາລາວ","my":"မြန်မာဘာသာ",
    "hi":"हिन्दी","bn":"বাংলা","ur":"اردو","ne":"नेपाली","si":"සිංහල",
    "en":"English","fr":"Français","de":"Deutsch","es":"Español","pt":"Português",
    "it":"Italiano","nl":"Nederlands","ca":"Català",
    "sv":"Svenska","no":"Norsk","da":"Dansk","fi":"Suomi","is":"Íslenska",
    "ru":"Русский","uk":"Українська","pl":"Polski","cs":"Čeština","sk":"Slovenčina",
    "hu":"Magyar","ro":"Română","bg":"Български","hr":"Hrvatski","sr":"Српски",
    "sl":"Slovenščina","lt":"Lietuvių","lv":"Latviešu","et":"Eesti",
    "mk":"Македонски","sq":"Shqip","mt":"Malti","el":"Ελληνικά",
    "ar":"العربية","he":"עברית","fa":"فارسی","tr":"Türkçe",
    "az":"Azərbaycan","ka":"ქართული","hy":"Հայերեն",
    "kk":"Қазақша","uz":"Oʻzbekcha",
    "sw":"Kiswahili","af":"Afrikaans","am":"አማርኛ","yo":"Yorùbá","ha":"Hausa","zu":"isiZulu",
  };
  const LANG_HITS_KEY = "ytTransLangHits";
  const TOP_LANG_MAX  = 3;

  function getLangHits() {
    try { return JSON.parse(GM_getValue(LANG_HITS_KEY, "{}")); } catch (_) { return {}; }
  }

  function bumpLangHit(code) {
    if (!code) return;
    const hits = getLangHits();
    hits[code] = (hits[code] || 0) + 1;
    GM_setValue(LANG_HITS_KEY, JSON.stringify(hits));
  }

  function prependTopLangs(sel) {
    sel.querySelector("#c-lang-top-group")?.remove();

    const hits  = getLangHits();
    const top   = Object.entries(hits)
      .filter(([, n]) => n >= 1)
      .sort(([, a], [, b]) => b - a)
      .slice(0, TOP_LANG_MAX);

    if (top.length === 0) return;

    const saved = sel.value;
    const grp   = document.createElement("optgroup");
    grp.id      = "c-lang-top-group";
    grp.label   = txt("lang_top_group");

    top.forEach(([code, count]) => {
      const opt       = document.createElement("option");
      opt.value       = code;
      opt.textContent = `${LANG_LABEL_MAP[code] || code}  ×${count}`;
      grp.appendChild(opt);
    });

    const afterEl = sel.options[1]?.closest("optgroup") || sel.children[1] || null;
    sel.insertBefore(grp, afterEl);
    sel.value = saved;
  }

  function _szWide(maxVwRatio) {
    const w = Math.floor(window.innerWidth  * maxVwRatio);
    const h = Math.min(Math.round(w * 9 / 16), Math.floor(window.innerHeight * 0.88));
    return { width: Math.min(w, Math.round(h * 16 / 9)) + "px", height: h + "px" };
  }
  function _szShort(maxVhRatio) {
    const h = Math.floor(window.innerHeight * maxVhRatio);
    const w = Math.min(Math.round(h * 9 / 16), Math.floor(window.innerWidth * 0.92));
    return { width: w + "px", height: Math.min(h, Math.round(w * 16 / 9)) + "px" };
  }

  const TRANSITION_STYLES = [
    ["scan",    "ts_scan",    "🔵", '<path d="M3.5 8V4.5H8M16 4.5h4.5V8M20.5 16v3.5H16M8 19.5H3.5V16M3.5 12h17"/>'],
    ["burst",   "ts_burst",   "🔴", '<circle cx="12" cy="12" r="2.5"/><path stroke-width="3.2" d="M12 4h.01M12 20h.01M4 12h.01M20 12h.01M6.3 6.3h.01M17.7 17.7h.01M17.7 6.3h.01M6.3 17.7h.01"/>'],
    ["glass",   "ts_glass",   "🟣", '<circle cx="9" cy="10" r="5.5"/><circle cx="15" cy="14" r="5.5"/>'],
    ["mono",    "ts_mono",    "⚪", '<path d="M3 11h18M8.5 16h7"/>'],
    ["wave",    "ts_wave",    "🟢", '<path d="M4 10v4M8 6.5v11M12 3.5v17M16 6.5v11M20 10v4"/>'],
    ["orbit",   "ts_orbit",   "🟡", '<circle cx="12" cy="12" r="2.5"/><path d="M12 4a8 8 0 1 0 8 8"/><path stroke-width="4" d="M17.7 6.3h.01"/>'],
    ["horizon", "ts_horizon", "🟠", '<path d="M7.5 12a4.5 4.5 0 0 1 9 0M3 12h18M7.5 15l-3 5.5M12 15v5.5M16.5 15l3 5.5M5.5 17.7h13"/>'],
    ["warp",    "ts_warp",    "⚫", '<path d="M12 3v5M12 16v5M3 12h5M16 12h5M5.6 5.6l3.5 3.5M14.9 14.9l3.5 3.5M18.4 5.6l-3.5 3.5M9.1 14.9l-3.5 3.5"/>'],
  ];
  const TRANSITION_OFF_ICON = '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>';
  const _lineIcon = (inner) =>
    `<svg viewBox="0 0 24 24" width="1.35em" height="1.35em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  const SIZE_OPTIONS = [
    { name: "S",                 wide: () => _szWide(0.45), short: () => _szShort(0.50) },
    { name: "M",                 wide: () => _szWide(0.65), short: () => _szShort(0.70) },
    { name: "L",                 wide: () => _szWide(0.82), short: () => _szShort(0.85) },
    { name: txt("widescreen"),   wide: "fit",               short: "fit"                },
    { name: "MAX",               wide: () => _szWide(0.95), short: () => _szShort(0.95) },
  ];

  let currentSizeIndex = parseInt(getCfg("ytPlayerSizeIndex"));
  if (
    isNaN(currentSizeIndex) ||
    currentSizeIndex < 0 ||
    currentSizeIndex >= SIZE_OPTIONS.length
  ) {
    currentSizeIndex = 1;
  }

  let persistentOverlay = null;
  let messageListener = null;
  let currentAbortController = null;
  let ytUserInteracting = false;

  const ID = "embedded-youtube-fix";

  GM_registerMenuCommand("⚙️ Open Settings", createControlPanel);
  GM_registerMenuCommand("🔑 Import API Key", () => showApiKeyPrompt());

  const style = document.createElement("style");
  style.textContent = `
        ytd-thumbnail, #thumbnail, .yt-preview-container:not(yt-thumbnail-view-model) { overflow: visible !important; contain: none !important; z-index: auto; }
        ytd-rich-item-renderer { overflow: visible !important; }
        .yt-preview-play-btn, .yt-preview-comment-btn {
            position: absolute !important;
            width: ${getCfg("ytThumbButtonSize")}px;
            height: ${getCfg("ytThumbButtonSize")}px;
            font-size: ${getCfg("ytThumbFontSize")}px;
            background: rgba(0,0,0,${getCfg("ytThumbOpacity")});
            color: white; border-radius: 50%;
            display: flex; align-items: center; justify-content: center;
            cursor: pointer; z-index: 99999 !important;
            user-select: none;
            opacity: ${getCfg("ytButtonsAlwaysVisible") ? 1 : 0};
            transition: opacity .2s, transform .2s, background-color .2s;
            pointer-events: auto;
            box-shadow: 0 2px 8px rgba(0,0,0,0.6);
        }
        @keyframes yt-spin-loader { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
        @keyframes yt-pop-ready { 0% { transform: scale(1); } 50% { transform: scale(1.25); } 100% { transform: scale(1.15); } }
        .yt-preview-play-btn.loading::before {
            content: ''; position: absolute; top: -3px; left: -3px; right: -3px; bottom: -3px;
            border-radius: 50%; border: 2px solid transparent; border-top-color: #3ea6ff;
            border-right-color: rgba(62,166,255,0.3);
            animation: yt-spin-loader 1s linear infinite;
        }
        .yt-preview-play-btn.ready {
            background-color: #ff0000 !important; color: #fff !important;
            transform: scale(1.15);
            box-shadow: 0 0 15px rgba(255, 0, 0, 0.7) !important;
            animation: yt-pop-ready 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275) forwards;
            border: 1px solid rgba(255,255,255,0.3);
        }
        .yt-preview-container:hover .yt-preview-play-btn,
        .yt-preview-container:hover .yt-preview-comment-btn { opacity: 1 !important; }
        body .yt-preview-container.yt-sfx-hosting .yt-preview-play-btn,
        body .yt-preview-container.yt-sfx-hosting .yt-preview-comment-btn {
            opacity: 0 !important; pointer-events: none !important; transition: none !important;
        }
        .yt-preview-play-btn:active, .yt-preview-comment-btn:active { transform: scale(0.9); }
        #yt-preview-popup { transition: opacity 0.2s ease; }
        #yt-cpp-direct { position: absolute; inset: 0; z-index: 0; background: #000; }
        #yt-cpp-direct .html5-video-player { width: 100%; height: 100%; }
        #yt-cpp-direct .ytp-next-button,
        #yt-cpp-direct .ytp-prev-button,
        #yt-cpp-direct [data-tooltip-target-id="ytp-autonav-toggle-button"],
        #yt-cpp-direct .ytp-size-button,
        #yt-cpp-direct .ytp-miniplayer-button,
        #yt-cpp-direct .ytp-autonav-endscreen,
        #yt-cpp-direct .ytp-cards-button,
        #yt-cpp-direct .ytp-cards-teaser,
        #yt-cpp-direct .ytp-pause-overlay,
        #yt-cpp-direct .ytp-watermark { display: none !important; }
        #yt-preview-popup.yt-cpp-no-endscreen #yt-cpp-direct .html5-endscreen,
        #yt-preview-popup.yt-cpp-no-endscreen #yt-cpp-direct .ytp-ce-element,
        #yt-preview-popup.yt-cpp-no-endscreen #yt-cpp-direct .ytp-fullscreen-grid { display: none !important; }
        #yt-master-control-panel {
            position: fixed; top: 70px; right: 20px; z-index: ${Z.panel};
            background: rgba(20,20,20,0.98);
            padding: 20px; border-radius: 12px; color: #eee; font-size: 14px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.8); border: 1px solid #444;
            max-height: 85vh; overflow-y: auto; width: 400px;
            transition: left 0.25s ease, right 0.25s ease;
        }
        body.yt-preview-playing #yt-master-control-panel {
            right: auto; left: 20px;
        }
        .translated-text {
            background: #222; color: #ffd700; padding: 4px 8px; margin-top: 4px;
            border-radius: 4px; border-left: 3px solid #ffd700;
        }
        .common-control {
            height: 28px; font-size: 13px; padding: 2px 6px; line-height: 1.2;
            border: 1px solid #444; border-radius: 4px; background-color: #333;
            color: white; box-sizing: border-box;
        }
        .yt-comment-btn-hover:hover { opacity: 1 !important; transform: scale(1.05); }
        body.yt-panel-open .yt-preview-play-btn,
        body.yt-panel-open .yt-preview-comment-btn { opacity: 1 !important; }

        body.yt-preview-playing ytd-app {
            pointer-events: none !important;
            user-select: none !important;
        }
        body.yt-preview-playing ytd-app * {
            animation-play-state: paused !important;
        }

        #yt-transition-overlay {
            position: fixed; inset: 0; z-index: ${Z.transition};
            background: #000;
            display: flex; flex-direction: column;
            align-items: center; justify-content: center;
            pointer-events: none;
            transition: opacity 0.45s ease;
        }
        #yt-transition-overlay.fade-out { opacity: 0; }

        @keyframes ytScanBar {
            0%   { transform: translateY(0); opacity: 0; }
            8%   { opacity: 1; }
            92%  { opacity: 1; }
            100% { transform: translateY(100vh); opacity: 0; }
        }
        @keyframes ytScanLines {
            0%   { transform: translateY(0); }
            100% { transform: translateY(8px); }
        }
        @keyframes ytScanPulse {
            0%, 100% { box-shadow: 0 0 0 0 rgba(62,166,255,0.5); transform: scale(1); }
            50%       { box-shadow: 0 0 0 14px rgba(62,166,255,0); transform: scale(1.06); }
        }
        @keyframes ytScanBlink {
            0%, 100% { opacity: 1; }
            50%       { opacity: 0.25; }
        }

        @keyframes ytBurstRing {
            0%   { transform: scale(0.5); opacity: 0; }
            25%  { opacity: 1; }
            100% { transform: scale(1.6); opacity: 0; }
        }
        @keyframes ytBurstFloat {
            0%   { transform: translateY(220px) scale(0); opacity: 0; }
            10%  { opacity: 0.9; }
            90%  { opacity: 0.6; }
            100% { transform: translateY(-30px) scale(1.4); opacity: 0; }
        }
        @keyframes ytBurstPlay {
            0%, 100% { transform: scale(0.94); }
            50%       { transform: scale(1.08); }
        }

        @keyframes ytGlassArc {
            to { transform: rotate(360deg); }
        }
        @keyframes ytOrbFloat {
            0%, 100% { transform: translate(0,0) scale(1); }
            50%       { transform: translate(18px,12px) scale(1.12); }
        }
        @keyframes ytGlassPulse {
            0%, 100% { box-shadow: 0 0 0 0 rgba(108,62,240,0.45); }
            50%       { box-shadow: 0 0 0 18px rgba(108,62,240,0); }
        }
        @keyframes ytTransLabel {
            0%, 100% { opacity: 0.9; }
            50%       { opacity: 0.35; }
        }
        @keyframes ytMonoLine {
            0%   { transform: scaleX(0); opacity: 0; }
            20%  { opacity: 1; }
            80%  { transform: scaleX(1); opacity: 1; }
            100% { transform: scaleX(1.5); opacity: 0; }
        }
        @keyframes ytMonoText {
            0%, 100% { opacity: 0.2; }
            50%      { opacity: 0.8; }
        }
        @keyframes ytWaveBar {
            0%, 100% { transform: scaleY(0.2); opacity: 0.55; }
            50%      { transform: scaleY(1); opacity: 1; }
        }
        @keyframes ytHorizonRoll {
            to { transform: translateY(48px); }
        }
        @keyframes ytWarpStreak {
            0%   { transform: translateX(40px) scaleX(0.1); opacity: 0; }
            30%  { opacity: 1; }
            100% { transform: translateX(75vmax) scaleX(2.2); opacity: 0.9; }
        }
        @keyframes ytNewBadgePulse {
            0%, 100% { opacity: 1;   transform: scale(1);    }
            50%       { opacity: 0.6; transform: scale(1.08); }
        }
        .yt-new-badge {
            display: inline-block;
            background: linear-gradient(135deg, #ff4444 0%, #ff2222 100%);
            color: #fff; font-size: 9px; font-weight: 700;
            padding: 1px 5px; border-radius: 8px;
            margin-left: 6px; vertical-align: middle;
            letter-spacing: 0.06em;
            box-shadow: 0 1px 4px rgba(255,68,68,0.5);
            animation: ytNewBadgePulse 1.6s ease-in-out infinite;
            pointer-events: none; user-select: none;
        }

        @keyframes ytDropdownIn {
            from { opacity: 0; transform: translateY(-6px) scale(0.96); }
            to   { opacity: 1; transform: translateY(0)    scale(1);    }
        }

        #yt-p-controls {
            position: absolute; bottom: 100%; right: 0; z-index: 30;
            display: flex; gap: 8px; padding: 0 20px 8px 0; box-sizing: border-box; white-space: nowrap;
            transition: opacity 0.2s;
        }
        #yt-p-controls .yt-p-btn {
            box-sizing: border-box;
            display: flex; align-items: center; justify-content: center;
            height: max(24px, calc(var(--yt-cpp-btn) + 10px));
            min-width: max(36px, calc(var(--yt-cpp-btn) * 1.8));
            padding: 0 12px; border-radius: 999px;
            font: 600 max(10px, calc(var(--yt-cpp-btn) * 0.58))/1 Roboto, Arial, sans-serif;
            color: #fff; background: rgba(40,40,40,0.8);
            border: 1px solid rgba(255,255,255,0.22);
            opacity: max(0.55, var(--yt-cpp-btn-op));
            cursor: pointer; user-select: none;
            transition: background 0.15s, opacity 0.15s;
        }
        #yt-p-controls .yt-p-btn:hover { background: rgba(90,90,90,0.95); opacity: 1; }
        #yt-preview-popup #closeBtn {
            position: absolute; top: 0; left: min(calc(100% + 6px), calc(50% + 50vw - 44px)); z-index: 30;
            display: flex; align-items: center; justify-content: center;
            width: 26px; height: 26px; border-radius: 50%;
            font: 14px/1 Arial, sans-serif; color: #fff; text-shadow: 0 0 4px #000;
            opacity: 0.4; cursor: pointer; user-select: none;
            transition: opacity 0.15s, background 0.15s;
        }
        #yt-preview-popup #closeBtn:hover { background: rgba(204,0,0,0.9); opacity: 1; }
        @media (pointer: coarse) { #yt-preview-popup #closeBtn { width: 34px; height: 34px; opacity: 0.6; } }
        #yt-preview-popup .yt-p-zone {
            display: none; position: absolute; left: 0; width: 100%;
            bottom: calc(100% - 16px); height: 60px; z-index: 29;
        }
        #yt-preview-popup.yt-cpp-btns-hover .yt-p-zone { display: block; }
        #yt-preview-popup.yt-cpp-btns-hover #yt-p-controls { opacity: 0; transition-delay: 0.4s; }
        #yt-preview-popup.yt-cpp-btns-hover #yt-p-controls:hover,
        #yt-preview-popup.yt-cpp-btns-hover .yt-p-zone:hover ~ #yt-p-controls,
        #yt-preview-popup.yt-cpp-btns-hover #yt-ctrl-dropdown[style*="display: block"] ~ #yt-p-controls {
            opacity: 1; transition-delay: 0s;
        }
        #yt-preview-popup.yt-cpp-btns-hover #closeBtn { opacity: 0; }
        #yt-preview-popup.yt-cpp-btns-hover .yt-p-zone:hover ~ #closeBtn,
        #yt-preview-popup.yt-cpp-btns-hover #yt-p-controls:hover ~ #closeBtn { opacity: 0.4; }
        #yt-preview-popup.yt-cpp-btns-hover #closeBtn:hover { opacity: 1; }

        #yt-p-controls .yt-p-tiles { display: none; }
        #yt-p-controls.yt-p-expanded {
            left: 50%; right: auto; transform: translateX(-50%); padding-right: 0;
            width: max(100%, min(640px, 92vw)); align-items: flex-end;
        }
        #yt-p-controls.yt-p-expanded .yt-p-tiles {
            display: flex; flex: 1; flex-wrap: wrap; justify-content: flex-end; align-content: center; gap: 6px 20px; min-width: 0;
            align-self: stretch;
            min-height: max(24px, calc(var(--yt-cpp-btn) + 10px));
        }
        #yt-p-controls.yt-p-expanded #qualityBtn,
        #yt-p-controls.yt-p-expanded #speedBtn,
        #yt-p-controls.yt-p-expanded #resizeBtn,
        #yt-p-controls.yt-p-expanded #transBtn { display: none; }
        #yt-p-controls .yt-p-btn.yt-p-on { background: rgba(62,166,255,0.45); }
        #yt-p-controls .yt-p-row { position: relative; display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 4px; }
        #yt-p-controls .yt-p-row::before {
            content: ""; position: absolute; left: -10px; top: 3px; bottom: 3px;
            width: 1px; background: rgba(255,255,255,0.28);
        }
        #yt-p-controls .yt-p-row.yt-p-line-start::before { display: none; }
        #yt-p-controls .yt-p-row-label {
            display: flex; align-items: center; gap: 5px; margin-right: 4px;
            font: 700 12px Roboto, Arial, sans-serif; color: #9ccfff; text-shadow: 0 1px 3px #000;
            cursor: grab; user-select: none; touch-action: none;
        }
        #yt-p-controls .yt-p-row-label::before { content: "⠿"; color: rgba(255,255,255,0.45); }
        #yt-p-controls .yt-p-row-label:hover::before { color: #fff; }
        #yt-p-controls .yt-p-row.yt-p-drag-src { opacity: 0.45; }
        #yt-p-controls .yt-p-row.yt-p-drag-over { outline: 1px dashed #3ea6ff; outline-offset: 3px; border-radius: 999px; }
        #yt-p-controls .yt-p-tools {
            display: flex; align-items: stretch; overflow: hidden; border-radius: 999px;
            background: rgba(40,40,40,0.8); border: 1px solid rgba(255,255,255,0.22);
            opacity: max(0.55, var(--yt-cpp-btn-op)); transition: opacity 0.15s;
        }
        #yt-p-controls .yt-p-tools:hover { opacity: 1; }
        #yt-p-controls .yt-p-toggles { display: flex; }
        #yt-p-controls .yt-p-tools .yt-p-btn {
            height: max(22px, calc(var(--yt-cpp-btn) + 8px)); border: 0; border-radius: 0; background: transparent; opacity: 1;
        }
        #yt-p-controls .yt-p-tools .yt-p-btn:hover { background: rgba(90,90,90,0.95); }
        #yt-p-controls .yt-p-tools .yt-p-btn.yt-p-on { background: rgba(62,166,255,0.45); }
        #yt-p-controls .yt-p-toggles > .yt-p-btn + .yt-p-btn { border-left: 1px solid rgba(255,255,255,0.22); }
        #yt-p-controls .yt-p-tools.yt-p-stack { align-self: stretch; border-radius: 12px; }
        #yt-p-controls .yt-p-stack .yt-p-toggles { flex-direction: column; }
        #yt-p-controls .yt-p-stack .yt-p-toggles > .yt-p-btn {
            flex: 1; height: auto; min-height: 24px;
            font-size: min(16px, max(10px, calc(var(--yt-cpp-btn) * 0.58)));
        }
        #yt-p-controls .yt-p-stack .yt-p-toggles > .yt-p-btn + .yt-p-btn {
            border-left: 0; border-top: 1px solid rgba(255,255,255,0.22);
        }
        #yt-p-controls #dockBtn {
            display: none; width: 20px; min-width: 0; height: auto; padding: 0;
            color: rgba(255,255,255,0.75); cursor: grab; touch-action: none;
        }
        #yt-p-controls .yt-p-tools #dockBtn { border-left: 1px solid rgba(255,255,255,0.22); }
        #yt-p-controls #dockBtn::before {
            content: ""; width: 10px; align-self: stretch; margin: 6px 0;
            background: radial-gradient(circle, currentColor 1.4px, transparent 1.9px) 0 0 / 5px 6px round;
        }
        #yt-p-controls.yt-p-expanded #dockBtn { display: flex; }
        #yt-p-controls #pinBtn { color: #ff6b81; }
        #yt-p-controls #pinBtn svg { transform: rotate(45deg); }
        @keyframes ytNewBadgeRing {
            0%        { box-shadow: 0 0 0 0 rgba(255,59,59,0.85); }
            70%, 100% { box-shadow: 0 0 0 7px rgba(255,59,59,0); }
        }
        #yt-p-controls > .yt-new-badge {
            position: absolute; top: -4px; right: 2px; z-index: 1; margin: 0;
            padding: 0 4px; letter-spacing: 0; border: 1px solid #fff; border-radius: 999px;
            background: #e60000; font: 700 10px/12px Roboto, Arial, sans-serif;
            animation: ytNewBadgeRing 1.6s ease-out infinite;
            pointer-events: auto; cursor: pointer;
        }
        #yt-preview-popup .yt-p-side #yt-p-controls > .yt-new-badge { top: -8px; right: -8px; }
        @media (pointer: coarse) { #yt-preview-popup .yt-p-side #yt-p-controls:has(> .yt-new-badge) { top: 44px; } }
        #yt-p-controls .yt-p-chip {
            height: clamp(22px, calc(var(--yt-cpp-btn) + 2px), 30px); min-width: 0; padding: 0 9px;
            font-size: clamp(10px, calc(var(--yt-cpp-btn) * 0.48), 14px);
        }
        #yt-p-controls .yt-p-chip.yt-p-icon { width: clamp(26px, calc(var(--yt-cpp-btn) + 6px), 36px); padding: 0; }
        #yt-p-controls .yt-p-chip.yt-p-active { background: #3ea6ff; border-color: transparent; color: #000; opacity: 1; }
        #yt-ctrl-dropdown .yt-dd-item svg { flex: none; }
        #yt-preview-popup .yt-p-side #closeBtn { left: calc(100% + 8px); }
        #yt-preview-popup .yt-p-side #yt-p-controls {
            top: 36px; bottom: auto; left: 100%; right: auto; transform: none; width: auto;
            flex-direction: column-reverse; align-items: stretch; padding: 0 0 0 8px;
        }
        #yt-preview-popup .yt-p-side .yt-p-tools { flex-direction: column; border-radius: 12px; }
        #yt-preview-popup .yt-p-side .yt-p-toggles { flex-direction: column-reverse; }
        #yt-preview-popup .yt-p-side .yt-p-toggles > .yt-p-btn + .yt-p-btn {
            border-left: 0; border-bottom: 1px solid rgba(255,255,255,0.22);
        }
        #yt-preview-popup .yt-p-side #yt-p-controls #dockBtn {
            position: absolute; left: 244px; width: 22px; height: 48px;
            top: max(0px, calc((var(--yt-cpp-side-h) - 48px) / 2));
            border: 1px solid rgba(255,255,255,0.22); border-radius: 999px; background: rgba(40,40,40,0.8);
        }
        #yt-preview-popup .yt-p-side #yt-p-controls #dockBtn::before { margin: 11px 0; }
        #yt-preview-popup .yt-p-side #yt-p-controls #dockBtn:hover { background: rgba(90,90,90,0.95); }
        #yt-preview-popup .yt-p-side .yt-p-tiles {
            position: absolute; top: 100%; left: 0;
            flex-direction: column; flex-wrap: nowrap;
            box-sizing: border-box; width: 240px; padding: 12px 0 0 8px; gap: 10px; overflow-y: auto;
        }
        #yt-preview-popup .yt-p-side .yt-p-row-label { flex-basis: 100%; margin-right: 0; }
        #yt-preview-popup .yt-p-side .yt-p-row-label::before { content: none; }
        #yt-preview-popup .yt-p-side .yt-p-row-label::after { content: "⠿"; margin-left: auto; padding-right: 4px; color: rgba(255,255,255,0.45); }
        #yt-preview-popup .yt-p-side .yt-p-row-label:hover::after { color: #fff; }
        #yt-preview-popup .yt-p-side .yt-p-zone { top: 0; bottom: auto; left: calc(100% - 16px); width: 60px; height: 100%; }
        #yt-preview-popup .yt-p-side .yt-p-row { justify-content: flex-start; }
        #yt-preview-popup .yt-p-side .yt-p-row + .yt-p-row { border-top: 1px solid rgba(255,255,255,0.2); padding-top: 10px; }
        #yt-preview-popup .yt-p-inside #yt-p-controls {
            top: 0; bottom: auto; left: 0; right: auto; transform: none;
            box-sizing: border-box; width: 100%; align-items: flex-start; padding: 8px 8px 18px;
            border-radius: 12px 12px 0 0;
            background: linear-gradient(rgba(0,0,0,0.78), rgba(0,0,0,0.5) 65%, transparent);
        }
        #yt-preview-popup .yt-p-inside.yt-p-narrow #yt-p-controls { flex-wrap: wrap; justify-content: flex-end; }
        #yt-preview-popup .yt-p-inside.yt-p-narrow .yt-p-tiles { order: 1; flex-basis: 100%; }
        #yt-preview-popup .yt-p-inside .yt-p-zone { display: none; }
        #yt-preview-popup .yt-p-dragging { cursor: grabbing; }
        #yt-preview-popup .yt-p-dragging iframe,
        #yt-preview-popup .yt-p-dragging #yt-cpp-direct { pointer-events: none; }
        #yt-preview-popup.yt-cpp-btns-hover .yt-p-dragging #yt-p-controls { opacity: 1; }
        #yt-preview-popup .yt-p-drop {
            display: none; position: absolute; left: 0; width: 100%; height: 64px; box-sizing: border-box;
            border: 2px dashed #3ea6ff; border-radius: 12px; pointer-events: none; z-index: 31;
        }
        #yt-preview-popup .yt-p-drop[data-to="inside"] { display: block; top: 0; }
        #yt-preview-popup .yt-p-drop[data-to="above"] { display: block; bottom: calc(100% + 4px); }
        #yt-preview-popup .yt-p-drop[data-to="side"] { display: block; top: 0; left: calc(100% + 8px); width: 64px; height: 100%; }
        #yt-ctrl-dropdown {
            background: rgba(18, 18, 18, 0.96);
            border: 1px solid rgba(255,255,255,0.12);
            border-radius: 10px;
            padding: 6px 0;
            min-width: 110px;
            box-shadow: 0 8px 28px rgba(0,0,0,0.75);
            z-index: 40;
            pointer-events: auto;
            animation: ytDropdownIn 0.15s cubic-bezier(.25,.8,.25,1) forwards;
            backdrop-filter: blur(8px);
            -webkit-backdrop-filter: blur(8px);
        }
        #yt-ctrl-dropdown .yt-dd-item {
            display: flex; align-items: center;
            padding: 7px 16px;
            font-size: 13px; font-weight: 500;
            color: rgba(255,255,255,0.82);
            cursor: pointer;
            gap: 8px;
            transition: background 0.1s, color 0.1s;
            white-space: nowrap;
            user-select: none;
        }
        #yt-ctrl-dropdown .yt-dd-item:hover {
            background: rgba(255,255,255,0.1);
            color: #fff;
        }
        #yt-ctrl-dropdown .yt-dd-item.yt-dd-active {
            color: #3ea6ff;
            font-weight: 700;
        }
        #yt-ctrl-dropdown .yt-dd-item.yt-dd-active::before {
            content: "✔";
            font-size: 11px;
            margin-right: -2px;
        }
        #yt-ctrl-dropdown .yt-dd-label {
            padding: 5px 16px 4px;
            font-size: 10px; font-weight: 700;
            color: rgba(255,255,255,0.38);
            letter-spacing: 0.1em;
            text-transform: uppercase;
        }

        tp-yt-paper-toast.yt-notification-action-renderer,
        #toast.yt-notification-action-renderer {
            display: none !important;
            opacity: 0 !important;
            visibility: hidden !important;
            pointer-events: none !important;
        }

        snackbar-container {
            display: none !important;
            opacity: 0 !important;
            visibility: hidden !important;
            pointer-events: none !important;
        }
    `;
  document.head.appendChild(style);

  const _sfxBtnCSS  = `
    position:fixed; z-index:${Z.thumbBtn};
    color:#fff; border-radius:50%;
    display:none; align-items:center; justify-content:center;
    cursor:pointer; pointer-events:auto;
    box-shadow:0 2px 10px rgba(0,0,0,0.8);
    transition:transform .12s, background-color .12s;
    user-select:none;
  `;

  const _sfPlay    = document.createElement("div");
  const _sfComment = document.createElement("div");
  _sfPlay.id       = "yt-sfx-play";
  _sfComment.id    = "yt-sfx-comment";
  _sfPlay.textContent    = "▶";
  _sfComment.textContent = "💬";
  _sfPlay.style.cssText    = _sfxBtnCSS;
  _sfComment.style.cssText = _sfxBtnCSS;

  let _sfxBg = "rgba(0,0,0,0.78)";
  const _sfxHover = (b) => {
    b.addEventListener("mouseenter", () => { b.style.background = "rgba(0,0,0,0.96)"; b.style.transform = "scale(1.12)"; });
    b.addEventListener("mouseleave", () => { b.style.background = _sfxBg; b.style.transform = "scale(1)"; });
  };
  _sfxHover(_sfPlay);
  _sfxHover(_sfComment);

  document.body.appendChild(_sfPlay);
  document.body.appendChild(_sfComment);

  const IS_TOUCH = window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches;

  let _sfxAnchor = null;
  let _sfxZone = null;
  let _sfxHideTimer = null;
  let _sfxPx = -1, _sfxPy = -1;
  let _sfxRaf = 0;

  _sfPlay.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const a = _sfxAnchor;
    if (!a) return;
    const vid = getID(a.href);
    if (!vid) return;
    const shorts = isShorts(a.href);
    _sfxHide();
    if (persistentOverlay) { showPlayer(persistentOverlay, vid, shorts); }
    else { persistentOverlay = createPlayer(vid, shorts); showPlayer(persistentOverlay, vid, shorts); }
  };
  _sfComment.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const a = _sfxAnchor;
    if (!a) return;
    const vid = getID(a.href);
    if (!vid) return;
    const shorts = isShorts(a.href);
    _sfxHide();
    showComments(vid, shorts);
  };

  function _sfxShow(thumbEl, anchor) {
    _sfxAnchor = anchor;
    const onSearch = window.location.pathname === "/results";
    const size    = onSearch ? Math.max(45, getCfg("ytThumbButtonSize")) : getCfg("ytThumbButtonSize");
    const font    = onSearch ? Math.max(20, getCfg("ytThumbFontSize"))   : getCfg("ytThumbFontSize");
    const spacing = getCfg("ytButtonSpacing");
    _sfxBg = onSearch ? "rgba(0,0,0,0.78)" : `rgba(0,0,0,${getCfg("ytThumbOpacity")})`;

    const r = thumbEl.getBoundingClientRect();
    let left = r.left + 8;
    [[_sfPlay, getCfg("ytShowPlayBtn")], [_sfComment, getCfg("ytShowCommentBtn")]].forEach(([b, enabled]) => {
      if (!enabled) { b.style.display = "none"; return; }
      b.style.width      = size + "px";
      b.style.height     = size + "px";
      b.style.fontSize   = font + "px";
      b.style.background = _sfxBg;
      b.style.transform  = "scale(1)";
      b.style.top        = (r.top + 8) + "px";
      b.style.left       = left + "px";
      b.style.display    = "flex";
      left += size + spacing;
    });
  }

  function _sfxReleaseHost() {
    if (_sfxZone) _sfxZone.thumbEl.classList.remove("yt-sfx-hosting");
  }

  function _sfxHide() {
    clearTimeout(_sfxHideTimer);
    _sfxHideTimer = null;
    _sfxReleaseHost();
    _sfxZone = null;
    _sfPlay.style.display    = "none";
    _sfComment.style.display = "none";
    _sfxAnchor = null;
  }

  const _SFX_CARD_SEL   = "ytd-thumbnail, ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer";
  const _SFX_ANCHOR_SEL = 'a[href*="/watch"], a[href*="/shorts/"]';

  function _lockupAnchor(thumb) {
    const lockup = thumb.closest("yt-lockup-view-model");
    if (!lockup || lockup.closest(_SFX_CARD_SEL)) return null;
    return thumb.closest(_SFX_ANCHOR_SEL) || lockup.querySelector(_SFX_ANCHOR_SEL);
  }

  function _sfxResolve(t) {
    if (!t || !t.closest) return null;
    const el = t.closest(_SFX_CARD_SEL);
    if (!el) {
      const thumb = t.closest("yt-thumbnail-view-model") || t.closest("a[href]")?.querySelector("yt-thumbnail-view-model");
      const anchor = thumb && _lockupAnchor(thumb);
      return anchor ? { zoneEl: thumb, thumbEl: thumb, anchor } : null;
    }

    if (window.location.pathname === "/results") {
      const card = el.closest("ytd-video-renderer");
      if (!card) return null;
      const anchor = card.querySelector(_SFX_ANCHOR_SEL);
      if (!anchor) return null;
      return { zoneEl: card, thumbEl: card.querySelector("ytd-thumbnail") || card, anchor };
    }

    if (el.localName !== "ytd-thumbnail" && el.querySelector("ytd-thumbnail")) return null;
    const anchor = el.querySelector(_SFX_ANCHOR_SEL);
    if (!anchor) return null;
    return { zoneEl: el, thumbEl: el, anchor };
  }

  function _sfxActivate(zone) {
    if (document.body.classList.contains("yt-panel-open") ||
        document.body.classList.contains("yt-preview-playing")) return false;
    clearTimeout(_sfxHideTimer);
    _sfxHideTimer = null;
    if (_sfxZone && _sfxZone.thumbEl === zone.thumbEl) {
      _sfxZone = zone;
      _sfxAnchor = zone.anchor;
      return false;
    }
    _sfxReleaseHost();
    _sfxZone = zone;
    zone.thumbEl.classList.add("yt-sfx-hosting");
    _sfxShow(zone.thumbEl, zone.anchor);
    return true;
  }

  const _sfxInRect = (r, x, y, pad) =>
    r.width > 0 && r.height > 0 &&
    x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;

  function _sfxPointerInZone(x, y) {
    if (!_sfxZone) return false;
    for (const b of [_sfPlay, _sfComment]) {
      if (b.style.display !== "none" && _sfxInRect(b.getBoundingClientRect(), x, y, 6)) return true;
    }
    if (_sfxInRect(_sfxZone.zoneEl.getBoundingClientRect(), x, y, 0)) return true;
    if (_sfxZone.thumbEl !== _sfxZone.zoneEl &&
        _sfxInRect(_sfxZone.thumbEl.getBoundingClientRect(), x, y, 0)) return true;
    const pv = document.querySelector("ytd-video-preview");
    if (pv && _sfxInRect(pv.getBoundingClientRect(), x, y, 0)) return true;
    return false;
  }

  function _sfxCheck() {
    _sfxRaf = 0;
    if (!_sfxZone) return;
    if (_sfxPointerInZone(_sfxPx, _sfxPy)) {
      clearTimeout(_sfxHideTimer);
      _sfxHideTimer = null;
    } else if (!_sfxHideTimer) {
      _sfxHideTimer = setTimeout(() => {
        _sfxHideTimer = null;
        if (_sfxZone && !_sfxPointerInZone(_sfxPx, _sfxPy)) _sfxHide();
      }, 250);
    }
  }

  if (IS_TOUCH) {
    CleanupManager.addListener(document, "click", (e) => {
      const t = e.target;
      if (t === _sfPlay || t === _sfComment) return;
      const zone = _sfxResolve(t);
      if (zone) {
        if (_sfxActivate(zone)) { e.preventDefault(); e.stopPropagation(); }
        return;
      }
      if (_sfxZone) _sfxHide();
    }, { capture: true });

    CleanupManager.addListener(document, "touchstart", (e) => {
      if (!_sfxZone) return;
      const t = e.target;
      if (t === _sfPlay || t === _sfComment || _sfxZone.zoneEl.contains(t)) return;
      _sfxHide();
    }, { passive: true, capture: true });
  } else {
    CleanupManager.addListener(document, "mousemove", (e) => {
      _sfxPx = e.clientX;
      _sfxPy = e.clientY;
      if (_sfxZone && !_sfxRaf) _sfxRaf = requestAnimationFrame(_sfxCheck);
    }, { passive: true, capture: true });

    CleanupManager.addListener(document, "mouseover", (e) => {
      _sfxPx = e.clientX;
      _sfxPy = e.clientY;
      const t = e.target;
      if (t === _sfPlay || t === _sfComment || (_sfxZone && _sfxZone.zoneEl.contains(t))) {
        clearTimeout(_sfxHideTimer);
        _sfxHideTimer = null;
        return;
      }
      const zone = _sfxResolve(t);
      if (zone) { _sfxActivate(zone); return; }
      if (_sfxZone && !_sfxRaf) _sfxRaf = requestAnimationFrame(_sfxCheck);
    }, { passive: true, capture: true });
  }

  CleanupManager.addListener(document, "mouseout", (e) => {
    if (e.relatedTarget === null && _sfxZone) {
      _sfxPx = -1;
      _sfxPy = -1;
      _sfxCheck();
    }
  }, { passive: true });

  CleanupManager.addListener(window, "scroll", () => { if (_sfxZone) _sfxHide(); }, { passive: true, capture: true });

  CleanupManager.addListener(window, "yt-navigate-finish", _sfxHide);

  CleanupManager.addListener(window, "yt-navigate-finish", () => {
    if (!document.getElementById("yt-master-control-panel")) {
      document.body.classList.remove("yt-panel-open");
    }
  });

  function addButtons(container, anchor) {
    container._sfxAnchor = anchor;

    if (container.dataset.previewReady) {
      const realTimeVid = getID(anchor.href);
      if (realTimeVid && container.dataset.lastVid !== realTimeVid) {
        container.dataset.lastVid = realTimeVid;
        const pBtn = container.querySelector(".yt-preview-play-btn");
        if (pBtn) {
          pBtn.classList.remove("ready", "progressing", "loading");
          pBtn.textContent = "▶";
        }
      }
      return;
    }

    container.dataset.previewReady = "1";
    container.classList.add("yt-preview-container");
    container.style.position = "relative";

    const showPlay    = getCfg("ytShowPlayBtn");
    const showComment = getCfg("ytShowCommentBtn");

    const playBtn = showPlay ? document.createElement("div") : null;
    if (playBtn) {
      playBtn.className = "yt-preview-play-btn";
      playBtn.textContent = "▶";
    }
    const commentBtn = showComment ? document.createElement("div") : null;
    if (commentBtn) {
      commentBtn.className = "yt-preview-comment-btn";
      commentBtn.textContent = "💬";
    }

    const size    = getCfg("ytThumbButtonSize");
    const spacing = getCfg("ytButtonSpacing");

    let btnIndex = 0;
    const nextLeft = () => 8 + btnIndex++ * (size + spacing);

    if (playBtn)    { playBtn.style.top    = "8px"; playBtn.style.left    = nextLeft() + "px"; }
    if (commentBtn) { commentBtn.style.top = "8px"; commentBtn.style.left = nextLeft() + "px"; }

    if (playBtn) {
      playBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const liveAnchor = container.querySelector(_SFX_ANCHOR_SEL) || container.closest(_SFX_ANCHOR_SEL) || container._sfxAnchor;
        const clickVid = getID(liveAnchor?.href);
        const clickShorts = isShorts(liveAnchor?.href);
        if (!clickVid) return;
        if (persistentOverlay) {
          showPlayer(persistentOverlay, clickVid, clickShorts);
        } else {
          persistentOverlay = createPlayer(clickVid, clickShorts);
          showPlayer(persistentOverlay, clickVid, clickShorts);
        }
      };
      container.appendChild(playBtn);
    }

    if (commentBtn) {
      commentBtn.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const liveAnchor = container.querySelector(_SFX_ANCHOR_SEL) || container.closest(_SFX_ANCHOR_SEL) || container._sfxAnchor;
        const vid = getID(liveAnchor?.href);
        if (vid) showComments(vid, isShorts(liveAnchor?.href));
      };
      container.appendChild(commentBtn);
    }

    const vid = getID(anchor.href);
    if (vid) container.dataset.lastVid = vid;
  }

  function getID(url) {
    if (!url) return null;
    const match = url.match(/(?:v=|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    return match ? match[1] : null;
  }

  function isShorts(url) {
    if (!url) return false;
    try { return new URL(url).pathname.startsWith("/shorts/"); }
    catch (_) { return /\/shorts\//.test(url); }
  }

  function buildEmbedUrl(videoId, startMuted = false) {
    return `https://www.youtube.com/shorts/${videoId}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1&theme=dark&autoplay=1&ytcpp=1${startMuted ? '&mute=1' : ''}`;
  }

  const _sponsorSegmentsCache = new Map();
  const _sponsorInflight = new Map();

  function _normalizeSponsorSegments(json) {
    if (!Array.isArray(json)) return [];
    const list = json
      .filter((s) => (!s?.actionType || s.actionType === "skip") && (!s?.category || s.category === "sponsor"))
      .map((s) => ({ start: s?.segment?.[0], end: s?.segment?.[1] }))
      .filter((s) =>
        Number.isFinite(s.start) &&
        Number.isFinite(s.end) &&
        s.start >= 0 &&
        s.end > s.start
      )
      .sort((a, b) => a.start - b.start);
    const merged = [];
    for (const s of list) {
      const last = merged[merged.length - 1];
      if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
      else merged.push({ start: s.start, end: s.end });
    }
    return merged;
  }

  function fetchSponsorSegments(videoId, cb) {
    if (_sponsorSegmentsCache.has(videoId)) {
      const segments = _sponsorSegmentsCache.get(videoId);
      cb({ segments, status: segments.length ? "ok" : "none", http: 0 });
      return;
    }
    if (_sponsorInflight.has(videoId)) {
      _sponsorInflight.get(videoId).push(cb);
      return;
    }
    _sponsorInflight.set(videoId, [cb]);

    const done = (result) => {
      const cbs = _sponsorInflight.get(videoId) || [];
      _sponsorInflight.delete(videoId);
      console.info(`[YTCPP-SB] ${videoId}: ${result.status}${result.http ? ` (HTTP ${result.http})` : ""}, ${result.segments.length} segment(s)`);
      cbs.forEach((fn) => { try { fn(result); } catch (_) {} });
    };
    const fail = (http) => done({ segments: [], status: "error", http });

    const url = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&category=sponsor`;
    try {
      GM_xmlhttpRequest({
        method: "GET",
        url,
        timeout: 8000,
        onload: (res) => {
          if (res.status === 404) {
            _sponsorSegmentsCache.set(videoId, []);
            done({ segments: [], status: "none", http: 404 });
            return;
          }
          if (res.status !== 200) { fail(res.status); return; }
          let segments;
          try {
            segments = _normalizeSponsorSegments(JSON.parse(res.responseText));
          } catch (_) {
            fail(200);
            return;
          }
          _sponsorSegmentsCache.set(videoId, segments);
          done({ segments, status: segments.length ? "ok" : "none", http: 200 });
        },
        onerror: () => fail(0),
        ontimeout: () => fail(0),
        onabort: () => fail(0),
      });
    } catch (_) {
      fail(0);
    }
  }

  let _sbPageToastEl = null;
  let _sbPageToastTimer = null;
  const _sbPageToast = (text, ms = 2400) => {
    try {
      if (!document.body) return;
      if (!_sbPageToastEl || !_sbPageToastEl.isConnected) {
        _sbPageToastEl = document.createElement("div");
        _sbPageToastEl.id = "yt-cpp-sb-page-toast";
        _sbPageToastEl.style.cssText = `
          position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
          background: rgba(20, 20, 20, 0.72); color: #fff; padding: 6px 14px;
          border-radius: 8px; font-size: 12px; font-weight: 500; max-width: 90vw;
          backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
          border: 1px solid rgba(255, 255, 255, 0.12);
          z-index: ${Z.pageToast}; pointer-events: none; opacity: 0;
          transition: opacity 0.25s ease; white-space: nowrap;
          overflow: hidden; text-overflow: ellipsis;
        `;
        document.body.appendChild(_sbPageToastEl);
      }
      _sbPageToastEl.textContent = text;
      _sbPageToastEl.style.opacity = "0";
      void _sbPageToastEl.offsetWidth;
      _sbPageToastEl.style.opacity = "1";
      clearTimeout(_sbPageToastTimer);
      _sbPageToastTimer = setTimeout(() => { if (_sbPageToastEl) _sbPageToastEl.style.opacity = "0"; }, ms);
    } catch (_) {}
  };

  function _replySponsorSegments(target, videoId) {
    const send = (segments, status, http = 0) => {
      try {
        target.postMessage(
          JSON.stringify({
            type: "SPONSOR_SEGMENTS",
            videoId,
            value: segments,
            status,
            http,
            notify: !!getCfg("ytSponsorBlockNotify"),
            markerColor: getCfg("ytSponsorBlockMarkerColor"),
            strings: {
              test: txt("sb_test"), ok: txt("sb_ok"), none: txt("sb_none"), error: txt("sb_error"),
              skipped: txt("sb_skipped"), dismiss: txt("close"), adHint: txt("adblock_hint"),
            },
          }),
          "*",
        );
      } catch (_) {}
    };
    if (!getCfg("ytSponsorBlockEnabled")) { send([], "disabled"); return; }
    if (getCfg("ytSponsorBlockTestMode")) { send([{ start: 3, end: 6 }], "test"); return; }
    fetchSponsorSegments(videoId, (r) => send(r.segments, r.status, r.http));
  }

  let _playbackRate = 1;

  const _popupFrame = () => persistentOverlay?.querySelector("iframe");
  const _miniFrame = () => document.querySelector("#yt-mini-player iframe");
  const _postToFrame = (frame, type, value) =>
    frame?.contentWindow?.postMessage(JSON.stringify({ type, value }), "*");

  const _applyStartPrefs = (send) => {
    if (_playbackRate !== 1) send("SET_SPEED", _playbackRate);
    send("SET_QUALITY", "auto");
  };

  const _postEndScreen = (win) =>
    win?.postMessage(JSON.stringify({ type: "SET_END_SCREEN", value: !!getCfg("ytShowEndScreen") }), "*");
  const _applyEndScreen = (overlay, on) => {
    overlay?.classList.toggle("yt-cpp-no-endscreen", !on);
    for (const frame of [overlay?.querySelector("iframe"), _miniFrame()]) {
      try { _postEndScreen(frame?.contentWindow); } catch (_) {}
    }
  };

  const _sponsorReadyHandler = (e) => {
    const popup = _popupFrame();
    const frame = [popup, _miniFrame()].find((f) => f && e.source === f.contentWindow);
    if (!frame) return;
    let data;
    try { data = JSON.parse(e.data); } catch (_) { return; }
    if (!data || !data.type) return;
    if (data.type === "SB_SKIPPED" || data.type === "SB_NOTICE") {
      if (typeof data.text === "string" && data.text) _sbPageToast(data.text);
      return;
    }
    if (data.type === "CLOSE_POPUP") {
      if (frame === popup) hidePlayer(persistentOverlay);
      return;
    }
    if (data.type !== "SB_READY") return;
    _postEndScreen(e.source);
    if (frame === popup) {
      _postToFrame(frame, "ENABLE_FS_CLOSE", txt("close"));
      if (_playbackRate !== 1) _postToFrame(frame, "SET_SPEED", _playbackRate);
    } else if (document.body.classList.contains("yt-preview-playing")) {
      _postToFrame(frame, "PAUSE");
    }
    let videoId = String(data.videoId || "");
    if (!/^[\w-]{6,20}$/.test(videoId)) {
      try { videoId = new URL(frame.src).pathname.split("/")[2] || ""; } catch (_) { videoId = ""; }
      if (!/^[\w-]{6,20}$/.test(videoId)) return;
    }
    _replySponsorSegments(e.source, videoId);
  };
  CleanupManager.addListener(window, "message", _sponsorReadyHandler);

  let _activeTransitionDismiss = null;
  let _transitionSession = 0;
  let _activeCanplayHandler = null;

  CleanupManager.addListener(window, "message", (e) => {
    if (e.data !== "__YT_CANPLAY__" || _activeCanplayHandler) return;
    const frame = _popupFrame();
    if (!frame || e.source !== frame.contentWindow || !frame.src.includes("&mute=1")) return;
    if (document.body.classList.contains("yt-preview-playing")) e.source.postMessage("__YT_UNMUTE__", "*");
  });

  function showTransitionOverlay(style, onReady, hold) {
    if (_activeTransitionDismiss) {
      try { _activeTransitionDismiss(false); } catch (_) {}
      _activeTransitionDismiss = null;
    }
    if (_activeCanplayHandler) {
      window.removeEventListener("message", _activeCanplayHandler);
      _activeCanplayHandler = null;
    }
    document.getElementById("yt-transition-overlay")?.remove();

    const ov = document.createElement("div");
    ov.id = "yt-transition-overlay";

    const settleDelay = Math.max(400, parseInt(getCfg("ytTransitionDelay")) || 600);

    const MAX_WAIT = 5000;
    let dismissed = false;
    const session = ++_transitionSession;

    const dismiss = (sendUnmute = true) => {
      if (dismissed) return;
      dismissed = true;
      window.removeEventListener("message", canplayHandler);
      if (_activeCanplayHandler === canplayHandler) _activeCanplayHandler = null;
      clearTimeout(safeTimer);
      ov.classList.add("fade-out");

      if (sendUnmute) {
        try {
          document.querySelectorAll("#yt-preview-popup iframe").forEach(f => {
            try { f.contentWindow?.postMessage("__YT_UNMUTE__", "*"); } catch (_) {}
          });
        } catch (_) {}
      }
      setTimeout(() => {
        ov.remove();
        if (_activeTransitionDismiss === dismiss) _activeTransitionDismiss = null;
        onReady?.();
      }, 480);
    };

    let settling = false;
    const ready = () => {
      if (dismissed || settling || hold) return;
      settling = true;
      window.removeEventListener("message", canplayHandler);
      if (_activeCanplayHandler === canplayHandler) _activeCanplayHandler = null;
      clearTimeout(safeTimer);
      setTimeout(() => dismiss(true), settleDelay);
    };

    const canplayHandler = (e) => {
      if (e.origin !== "https://www.youtube.com") return;
      if (e.data !== "__YT_CANPLAY__") return;
      if (_transitionSession !== session) {
        window.removeEventListener("message", canplayHandler);
        if (_activeCanplayHandler === canplayHandler) _activeCanplayHandler = null;
        return;
      }
      ready();
    };
    if (!hold) {
      _activeCanplayHandler = canplayHandler;
      window.addEventListener("message", canplayHandler);
    }

    const safeTimer = setTimeout(() => {
      dismiss(!hold);
      hold?.onEnd?.();
    }, hold ? hold.ms : MAX_WAIT);

    const _addBox = (parent, css) => {
      const d = document.createElement("div");
      d.style.cssText = css;
      parent.appendChild(d);
      return d;
    };
    const _addLabel = (text, color, extraCss) => {
      _addBox(ov, `position:relative;z-index:2;color:${color};font-size:11px;font-family:monospace;letter-spacing:0.22em;text-transform:uppercase;animation:ytTransLabel 1.5s ease-in-out infinite;${extraCss}`).textContent = text;
    };

    if (style === "scan") {
      ov.style.background = "#000";

      const lines = document.createElement("div");
      lines.style.cssText = `
        position:absolute; inset:0; pointer-events:none;
        background: repeating-linear-gradient(0deg,transparent,transparent 2px,rgba(62,166,255,0.045) 2px,rgba(62,166,255,0.045) 4px);
        animation: ytScanLines 2.8s linear infinite;
        will-change: transform;
      `;
      ov.appendChild(lines);

      const corners = document.createElement("div");
      corners.style.cssText = "position:absolute; inset:0; pointer-events:none;";
      const cSize = 28, cThick = 2, cColor = "#3ea6ff", cOff = 24;
      [
        { top: cOff, left: cOff, bt: `${cThick}px 0 0 ${cThick}px` },
        { top: cOff, right: cOff, bt: `${cThick}px ${cThick}px 0 0` },
        { bottom: cOff, left: cOff, bt: `0 0 ${cThick}px ${cThick}px` },
        { bottom: cOff, right: cOff, bt: `0 ${cThick}px ${cThick}px 0` },
      ].forEach(({ top, left, right, bottom, bt }) => {
        const c = document.createElement("div");
        const pos = (top !== undefined ? `top:${top}px;` : `bottom:${bottom}px;`) +
                    (left !== undefined ? `left:${left}px;` : `right:${right}px;`);
        c.style.cssText = `position:absolute;${pos}width:${cSize}px;height:${cSize}px;border:${bt} solid ${cColor};opacity:0.85;`;
        corners.appendChild(c);
      });
      ov.appendChild(corners);

      const bar = document.createElement("div");
      bar.style.cssText = `
        position:absolute; top:0; left:0; right:0; height:2px;
        background: linear-gradient(90deg, transparent 0%, #3ea6ff 40%, rgba(62,166,255,0.35) 70%, transparent 100%);
        box-shadow: 0 0 14px 3px rgba(62,166,255,0.55);
        animation: ytScanBar 2s linear infinite;
        will-change: transform, opacity;
      `;
      ov.appendChild(bar);

      const ring = document.createElement("div");
      ring.style.cssText = `
        width:80px; height:80px; border-radius:50%;
        border:2px solid #3ea6ff;
        display:flex; align-items:center; justify-content:center;
        position:relative; z-index:2;
        animation: ytScanPulse 2s ease-in-out infinite;
        will-change: transform, box-shadow;
      `;
      const ringIcon = document.createElement("span");
      ringIcon.style.cssText = "color:#3ea6ff;font-size:30px;margin-left:4px;";
      ringIcon.textContent = "▶";
      ring.appendChild(ringIcon);
      ov.appendChild(ring);

      const label = document.createElement("div");
      label.style.cssText = `
        margin-top:24px; color:#3ea6ff; font-size:12px;
        font-family:monospace; letter-spacing:0.2em; text-transform:uppercase;
        animation: ytScanBlink 1.4s ease-in-out infinite;
        position:relative; z-index:2;
      `;
      label.textContent = txt("status_buffering");
      ov.appendChild(label);

    } else if (style === "burst") {
      ov.style.background = "#0a0a0a";

      const particleWrap = document.createElement("div");
      particleWrap.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;";
      const COLORS = ["#ff4e4e","#ff8c42","#ffbe5c","#ff6b6b","#ff3333"];
      for (let i = 0; i < 28; i++) {
        const p = document.createElement("div");
        const s = 2 + Math.random() * 4;
        p.style.cssText = `
          position:absolute;
          left:${Math.random()*100}%;
          width:${s}px; height:${s}px;
          border-radius:50%;
          background:${COLORS[Math.floor(Math.random()*COLORS.length)]};
          animation: ytBurstFloat ${2.5 + Math.random()*3}s linear ${-Math.random()*5}s infinite;
        `;
        particleWrap.appendChild(p);
      }
      ov.appendChild(particleWrap);

      const ringWrap = document.createElement("div");
      ringWrap.style.cssText = "position:relative;z-index:2;display:flex;align-items:center;justify-content:center;";
      [0, 0.35, 0.7].forEach((delay, i) => {
        const r = document.createElement("div");
        const sz = 68 + i * 28;
        r.style.cssText = `
          position:absolute;
          width:${sz}px; height:${sz}px; border-radius:50%;
          border:${2 - i*0.3}px solid rgba(255,78,78,${0.7 - i*0.2});
          animation: ytBurstRing ${1.8}s ease-out ${delay}s infinite;
        `;
        ringWrap.appendChild(r);
      });
      const playIcon = document.createElement("div");
      playIcon.style.cssText = `
        width:72px; height:72px; border-radius:50%;
        display:flex; align-items:center; justify-content:center;
        position:relative; z-index:3;
        animation: ytBurstPlay 1.6s ease-in-out infinite;
      `;
      const playIconSpan = document.createElement("span");
      playIconSpan.style.cssText = "color:#ff4e4e;font-size:32px;margin-left:5px;";
      playIconSpan.textContent = "▶";
      playIcon.appendChild(playIconSpan);
      ringWrap.appendChild(playIcon);
      ov.appendChild(ringWrap);

      const label = document.createElement("div");
      label.style.cssText = `
        margin-top:28px; color:rgba(255,78,78,0.8); font-size:11px;
        font-family:monospace; letter-spacing:0.2em; text-transform:uppercase;
        animation: ytTransLabel 1.4s ease-in-out infinite;
        position:relative; z-index:2;
      `;
      label.textContent = txt("c_loading");
      ov.appendChild(label);

    } else if (style === "mono") {
      ov.style.background = "#050505";

      const line = document.createElement("div");
      line.style.cssText = `
        position: relative; z-index: 2;
        width: 120px; height: 2px; background: #ffffff;
        animation: ytMonoLine 1.8s cubic-bezier(0.77, 0, 0.175, 1) infinite;
        will-change: transform, opacity;
      `;
      ov.appendChild(line);

      const label = document.createElement("div");
      label.style.cssText = `
        position: absolute; margin-top: 40px;
        color: #ffffff; font-size: 10px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        letter-spacing: 0.4em; text-transform: uppercase;
        animation: ytMonoText 2s ease-in-out infinite;
        will-change: opacity;
      `;
      label.textContent = txt("c_loading");
      ov.appendChild(label);

    } else if (style === "wave") {
      ov.style.background = "radial-gradient(circle at 50% 50%, #06211c 0%, #020807 70%)";
      const wrap = _addBox(ov, "display:flex;align-items:center;gap:5px;height:90px;");
      const BARS = 25, mid = (BARS - 1) / 2;
      for (let i = 0; i < BARS; i++) {
        const d = Math.abs(i - mid) / mid;
        _addBox(wrap, `width:5px;height:${Math.round(24 + 62 * Math.cos(d * Math.PI / 2))}px;border-radius:3px;background:linear-gradient(180deg,#7dffd0,#12b886);animation:ytWaveBar 1.1s ease-in-out ${(d * 0.7 - 1.1).toFixed(2)}s infinite;will-change:transform;`);
      }
      _addLabel(txt("status_buffering"), "#5eeac0", "margin-top:26px;");

    } else if (style === "orbit") {
      ov.style.background = "radial-gradient(circle at 50% 50%, #1a1409 0%, #050403 70%)";
      const stage = _addBox(ov, "position:relative;width:210px;height:210px;display:flex;align-items:center;justify-content:center;");
      [[96, 9, 1.4, "normal"], [150, 7, 2.2, "reverse"], [204, 5, 3.2, "normal"]].forEach(([size, dot, dur, dir]) => {
        const ring = _addBox(stage, `position:absolute;width:${size}px;height:${size}px;box-sizing:border-box;border-radius:50%;border:1px solid rgba(255,200,87,0.22);animation:ytGlassArc ${dur}s linear infinite ${dir};will-change:transform;`);
        _addBox(ring, `position:absolute;top:${-dot / 2}px;left:calc(50% - ${dot / 2}px);width:${dot}px;height:${dot}px;border-radius:50%;background:#ffd166;box-shadow:0 0 10px 2px rgba(255,209,102,0.7);`);
      });
      _addBox(stage, "color:#ffd166;font-size:28px;margin-left:4px;").textContent = "▶";
      _addLabel(txt("status_initializing"), "#ffd166", "margin-top:26px;");

    } else if (style === "horizon") {
      ov.style.background = "linear-gradient(180deg,#0d0418 0%,#2a0a3a 50%,#08020f 50%,#05010a 100%)";
      _addBox(ov, "position:absolute;bottom:50%;left:calc(50% - 90px);width:180px;height:90px;border-radius:90px 90px 0 0;background:repeating-linear-gradient(0deg,#2a0a3a 0,#2a0a3a 3px,transparent 3px,transparent 13px),linear-gradient(180deg,#ffd166,#ff4d8d);box-shadow:0 -6px 40px rgba(255,93,143,0.45);");
      const floor = _addBox(ov, "position:absolute;top:50%;left:0;right:0;bottom:0;overflow:hidden;perspective:34vh;perspective-origin:50% 0;");
      const plane = _addBox(floor, "position:absolute;bottom:0;left:-200%;width:500%;height:267%;overflow:hidden;transform-origin:50% 100%;transform:rotateX(68deg);");
      _addBox(plane, "position:absolute;top:-48px;left:0;right:0;bottom:0;background-image:linear-gradient(90deg,rgba(255,77,141,0.75) 2px,transparent 2px),linear-gradient(180deg,rgba(255,77,141,0.75) 2px,transparent 2px);background-size:48px 48px;background-position:50% 0;animation:ytHorizonRoll 0.8s linear infinite;will-change:transform;");
      _addBox(floor, "position:absolute;inset:0;background:linear-gradient(180deg,#08020f 0%,transparent 40%);");
      _addBox(ov, "position:absolute;top:calc(50% - 1px);left:0;right:0;height:2px;background:#ff8fb8;box-shadow:0 0 16px 4px rgba(255,93,143,0.6);");
      _addLabel(txt("status_buffering"), "#ffb3cc", "position:absolute;bottom:calc(50% + 118px);");

    } else if (style === "warp") {
      ov.style.background = "radial-gradient(circle at 50% 50%, #101a2e 0%, #000 55%)";
      const field = _addBox(ov, "position:absolute;inset:0;overflow:hidden;");
      const STREAKS = 48;
      for (let i = 0; i < STREAKS; i++) {
        const ray = _addBox(field, `position:absolute;left:50%;top:50%;width:0;height:0;transform:rotate(${((i + Math.random()) * 360 / STREAKS).toFixed(1)}deg);`);
        const dur = 0.9 + Math.random() * 0.9;
        _addBox(ray, `width:${Math.round(40 + Math.random() * 70)}px;height:1.5px;background:linear-gradient(90deg,transparent,#cfe4ff);transform-origin:0 50%;animation:ytWarpStreak ${dur.toFixed(2)}s cubic-bezier(0.55,0,1,0.45) ${(-Math.random() * dur).toFixed(2)}s infinite;will-change:transform,opacity;`);
      }
      _addBox(ov, "position:relative;z-index:2;color:#fff;font-size:34px;margin-left:5px;text-shadow:0 0 18px rgba(160,200,255,0.9);").textContent = "▶";
      _addLabel(txt("status_buffering"), "#cfe4ff", "margin-top:26px;");

    } else {
      ov.style.background = "linear-gradient(135deg,#0d0d1a 0%,#0a0e1e 100%)";

      [
        { s:220, c:"rgba(108,62,240,0.45)", top:"-60px", left:"-40px", dur:"5s", delay:"0s" },
        { s:180, c:"rgba(62,166,255,0.45)", bottom:"-40px", right:"20px", dur:"6s", delay:"-2.5s" },
        { s:120, c:"rgba(168,85,247,0.45)", top:"30%", right:"-20px", dur:"4.5s", delay:"-1s" },
      ].forEach(({ s, c, top, bottom, left, right, dur, delay }) => {
        const orb = document.createElement("div");
        const pos = (top ? `top:${top};` : `bottom:${bottom};`) +
                    (left ? `left:${left};` : `right:${right};`);
        orb.style.cssText = `
          position:absolute; ${pos}
          width:${s}px; height:${s}px; border-radius:50%;
          background: radial-gradient(circle, ${c} 0%, transparent 60%);
          animation: ytOrbFloat ${dur} ease-in-out ${delay} infinite;
          pointer-events:none;
          will-change: transform;
        `;
        ov.appendChild(orb);
      });

      const glassRing = document.createElement("div");
      glassRing.style.cssText = `
        width:90px; height:90px; border-radius:50%;
        background:rgba(255,255,255,0.07);
        border:1px solid rgba(255,255,255,0.18);
        display:flex; align-items:center; justify-content:center;
        position:relative; z-index:2;
        animation: ytGlassPulse 2.2s ease-in-out infinite;
        will-change: box-shadow;
      `;
      const glassIcon = document.createElement("span");
      glassIcon.style.cssText = "color:rgba(255,255,255,0.9);font-size:34px;margin-left:5px;position:relative;z-index:3;";
      glassIcon.textContent = "▶";
      glassRing.appendChild(glassIcon);

      const arc = document.createElement("div");
      arc.style.cssText = `
        position:absolute; inset:-8px; border-radius:50%;
        border:2px solid transparent;
        border-top-color:rgba(108,62,240,0.9);
        border-right-color:rgba(62,166,255,0.6);
        animation: ytGlassArc 1.3s linear infinite;
        will-change: transform;
      `;
      const arc2 = document.createElement("div");
      arc2.style.cssText = `
        position:absolute; inset:-16px; border-radius:50%;
        border:1.5px solid transparent;
        border-bottom-color:rgba(168,85,247,0.6);
        border-left-color:rgba(62,166,255,0.3);
        animation: ytGlassArc 2s linear reverse infinite;
        will-change: transform;
      `;
      glassRing.appendChild(arc);
      glassRing.appendChild(arc2);
      ov.appendChild(glassRing);

      const label = document.createElement("div");
      label.style.cssText = `
        margin-top:28px; color:rgba(255,255,255,0.45); font-size:11px;
        font-family:monospace; letter-spacing:0.22em; text-transform:uppercase;
        animation: ytTransLabel 1.6s ease-in-out infinite;
        position:relative; z-index:2;
        will-change: opacity;
      `;
      label.textContent = txt("status_initializing");
      ov.appendChild(label);
    }

    document.body.appendChild(ov);
    _activeTransitionDismiss = dismiss;
    return { dismiss, ready };
  }

  function calculatePlayerSize(shorts = false) {
    const opt = SIZE_OPTIONS[currentSizeIndex];
    if (opt.wide === "fit") {
      return shorts
        ? { width: "min(90vw, calc(90vh * 9 / 16))", height: "min(90vh, calc(90vw * 16 / 9))" }
        : { width: "min(90vw, calc(90vh * 16 / 9))", height: "min(90vh, calc(90vw * 9 / 16))" };
    }
    return shorts ? opt.short() : opt.wide();
  }

  function applySize(container, shorts = false) {
    const size = calculatePlayerSize(shorts);
    container.style.width  = size.width;
    container.style.height = size.height;
    _fitForToolbar(container);
    _markLineStarts(container);
  }

  function _stackTools(container) {
    const bar = container.querySelector("#yt-p-controls");
    const tools = bar?.querySelector(".yt-p-tools");
    if (!tools) return;
    tools.classList.remove("yt-p-stack");
    const cls = container.classList;
    if (!bar.classList.contains("yt-p-expanded") || cls.contains("yt-p-side") ||
      (cls.contains("yt-p-inside") && cls.contains("yt-p-narrow"))) return;
    const button = tools.querySelector("#layoutBtn");
    if (!button) return;
    tools.classList.toggle("yt-p-stack", bar.querySelector(".yt-p-tiles").offsetHeight > button.offsetHeight + 4);
  }

  function _markLineStarts(container) {
    let top = null;
    container.querySelectorAll("#yt-p-controls .yt-p-row").forEach(row => {
      row.classList.toggle("yt-p-line-start", row.offsetTop !== top);
      top = row.offsetTop;
    });
  }

  function _fitForToolbar(container) {
    const bar = container.querySelector("#yt-p-controls");
    container.style.top = "0px";
    container.style.left = "0px";
    if (!bar) return;
    const tiles = bar.querySelector(".yt-p-tiles");
    const scroll = tiles.scrollTop;
    tiles.style.maxHeight = "";
    container.classList.remove("yt-p-side");
    if (container.classList.contains("yt-p-inside")) {
      container.classList.toggle("yt-p-narrow", container.offsetWidth < 640);
      _stackTools(container);
      return;
    }
    const width = container.offsetWidth;
    const fullHeight = container.offsetHeight;
    if (fullHeight > width) {
      _stackTools(container);
      const topHeight = Math.min(fullHeight, window.innerHeight - bar.offsetHeight - 4);
      container.classList.add("yt-p-side");
      _stackTools(container);
      const viewWidth = container.parentElement.clientWidth;
      const panelWidth = tiles.offsetWidth && tiles.offsetWidth + 26;
      const sideWidth = Math.max(bar.offsetWidth, panelWidth) + 8;
      const height = Math.min(fullHeight, Math.floor((viewWidth - sideWidth) * fullHeight / width));
      if (height >= topHeight) {
        if (height < fullHeight) {
          container.style.width  = `${Math.round(width * height / fullHeight)}px`;
          container.style.height = `${height}px`;
        }
        const shift = Math.ceil(sideWidth - (viewWidth - container.offsetWidth) / 2);
        if (shift > 0) container.style.left = `-${shift}px`;
        const boxTop = (window.innerHeight - container.offsetHeight) / 2;
        const barBottom = bar.offsetTop + bar.offsetHeight;
        const up = Math.max(0, Math.min(boxTop, Math.ceil(boxTop + barBottom + 4 - window.innerHeight)));
        container.style.top = `-${up}px`;
        tiles.style.maxHeight = `${Math.floor(window.innerHeight - boxTop + up - barBottom - 8)}px`;
        bar.style.setProperty("--yt-cpp-side-h", `${tiles.offsetTop + tiles.offsetHeight}px`);
        tiles.scrollTop = scroll;
        return;
      }
      container.classList.remove("yt-p-side");
    }
    for (let pass = 0; pass < 3; pass++) {
      _stackTools(container);
      const maxHeight = Math.max(120, window.innerHeight - bar.offsetHeight - 4);
      const height = container.offsetHeight;
      if (height <= maxHeight) break;
      container.style.width  = `${Math.round(container.offsetWidth * maxHeight / height)}px`;
      container.style.height = `${maxHeight}px`;
    }
    _stackTools(container);
    const reserve = bar.offsetHeight + 4;
    container.style.top = `${Math.max(0, Math.ceil(reserve - (window.innerHeight - container.offsetHeight) / 2))}px`;
  }

  let _resizeDebounceTimer = null;
  CleanupManager.addListener(window, "resize", () => {
    clearTimeout(_resizeDebounceTimer);
    _resizeDebounceTimer = setTimeout(() => {
      if (!persistentOverlay) return;
      if (persistentOverlay.style.visibility === "hidden") return;
      const container = persistentOverlay.querySelector("div");
      if (container) applySize(container, persistentOverlay._isShorts);
    }, 150);
  });

  const DIRECT_TIMEOUT_MS = 8000;
  let _directBox = null;
  let _directCurrent = null;
  let _directDisabled = false;
  let _directEverPlayed = false;
  let _directSponsor = null;

  const _directFactory = () => {
    try {
      const page = typeof unsafeWindow !== "undefined" ? unsafeWindow : null;
      const app = page?.yt?.player?.Application;
      const ctx = page?.ytcfg?.get?.("WEB_PLAYER_CONTEXT_CONFIGS")?.WEB_PLAYER_CONTEXT_CONFIG_ID_KEVLAR_WATCH;
      if (!ctx || !(typeof app?.createAlternate === "function" || typeof app?.create === "function")) return null;
      return { app, ctx };
    } catch (_) { return null; }
  };

  const _directContext = (ctx) => {
    try {
      const copy = unsafeWindow.JSON.parse(JSON.stringify(ctx));
      copy.externalFullscreen = false;
      return copy;
    } catch (_) { return ctx; }
  };

  const _leaveFullscreen = (overlay) => {
    const el = document.fullscreenElement;
    if (el && (overlay.contains(el) || el === document.documentElement)) {
      document.exitFullscreen?.()?.catch?.(() => {});
    }
  };

  const _directPlayer = () => {
    if (!_directBox) return null;
    const el = _directBox.querySelector(".html5-video-player") ||
      (_directBox.matches(".html5-video-player") ? _directBox : null);
    return el ? (el.wrappedJSObject || el) : null;
  };

  const _directAllowed = () =>
    !!getCfg("ytDirectPlayer") && !_directDisabled &&
    !/^\/(watch|shorts|live)(\/|$)/.test(location.pathname) && !!_directFactory();

  const _silenceDirect = () => {
    try { _directPlayer()?.stopVideo?.(); } catch (_) {}
    try { _directBox?.querySelectorAll("video").forEach((v) => v.pause()); } catch (_) {}
  };

  const _directSponsorSession = () => {
    if (!_directSponsor) {
      _directSponsor = createSponsorSession({
        root: () => _directBox,
        duration: () => _directPlayer()?.getDuration?.(),
        replyVideoId: () => _directCurrent?.videoId || null,
        playingVideoId: () => _directPlayer()?.getVideoData?.()?.video_id || _directCurrent?.videoId || null,
        toastHost: () => _directCurrent?.overlay || null,
        notifyPage: (text) => _sbPageToast(text),
        skipped: (text) => _sbPageToast(text),
      });
    }
    return _directSponsor;
  };

  const _directTune = () => {
    const state = _directCurrent;
    if (!state || state.tuned || !state.played) return;
    if (_directBox.querySelector(".ad-showing") || _directBox.classList.contains("ad-showing")) return;
    state.tuned = true;
    state.hooks.onContent();
    _replySponsorSegments(
      { postMessage: (json) => { if (_directCurrent === state) _directSponsorSession().applySegments(JSON.parse(json)); } },
      state.videoId,
    );
  };

  const _DIRECT_LINK_ZONES = ".html5-endscreen, .ytp-ce-element, .ytp-fullscreen-grid";
  const _onDirectLinkClick = (e) => {
    const link = e.target.closest?.("a[href]");
    if (!_directCurrent || !link?.closest(_DIRECT_LINK_ZONES)) return;
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    let url;
    try { url = new URL(link.href, location.href); } catch (_) { return; }
    if (url.protocol !== "https:" && url.protocol !== "http:") return;
    const isVideo = url.hostname === "www.youtube.com" &&
      (url.pathname === "/watch" || url.pathname.startsWith("/shorts/"));
    const videoId = isVideo ? getID(url.href) : null;
    if (videoId) showPlayer(_directCurrent.overlay, videoId, isShorts(url.href));
    else window.open(url.href, "_blank", "noopener");
  };

  const _createDirectBox = () => {
    const box = document.createElement("div");
    box.style.cssText = "width:100%;height:100%;";
    box.addEventListener("click", _onDirectLinkClick, true);
    box.addEventListener("playing", () => {
      const state = _directCurrent;
      if (!state) { _silenceDirect(); return; }
      if (!state.played) {
        state.played = true;
        _directEverPlayed = true;
        clearTimeout(state.timer);
        state.hooks.onPlaying();
      }
      _directTune();
    }, true);
    box.addEventListener("timeupdate", (e) => {
      if (!_directCurrent) return;
      _directTune();
      _directSponsor?.onTimeupdate(e);
    }, true);
    box.addEventListener("ended", () => {
      if (!_directCurrent?.overlay._isShorts) return;
      if (box.querySelector(".ad-showing") || box.classList.contains("ad-showing")) return;
      const player = _directPlayer();
      player?.seekTo?.(0, true);
      player?.playVideo?.();
    }, true);
    const keepKeys = (e) => { if (e.key !== "Escape") e.stopPropagation(); };
    box.addEventListener("keydown", keepKeys);
    box.addEventListener("keyup", keepKeys);
    let raf = 0;
    const resizeObserver = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (box.clientWidth > 0) _directPlayer()?.setSize?.();
      });
    });
    resizeObserver.observe(box);
    CleanupManager.addObserver(resizeObserver);
    return box;
  };

  const _directStatus = (videoId, fresh) => {
    try {
      const resp = _directPlayer()?.getPlayerResponse?.();
      const owner = resp?.videoDetails?.videoId;
      if (owner ? owner !== videoId : !fresh) return "";
      return resp?.playabilityStatus?.status || "";
    } catch (_) { return ""; }
  };

  const DIRECT_PLAYER_PARAMS = "eAFgAQ";

  const _directLoad = (videoId) => {
    const player = _directPlayer();
    if (typeof player?.loadVideoById !== "function") return false;
    if (typeof player.loadVideoByPlayerVars === "function") {
      const vars = { video_id: videoId, player_params: DIRECT_PLAYER_PARAMS };
      player.loadVideoByPlayerVars(typeof cloneInto === "function" ? cloneInto(vars, unsafeWindow) : vars);
    } else {
      player.loadVideoById(videoId);
    }
    return true;
  };

  const _directHasAds = (videoId) => {
    try {
      const resp = _directPlayer()?.getPlayerResponse?.();
      if (resp?.videoDetails?.videoId !== videoId) return false;
      return !!(resp.playerAds?.length || resp.adPlacements?.length || resp.adSlots?.length);
    } catch (_) { return false; }
  };

  function _openDirect(overlay, videoId, hooks) {
    _closeDirect();
    const host = overlay.querySelector("#yt-cpp-direct");
    const factory = _directFactory();
    if (!host || !factory) { hooks.onFail(); return; }

    const state = { overlay, videoId, hooks, played: false, tuned: false, timer: 0, errorTimer: 0 };
    _directCurrent = state;
    host.style.display = "block";

    const fresh = !_directBox;
    const fail = (reason, engineFault = true) => {
      if (_directCurrent !== state) return;
      console.warn(`[YTCPP-direct] ${videoId}: ${reason}, falling back to iframe`);
      if (engineFault && !_directEverPlayed) _directDisabled = true;
      _leaveFullscreen(overlay);
      _closeDirect();
      hooks.onFail();
    };
    let reloaded = false;
    const checkStatus = () => {
      if (_directCurrent !== state || state.played) return;
      const status = _directStatus(videoId, fresh);
      if (status === "LIVE_STREAM_OFFLINE") {
        clearTimeout(state.timer);
        hooks.onPlaying();
      } else if (status && status !== "OK") {
        fail(`playability ${status}`, false);
      } else {
        if (!reloaded && status === "OK" && _directHasAds(videoId)) {
          reloaded = true;
          console.warn(`[YTCPP-direct] ${videoId}: ads still scheduled (${fresh ? "player created" : "video switch"}), reloading once`);
          _directLoad(videoId);
        }
        setTimeout(checkStatus, 250);
      }
    };
    state.timer = setTimeout(() => fail("no playback before timeout"), DIRECT_TIMEOUT_MS);
    setTimeout(checkStatus, 250);
    let errorSeen = 0;
    state.errorTimer = setInterval(() => {
      if (!state.played) return;
      const error = _directBox?.querySelector(".ytp-error");
      errorSeen = error?.getClientRects().length ? errorSeen + 1 : 0;
      if (errorSeen >= 2) fail("player error during playback", false);
    }, 2000);
    _prefetchSponsor(videoId);

    try {
      if (!_directBox) {
        _directBox = _createDirectBox();
        host.appendChild(_directBox);
        const config = { args: { video_id: videoId, player_params: DIRECT_PLAYER_PARAMS } };
        const pageConfig = typeof cloneInto === "function" ? cloneInto(config, unsafeWindow) : config;
        const context = _directContext(factory.ctx);
        if (typeof factory.app.createAlternate === "function") {
          factory.app.createAlternate(_directBox, pageConfig, context);
        } else {
          factory.app.create(_directBox, pageConfig, context);
        }
      } else {
        const load = (retries) => {
          if (_directCurrent !== state) return;
          if (!_directLoad(videoId) && retries > 0) setTimeout(() => load(retries - 1), 100);
        };
        load(30);
      }
    } catch (err) {
      fail(`create/load failed (${err?.message || err})`);
    }
  }

  function _closeDirect() {
    const state = _directCurrent;
    if (!state) return;
    _directCurrent = null;
    clearTimeout(state.timer);
    clearInterval(state.errorTimer);
    _silenceDirect();
    _directSponsor?.reset();
    const host = state.overlay.querySelector("#yt-cpp-direct");
    if (host) host.style.display = "none";
  }

  function _directControl(type, value) {
    try {
      if (type === "SET_SPEED") {
        const video = _directBox?.querySelector("video");
        if (video) video.playbackRate = value;
      } else if (type === "SET_QUALITY") {
        const player = _directPlayer();
        if (player) applyPlayerQuality(player, value);
      } else if (type === "SET_REPLAY_HOLD") {
        applyReplayHold(_directPlayer(), _directBox?.querySelector("video"), value);
      }
    } catch (_) {}
  }

  const _directQuality = () => {
    try {
      const player = _directPlayer();
      return {
        levels: Array.from(player?.getAvailableQualityLevels?.() || []),
        current: player?.getPlaybackQuality?.() || "",
      };
    } catch (_) { return { levels: [], current: "" }; }
  };

  function _startTransition(overlay) {
    const handle = showTransitionOverlay(getCfg("ytTransitionStyle") || "scan", () => {
      if (overlay._transHandle === handle) overlay._transHandle = null;
    });
    overlay._transHandle = handle;
  }

  const _prefetchSponsor = (videoId) => {
    if (getCfg("ytSponsorBlockEnabled") && !getCfg("ytSponsorBlockTestMode")) {
      fetchSponsorSegments(videoId, () => {});
    }
  };

  function _loadIframe(overlay, videoId) {
    const iframe = overlay.querySelector("iframe");
    if (!iframe) return;
    if (iframe.src !== "about:blank" && iframe.src.includes(videoId)) return;
    const transEnabled = getCfg("ytTransitionEnabled");

    overlay._transHandle = null;
    if (transEnabled) _startTransition(overlay);

    iframe.src = buildEmbedUrl(videoId, transEnabled);

    _prefetchSponsor(videoId);

    if (overlay._watchdogAbort?.signal.aborted) {
      overlay._watchdogAbort = attachIframeWatchdog(iframe);
    }
    iframe.onload = (ev) => {
      const frame = ev.target;
      setTimeout(() => {
        _postToFrame(frame, "GET_QUALITY");
        _applyStartPrefs((type, value) => _postToFrame(frame, type, value));
      }, 2000);
    };
  }

  function showPlayer(overlay, videoId, shorts = false) {
    if (!overlay || !videoId) return;

    if (overlay._blankTimer) {
      clearTimeout(overlay._blankTimer);
      overlay._blankTimer = null;
      const _pendingIframe = overlay.querySelector("iframe");
      if (_pendingIframe) _pendingIframe.src = "about:blank";
    }

    document.body.classList.add("yt-preview-playing");
    _postToFrame(_miniFrame(), "PAUSE");
    _pauseObserver();
    document.querySelectorAll("video").forEach(v => {
      if (v && typeof v.pause === 'function' && !v.closest('#yt-preview-popup')) {
        v.pause();
      }
    });

    overlay.style.cssText = `
            position: fixed !important; top: 0 !important; left: 0 !important;
            width: 100vw !important; height: 100vh !important;
            background: rgba(0,0,0,${getCfg("ytOverlayOpacity")}) !important;
            z-index: ${Z.popup} !important; display: flex !important;
            justify-content: center !important; align-items: center !important;
            visibility: visible !important; opacity: 1 !important; outline: none;
            pointer-events: auto !important;
        `;

    const iframe = overlay.querySelector("iframe");
    const container = overlay.querySelector("div");

    overlay._isShorts = shorts;
    if (container) applySize(container, shorts);
    overlay._resetOptions?.(videoId);
    overlay._syncQuickToggles?.();

    if (iframe) {
      if (_directAllowed()) {
        iframe.style.display = "none";
        if (iframe.src !== "about:blank") iframe.src = "about:blank";
        overlay._watchdogAbort?.abort();
        if (getCfg("ytTransitionEnabled")) _startTransition(overlay);
        _openDirect(overlay, videoId, {
          onPlaying: () => overlay._transHandle?.ready(),
          onContent: () => overlay._tuneDirect?.(),
          onFail: () => {
            iframe.style.display = "";
            _loadIframe(overlay, videoId);
          },
        });
      } else {
        iframe.style.display = "";
        _loadIframe(overlay, videoId);
      }
    }

    overlay.focus();
  }

  function hidePlayer(overlay) {
    if (!overlay) return;

    if (overlay._transHandle) {
      try { overlay._transHandle.dismiss(false); } catch (_) {}
      overlay._transHandle = null;
    }

    _leaveFullscreen(overlay);
    _closeDirect();

    document.body.classList.remove("yt-preview-playing");
    _resumeObserver();

    overlay._watchdogAbort?.abort();
    const iframe = overlay.querySelector("iframe");
    if (iframe && iframe.contentWindow) {
      try { _postToFrame(iframe, "PAUSE"); } catch (_) {}

      clearTimeout(overlay._blankTimer);
      overlay._blankTimer = setTimeout(() => {
        overlay._blankTimer = null;
        iframe.src = "about:blank";
      }, 150);
    }
    overlay.style.visibility = "hidden";
    overlay.style.opacity = "0";
    overlay.style.zIndex = "-9999";
    overlay.style.pointerEvents = "none";
  }

  attachFullscreenClose({
    findPlayer: (fs) => {
      if (!_directCurrent || !_directBox) return null;
      const player = _directBox.matches(".html5-video-player")
        ? _directBox : _directBox.querySelector(".html5-video-player");
      if (!player) return null;
      if (fs.contains(player)) return player;
      return player.contains(fs) ? fs : null;
    },
    getLabel: () => txt("close"),
    onClose: () => hidePlayer(persistentOverlay),
  });

  function attachIframeWatchdog(iframeRef) {
    let failCount = 0;
    const MAX_FAIL = 5;
    const ref = { el: iframeRef };

    const ping = () => {
      if (ytUserInteracting) return;
      if (!ref.el.contentWindow) return;
      ref.el.contentWindow.postMessage(ID, "https://www.youtube.com");
    };

    const rebuild = () => {
      if (++failCount > MAX_FAIL) return;
      const src = ref.el.src;
      if (!src || src === "about:blank") return;
      console.warn("[YT watchdog] rebuilding iframe");
      const newIframe = ref.el.cloneNode();
      newIframe.onload = ref.el.onload;
      newIframe.src = src;
      ref.el.replaceWith(newIframe);
      ref.el = newIframe;
    };

    const onMessage = (e) => {
      if (e.origin !== "https://www.youtube.com") return;
      if (e.data !== ID) return;
      if (e.source !== ref.el.contentWindow) return;
      rebuild();
    };

    CleanupManager.addListener(window, "message", onMessage);

    const watchdogAbort = new AbortController();
    const { signal: wSignal } = watchdogAbort;

    const timer = setInterval(() => {
      if (wSignal.aborted) { clearInterval(timer); return; }
      ping();
    }, 2000);
    CleanupManager.addTimer(timer);

    wSignal.addEventListener('abort', () => {
      clearInterval(timer);
      const idx = CleanupManager.timers.indexOf(timer);
      if (idx !== -1) CleanupManager.timers.splice(idx, 1);
      CleanupManager.removeListener(window, "message", onMessage);
    }, { once: true });

    return watchdogAbort;
  }

  function createPlayer(videoId, shorts = false) {
    if (persistentOverlay) return persistentOverlay;

    const opacity = getCfg("ytOverlayOpacity");
    const overlay = document.createElement("div");
    overlay.id = "yt-preview-popup";
    overlay.tabIndex = -1;
    overlay._isShorts = shorts;
    overlay.style.cssText = `
            position:fixed;top:0;left:0;width:100%;height:100%;
            background:rgba(0,0,0,${opacity});z-index:${Z.popup};
            display:flex;justify-content:center;align-items:center;
            outline:none;visibility:hidden;
        `;

    overlay.onclick = (e) => {
      if (e.target === overlay) hidePlayer(overlay);
    };
    const keepKeys = (e) => {
      if (e.key === "Escape") {
        if (e.type === "keydown" && !document.fullscreenElement) hidePlayer(overlay);
        return;
      }
      if (["Control", "Meta", "Alt", "Shift"].includes(e.key)) return;
      if (!e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation();
    };
    overlay.onkeydown = overlay.onkeyup = overlay.onkeypress = keepKeys;

    const preCalculatedSize = calculatePlayerSize(shorts);
    const container = document.createElement("div");
    container.className = "yt-cpp-box";
    container.style.cssText = `
            position:relative;
            width:${preCalculatedSize.width};
            height:${preCalculatedSize.height};
            overflow:visible;
            box-shadow:0 0 50px rgba(0,0,0,0.8);
        `;

    const playerDiv = document.createElement("div");
    playerDiv.style.cssText = `
            position:absolute; top:0; left:0;
            width:100%; height:100%;
            overflow:hidden; border-radius:12px;
        `;

    const iframe = document.createElement("iframe");
    iframe.style.cssText = `
    position:absolute;top:0;left:0;
    width:100%;height:100%;border:none;
`;
    iframe.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture; accelerometer; gyroscope; clipboard-write";
    iframe.loading = "eager";
    iframe.name = "ytcpp-own-player";
    iframe.src = "about:blank";

    overlay._watchdogAbort = attachIframeWatchdog(iframe);

    const controls = document.createElement("div");
    controls.id = "yt-p-controls";
    controls.style.setProperty("--yt-cpp-btn", `${getCfg("ytPopupSymbolSize")}px`);
    controls.style.setProperty("--yt-cpp-btn-op", getCfg("ytPopupSymbolOpacity"));

    const _mkBtn = (id, titleKey, text, extraTitle = "") => {
      const el = document.createElement("div");
      el.id = id;
      el.title = txt(titleKey) + extraTitle;
      el.textContent = text;
      el.className = "yt-p-btn";
      return el;
    };
    const tiles = document.createElement("div");
    tiles.className = "yt-p-tiles";
    const tileRows = {};
    const GROUP_IDS = ["qualityBtn", "speedBtn", "resizeBtn", "transBtn"];
    const savedOrder = String(getCfg("ytPopupTileOrder")).split(",").filter(id => GROUP_IDS.includes(id));
    new Set([...savedOrder, ...GROUP_IDS]).forEach(id => {
      tileRows[id] = document.createElement("div");
      tileRows[id].className = "yt-p-row";
      tileRows[id].dataset.group = id;
      tiles.appendChild(tileRows[id]);
    });
    let optionsExpanded = false;
    const dockBtn = _mkBtn("dockBtn", "dock_bar", "");
    const tools = document.createElement("div");
    tools.className = "yt-p-tools";
    const toggles = document.createElement("div");
    toggles.className = "yt-p-toggles";
    tools.append(toggles, dockBtn);
    controls.appendChild(tiles);
    controls.appendChild(_mkBtn("transBtn", "transition_anim", ""));
    setHTML(controls.querySelector("#transBtn"), '<svg viewBox="0 0 24 24" width="1.25em" height="1.25em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 4.5h17v15h-17zM3.5 10h17M8.500 4.5 6 10M13.500 4.5 11 10M18.500 4.5 16 10"/></svg>');
    controls.appendChild(_mkBtn("qualityBtn","quality","HD"));
    controls.appendChild(_mkBtn("speedBtn",  "speed",  "1x"));
    controls.appendChild(_mkBtn("resizeBtn", "resize", "⛶", `: ${SIZE_OPTIONS[currentSizeIndex].name}`));
    controls.appendChild(tools);
    const closeBtn = _mkBtn("closeBtn", "close", "✖");

    const dropdown = document.createElement("div");
    dropdown.id = "yt-ctrl-dropdown";
    dropdown.style.display = "none";
    container.appendChild(dropdown);

    const sendToPlayer = (type, value) => {
      if (_directCurrent) { _directControl(type, value); return; }
      _postToFrame(overlay.querySelector("iframe"), type, value);
    };

    let _ddCloseHandler = null;

    const renderRow = (rowId, label, items, onSelect) => {
      const row = tileRows[rowId];
      const lbl = document.createElement("span");
      lbl.className = "yt-p-row-label";
      lbl.textContent = label;
      row.replaceChildren(lbl);
      (items.length ? items : [{ text: "…", value: null }]).forEach(({ text, value, active, icon }) => {
        const chip = document.createElement("div");
        chip.className = "yt-p-btn yt-p-chip" + (active ? " yt-p-active" : "");
        if (icon) {
          setHTML(chip, _lineIcon(icon));
          chip.title = text;
          chip.setAttribute("aria-label", text);
          if (IS_TOUCH) chip.append(" " + text);
          else chip.classList.add("yt-p-icon");
        } else chip.textContent = text;
        chip.onclick = (ev) => {
          ev.stopPropagation();
          if (value === null) return;
          onSelect(value);
          refreshTiles();
        };
        row.appendChild(chip);
      });
    };

    const showDropdown = (anchorBtn, label, items, onSelect) => {
      if (optionsExpanded) {
        renderRow(anchorBtn.id, label, items, onSelect);
        return;
      }
      if (dropdown.style.display !== "none" && dropdown._anchor === anchorBtn) {
        dropdown.style.display = "none";
        dropdown._anchor = null;
        return;
      }
      dropdown._anchor = anchorBtn;

      setHTML(dropdown, "");
      if (label) {
        const lbl = document.createElement("div");
        lbl.className = "yt-dd-label";
        lbl.textContent = label;
        dropdown.appendChild(lbl);
      }
      items.forEach(({ text, value, active, icon }) => {
        const item = document.createElement("div");
        item.className = "yt-dd-item" + (active ? " yt-dd-active" : "");
        if (icon) setHTML(item, _lineIcon(icon));
        item.append(text);
        item.onclick = (ev) => {
          ev.stopPropagation();
          dropdown.style.display = "none";
          dropdown._anchor = null;
          onSelect(value);
        };
        dropdown.appendChild(item);
      });

      dropdown.style.cssText = "display:block; position:fixed; z-index:40;";
      const btnRect = anchorBtn.getBoundingClientRect();
      const ddW = dropdown.offsetWidth  || 130;
      const ddH = dropdown.offsetHeight || 40;
      const gap = 6;
      let left = btnRect.right - ddW;
      let top  = btnRect.bottom + gap;
      if (container.classList.contains("yt-p-side")) {
        const fitsRight = btnRect.right + gap + ddW <= window.innerWidth - 8;
        left = fitsRight ? btnRect.right + gap : btnRect.left - gap - ddW;
        top  = btnRect.top;
      }
      top  = Math.max(8, Math.min(top, window.innerHeight - ddH - 8));
      left = Math.max(8, Math.min(left, window.innerWidth - ddW - 8));
      dropdown.style.left = left + "px";
      dropdown.style.top  = top  + "px";

      if (_ddCloseHandler) document.removeEventListener("click", _ddCloseHandler, true);
      _ddCloseHandler = (ev) => {
        if (!dropdown.contains(ev.target) && !anchorBtn.contains(ev.target)) {
          dropdown.style.display = "none";
          dropdown._anchor = null;
          document.removeEventListener("click", _ddCloseHandler, true);
          _ddCloseHandler = null;
        }
      };
      setTimeout(() => document.addEventListener("click", _ddCloseHandler, true), 0);
    };

    const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    const speedBtn = controls.querySelector("#speedBtn");
    speedBtn.onclick = (e) => {
      e.stopPropagation();
      showDropdown(
        speedBtn,
        txt("speed"),
        SPEEDS.map(s => ({ text: s === 1 ? `${s}x  (${txt("speed_normal")})` : s + "x", value: s, active: s === _playbackRate })),
        (val) => {
          _playbackRate = val;
          sendToPlayer("SET_SPEED", val);
          speedBtn.textContent = val + "x";
        }
      );
    };

    let availableLevels = [];
    const qualityBtn = controls.querySelector("#qualityBtn");
    const qMap = {
      hd2160: "4K", hd1440: "2K", hd1080: "1080p",
      hd720: "720p", large: "480p", medium: "360p", small: "240p", tiny: "144p", auto: "Auto",
    };

    if (messageListener) {
      CleanupManager.removeListener(window, "message", messageListener);
    }

    messageListener = (e) => {
      if (e.origin !== "https://www.youtube.com") return;
      try {
        const jsonData = JSON.parse(e.data);
        if (jsonData.type === "QUALITY_LIST" && jsonData.levels?.length) {
          availableLevels = jsonData.levels;
          const cur = jsonData.current;
          qualityBtn.textContent = qMap[cur] || "HD";
          qualityBtn.dataset.current = cur;
          refreshTiles();
        }
      } catch (_) {}
    };
    CleanupManager.addListener(window, "message", messageListener);

    overlay._tuneDirect = () => {
      _applyStartPrefs(_directControl);
      const state = _directCurrent;
      setTimeout(() => {
        if (_directCurrent !== state) return;
        const q = _directQuality();
        availableLevels = q.levels;
        qualityBtn.dataset.current = q.current;
        qualityBtn.textContent = qMap[q.current] || "HD";
        refreshTiles();
      }, 1000);
    };

    let _qualityVideoId = null;
    let _cancelQualityWait = null;
    overlay._resetOptions = (id) => {
      if (id !== _qualityVideoId) {
        _qualityVideoId = id;
        _cancelQualityWait?.();
        availableLevels = [];
        delete qualityBtn.dataset.current;
        qualityBtn.textContent = "HD";
      }
      refreshTiles();
    };

    qualityBtn.onclick = (e) => {
      e.stopPropagation();
      if (_directCurrent) {
        availableLevels = _directQuality().levels;
        if (availableLevels.length === 0) return;
      }
      if (availableLevels.length === 0) {
        if (_cancelQualityWait) return;
        qualityBtn.textContent = "…";
        let waitQualityTimer = 0;
        let retryTimer = 0;
        const stop = () => {
          CleanupManager.removeListener(window, "message", waitQuality);
          clearTimeout(waitQualityTimer);
          clearTimeout(retryTimer);
          _cancelQualityWait = null;
        };
        const waitQuality = (ev) => {
          if (ev.origin !== "https://www.youtube.com") return;
          try {
            const d = JSON.parse(ev.data);
            if (d.type !== "QUALITY_LIST") return;
            if (!d.levels?.length) {
              clearTimeout(retryTimer);
              retryTimer = setTimeout(() => sendToPlayer("GET_QUALITY"), 500);
              return;
            }
            stop();
            qualityBtn.click();
          } catch (_) {}
        };
        _cancelQualityWait = stop;
        CleanupManager.addListener(window, "message", waitQuality);
        waitQualityTimer = setTimeout(() => {
          stop();
          qualityBtn.textContent = qMap[qualityBtn.dataset.current] || "HD";
        }, 4000);
        sendToPlayer("GET_QUALITY");
        return;
      }
      const cur = qualityBtn.dataset.current || availableLevels[0];
      showDropdown(
        qualityBtn,
        txt("quality"),
        availableLevels.map(lv => ({
          text: qMap[lv] || lv.replace("hd","").toUpperCase() + "p",
          value: lv,
          active: lv === cur,
        })),
        (val) => {
          sendToPlayer("SET_QUALITY", val);
          qualityBtn.dataset.current = val;
          qualityBtn.textContent = qMap[val] || val.replace("hd","").toUpperCase();
        }
      );
    };

    controls.querySelector("#resizeBtn").onclick = (e) => {
      e.stopPropagation();
      showDropdown(
        controls.querySelector("#resizeBtn"),
        txt("resize"),
        SIZE_OPTIONS.map((opt, i) => ({ text: opt.name, value: i, active: i === currentSizeIndex })),
        (val) => {
          currentSizeIndex = val;
          GM_setValue("ytPlayerSizeIndex", currentSizeIndex);
          applySize(container, overlay._isShorts ?? false);
          controls.querySelector("#resizeBtn").title = `${txt("resize")}: ${SIZE_OPTIONS[currentSizeIndex].name}`;
        }
      );
    };

    const refreshTiles = () => {
      if (!optionsExpanded) return;
      if (availableLevels.length) qualityBtn.click();
      else renderRow("qualityBtn", txt("quality"), [], null);
      speedBtn.click();
      controls.querySelector("#resizeBtn").click();
      controls.querySelector("#transBtn").click();
      applySize(container, overlay._isShorts ?? false);
    };

    const trackDrag = (e, host, onMove, onEnd) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const x0 = e.clientX, y0 = e.clientY;
      let moved = false;
      const move = (ev) => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        moved = true;
        container.classList.add("yt-p-dragging");
        onMove(ev, dx, dy);
      };
      const end = (ev) => {
        host.removeEventListener("pointermove", move);
        host.removeEventListener("pointerup", end);
        host.removeEventListener("pointercancel", end);
        container.classList.remove("yt-p-dragging");
        onEnd(moved, ev.type === "pointercancel");
      };
      host.setPointerCapture(e.pointerId);
      host.addEventListener("pointermove", move);
      host.addEventListener("pointerup", end);
      host.addEventListener("pointercancel", end);
    };

    const swapGroups = (a, b) => {
      const order = [...tiles.children];
      const i = order.indexOf(a), j = order.indexOf(b);
      [order[i], order[j]] = [b, a];
      tiles.append(...order);
      GM_setValue("ytPopupTileOrder", order.map(row => row.dataset.group).join(","));
      applySize(container, overlay._isShorts ?? false);
    };

    tiles.addEventListener("pointerdown", (e) => {
      const src = e.target.closest(".yt-p-row-label")?.parentElement;
      if (!src) return;
      let target = null;
      const mark = (row) => {
        target?.classList.remove("yt-p-drag-over");
        target = row;
        target?.classList.add("yt-p-drag-over");
      };
      trackDrag(e, tiles, (ev) => {
        src.classList.add("yt-p-drag-src");
        const row = document.elementFromPoint(ev.clientX, ev.clientY)?.closest(".yt-p-row");
        mark(row && row !== src && row.parentElement === tiles ? row : null);
      }, (moved, cancelled) => {
        const dest = target;
        mark(null);
        src.classList.remove("yt-p-drag-src");
        if (dest && !cancelled) swapGroups(src, dest);
      });
    });

    const dropHint = document.createElement("div");
    dropHint.className = "yt-p-drop";

    const applyDock = () => {
      container.classList.toggle("yt-p-inside", optionsExpanded && !!getCfg("ytPopupBarInside"));
      applySize(container, overlay._isShorts ?? false);
    };

    dockBtn.onclick = (e) => e.stopPropagation();
    dockBtn.addEventListener("pointerdown", (e) => {
      const wasInside = container.classList.contains("yt-p-inside");
      const grip = dockBtn.getBoundingClientRect();
      let inside = wasInside;
      trackDrag(e, dockBtn, (ev, dx, dy) => {
        const box = container.getBoundingClientRect();
        const maxX = container.classList.contains("yt-p-side") ? box.right : Math.max(box.right, grip.right);
        const inBox = ev.clientX > box.left && ev.clientX < maxX && ev.clientY > box.top && ev.clientY < box.bottom;
        inside = inBox && !(wasInside && dy < -16);
        controls.style.translate = `${dx}px ${dy}px`;
        dropHint.dataset.to = inside ? "inside" : box.height > box.width ? "side" : "above";
      }, (moved, cancelled) => {
        controls.style.translate = "";
        delete dropHint.dataset.to;
        if (cancelled) return;
        GM_setValue("ytPopupBarInside", moved ? inside : !wasInside);
        applyDock();
      });
    });

    const quickToggles = [];
    overlay._syncQuickToggles = () => quickToggles.forEach(sync => sync());
    const addQuickToggle = ({ id, key, icon = "", svg, titleKey, pressedWhen = true, apply }) => {
      const btn = _mkBtn(id, titleKey, icon);
      if (svg) setHTML(btn, svg);
      toggles.appendChild(btn);
      btn.onclick = (e) => {
        e.stopPropagation();
        const value = !getCfg(key);
        GM_setValue(key, value);
        const box = document.getElementById(key);
        if (box) box.checked = value;
        overlay._syncQuickToggles();
      };
      quickToggles.push(() => {
        const value = !!getCfg(key);
        btn.classList.toggle("yt-p-on", value === pressedWhen);
        apply(value);
      });
    };

    if (!IS_TOUCH) {
      addQuickToggle({
        id: "pinBtn", key: "ytPopupButtonsHoverOnly", titleKey: "pin_buttons", pressedWhen: false,
        svg: '<svg viewBox="0 0 24 24" width="1.35em" height="1.35em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 4h8M9 4l.6 6L7 13v2h10v-2l-2.6-3L15 4M12 15v6"/></svg>',
        apply: (hoverOnly) => overlay.classList.toggle("yt-cpp-btns-hover", hoverOnly),
      });
    }
    addQuickToggle({
      id: "endScreenBtn", key: "ytShowEndScreen", titleKey: "end_screen",
      svg: '<svg viewBox="0 0 24 24" width="1.2em" height="1.2em" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h7.5v6.5H3zM13.500 4H21v6.5h-7.500zM3 13.500h7.5V20H3zM13.500 13.500H21V20h-7.500z"/></svg>',
      apply: (on) => _applyEndScreen(overlay, on),
    });
    addQuickToggle({
      id: "layoutBtn", key: "ytPopupOptionsExpanded", icon: "☰", titleKey: "options_expand",
      apply: (on) => {
        optionsExpanded = on;
        controls.classList.toggle("yt-p-expanded", on);
        dropdown.style.display = "none";
        dropdown._anchor = null;
        applyDock();
        if (on) refreshTiles();
      },
    });

    const transBtn = controls.querySelector("#transBtn");

    const PREVIEW_MS = 2000;
    const previewTransition = (style) => {
      const active = overlay._transHandle;
      if (active && !active.isPreview) return;
      if (_directCurrent && !_directCurrent.played) return;
      active?.dismiss(false);
      sendToPlayer("SET_REPLAY_HOLD", true);
      const handle = showTransitionOverlay(style, () => {
        if (overlay._transHandle === handle) overlay._transHandle = null;
      }, {
        ms: PREVIEW_MS,
        onEnd: () => { if (overlay._transHandle === handle) sendToPlayer("SET_REPLAY_HOLD", false); },
      });
      handle.isPreview = true;
      overlay._transHandle = handle;
    };
    const cancelPreview = () => {
      if (!overlay._transHandle?.isPreview) return;
      overlay._transHandle.dismiss(false);
      overlay._transHandle = null;
      sendToPlayer("SET_REPLAY_HOLD", false);
    };

    const setTransition = (value) => {
      const on = value !== "off";
      GM_setValue("ytTransitionEnabled", on);
      if (on) GM_setValue("ytTransitionStyle", value);
      const select = document.getElementById("ytTransitionStyle");
      if (select && on) select.value = value;
      const box = document.getElementById("ytTransitionEnabled");
      if (box) { box.checked = on; box.dispatchEvent(new Event("change", { bubbles: true })); }
      overlay._syncQuickToggles();
      if (on) previewTransition(value);
      else cancelPreview();
    };
    transBtn.onclick = (e) => {
      e.stopPropagation();
      const enabled = !!getCfg("ytTransitionEnabled");
      const style = getCfg("ytTransitionStyle");
      showDropdown(
        transBtn,
        txt("transition_anim"),
        [
          { text: txt("transition_off"), value: "off", active: !enabled, icon: TRANSITION_OFF_ICON },
          ...TRANSITION_STYLES.map(([value, key, , icon]) => ({ text: txt(key), value, active: enabled && style === value, icon })),
        ],
        setTransition
      );
    };
    quickToggles.push(() => {
      const enabled = !!getCfg("ytTransitionEnabled");
      const entry = TRANSITION_STYLES.find(([value]) => value === getCfg("ytTransitionStyle"));
      transBtn.classList.toggle("yt-p-on", enabled);
      transBtn.title = `${txt("transition_anim")}: ${enabled ? txt(entry ? entry[1] : "ts_glass") : txt("transition_off")}`;
    });

    closeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      hidePlayer(overlay);
    });

    container.addEventListener("mouseenter", () => { ytUserInteracting = true;  });
    container.addEventListener("mouseleave", () => { ytUserInteracting = false; });

    playerDiv.appendChild(iframe);
    const directHost = document.createElement("div");
    directHost.id = "yt-cpp-direct";
    directHost.style.display = "none";
    playerDiv.appendChild(directHost);
    container.appendChild(playerDiv);
    const zone = document.createElement("div");
    zone.className = "yt-p-zone";
    zone.onclick = (e) => {
      e.stopPropagation();
      const box = container.getBoundingClientRect();
      if (e.clientY < box.top || e.clientX > box.right) hidePlayer(overlay);
    };
    container.appendChild(zone);
    container.appendChild(controls);
    container.append(closeBtn, dropHint);
    if (getCfg("ytPopupOptionsExpanded")) _markFeatureSeen("feat_tile_options");
    _applyNewBadges(container);
    controls.querySelector(":scope > .yt-new-badge")?.addEventListener("click", (e) => {
      e.stopPropagation();
      controls.querySelector("#layoutBtn").click();
    });
    overlay.appendChild(container);
    document.body.appendChild(overlay);

    persistentOverlay = overlay;
    return overlay;
  }

  const NEW_FEATURES = [
    { id: "feat_transition_style", elementId: "ytTransitionStyle" },
    { id: "feat_sponsorblock_marker_color", elementId: "ytSponsorBlockMarkerColor", badgeHostId: "yt-cp-sb-section" },
    { id: "feat_tile_options", elementId: "layoutBtn", badgeHostId: "yt-p-controls" },
  ];

  const _getSeenFeatures = () => {
    try { return new Set(JSON.parse(GM_getValue("ytSeenFeatures", "[]"))); }
    catch (_) { return new Set(); }
  };
  const _markFeatureSeen = (id) => {
    const seen = _getSeenFeatures();
    if (seen.has(id)) return;
    seen.add(id);
    GM_setValue("ytSeenFeatures", JSON.stringify([...seen]));
  };

  const _ANNOUNCE_FEATURES = ["feat_tile_options"];
  const _ensureBadgeSeeded = () => {
    try {
      if (GM_getValue("ytSeenFeatures", null) !== null) return;
      NEW_FEATURES.forEach(({ id }) => { if (!_ANNOUNCE_FEATURES.includes(id)) _markFeatureSeen(id); });
    } catch (_) {}
  };
  _ensureBadgeSeeded();

  function _applyNewBadges(panel) {
    const seen = _getSeenFeatures();
    NEW_FEATURES.forEach(({ id, elementId, badgeHostId }) => {
      if (seen.has(id)) return;
      const el = panel.querySelector(`#${elementId}`);
      if (!el) return;

      const badge = document.createElement("span");
      badge.className = "yt-new-badge";
      badge.dataset.newBadge = id;
      badge.textContent = "NEW";

      if (badgeHostId) {
        const host = panel.querySelector(`#${badgeHostId}`);
        if (!host) return;
        host.appendChild(badge);
      } else {
        const label = el.closest("label") || el.parentElement;
        if (!label) return;
        label.insertBefore(badge, el);
      }

      const dismiss = () => {
        badge.remove();
        _markFeatureSeen(id);
      };
      el.addEventListener("change", dismiss, { once: true });
      el.addEventListener("input",  dismiss, { once: true });
      el.addEventListener("click",  dismiss, { once: true });
    });
  }

  const _PANEL_SKIP_KEYS = new Set(["yt_comment_api_key", "ytPlayerSizeIndex", "ytLanguage"]);
  const _readPanelValue = (el) =>
    el.type === "checkbox" ? el.checked
      : el.type === "range" ? parseFloat(el.value)
      : el.value;
  const _collectPanelSettings = () => {
    const out = [];
    for (const k in DEFAULTS) {
      if (_PANEL_SKIP_KEYS.has(k)) continue;
      const el = document.getElementById(k);
      if (el) out.push([k, _readPanelValue(el)]);
    }
    return out;
  };

  function createControlPanel() {
    document.getElementById("yt-master-control-panel")?.remove();
    const p = document.createElement("div");
    p.id = "yt-master-control-panel";

    document.body.classList.add("yt-panel-open");

    const _mkResetBtn = (k) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.dataset.reset = k; btn.title = txt("reset"); btn.textContent = "↺";
      btn.style.cssText = "flex-shrink:0;background:none;border:1px solid #555;color:#888;border-radius:3px;padding:0 5px;font-size:10px;cursor:pointer;line-height:1.6;margin-left:4px;";
      return btn;
    };
    const _mkRow = (lbl, ...ctrlEls) => {
      const row = document.createElement("div");
      row.className = "yt-cp-row";
      const lblEl = document.createElement("span");
      lblEl.className = "yt-cp-lbl";
      if (typeof lbl === "string") lblEl.textContent = lbl; else lblEl.appendChild(lbl);
      const ctrl = document.createElement("div");
      ctrl.className = "yt-cp-ctrl";
      ctrlEls.forEach(el => ctrl.appendChild(el));
      row.appendChild(lblEl); row.appendChild(ctrl);
      return row;
    };
    const _mkRangeRow = (lbl, k, min, max) => {
      const input = document.createElement("input");
      input.type = "range"; input.id = k; input.min = min; input.max = max;
      input.step = max <= 1 ? "0.05" : "1";
      input.value = getCfg(k);
      input.style.cssText = "flex:1;min-width:0;";
      const valSpan = document.createElement("span");
      valSpan.id = "d_" + k;
      valSpan.style.cssText = "width:34px;text-align:right;flex-shrink:0;font-size:12px;";
      valSpan.textContent = getCfg(k);
      return _mkRow(lbl, input, valSpan, _mkResetBtn(k));
    };
    const _mkCheckRow = (lbl, k) => {
      const input = document.createElement("input");
      input.type = "checkbox"; input.id = k; input.checked = !!getCfg(k);
      const row = _mkRow(lbl, input, _mkResetBtn(k));
      row.style.alignItems = "center";
      row.querySelector(".yt-cp-ctrl").style.cssText = "display:flex;align-items:center;justify-content:flex-start;gap:8px;";
      return row;
    };
    const _mkColorRow = (lbl, k) => {
      const input = document.createElement("input");
      input.type = "color"; input.id = k; input.value = getCfg(k);
      input.style.cssText = "width:36px;height:24px;padding:0;border:1px solid #555;border-radius:4px;background:none;cursor:pointer;flex-shrink:0;";
      const row = _mkRow(lbl, input, _mkResetBtn(k));
      row.style.alignItems = "center";
      row.querySelector(".yt-cp-ctrl").style.cssText = "display:flex;align-items:center;justify-content:flex-start;gap:8px;";
      return row;
    };
    const _mkSelectRow = (lbl, k, optFn) => {
      const sel = document.createElement("select");
      sel.id = k;
      sel.style.cssText = "background:#333;color:white;border:1px solid #555;border-radius:4px;padding:2px 6px;flex:1;min-width:0;";
      optFn(sel);
      const row = _mkRow(lbl, sel, _mkResetBtn(k));
      row.style.alignItems = "center";
      row.querySelector(".yt-cp-ctrl").style.cssText = "display:flex;align-items:center;justify-content:flex-start;gap:6px;";
      return row;
    };
    const _mkSec = (t) => { const d = document.createElement("div"); d.className = "yt-cp-section"; d.textContent = t; return d; };

    const _cpStyle = document.createElement("style");
    _cpStyle.textContent = [
      "#yt-master-control-panel .yt-cp-section{font-size:11px;color:#888;margin:14px 0 8px;padding-top:10px;border-top:1px solid #383838;letter-spacing:0.04em;text-transform:uppercase;}",
      "#yt-master-control-panel .yt-cp-row{display:grid;grid-template-columns:1fr 1fr;gap:6px;align-items:center;margin-bottom:7px;}",
      "#yt-master-control-panel .yt-cp-lbl{font-size:12px;color:#ccc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}",
      "#yt-master-control-panel .yt-cp-ctrl{display:flex;align-items:center;gap:4px;}",
      "#yt-master-control-panel button[data-reset]:hover{color:#fff;border-color:#aaa;}",
    ].join("\n");
    p.appendChild(_cpStyle);

    const _cpH3 = document.createElement("h3");
    _cpH3.style.cssText = "margin:0 0 12px;color:#3ea6ff;border-bottom:1px solid #444;padding-bottom:10px;";
    _cpH3.textContent = txt("panel_title");
    p.appendChild(_cpH3);

    p.appendChild(_mkSelectRow("🌐 Language", "ytLanguage", (sel) => {
      SUPPORTED_LANGS.forEach(code => {
        const opt = document.createElement("option");
        opt.value = code;
        opt.textContent = `${LANG_FLAGS[code] || "🌐"} ${LANG_LABELS[code] || code}`;
        opt.selected = (getCfg("ytLanguage") === code);
        sel.appendChild(opt);
      });
    }));

    p.appendChild(_mkSec(txt("btn_settings")));
    p.appendChild(_mkRangeRow(txt("size"),    "ytThumbButtonSize", 16, 50));
    p.appendChild(_mkRangeRow(txt("font"),    "ytThumbFontSize",   10, 30));
    p.appendChild(_mkRangeRow(txt("opacity"), "ytThumbOpacity",    0.1, 1));
    const _cpRefreshNote = document.createElement("div");
    _cpRefreshNote.style.cssText = "font-size:10px;color:#555;margin:-4px 0 8px;";
    _cpRefreshNote.textContent = txt("refresh_note");
    p.appendChild(_cpRefreshNote);
    p.appendChild(_mkRangeRow(txt("spacing"),          "ytButtonSpacing",       0,   50));
    p.appendChild(_mkCheckRow(txt("always_visible"),   "ytButtonsAlwaysVisible"));
    p.appendChild(_mkCheckRow(txt("show_play_btn"),    "ytShowPlayBtn"));
    p.appendChild(_mkCheckRow(txt("show_comment_btn"), "ytShowCommentBtn"));

    p.appendChild(_mkSec(txt("player_settings")));
    const _cpPlayerHint = document.createElement("div");
    _cpPlayerHint.style.cssText = "font-size:11px;color:#666;margin-bottom:8px;";
    _cpPlayerHint.textContent = txt("player_side_hint");
    p.appendChild(_cpPlayerHint);
    p.appendChild(_mkRangeRow(txt("bg_density"),   "ytOverlayOpacity",     0.1, 1));
    p.appendChild(_mkRangeRow(txt("icon_size"),    "ytPopupSymbolSize",    10,  50));
    p.appendChild(_mkRangeRow(txt("icon_opacity"), "ytPopupSymbolOpacity", 0.1, 1));
    p.appendChild(_mkCheckRow(txt("btns_hover_only"), "ytPopupButtonsHoverOnly"));
    p.appendChild(_mkCheckRow(txt("end_screen"), "ytShowEndScreen"));
    p.appendChild(_mkCheckRow(txt("direct_player"), "ytDirectPlayer"));
    const _cpDirectHint = document.createElement("div");
    _cpDirectHint.style.cssText = "font-size:10px;color:#555;margin:-4px 0 8px;";
    _cpDirectHint.textContent = txt("direct_player_hint");
    p.appendChild(_cpDirectHint);

    const _cpSbSec = document.createElement("div");
    _cpSbSec.id = "yt-cp-sb-section";
    _cpSbSec.className = "yt-cp-section";
    _cpSbSec.textContent = "🛡️ " + txt("sponsorblock");
    p.appendChild(_cpSbSec);
    p.appendChild(_mkCheckRow(txt("sponsorblock_enable"), "ytSponsorBlockEnabled"));
    const _cpSbHint = document.createElement("div");
    _cpSbHint.style.cssText = "font-size:10px;color:#555;margin:-4px 0 8px;";
    _cpSbHint.textContent = txt("sponsorblock_hint");
    p.appendChild(_cpSbHint);
    p.appendChild(_mkCheckRow(txt("sponsorblock_notify"), "ytSponsorBlockNotify"));
    p.appendChild(_mkColorRow(txt("sponsorblock_marker_color"), "ytSponsorBlockMarkerColor"));
    const _cpSbColorHint = document.createElement("div");
    _cpSbColorHint.style.cssText = "font-size:10px;color:#555;margin:-4px 0 8px;";
    _cpSbColorHint.textContent = txt("sponsorblock_marker_color_hint");
    p.appendChild(_cpSbColorHint);

    const _cpTransSec = document.createElement("div");
    _cpTransSec.className = "yt-cp-section";
    _cpTransSec.textContent = "🎬 " + txt("transition_anim");
    p.appendChild(_cpTransSec);
    p.appendChild(_mkCheckRow(txt("transition_anim"), "ytTransitionEnabled"));

    const _cpTransEnabled = getCfg("ytTransitionEnabled");
    const _tsRow = document.createElement("div");
    _tsRow.id = "yt-trans-style-row";
    _tsRow.style.cssText = _cpTransEnabled ? "" : "opacity:0.4;pointer-events:none;";
    _tsRow.appendChild(_mkSelectRow(txt("transition_style"), "ytTransitionStyle", (sel) => {
      TRANSITION_STYLES.forEach(([val, key, emoji]) => {
        const opt = document.createElement("option");
        opt.value = val; opt.textContent = `${emoji} ${txt(key)}`; opt.selected = (getCfg("ytTransitionStyle") === val);
        sel.appendChild(opt);
      });
    }));
    p.appendChild(_tsRow);

    const _tdRow = document.createElement("div");
    _tdRow.id = "yt-trans-delay-row";
    _tdRow.style.cssText = _cpTransEnabled ? "" : "opacity:0.4;pointer-events:none;";
    _tdRow.appendChild(_mkRangeRow(txt("transition_delay"), "ytTransitionDelay", 400, 1500));
    p.appendChild(_tdRow);

    const _cpBtmRow = document.createElement("div");
    _cpBtmRow.style.cssText = "text-align:right;margin-top:16px;padding-top:12px;border-top:1px solid #383838;";
    const _cpResetBtn = document.createElement("button");
    _cpResetBtn.id = "yt-reset"; _cpResetBtn.textContent = txt("reset");
    _cpResetBtn.style.cssText = "background:#555;color:white;border:none;padding:6px 12px;border-radius:4px;margin-right:8px;cursor:pointer;";
    const _cpSaveBtn = document.createElement("button");
    _cpSaveBtn.id = "yt-save"; _cpSaveBtn.textContent = txt("save");
    _cpSaveBtn.style.cssText = "background:#3ea6ff;color:black;border:none;padding:6px 16px;border-radius:4px;cursor:pointer;font-weight:bold;";
    _cpBtmRow.appendChild(_cpResetBtn); _cpBtmRow.appendChild(_cpSaveBtn);
    p.appendChild(_cpBtmRow);
    const _cpCloseBtn = document.createElement("button");
    _cpCloseBtn.id = "yt-close"; _cpCloseBtn.textContent = "✖";
    _cpCloseBtn.style.cssText = "position:absolute;top:10px;right:10px;background:none;border:none;color:#aaa;font-size:18px;cursor:pointer;";
    p.appendChild(_cpCloseBtn);

    document.body.appendChild(p);
    _applyNewBadges(p);

    const applyRealTime = (k, v) => {
      const d = document.getElementById("d_" + k);
      if (d) d.textContent = v;

      if (["ytThumbButtonSize", "ytThumbFontSize", "ytThumbOpacity"].includes(k)) {
        document.querySelectorAll(".yt-preview-play-btn, .yt-preview-comment-btn").forEach(btn => {
          if (k === "ytThumbButtonSize") { btn.style.width = v + "px"; btn.style.height = v + "px"; }
          if (k === "ytThumbFontSize")   btn.style.fontSize = v + "px";
          if (k === "ytThumbOpacity")    btn.style.backgroundColor = `rgba(0,0,0,${v})`;
        });
      }

      const popup = document.getElementById("yt-preview-popup");
      if (popup) {
        if (k === "ytOverlayOpacity") popup.style.background = `rgba(0,0,0,${v})`;
        const ctrl = popup.querySelector("#yt-p-controls");
        if (ctrl) {
          if (k === "ytPopupSymbolSize") {
            ctrl.style.setProperty("--yt-cpp-btn", v + "px");
            applySize(ctrl.parentElement, popup._isShorts);
          }
          if (k === "ytPopupSymbolOpacity") ctrl.style.setProperty("--yt-cpp-btn-op", v);
        }
      }

      const mini = document.getElementById("yt-mini-player");
      if (mini) {
        if (k === "ytOverlayOpacity") mini.style.background = `rgba(0,0,0,${v})`;
      }
    };

    ["ytPopupButtonsHoverOnly", "ytShowEndScreen", "ytTransitionEnabled", "ytTransitionStyle"].forEach((key) => {
      p.querySelector(`#${key}`)?.addEventListener("change", (e) => {
        const el = e.target;
        GM_setValue(key, el.type === "checkbox" ? el.checked : el.value);
        const popup = document.getElementById("yt-preview-popup");
        if (popup) popup._syncQuickToggles?.();
        else if (key === "ytShowEndScreen") _applyEndScreen(null, el.checked);
      });
    });

    p.querySelectorAll("input[type=range]").forEach(i => {
      i.addEventListener("input", () => applyRealTime(i.id, i.value));
    });

    p.querySelectorAll("button[data-reset]").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const k = btn.dataset.reset;
        const def = DEFAULTS[k];
        if (def === undefined) return;
        const el = document.getElementById(k);
        if (!el) return;
        if (el.type === "checkbox") {
          el.checked = def;
          el.dispatchEvent(new Event("change", { bubbles: true }));
        } else if (el.type === "range") {
          el.value = def;
          applyRealTime(k, def);
        } else {
          el.value = def;
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }
      });
    });

    const transCheck = document.getElementById("ytTransitionEnabled");
    const transStyleRow = document.getElementById("yt-trans-style-row");
    const transDelayRow = document.getElementById("yt-trans-delay-row");
    if (transCheck) {
      const syncTransRow = () => {
        const on = transCheck.checked;
        [transStyleRow, transDelayRow].forEach(row => {
          if (!row) return;
          row.style.opacity = on ? "1" : "0.4";
          row.style.pointerEvents = on ? "auto" : "none";
        });
      };
      transCheck.addEventListener("change", syncTransRow);
    }

    const langSelect = document.getElementById("ytLanguage");
    if (langSelect) {
      langSelect.addEventListener("change", (e) => {
        const targetLang = e.target.value;
        if (targetLang === currentLang) return;

        for (const [k, v] of _collectPanelSettings()) GM_setValue(k, v);

        showLangSwitchDialog(
          targetLang,
          () => {},
          () => { langSelect.value = currentLang; },
        );
      });
    }

    p.querySelector("#yt-close").onclick = (e) => {
      e.stopPropagation();
      document.body.classList.remove("yt-panel-open");
      p.remove();
    };

    p.querySelector("#yt-reset").onclick = (e) => {
      e.stopPropagation();
      showResetDialog(!!API_KEY, (deleteApiKey) => {
        for (let k in DEFAULTS) {
          if (k === "ytLanguage" || k === "ytPlayerSizeIndex") continue;
          if (k === "yt_comment_api_key" && !deleteApiKey) continue;
          GM_setValue(k, DEFAULTS[k]);
        }
        location.reload();
      });
    };

    p.querySelector("#yt-save").onclick = async (e) => {
      e.stopPropagation();

      const saveBtn = p.querySelector("#yt-save");
      saveBtn.disabled = true;
      saveBtn.textContent = "⏳ ...";
      saveBtn.style.opacity = "0.7";

      const writes = _collectPanelSettings().map(([k, v]) => Promise.resolve(GM_setValue(k, v)));
      await Promise.all(writes);

      saveBtn.textContent = txt("save_done");
      saveBtn.style.background = "#22bb55";
      saveBtn.style.opacity = "1";

      let countdown = 2;
      const countEl = document.createElement("span");
      countEl.style.cssText = "font-size:11px;color:#aaa;margin-left:8px;";
      countEl.textContent = txtF("save_countdown", { n: countdown });
      saveBtn.after(countEl);

      const tick = setInterval(() => {
        countdown--;
        countEl.textContent = txtF("save_countdown", { n: countdown });
        if (countdown <= 0) {
          clearInterval(tick);
          window.location.reload();
        }
      }, 1000);
    };
  }

  let _miniPlayerDragAbort = null;

  function showMiniPlayer(videoId) {
    const MINI_ID = "yt-mini-player";

    const existing = document.getElementById(MINI_ID);
    if (existing) {
      if (existing.dataset.vid === videoId) return;
      existing.querySelector("iframe").src = "about:blank";
      if (_miniPlayerDragAbort) {
        _miniPlayerDragAbort.abort();
        _miniPlayerDragAbort = null;
      }
      existing.remove();
    }

    const mini = document.createElement("div");
    mini.id = MINI_ID;
    mini.dataset.vid = videoId;
    mini.style.cssText = `
      position: fixed; top: 70px; right: 20px;
      width: 320px; height: 180px;
      background: transparent; border: 2px solid #555;
      border-radius: 10px; box-shadow: 0 4px 24px rgba(0,0,0,0.8);
      z-index: ${Z.mini}; overflow: hidden;
      transition: box-shadow 0.15s;
    `;

    const handle = document.createElement("div");
    handle.style.cssText = `
      position: absolute; top: 0; left: 0; right: 0; height: 32px;
      background: linear-gradient(180deg, rgba(0,0,0,0.75) 0%, rgba(0,0,0,0) 100%);
      display: flex; align-items: center; justify-content: space-between;
      padding: 0 8px; cursor: grab; user-select: none;
      opacity: ${IS_TOUCH ? "1" : "0"}; transition: opacity 0.2s; z-index: 10;
    `;
    if (!IS_TOUCH) {
      mini.addEventListener("mouseenter", () => { handle.style.opacity = "1"; });
      mini.addEventListener("mouseleave", () => { if (!isDragging) handle.style.opacity = "0"; });
    }

    const handleLeft = document.createElement("span");
    handleLeft.style.cssText = "display:flex; align-items:center; flex:1; min-width:0;";

    const gripIcon = document.createElement("span");
    gripIcon.textContent = "⠿⠿";
    gripIcon.style.cssText = "letter-spacing:2px; color:#555; font-size:10px; flex-shrink:0;";

    handleLeft.appendChild(gripIcon);

    const rightBtns = document.createElement("div");
    rightBtns.style.cssText = "display:flex; align-items:center; gap:4px; flex-shrink:0;";

    const btnBaseCSS = `
      color: #888; font-size: 13px; cursor: pointer; padding: 2px 5px;
      border-radius: 4px; line-height: 1; flex-shrink: 0;
      transition: color 0.15s, background 0.15s; user-select: none;
    `;

    const copyBtn = document.createElement("div");
    copyBtn.title = txt("copy_url");
    copyBtn.style.cssText = btnBaseCSS + "display:flex; align-items:center; justify-content:center; width:20px; height:20px;";
    setHTML(copyBtn, `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24"
      fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect x="8" y="8" width="13" height="13" rx="2"/>
      <path d="M3 16V5a2 2 0 0 1 2-2h9"/>
    </svg>`);
    copyBtn.onmouseenter = () => { copyBtn.style.color = "#fff"; copyBtn.style.background = "rgba(62,166,255,0.3)"; };
    copyBtn.onmouseleave = () => { copyBtn.style.color = "#888"; copyBtn.style.background = "transparent"; };
    const svgSnapshot = copyBtn.innerHTML;
    copyBtn.onclick = (e) => {
      e.stopPropagation();
      const url = `https://www.youtube.com/watch?v=${videoId}`;
      navigator.clipboard.writeText(url).then(() => {
        setHTML(copyBtn, "✓");
        copyBtn.style.color = "#4caf50";
        setTimeout(() => { setHTML(copyBtn, svgSnapshot); copyBtn.style.color = "#888"; }, 1500);
      }).catch(() => {
        const ta = document.createElement("textarea");
        ta.value = url; ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.appendChild(ta); ta.select();
        document.execCommand("copy");
        ta.remove();
        setHTML(copyBtn, "✓");
        copyBtn.style.color = "#4caf50";
        setTimeout(() => { setHTML(copyBtn, svgSnapshot); copyBtn.style.color = "#888"; }, 1500);
      });
    };

    const closeBtn = document.createElement("div");
    closeBtn.textContent = "✖";
    closeBtn.style.cssText = btnBaseCSS;
    closeBtn.onmouseenter = () => { closeBtn.style.color = "#fff"; closeBtn.style.background = "rgba(200,0,0,0.7)"; };
    closeBtn.onmouseleave = () => { closeBtn.style.color = "#888"; closeBtn.style.background = "transparent"; };
    const dragAbort = new AbortController();
    const { signal } = dragAbort;
    _miniPlayerDragAbort = dragAbort;
    let isDragging = false, ox = 0, oy = 0;

    closeBtn.onclick = (e) => {
      e.stopPropagation();
      mini.querySelector("iframe").src = "about:blank";
      dragAbort.abort();
      _miniPlayerDragAbort = null;
      mini.remove();
    };

    rightBtns.appendChild(copyBtn);

    rightBtns.appendChild(closeBtn);

    handle.appendChild(handleLeft);
    handle.appendChild(rightBtns);

    const iframe = document.createElement("iframe");
    iframe.style.cssText = `
        position:absolute;top:0;left:0;
        width:100%;height:100%;border:none;
        opacity: 0; transition: opacity 0.4s ease;
    `;
    iframe.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture; accelerometer; gyroscope; clipboard-write";
    iframe.name = "ytcpp-own-player";

    iframe.src = buildEmbedUrl(videoId, false);
    iframe.onload = () => {
      iframe.style.opacity = "1";
    };

    mini.appendChild(iframe);
    mini.appendChild(handle);
    document.body.appendChild(mini);

    const _dragXY = (e) => {
      const t = e.touches && e.touches[0] || e.changedTouches && e.changedTouches[0];
      return t ? { x: t.clientX, y: t.clientY } : { x: e.clientX, y: e.clientY };
    };

    const onDragStart = (e) => {
      if (rightBtns.contains(e.target)) return;
      isDragging = true;
      const r = mini.getBoundingClientRect();
      const { x, y } = _dragXY(e);
      ox = x - r.left;
      oy = y - r.top;
      handle.style.cursor = "grabbing";
      mini.style.boxShadow = "0 8px 32px rgba(0,0,0,0.95)";
      e.preventDefault();
    };
    handle.addEventListener("mousedown", onDragStart);
    if (IS_TOUCH) handle.addEventListener("touchstart", onDragStart, { signal });

    const onDragMove = (e) => {
      if (!isDragging) return;
      const { x, y } = _dragXY(e);
      const maxX = window.innerWidth  - mini.offsetWidth;
      const maxY = window.innerHeight - mini.offsetHeight;
      mini.style.left  = Math.min(maxX, Math.max(0, x - ox)) + "px";
      mini.style.top   = Math.min(maxY, Math.max(0, y - oy)) + "px";
      mini.style.right = "auto";
    };
    document.addEventListener("mousemove", onDragMove, { signal });
    if (IS_TOUCH) document.addEventListener("touchmove", onDragMove, { signal, passive: true });

    const onDragEnd = () => {
      if (!isDragging) return;
      isDragging = false;
      handle.style.cursor = "grab";
      mini.style.boxShadow = "0 4px 24px rgba(0,0,0,0.8)";
      if (!IS_TOUCH && !mini.matches(":hover")) handle.style.opacity = "0";
    };
    document.addEventListener("mouseup", onDragEnd, { signal });
    if (IS_TOUCH) {
      document.addEventListener("touchend", onDragEnd, { signal });
      document.addEventListener("touchcancel", onDragEnd, { signal });
    }

    window.addEventListener("pagehide", (e) => { if (!e.persisted) dragAbort.abort(); }, { signal });
  }

  (function installBodyReplaceGuard() {
    const htmlEl = document.documentElement;
    if (!htmlEl) return;

    const bodyGuardObserver = new MutationObserver(() => {
      const mini = document.getElementById("yt-mini-player");
      if (mini && !document.body.contains(mini)) {
        document.body.appendChild(mini);
        console.log("🔄 yt-mini-player re-attached after body replacement");
      }
    });
    CleanupManager.addObserver(bodyGuardObserver);
    bodyGuardObserver.observe(htmlEl, { childList: true });
  })();

  function showComments(videoId, shorts = false) {
    if (!API_KEY) {
      showApiKeyPrompt(videoId);
      return;
    }

    if (currentAbortController) {
      currentAbortController.abort();
      currentAbortController = null;
    }

    document.getElementById("yt-comment-overlay")?.remove();
    const overlay = document.createElement("div");
    overlay.id = "yt-comment-overlay";
    overlay.tabIndex = -1;
    overlay.style.cssText = `
          position:fixed; top:0; left:0; width:100vw; height:100vh;
          background:rgba(0,0,0,0.85); z-index:999999;
          display:flex; justify-content:center; align-items:center; outline:none;
      `;

    const closeComments = () => {
      if (currentAbortController) currentAbortController.abort();
      overlay.remove();
    };

    overlay.onclick = (e) => {
      if (e.target === overlay) closeComments();
    };
    overlay.onkeydown = (e) => {
      if (e.key === "Escape") closeComments();
    };

    const box = document.createElement("div");
    box.id = "yt-comment-box";
    box.style.cssText = `
          width:min(90vw, 800px); min-height:200px; max-height:90vh;
          background:#181818; color:#fff; font-size:16px; padding:16px;
          overflow-y:auto; border-radius:12px;
          box-shadow:0 0 40px rgba(0,0,0,0.8);
          display:flex; flex-direction:column;
      `;
    box.onclick = (e) => e.stopPropagation();

    const topBar = document.createElement("div");
    topBar.style.cssText = `
          display:flex; justify-content:space-between; align-items:center;
          margin-bottom:12px; flex-wrap:wrap; gap:8px;
      `;

    const controls = document.createElement("div");
    controls.style.cssText = `
          display:flex; align-items:center; gap:8px; font-size:14px;
          flex-grow:1; flex-wrap:wrap;
      `;

    const _mkLabel = (textKey, child) => {
      const lbl = document.createElement("label");
      lbl.appendChild(document.createTextNode(txt(textKey) + " "));
      lbl.appendChild(child);
      return lbl;
    };
    const _mkSelect = (id) => {
      const sel = document.createElement("select");
      sel.id = id;
      sel.className = "common-control";
      return sel;
    };
    const _mkOpt = (value, text) => {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = text;
      return opt;
    };
    const _mkOptGroup = (label, entries) => {
      const grp = document.createElement("optgroup");
      grp.label = label;
      entries.forEach(([v, t]) => grp.appendChild(_mkOpt(v, t)));
      return grp;
    };

    const orderSel = _mkSelect("c_order");
    orderSel.appendChild(_mkOpt("relevance", txt("c_relevance")));
    orderSel.appendChild(_mkOpt("time",      txt("c_time")));
    controls.appendChild(_mkLabel("c_sort", orderSel));

    const countSel = _mkSelect("c_count");
    [100, 300, 500, 800].forEach(n => countSel.appendChild(_mkOpt(String(n), String(n))));
    controls.appendChild(_mkLabel("c_count", countSel));

    const langSel = _mkSelect("c_lang");
    langSel.appendChild(_mkOpt("", txt("c_trans")));
    langSel.appendChild(_mkOptGroup("── East Asia ──",        [["zh-TW","繁體中文"],["zh-CN","简体中文"],["ja","日本語"],["ko","한국어"],["mn","Монгол"]]));
    langSel.appendChild(_mkOptGroup("── Southeast Asia ──",   [["th","ภาษาไทย"],["vi","Tiếng Việt"],["id","Bahasa Indonesia"],["ms","Bahasa Melayu"],["tl","Filipino"],["km","ភាសាខ្មែរ"],["lo","ພາສາລາວ"],["my","မြန်မာဘာသာ"]]));
    langSel.appendChild(_mkOptGroup("── South Asia ──",       [["hi","हिन्दी"],["bn","বাংলা"],["ur","اردو"],["ne","नेपाली"],["si","සිංහල"]]));
    langSel.appendChild(_mkOptGroup("── Western Europe ──",   [["en","English"],["fr","Français"],["de","Deutsch"],["es","Español"],["pt","Português"],["it","Italiano"],["nl","Nederlands"],["ca","Català"]]));
    langSel.appendChild(_mkOptGroup("── Northern Europe ──",  [["sv","Svenska"],["no","Norsk"],["da","Dansk"],["fi","Suomi"],["is","Íslenska"]]));
    langSel.appendChild(_mkOptGroup("── Eastern Europe ──",   [["ru","Русский"],["uk","Українська"],["pl","Polski"],["cs","Čeština"],["sk","Slovenčina"],["hu","Magyar"],["ro","Română"],["bg","Български"],["hr","Hrvatski"],["sr","Српски"],["sl","Slovenščina"],["lt","Lietuvių"],["lv","Latviešu"],["et","Eesti"],["mk","Македонски"],["sq","Shqip"],["mt","Malti"]]));
    langSel.appendChild(_mkOptGroup("── Southern Europe ──",  [["el","Ελληνικά"]]));
    langSel.appendChild(_mkOptGroup("── Middle East / West Asia ──", [["ar","العربية"],["he","עברית"],["fa","فارسی"],["tr","Türkçe"],["az","Azərbaycan"],["ka","ქართული"],["hy","Հայերեն"]]));
    langSel.appendChild(_mkOptGroup("── Central Asia ──",     [["kk","Қазақша"],["uz","Oʻzbekcha"]]));
    langSel.appendChild(_mkOptGroup("── Africa ──",           [["sw","Kiswahili"],["af","Afrikaans"],["am","አማርኛ"],["yo","Yorùbá"],["ha","Hausa"],["zu","isiZulu"]]));
    const langLabel = document.createElement("label");
    langLabel.appendChild(document.createTextNode("🌐 "));
    langLabel.appendChild(langSel);
    controls.appendChild(langLabel);

    const searchInput = document.createElement("input");
    searchInput.id = "c_search";
    searchInput.type = "text";
    searchInput.placeholder = txt("c_search");
    searchInput.className = "common-control";
    searchInput.style.width = "120px";
    controls.appendChild(searchInput);
    prependTopLangs(controls.querySelector("#c_lang"));

    const btnGroup = document.createElement("div");
    btnGroup.style.display = "flex";
    btnGroup.style.gap = "8px";

    const playBtn = document.createElement("button");
    playBtn.className = "yt-comment-btn-hover";
    playBtn.textContent = txt("mini_play");
    playBtn.style.cssText = `
          font-size:14px; border:none; background:#3ea6ff; color:#000;
          padding:4px 12px; border-radius:4px; cursor:pointer;
          font-weight:bold; transition:0.2s;
      `;
    playBtn.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      showMiniPlayer(videoId);
    };

    const apiBtn = document.createElement("button");
    apiBtn.className = "yt-comment-btn-hover";
    apiBtn.textContent = txt("c_api");
    apiBtn.style.cssText = `
          font-size:14px; border:none; background:#333; color:#fff;
          padding:4px 8px; border-radius:4px; cursor:pointer; transition:0.2s;
      `;
    apiBtn.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      showApiKeyPrompt(videoId);
    };

    const closeBtn = document.createElement("button");
    closeBtn.textContent = "✖";
    closeBtn.style.cssText = `
          font-size:18px; border:none; background:transparent;
          color:#aaa; cursor:pointer; margin-left:8px;
      `;
    closeBtn.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      closeComments();
    };

    btnGroup.append(playBtn, apiBtn, closeBtn);
    topBar.append(controls, btnGroup);

    const titleBar = document.createElement("div");
    titleBar.style.cssText = `
          display:flex; justify-content:space-between; align-items:center;
          margin-bottom:12px; padding-bottom:8px; border-bottom:1px solid #333;
      `;
    const titleText = document.createElement("div");
    titleText.style.cssText = "font-size:18px; font-weight:bold;";
    titleText.textContent = txt("c_preview");
    titleBar.appendChild(titleText);

    const pageControls = document.createElement("div");
    pageControls.style.cssText = "display:flex; gap:8px;";
    const prevBtn = document.createElement("button");
    prevBtn.textContent = "⬅";
    prevBtn.disabled = true;
    const nextBtn = document.createElement("button");
    nextBtn.textContent = "➡";
    nextBtn.disabled = true;

    [prevBtn, nextBtn].forEach((b) => {
      b.style.cssText = `
              padding:2px 10px; border-radius:4px; border:none;
              cursor:pointer; background:#333; color:#fff;
          `;
    });
    pageControls.append(prevBtn, nextBtn);
    titleBar.appendChild(pageControls);

    const content = document.createElement("div");
    content.id = "c_content";
    content.style.cssText = "flex-grow:1; overflow-y:auto; min-height:200px;";

    box.append(topBar, titleBar, content);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
    overlay.focus();

    let allComments = [];
    let pageToken = "";
    let nextPageToken = "";
    let prevStack = [];
    let _searchDebounce = null;

    const syncPager = (busy) => {
      prevBtn.disabled = busy || prevStack.length === 0;
      nextBtn.disabled = busy || !nextPageToken;
      prevBtn.style.opacity = prevBtn.disabled ? 0.5 : 1;
      nextBtn.style.opacity = nextBtn.disabled ? 0.5 : 1;
    };

    let loadSeq = 0;

    const load = (pt = "") => {
      const seq = ++loadSeq;
      setHTML(content, "");
      const loadDiv = document.createElement("div");
      loadDiv.style.cssText = "text-align:center;color:#aaa;padding:20px;";
      loadDiv.textContent = txt("c_loading");
      content.appendChild(loadDiv);
      pageToken = pt;
      nextPageToken = "";
      syncPager(true);
      const order = document.getElementById("c_order").value;
      const max = document.getElementById("c_count").value;
      const isCurrent = () => seq === loadSeq && overlay.isConnected;

      fetchComments(videoId, order, parseInt(max), pt, isCurrent, (data, error, next) => {
        nextPageToken = next || "";
        syncPager(false);
        setHTML(content, "");
        if (error) {
          const errDiv = document.createElement("div");
          errDiv.style.color = "#f66";
          errDiv.textContent = cleanHTML(error.message);
          content.appendChild(errDiv);
          return;
        }
        if (!data.length) {
          const emptyDiv = document.createElement("div");
          emptyDiv.style.cssText = "text-align:center;color:#aaa;";
          emptyDiv.textContent = txt("c_no_comments");
          content.appendChild(emptyDiv);
          return;
        }
        allComments = data;
        render(data);
      });
    };

    const render = (list) => {
      setHTML(content, "");
      list.forEach((c) => {
        const div = document.createElement("div");
        div.style.cssText = "border-bottom:1px solid #333; padding:10px 0;";

        const authorDiv = document.createElement("div");
        authorDiv.style.cssText = "color:#aaa;font-size:12px;margin-bottom:4px;";
        authorDiv.textContent = c.author;

        const textDiv = document.createElement("div");
        textDiv.className = "c_text";
        textDiv.style.cssText = "line-height:1.4;white-space:pre-wrap;";
        textDiv.textContent = cleanHTML(c.text);

        const likeDiv = document.createElement("div");
        likeDiv.style.cssText = "color:#3ea6ff;font-size:12px;margin-top:4px;";
        likeDiv.textContent = `👍 ${c.likeCount}`;

        div.appendChild(authorDiv);
        div.appendChild(textDiv);
        div.appendChild(likeDiv);
        content.appendChild(div);
      });
      const lang = document.getElementById("c_lang").value;
      if (lang) translateAll(content, lang);
    };

    const fetchComments = (vid, order, target, pt, isCurrent, cb) => {
      let acc = [];
      let localPt = pt;
      const fetchPage = () => {
        const url = `${COMMENT_API}?part=snippet&videoId=${vid}&maxResults=${Math.min(target - acc.length, 100)}&order=${order}&key=${encodeURIComponent(API_KEY)}${localPt ? `&pageToken=${encodeURIComponent(localPt)}` : ""}`;
        GM_xmlhttpRequest({
          method: "GET",
          url,
          onload: (res) => {
            if (!isCurrent()) return;
            try {
              const json = JSON.parse(res.responseText);
              if (json.error) {
                cb([], { message: json.error?.message || txt("c_err_net") });
                return;
              }
              const items =
                json.items?.map((i) => {
                  const s = i.snippet.topLevelComment.snippet;
                  return {
                    text: s.textDisplay,
                    plain: s.textOriginal,
                    likeCount: s.likeCount,
                    author: s.authorDisplayName,
                  };
                }) || [];
              acc.push(...items);
              localPt = json.nextPageToken || "";
              if (acc.length >= target || !localPt) {
                cb(acc.slice(0, target), null, localPt);
              } else {
                fetchPage();
              }
            } catch (e) {
              cb([], { message: txt("c_err_parse") });
            }
          },
          onerror: (res) => {
            const reason = String(res?.error || res?.statusText || "no detail")
              .split(API_KEY).join("***")
              .split(encodeURIComponent(API_KEY)).join("***");
            console.warn("[YTP] comment request failed:", res?.status, reason);
            if (!isCurrent()) return;
            cb([], { message: `${txt("c_err_net")} (status ${res?.status ?? "?"}: ${reason})` });
          },
        });
      };
      fetchPage();
    };

    document.getElementById("c_order").onchange = () => {
      prevStack = [];
      pageToken = "";
      nextPageToken = "";
      load();
    };

    document.getElementById("c_count").onchange = () => {
      prevStack = [];
      pageToken = "";
      nextPageToken = "";
      load();
    };

    document.getElementById("c_lang").onchange = () => {
      if (currentAbortController) {
        currentAbortController.abort();
      }
      const sel  = document.getElementById("c_lang");
      const lang = sel.value;
      if (lang) {
        bumpLangHit(lang);
        prependTopLangs(sel);
      }
      translateAll(content, lang);
    };

    document.getElementById("c_search").oninput = (e) => {
      const k = e.target.value.toLowerCase();
      clearTimeout(_searchDebounce);
      _searchDebounce = setTimeout(() => {
        render(
          allComments.filter((c) => {
            if (c._search === undefined) {
              c._search = (cleanHTML(c.text) + "\n" + (c.plain || "")).toLowerCase();
            }
            return c._search.includes(k);
          }),
        );
      }, 250);
    };

    prevBtn.onclick = () => {
      if (prevStack.length) {
        nextPageToken = pageToken;
        const p = prevStack.pop();
        load(p);
      }
    };

    nextBtn.onclick = () => {
      if (nextPageToken) {
        prevStack.push(pageToken);
        load(nextPageToken);
      }
    };

    load();
  }

  function cleanHTML(text) {
    try {
      const html = _ttPolicy ? _ttPolicy.createHTML(text) : text;
      const doc = new DOMParser().parseFromString(html, "text/html");
      return doc.body.textContent || "";
    } catch (_) {
      return text.replace(/<[^>]*>/g, "");
    }
  }

  const _translationCache = new Map();
  const TRANSLATION_CACHE_MAX = 2000;

  function translateAll(container, lang) {
    container.querySelectorAll(".translated-text").forEach((el) => el.remove());

    if (!lang) {
      if (currentAbortController) {
        currentAbortController.abort();
        currentAbortController = null;
      }
      return;
    }

    if (!LANG_LABEL_MAP[lang]) return;

    if (currentAbortController) {
      currentAbortController.abort();
    }
    currentAbortController = new AbortController();
    const signal = currentAbortController.signal;

    const nodes = container.querySelectorAll(".c_text");
    if (nodes.length === 0) return;

    const translateOne = async (node) => {
      const text = node.textContent;
      if (!text.trim()) return;

      try {
        const cacheKey = `${lang}\n${text}`;
        let translated = _translationCache.get(cacheKey);
        if (translated === undefined) {
          const res = await fetch(
            `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(text)}`,
            { signal },
          );

          if (!res.ok) throw new Error(`HTTP ${res.status}`);

          const json = await res.json();
          if (!json || !Array.isArray(json[0])) {
            throw new Error("Invalid response");
          }

          translated = json[0].map((x) => x[0]).join("");
          if (_translationCache.size >= TRANSLATION_CACHE_MAX) _translationCache.clear();
          _translationCache.set(cacheKey, translated);
        }
        if (translated === text) return;

        if (signal.aborted) return;

        const translatedDiv = document.createElement("div");
        translatedDiv.textContent = translated;
        translatedDiv.style.cssText = `
                    background:black; color:yellow; padding:4px;
                    margin-top:2px; border-radius:4px;
                    user-select: text; cursor: text;
                `;
        translatedDiv.className = "translated-text";
        node.parentNode?.insertBefore(translatedDiv, node.nextSibling);
      } catch (error) {
        if (error.name === "AbortError") return;
        console.error("Translation error:", error);
      }
    };

    const TRANSLATE_CONCURRENCY = 6;
    const list = Array.from(nodes);
    let nextIdx = 0;
    const worker = async () => {
      while (nextIdx < list.length && !signal.aborted) {
        await translateOne(list[nextIdx++]);
      }
    };
    Promise.allSettled(
      Array.from({ length: Math.min(TRANSLATE_CONCURRENCY, list.length) }, worker),
    ).catch(console.error);
  }

  function showApiKeyPrompt(vid) {
    const overlay = document.createElement("div");
    overlay.style.cssText = `
          position:fixed;top:0;left:0;width:100vw;height:100vh;
          background:rgba(0,0,0,0.9);z-index:${Z.dialog};
          display:flex;justify-content:center;align-items:center;
      `;
    overlay.onclick = (e) => {
      if (e.target === overlay) {
        overlay.remove();
      }
    };

    const box = document.createElement("div");
    box.style.cssText = `
          width:400px;background:#222;color:white;padding:20px;
          border-radius:8px;text-align:center;
          box-shadow:0 0 20px rgba(0,0,0,0.5);
      `;
    box.onclick = (e) => e.stopPropagation();

    const _h3 = document.createElement("h3");
    _h3.style.marginTop = "0";
    _h3.textContent = txt("api_title");

    const _p = document.createElement("p");
    _p.style.cssText = "color:#aaa;font-size:14px;";
    _p.textContent = txt("api_desc");

    const _inputWrap = document.createElement("div");
    _inputWrap.style.cssText = "position:relative;width:90%;margin:10px auto;";

    const _input = document.createElement("input");
    _input.type = "password";
    _input.id = "k_input";
    _input.placeholder = "API Key";
    _input.autocomplete = "off";
    _input.spellcheck = false;
    _input.setAttribute("autocapitalize", "off");
    _input.setAttribute("data-lpignore", "true");
    _input.setAttribute("data-1p-ignore", "true");
    _input.style.cssText = "width:100%;box-sizing:border-box;padding:8px 36px 8px 8px;margin:0;background:#111;border:1px solid #444;color:white;";

    const _SVG_NS = "http://www.w3.org/2000/svg";
    const _mkEyeSvg = (crossed) => {
      const svg = document.createElementNS(_SVG_NS, "svg");
      for (const [k, v] of Object.entries({
        viewBox: "0 0 24 24", width: "18", height: "18", fill: "none", stroke: "currentColor",
        "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
      })) svg.setAttribute(k, v);
      const add = (tag, attrs) => {
        const el = document.createElementNS(_SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
        svg.appendChild(el);
      };
      if (crossed) {
        add("path", { d: "M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" });
        add("line", { x1: "1", y1: "1", x2: "23", y2: "23" });
      } else {
        add("path", { d: "M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" });
        add("circle", { cx: "12", cy: "12", r: "3" });
      }
      return svg;
    };

    const _eyeBtn = document.createElement("button");
    _eyeBtn.type = "button";
    _eyeBtn.id = "k_eye";
    _eyeBtn.style.cssText = `
          position:absolute;right:4px;top:50%;transform:translateY(-50%);
          width:28px;height:28px;padding:0;display:flex;align-items:center;justify-content:center;
          background:transparent;border:none;border-radius:4px;color:#aaa;cursor:pointer;
      `;
    _eyeBtn.onmouseenter = () => { _eyeBtn.style.color = "#fff"; };
    _eyeBtn.onmouseleave = () => { _eyeBtn.style.color = "#aaa"; };
    _eyeBtn.onmousedown = (e) => e.preventDefault();
    let _revealed = false;
    const _syncEye = () => {
      _input.type = _revealed ? "text" : "password";
      const label = txt(_revealed ? "api_hide" : "api_show");
      _eyeBtn.setAttribute("aria-label", label);
      _eyeBtn.title = label;
      _eyeBtn.setAttribute("aria-pressed", String(_revealed));
      _eyeBtn.textContent = "";
      _eyeBtn.appendChild(_mkEyeSvg(_revealed));
    };
    _eyeBtn.onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      _revealed = !_revealed;
      _syncEye();
    };
    _syncEye();

    _inputWrap.appendChild(_input);
    _inputWrap.appendChild(_eyeBtn);

    const _btnRow = document.createElement("div");
    _btnRow.style.cssText = "display:flex;justify-content:center;gap:10px;";

    const _kSave = document.createElement("button");
    _kSave.id = "k_save";
    _kSave.textContent = txt("save");
    _kSave.style.cssText = "background:#3ea6ff;color:black;border:none;padding:6px 16px;border-radius:4px;cursor:pointer;";

    const _kDel = document.createElement("button");
    _kDel.id = "k_del";
    _kDel.textContent = txt("api_del");
    _kDel.style.cssText = "background:#444;color:white;border:none;padding:6px 16px;border-radius:4px;cursor:pointer;";

    _btnRow.appendChild(_kSave);
    _btnRow.appendChild(_kDel);

    const _linkRow = document.createElement("div");
    _linkRow.style.cssText = "margin-top:15px;font-size:12px;";
    const _link = document.createElement("a");
    _link.href = "https://console.cloud.google.com/apis/credentials";
    _link.target = "_blank";
    _link.style.color = "#0f9d58";
    _link.textContent = txt("api_apply");
    _linkRow.appendChild(_link);

    box.appendChild(_h3);
    box.appendChild(_p);
    box.appendChild(_inputWrap);
    box.appendChild(_btnRow);
    box.appendChild(_linkRow);

    box.querySelector("#k_input").value = API_KEY || "";
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    box.querySelector("#k_save").onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      const k = box.querySelector("#k_input").value.trim();
      if (k) {
        API_KEY = k;
        GM_setValue("yt_comment_api_key", k);
        overlay.remove();
        if (vid) showComments(vid);
      }
    };

    box.querySelector("#k_del").onclick = (e) => {
      e.stopPropagation();
      e.preventDefault();
      API_KEY = "";
      GM_setValue("yt_comment_api_key", "");
      overlay.remove();
      alert(txt("api_deleted_msg"));
    };
  }

  function initButtons() {
    const onSearch = window.location.pathname === "/results";
    const targets =
      "ytd-thumbnail, ytd-rich-item-renderer, ytd-video-renderer, ytd-grid-video-renderer, ytd-compact-video-renderer";

    document.querySelectorAll(targets).forEach((el) => {
      let container;
      if (!onSearch) {
        container = el.querySelector("ytd-thumbnail") || el;
      } else {
        const card = el.closest("ytd-video-renderer");
        if (!card) return;
        container = card.querySelector("ytd-thumbnail") || card;
      }
      if (container.dataset.previewReady) return;

      const anchor = el.querySelector(_SFX_ANCHOR_SEL);
      if (!anchor) return;
      if (container.offsetWidth > 0) addButtons(container, anchor);
    });

    document.querySelectorAll("yt-lockup-view-model yt-thumbnail-view-model").forEach((thumb) => {
      if (thumb.dataset.previewReady) return;
      const anchor = _lockupAnchor(thumb);
      if (anchor && thumb.offsetWidth > 0) addButtons(thumb, anchor);
    });
  }

  function addResourceHints() {
    const domains = [
      "https://www.youtube.com",
      "https://i.ytimg.com",
      "https://googlevideo.com",
    ];
    const head = document.head || document.documentElement;

    domains.forEach((d) => {
      if (!head.querySelector(`link[rel="preconnect"][href="${d}"]`)) {
        const l = document.createElement("link");
        l.rel = "preconnect";
        l.href = d;
        l.crossOrigin = "anonymous";
        head.appendChild(l);
      }
    });

    domains.forEach((d) => {
      if (!head.querySelector(`link[rel="dns-prefetch"][href="${d}"]`)) {
        const l = document.createElement("link");
        l.rel = "dns-prefetch";
        l.href = d;
        head.appendChild(l);
      }
    });
  }

  addResourceHints();

  let _initDebounce = null;
  const _debouncedInitButtons = () => {
    clearTimeout(_initDebounce);
    _initDebounce = setTimeout(initButtons, 250);
  };

  const observer = new MutationObserver(_debouncedInitButtons);
  CleanupManager.addObserver(observer);
  observer.observe(document.body, { childList: true, subtree: true });

  const _pauseObserver  = () => observer.disconnect();
  const _resumeObserver = () => observer.observe(document.body, { childList: true, subtree: true });

  CleanupManager.addListener(window, "yt-navigate-finish", initButtons);
  setTimeout(initButtons, 1000);
})();