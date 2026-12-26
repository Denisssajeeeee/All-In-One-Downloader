(() => {
  "use strict";

  const APIS = [
    {
      name: "aio",
      url: (u) => `https://apiii-xrina.my.id/download/aio?url=${encodeURIComponent(u)}`,
    },
    {
      name: "aio2",
      url: (u) => `https://apiii-xrina.my.id/download/aio2?url=${encodeURIComponent(u)}`,
    },
    {
      name: "aio-omdwon",
      url: (u) => `https://apiii-xrina.my.id/download/aio-omdwon?url=${encodeURIComponent(u)}`,
    },
  ];

  const $ = (sel) => document.querySelector(sel);

  const urlInput = $("#urlInput");
  const downloadBtn = $("#downloadBtn");
  const btnText = downloadBtn.querySelector(".btn-text");
  const btnLoader = downloadBtn.querySelector(".btn-loader");
  const resultArea = $("#resultArea");
  const errorArea = $("#errorArea");
  const errorMessage = $("#errorMessage");
  const resultThumb = $("#resultThumb");
  const resultTitle = $("#resultTitle");
  const resultSource = $("#resultSource");
  const mediasList = $("#mediasList");
  const toast = $("#toast");

  // Menu
  const hamburger = $("#hamburger");
  const sideMenu = $("#sideMenu");
  const menuOverlay = $("#menuOverlay");
  const closeMenu = $("#closeMenu");

  function openMenu() {
    sideMenu.classList.add("open");
    menuOverlay.classList.add("open");
    hamburger.classList.add("active");
    document.body.style.overflow = "hidden";
  }

  function closeMenuFn() {
    sideMenu.classList.remove("open");
    menuOverlay.classList.remove("open");
    hamburger.classList.remove("active");
    document.body.style.overflow = "";
  }

  hamburger?.addEventListener("click", () => {
    if (sideMenu.classList.contains("open")) closeMenuFn();
    else openMenu();
  });
  closeMenu?.addEventListener("click", closeMenuFn);
  menuOverlay?.addEventListener("click", closeMenuFn);

  // Toast
  let toastTimer;
  function showToast(msg, duration = 2800) {
    toast.textContent = msg;
    toast.hidden = false;
    requestAnimationFrame(() => toast.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
      setTimeout(() => (toast.hidden = true), 300);
    }, duration);
  }

  // Loading state
  function setLoading(on) {
    downloadBtn.disabled = on;
    btnText.hidden = on;
    btnLoader.hidden = !on;
  }

  function hideResults() {
    resultArea.hidden = true;
    errorArea.hidden = true;
    mediasList.innerHTML = "";
  }

  function showError(msg) {
    hideResults();
    errorMessage.textContent = msg;
    errorArea.hidden = false;
  }

  // Normalize various API response shapes into a common format
  function normalize(data, apiName) {
    if (!data || data.status === false) {
      return null;
    }

    const d = data.data || data;
    let title = d.title || d.media?.title || "Tanpa judul";
    let source = d.source || d.platform || d.media?.platform || "Unknown";
    let thumbnail =
      d.thumbnail ||
      d.thumbnailUrl ||
      d.media?.thumbnailUrl ||
      d.media?.previewUrl ||
      "";

    let medias = [];

    // Shape from /aio
    if (Array.isArray(d.medias)) {
      medias = d.medias.map((m, i) => ({
        quality: m.quality || m.type || `Media ${i + 1}`,
        ext: m.ext || m.extension || "",
        size: m.size || "",
        url: m.url || m.download_url || m.proxy_url || "",
        proxy: m.proxy_url || "",
      }));
    }

    // Shape from /aio2
    if (medias.length === 0 && Array.isArray(d.medias)) {
      // already handled
    }

    // audio / video direct fields
    if (d.video && typeof d.video === "string") {
      medias.push({ quality: "Video", ext: "mp4", size: "", url: d.video });
    }
    if (d.audio && typeof d.audio === "string") {
      medias.push({ quality: "Audio", ext: "mp3", size: "", url: d.audio });
    }

    // Shape from aio-omdwon (more nested)
    if (medias.length === 0 && d.media) {
      const m = d.media;
      if (m.downloadUrl || m.url) {
        medias.push({
          quality: m.quality || "Media",
          ext: m.extension || "",
          size: "",
          url: m.downloadUrl || m.url,
        });
      }
      // try nested arrays
      if (Array.isArray(m.medias)) {
        medias = m.medias.map((item, i) => ({
          quality: item.quality || `Media ${i + 1}`,
          ext: item.extension || item.ext || "",
          size: item.size || "",
          url: item.download_url || item.url || item.downloadUrl || "",
        }));
      }
    }

    // Fallback: look for any downloadable links in the object
    if (medias.length === 0) {
      const collect = (obj, path = "") => {
        if (!obj || typeof obj !== "object") return;
        for (const [k, v] of Object.entries(obj)) {
          if (typeof v === "string" && /^https?:\/\//.test(v) && /\.(mp4|mp3|jpg|jpeg|png|webp|m4a|webm)(\?|$)/i.test(v)) {
            medias.push({
              quality: path || k,
              ext: (v.match(/\.(\w+)(\?|$)/) || [])[1] || "",
              size: "",
              url: v,
            });
          } else if (typeof v === "object") {
            collect(v, k);
          }
        }
      };
      collect(d);
    }

    // Prefer proxy_url when available for better download reliability
    medias = medias
      .filter((m) => m.url)
      .map((m) => ({
        ...m,
        download: m.proxy || m.url,
      }));

    if (medias.length === 0) return null;

    return { title, source, thumbnail, medias, apiName };
  }

  async function fetchApi(api, url) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);

    try {
      const res = await fetch(api.url(url), {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timeout);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      return normalize(json, api.name);
    } catch (err) {
      clearTimeout(timeout);
      console.warn(`[${api.name}]`, err.message);
      return null;
    }
  }

  async function handleDownload() {
    const raw = (urlInput.value || "").trim();
    if (!raw) {
      showToast("Masukkan URL terlebih dahulu");
      urlInput.focus();
      return;
    }

    let url = raw;
    if (!/^https?:\/\//i.test(url)) {
      url = "https://" + url;
    }

    try {
      new URL(url);
    } catch {
      showError("URL tidak valid. Pastikan dimulai dengan http:// atau https://");
      return;
    }

    hideResults();
    setLoading(true);

    let result = null;
    for (const api of APIS) {
      result = await fetchApi(api, url);
      if (result) break;
    }

    setLoading(false);

    if (!result) {
      showError(
        "Gagal mengambil media. Coba lagi atau pastikan link valid dan didukung."
      );
      return;
    }

    // Render
    resultTitle.textContent = result.title;
    resultSource.textContent = result.source;
    if (result.thumbnail) {
      resultThumb.src = result.thumbnail;
      resultThumb.hidden = false;
    } else {
      resultThumb.hidden = true;
    }

    mediasList.innerHTML = "";
    result.medias.forEach((m, idx) => {
      const item = document.createElement("div");
      item.className = "media-item";

      const info = document.createElement("div");
      info.className = "media-info";

      const quality = document.createElement("span");
      quality.className = "media-quality";
      quality.textContent = m.quality || `Opsi ${idx + 1}`;

      const meta = document.createElement("span");
      meta.className = "media-meta";
      const parts = [];
      if (m.ext) parts.push(m.ext.toUpperCase());
      if (m.size && m.size !== "-" && m.size !== 0) {
        const sizeNum = Number(m.size);
        if (!isNaN(sizeNum) && sizeNum > 0) {
          parts.push(formatSize(sizeNum));
        } else if (typeof m.size === "string") {
          parts.push(m.size);
        }
      }
      meta.textContent = parts.join(" · ") || "Siap diunduh";

      info.appendChild(quality);
      info.appendChild(meta);

      const link = document.createElement("a");
      link.className = "btn-download";
      link.href = m.download;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "Unduh";
      link.download = "";

      item.appendChild(info);
      item.appendChild(link);
      mediasList.appendChild(item);
    });

    resultArea.hidden = false;
    resultArea.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  downloadBtn.addEventListener("click", handleDownload);
  urlInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") handleDownload();
  });

  // Paste helper
  urlInput.addEventListener("paste", () => {
    setTimeout(() => {
      const v = urlInput.value.trim();
      if (v && /^https?:\/\//i.test(v)) {
        // optional auto-focus button feel
      }
    }, 50);
  });
})();
