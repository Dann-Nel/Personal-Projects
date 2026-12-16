(() => {
  const C = window.CONTENT;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- doodles ---------- */
  // each character is drawn from its settings in content.js: colour, hair, glasses, bow, height
  const HAIR = {
    long: (c) => [`<path fill="${c}" d="M22 62 C12 20 40 2 60 2 C80 2 108 20 98 62 L104 106 C96 112 87 109 86 100 L85 52 H35 L34 100 C33 109 24 112 16 106Z"/>`,
      `<path fill="${c}" d="M27 46 C26 12 94 12 93 46 C80 36 68 36 60 29 C52 36 40 36 27 46Z"/>`],
    short: (c) => ["", `<path fill="${c}" d="M25 46 C22 10 98 10 95 46 C86 31 72 27 60 29 C46 26 35 33 25 46Z"/>`],
    curly: (c) => ["", `<g fill="${c}">${[[30, 34], [42, 22], [56, 16], [70, 17], [83, 25], [92, 38]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11"/>`).join("")}</g>`],
    bun: (c) => [`<circle fill="${c}" cx="60" cy="6" r="12"/>`, `<path fill="${c}" d="M25 46 C22 10 98 10 95 46 C86 31 72 27 60 29 C46 26 35 33 25 46Z"/>`],
    tuft: () => ["", `<path class="nofill" d="M50 20 q-2 -10 6 -13 M60 18 q0 -11 8 -12 M69 20 q3 -8 10 -7"/>`],
    none: () => ["", ""],
  };
  function charSVG(who) {
    const c = C.characters[who];
    const [back, front] = (HAIR[c.hair] || HAIR.none)(c.hairColor || "#3a2e39");
    const h = c.height || 1;
    const extras = [
      c.sprout ? `<path class="nofill" d="M60 18 q-3 -6 0 -11"/><path fill="#e5486d" d="M60 9 c-9 -6 -7 -13 -3 -13 c2 0 3 2 3 2 c0 0 1 -2 3 -2 c4 0 6 7 -3 13z"/>` : "",
      c.bow ? `<path fill="#e5486d" d="M80 22 l-13 -8 v16z M80 22 l13 -8 v16z"/><circle fill="#e5486d" cx="80" cy="22" r="4"/>` : "",
      c.beard ? `<path fill="${c.hairColor || "#3a2e39"}" d="M24 74 C28 114 92 114 96 74 L88 74 C86 98 34 98 32 74Z"/>` : "",
      c.glasses ? `<g class="nofill"><circle cx="46" cy="62" r="10"/><circle cx="74" cy="62" r="10"/><path d="M56 62 h8 M36 60 l-9 -3 M84 60 l9 -3"/></g>` : "",
    ].join("");
    if (c.face) {
      // a stickman: the photo head on a drawn body, with a small outfit in the character's colour
      const dress = c.outfit === "dress", col = c.color;
      const body = dress
        ? `<path fill="${col}" d="M50 63 L70 63 L87 117 L33 117Z" style="stroke-linejoin:round"/>`
        : `<path fill="${col}" d="M47 63 L73 63 L72 101 L48 101Z" style="stroke-linejoin:round"/>`;
      const legs = dress
        ? `<g class="leg l"><path class="nofill" d="M51 117 L46 139 h-8"/></g><g class="leg r"><path class="nofill" d="M69 117 L74 139 h8"/></g>`
        : `<g class="leg l"><path class="nofill" d="M54 101 L48 139 h-8"/></g><g class="leg r"><path class="nofill" d="M66 101 L72 139 h8"/></g>`;
      const sx = dress ? 52 : 48;
      return `<svg class="doodle stick" viewBox="0 -8 120 156" aria-hidden="true"><g transform="translate(60 140) scale(${h}) translate(-60 -140)">
        <ellipse class="shadow" cx="60" cy="141" rx="32" ry="4"/>
        <g style="stroke-width:3.6">${legs}${body}
        <path class="arm l nofill" d="M${sx} 71 q-12 6 -16 27"/>
        <path class="arm r nofill" d="M${120 - sx} 71 q12 6 16 27"/>
        <path class="nofill" d="M60 60 V68"/></g>
        <image class="headimg" href="${esc(c.face)}" x="16" y="${(36 - (c.faceY ?? 0.46) * 88).toFixed(1)}" width="88" height="88"/>
      </g></svg>`;
    }
    return `<svg class="doodle" viewBox="0 -8 120 156" aria-hidden="true"><g transform="translate(60 138) scale(${h}) translate(-60 -138)">
      <g class="leg l"><path class="nofill" d="M48 118 v20 h-8"/></g>
      <g class="leg r"><path class="nofill" d="M72 118 v20 h8"/></g>
      ${back}
      <path class="arm l nofill" d="M24 78 q-14 8 -12 22"/>
      <path class="arm r nofill" d="M96 78 q14 8 12 22"/>
      <path fill="${c.color}" d="M60 18 C92 18 102 50 100 82 C98 112 84 124 60 124 C36 124 22 112 20 82 C18 50 28 18 60 18Z"/>
      ${front}
      <circle class="eye ink" cx="46" cy="62" r="4"/><circle class="eye ink" cx="74" cy="62" r="4"/>
      <ellipse class="blush" cx="35" cy="76" rx="7" ry="4.5"/><ellipse class="blush" cx="85" cy="76" rx="7" ry="4.5"/>
      <path class="nofill" d="M52 77 q8 8 16 0"/>
      ${extras}
    </g></svg>`;
  }
  const ICONS = {
    heart: `<path fill="#ff8fab" d="M30 50 C8 34 10 14 22 14 C28 14 30 20 30 20 C30 20 32 14 38 14 C50 14 52 34 30 50Z"/>`,
    star: `<path fill="#ffd97d" d="M30 8 L36 23 L52 24 L40 34 L44 50 L30 41 L16 50 L20 34 L8 24 L24 23Z"/>`,
    sun: `<circle fill="#ffd97d" cx="30" cy="30" r="11"/><path class="nofill" d="M30 6v7M30 47v7M6 30h7M47 30h7M13 13l5 5M42 42l5 5M47 13l-5 5M18 42l-5 5"/>`,
    cup: `<path fill="#bde0fe" d="M14 24 h28 v12 a14 14 0 0 1 -28 0Z"/><path class="nofill" d="M42 27 q10 0 8 8 q-2 6 -9 5 M24 17 q-3 -4 0 -8 M32 17 q-3 -4 0 -8"/>`,
    moon: `<path fill="#cdb4db" d="M38 10 A20 20 0 1 0 50 38 A16 16 0 0 1 38 10Z"/>`,
    chat: `<path fill="#caffbf" d="M10 14 h40 v24 h-22 l-10 9 v-9 h-8Z"/><path class="nofill" d="M20 23h20M20 30h12"/>`,
    camera: `<path fill="#bde0fe" d="M10 20 h12 l3 -6 h10 l3 6 h12 v26 h-40Z"/><circle fill="#fff" cx="30" cy="33" r="8"/>`,
    flower: `<g fill="#ff8fab"><circle cx="30" cy="16" r="8"/><circle cx="43" cy="26" r="8"/><circle cx="38" cy="41" r="8"/><circle cx="22" cy="41" r="8"/><circle cx="17" cy="26" r="8"/></g><circle fill="#ffd97d" cx="30" cy="30" r="7"/>`,
  };
  const DOODLES = {
    couple: `<svg class="doodle sc-doodle" viewBox="0 0 90 100" aria-hidden="true"><g class="nofill"><circle cx="26" cy="16" r="9"/><path d="M26 25 V58 M26 36 L44 46 M26 58 L16 88 M26 58 L36 88"/><circle cx="64" cy="18" r="9"/><path d="M64 27 L50 62 H78 Z M64 36 L46 46 M58 62 L54 88 M70 62 L74 88"/><path d="M44 46 Q45 43 46 46" /></g><path d="M45 8 c-3 -6 -9 -3 -6 2 l6 6 l6 -6 c3 -5 -3 -8 -6 -2z" fill="#ff9fb0" stroke="none"/></svg>`,
    hearts: `<svg class="doodle sc-doodle" viewBox="0 0 100 70" aria-hidden="true"><g class="nofill"><path d="M28 62 C6 44 8 18 26 18 C34 18 38 24 38 24 C38 24 42 18 50 18 C66 18 66 44 28 62Z" transform="translate(0 -6) rotate(-8 28 40)"/><path d="M72 62 C52 46 54 24 70 24 C77 24 80 29 80 29 C80 29 83 24 90 24 C104 24 102 48 72 62Z" transform="translate(-4 -4) rotate(8 72 44)"/></g><g class="ink"><circle cx="22" cy="34" r="2"/><circle cx="34" cy="34" r="2"/><circle cx="68" cy="38" r="2"/><circle cx="80" cy="38" r="2"/></g><path class="nofill" d="M24 42 q4 4 8 0 M70 46 q4 4 8 0"/></svg>`,
    pin: `<svg class="doodle sc-doodle" viewBox="0 0 40 60" aria-hidden="true"><g class="nofill"><path d="M20 54 C8 38 6 30 6 22 a14 14 0 0 1 28 0 c0 8 -2 16 -14 32z"/><circle cx="20" cy="22" r="5"/></g></svg>`,
    ornament: `<svg class="doodle sc-orn" viewBox="0 0 120 34" aria-hidden="true"><g class="nofill"><path d="M60 30 C44 20 40 8 50 6 C56 5 60 11 60 11 C60 11 64 5 70 6 C80 8 76 20 60 30Z"/><path d="M52 26 C40 28 30 24 18 26 C12 27 8 22 12 19 C16 16 21 21 17 23"/><path d="M68 26 C80 28 90 24 102 26 C108 27 112 22 108 19 C104 16 99 21 103 23"/></g></svg>`,
  };
  const icon = (name) => `<div class="icon"><svg class="doodle" viewBox="0 0 60 60" aria-hidden="true">${ICONS[name] || ICONS.heart}</svg></div>`;

  /* ---------- floating hearts and stars ---------- */
  const sky = $("#sky");
  const COLORS = ["#ffd6dd", "#ff9fb0", "#fff3e6", "#ffb3c1", "#ffe2c8"];
  // twinkling stars and an occasional shooting star
  for (let i = 0; i < 70; i++) {
    const s = document.createElement("i");
    s.className = "star";
    s.style.cssText = `left:${rand(0, 100)}%;top:${rand(0, 100)}%;--s:${rand(1, 2.6).toFixed(1)}px;--d:${rand(2.5, 6).toFixed(1)}s;animation-delay:${rand(0, 6).toFixed(1)}s`;
    sky.append(s);
  }
  sky.append(Object.assign(document.createElement("b"), { className: "shoot" }));
  function floatOne() {
    if (document.hidden) return;
    const el = document.createElement("span");
    el.className = "float";
    el.textContent = Math.random() < 0.65 ? "♥" : "✦";
    el.style.cssText = `left:${rand(0, 100)}vw;font-size:${rand(14, 34)}px;color:${COLORS[Math.floor(rand(0, 5))]};` +
      `animation-duration:${rand(9, 18)}s;--dx:${rand(-80, 80)}px;--rot:${rand(-60, 60)}deg`;
    el.onanimationend = () => el.remove();
    sky.append(el);
  }
  if (!calm) { for (let i = 0; i < 6; i++) setTimeout(floatOne, i * 300); setInterval(floatOne, 900); }

  function burst(x, y, n = 10) {
    for (let i = 0; i < n; i++) {
      const el = document.createElement("span");
      el.className = "pop";
      el.textContent = "♥";
      const a = rand(0, Math.PI * 2), d = rand(40, 120);
      el.style.cssText = `left:${x}px;top:${y}px;font-size:${rand(12, 26)}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 30}px`;
      el.onanimationend = () => el.remove();
      document.body.append(el);
    }
  }
  addEventListener("pointerdown", (e) => burst(e.clientX, e.clientY, 5));

  /* ---------- background song ---------- */
  // wanted: the listener has not switched it off. held: a video on the page is playing.
  const music = { ready: false, wanted: false, held: false, timer: 0, play() {}, pause() {} };
  const musicBtn = $("#music");
  function syncMusic() {
    const on = music.wanted && !music.held;
    musicBtn.classList.toggle("off", !music.wanted);
    musicBtn.classList.toggle("playing", on);
    musicBtn.setAttribute("aria-label", music.wanted ? "Pause the song" : "Play the song");
    document.dispatchEvent(new CustomEvent("musicstate", { detail: { on } }));
    if (!music.ready) return;
    if (on) music.play(); else music.pause();
  }
  const hasMusic = !!(C.music && (C.music.file || C.music.youtubeId));
  if (hasMusic) {
    const volume = C.music.volume ?? 60;
    const useYouTube = () => {
      if (!C.music.youtubeId) { musicBtn.hidden = true; return; }
      window.onYouTubeIframeAPIReady = () => {
        const yt = new YT.Player("yt", {
          width: 200, height: 200, videoId: C.music.youtubeId,
          playerVars: { playsinline: 1, controls: 0, disablekb: 1, loop: 1, playlist: C.music.youtubeId },
          events: {
            onReady: () => {
              yt.setVolume(volume);
              Object.assign(music, { ready: true, play: () => yt.playVideo(), pause: () => yt.pauseVideo() });
              syncMusic();
            },
            onStateChange: (e) => { if (e.data === 0) { yt.seekTo(0); syncMusic(); } },
            // YouTube refuses to play some songs outside youtube.com; without a song there is nothing to control
            onError: () => { music.ready = false; musicBtn.hidden = true; },
          },
        });
      };
      document.head.append(Object.assign(document.createElement("script"), { src: "https://www.youtube.com/iframe_api" }));
    };
    if (C.music.file) {
      // a song file in the site folder is the most reliable option; YouTube is the fallback
      const audio = new Audio(C.music.file);
      audio.loop = true;
      music.audio = audio;
      audio.volume = volume / 100;
      audio.addEventListener("error", () => { music.ready = false; useYouTube(); }, { once: true });
      Object.assign(music, { ready: true, pause: () => audio.pause(),
        // if the browser refuses to start the sound, show the button as off and try again on the next tap
        play: () => audio.play().catch(() => {
          music.wanted = false; syncMusic();
          addEventListener("pointerdown", () => { if (!music.wanted && !music.userOff) { music.wanted = true; syncMusic(); } }, { once: true });
        }) });
    } else useYouTube();
    musicBtn.onclick = (e) => { e.stopPropagation(); music.wanted = !music.wanted; music.userOff = !music.wanted; syncMusic(); };
    // the song steps aside for any video on the page and comes back when it stops
    const videoChange = () => {
      clearTimeout(music.timer);
      const playing = [...document.querySelectorAll("video:not([data-bg])")].some((v) => !v.paused && !v.ended);
      if (playing) { music.held = true; syncMusic(); }
      else music.timer = setTimeout(() => { music.held = false; syncMusic(); }, 350);
    };
    for (const ev of ["play", "pause", "ended"]) document.addEventListener(ev, videoChange, true);
  }

  /* ---------- vinyl record song player ---------- */
  const V = C.vinyl, song = $("#song");
  if (!V || !hasMusic) song.remove();
  else {
    $("#song-heading").textContent = V.heading || "This song reminds me of you";
    if (V.photo) $(".vthumb", song).style.backgroundImage = `url(${JSON.stringify(V.photo)})`;
    $(".vtitle", song).textContent = V.title || "";
    $(".vsub", song).textContent = V.subtitle || "";
    const bar = $(".vbar i", song), hint = $("#song-hint"), card = $("#vcard");
    let raf = 0;
    const tick = () => {
      const a = music.audio;
      if (a && a.duration) bar.style.transform = `scaleX(${a.currentTime / a.duration})`;
      raf = requestAnimationFrame(tick);
    };
    document.addEventListener("musicstate", (e) => {
      const on = e.detail.on;
      song.classList.toggle("playing", on);
      card.setAttribute("aria-pressed", on);
      hint.textContent = on ? "Click here to pause" : "Click here to play";
      cancelAnimationFrame(raf);
      if (on) tick();
    });
    // tapping the record or the card plays and pauses the same song as the round button
    $("#vinyl").addEventListener("click", (e) => { if (e.target !== card && !card.contains(e.target)) musicBtn.click(); });
    card.addEventListener("click", () => musicBtn.click());
  }

  /* ---------- full-screen photos ---------- */
  function bgMedia(el, src) {
    if (!el) return;
    if (!src) { el.remove(); return; }
    el.innerHTML = /\.(mp4|webm|m4v|mov|ogv)$/i.test(src)
      ? `<video src="${esc(src)}" data-bg autoplay muted loop playsinline preload="auto"></video>`
      : `<img src="${esc(src)}" alt="" decoding="async">`;
    el.querySelector("img")?.addEventListener("error", () => el.remove(), { once: true });
    if (calm) el.querySelectorAll("video[data-bg]").forEach((v) => { v.removeAttribute("autoplay"); v.pause(); });
  }
  const HERO = C.hero || {};
  bgMedia($("#op-bg"), (C.mail || {}).photo || HERO.opening);
  bgMedia($("#hero-bg"), HERO.opening);
  $("#hero-title").textContent = HERO.title || "";
  bgMedia($("#end-bg"), HERO.ending);
  if (HERO.ending || HERO.endingTitle) {
    $("#end-title").textContent = HERO.endingTitle || "";
    $("#end-sub").textContent = HERO.endingSubtitle || "";
  } else $("#ending").remove();

  /* ---------- opening ---------- */
  const O = C.opening;
  $("#op-title").textContent = O.title;
  $("#op-hint").textContent = O.hint;
  $("#op-l1").textContent = O.letterLine1;
  $("#op-l2").textContent = O.letterLine2;
  $("#op-a").innerHTML = charSVG("a");
  $("#op-b").innerHTML = charSVG("b");
  const env = $("#envelope");
  env.addEventListener("click", () => {
    if (env.classList.contains("open")) return;
    env.classList.add("open");
    const r = env.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 3, 24);
    navigator.vibrate?.(15);
    $("#op-hint").style.visibility = "hidden";
    if (hasMusic) { music.wanted = true; musicBtn.hidden = false; syncMusic(); }
    $("#main").hidden = false;
    document.body.classList.remove("locked");
    observe();
    // on to the title scene, like the video
    setTimeout(() => $("#hero").scrollIntoView({ behavior: calm ? "auto" : "smooth" }), 1500);
  });

  /* ---------- character stage: walk, hug, kiss, speech bubbles ---------- */
  function makeStage(el) {
    el.innerHTML = `<div class="ground"></div>
      <div class="char a"><div class="bubble"></div>${charSVG("a")}</div>
      <div class="char b"><div class="bubble"></div>${charSVG("b")}</div>
      <div class="stage-heart">♥</div>`;
    // every action is interruptible: a new tap takes over from wherever the characters are
    let token = 0, arriveAt = 0;
    const set = (s) => (el.dataset.state = s);
    const bubbles = el.querySelectorAll(".bubble");
    set("apart");
    return async function run(act, lines = []) {
      const me = ++token, live = () => me === token;
      bubbles.forEach((b) => b.classList.remove("show"));
      if (act === "reset") {
        set("back"); arriveAt = 0;
        await wait(2300);
        if (live()) set("apart");
        return;
      }
      const s = el.dataset.state;
      if (s === "apart" || s === "back") { set("walking"); arriveAt = performance.now() + 2300; }
      const left = arriveAt - performance.now();
      if (left > 0) { await wait(left); if (!live()) return; }
      set(act === "hug" || act === "kiss" ? act : "together");
      if (act !== "walk") {
        const r = el.getBoundingClientRect();
        burst(r.left + r.width / 2, r.top + r.height / 2, 14);
        navigator.vibrate?.(act === "kiss" ? [10, 60, 10] : 12);
      }
      for (const [who, text] of lines) {
        const b = $(`.char.${who} .bubble`, el);
        b.textContent = text;
        b.classList.add("show");
        await wait(1800);
        if (!live()) return;
        b.classList.remove("show");
        await wait(200);
        if (!live()) return;
      }
      if (act === "kiss") { await wait(1500); if (live()) set("together"); }
    };
  }
  const stages = { start: makeStage($("#stage-start")), end: makeStage($("#stage-end")) };
  const lines = { start: C.storyBubbles, end: C.letter.hugBubbles };
  document.querySelectorAll(".stage-btns").forEach((box) =>
    box.addEventListener("click", (e) => {
      const act = e.target.dataset.act;
      if (act) stages[box.dataset.stage](act, act === "walk" || box.dataset.stage === "end" && act === "hug" ? lines[box.dataset.stage] : []);
    }));

  /* ---------- content ---------- */
  // one frame can hold several photos and videos; more than one becomes a swipeable strip
  const isVideo = (src) => /\.(mp4|webm|m4v|mov|ogv)$/i.test(src);
  // a film-style date for a photo: "March 2026" becomes "'26 03"; anything else shows no stamp
  function filmStamp(date) {
    const m = /^(?:\d{1,2}\s+)?([A-Za-z]{3,})\.?\s+(\d{4})$/.exec(String(date).trim());
    const i = m ? ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(m[1].slice(0, 3).toLowerCase()) : -1;
    return i < 0 ? "" : `\u2019${m[2].slice(2)} ${String(i + 1).padStart(2, "0")}`;
  }
  function media(item, alt, stamp) {
    const list = [].concat(item.media || item.photo || []);
    const n = list.length;
    const items = list.map((src, i) => isVideo(src)
      ? `<video src="${esc(src)}" data-src="${esc(src)}" controls playsinline preload="metadata" aria-label="${esc(alt)} (video ${i + 1})"></video>`
      : `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" data-src="${esc(src)}">`).join("");
    const extras = n > 1
      ? `<span class="media-count">1/${n}</span>
         <button class="media-arrow prev" aria-label="Previous" hidden>\u2039</button><button class="media-arrow next" aria-label="Next">\u203a</button>
         <div class="dots">${list.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div>`
      : "";
    return `<div class="media"><div class="media-track">${items}</div>${stamp ? `<span class="imprint" aria-hidden="true">${esc(stamp)}</span>` : ""}${extras}</div>`;
  }
  const SHADOWS = ["var(--pink)", "var(--butter)"]; // the two main colours; blue, mint and lilac stay as small accents
  const tilt = (i) => `--tilt:${[-1.5, 1.2, -0.8, 1.6][i % 4]}deg`;

  // a sideways carousel (used for the story and, later, the memories)
  function carousel(track, dotsEl, nav) {
    const slides = [...track.children];
    dotsEl.innerHTML = slides.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("");
    const dots = [...dotsEl.children], prev = $(".prev", nav), next = $(".next", nav);
    // measured when used: the page is hidden behind the envelope until it is opened, so widths are 0 at the start
    const cur = () => (track.clientWidth ? Math.round(track.scrollLeft / track.clientWidth) : 0);
    const go = (i) => track.scrollTo({ left: Math.max(0, Math.min(slides.length - 1, i)) * track.clientWidth, behavior: calm ? "auto" : "smooth" });
    const update = () => {
      const idx = cur();
      dots.forEach((d, n) => d.classList.toggle("on", n === idx));
      prev.disabled = idx === 0; next.disabled = idx === slides.length - 1;
    };
    track.addEventListener("scroll", update, { passive: true });
    new ResizeObserver(update).observe(track);
    prev.onclick = () => go(cur() - 1); next.onclick = () => go(cur() + 1);
    track.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") go(cur() + 1); if (e.key === "ArrowLeft") go(cur() - 1); });
    dots.forEach((d, n) => (d.onclick = () => go(n)));
    update();
  }
  const sidePhoto = (src, alt, cls) => src
    ? `<figure class="sc-photo ${cls}">${isVideo(src)
        ? `<video src="${esc(src)}" data-src="${esc(src)}" controls playsinline preload="metadata" aria-label="${esc(alt)}"></video>`
        : `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" data-src="${esc(src)}">`}</figure>`
    : `<div class="sc-photo-empty ${cls}">${DOODLES[cls === "l" ? "couple" : "hearts"]}</div>`;
  const slideOf = (title, text, media, alt) => {
    const m = [].concat(media || []);
    return `<article class="sc-slide"><div class="sc-slide-in"><div class="sc-side">${sidePhoto(m[0], alt, "l")}</div>
      <div class="sc-frame">${DOODLES.ornament}<h3>${esc(title)}</h3><p>${esc(text)}</p></div>
      <div class="sc-side">${sidePhoto(m[1], alt, "r")}</div></div></article>`;
  };
  $("#story").innerHTML = C.story.map((s, i) => slideOf(s.title, s.text, s.media || s.photo, s.title)).join("") +
    slideOf("A special message about our beginning", C.beginningMessage, (C.story[0] && (C.story[0].media || C.story[0].photo)) || [], "Us at the beginning");
  carousel($("#story"), $("#story-dots"), $("#story-nav"));

  // the polaroid wall: tilted prints with a pin, tap one to open all of its photos and videos
  const TILTS = [-5, 4, -3, 6, -6, 3, -4, 5, -2, 6, -5, 3];
  const mediaOf = (it) => [].concat(it.media || it.photo || []);
  const thumbOf = (src, alt) => isVideo(src)
    ? `<video src="${esc(src)}#t=0.1" data-src="${esc(src)}" muted playsinline preload="metadata" aria-label="${esc(alt)}"></video>`
    : `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" data-src="${esc(src)}">`;
  $("#timeline").innerHTML = C.timeline.map((t, i) => {
    const m = mediaOf(t);
    return `<button class="sc-pol reveal" data-i="${i}" style="--tilt:${TILTS[i % TILTS.length]}deg" aria-label="${esc(t.caption)}, ${esc(t.date)}">
      <span class="sc-pin" aria-hidden="true"></span>
      <span class="sc-pol-img">${m[0] ? thumbOf(m[0], t.caption) : ""}${m.length > 1 ? `<b class="sc-more">+${m.length - 1}</b>` : ""}</span>
      <span class="sc-pol-cap">${esc(t.caption)}</span><span class="sc-pol-date">${esc(t.date)}</span></button>`;
  }).join("");
  $("#wall-d1").innerHTML = DOODLES.pin; $("#wall-d2").innerHTML = DOODLES.hearts; $("#wall-d3").innerHTML = DOODLES.couple;

  // film strips: two photos in a strip, a caption above and below, and a "Click" note for the full story
  const frameOf = (src, alt) => `<span class="fs-frame">${isVideo(src)
    ? `<video src="${esc(src)}#t=0.1" data-src="${esc(src)}" muted playsinline preload="metadata" aria-label="${esc(alt)}"></video>`
    : `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" data-src="${esc(src)}">`}</span>`;
  const NOTE_ICON = `<svg class="doodle fs-note" viewBox="0 0 44 54" aria-hidden="true"><g class="nofill"><path d="M8 6 H34 L38 12 V48 H8Z"/><path d="M14 20 H32 M14 27 H32 M14 34 H26"/></g><path d="M31 42 c-2 -3 -6 -1 -4 2 l4 4 l4 -4 c2 -3 -2 -5 -4 -2z" fill="#ff9fb0" stroke="none"/></svg>`;
  const memText = (m) => `What happened\n${m.what}\n\nWhy it was special\n${m.special}\n\nWhy I would relive it\n${m.relive}`;
  $("#memories").innerHTML = C.relive.map((m, i) => {
    const ms = mediaOf(m).slice(0, 2);
    return `<article class="sc-slide"><div class="fs-in">
      <span class="fs-deco l">${DOODLES.hearts}</span><span class="fs-deco r">${DOODLES.couple}</span>
      <h3 class="fs-cap">${esc(m.title)}</h3>
      <button class="fs-strip n${ms.length}" data-i="${i}" aria-label="${esc(m.title)}: open the photos and the story"><span class="fs-frames">${ms.map((s) => frameOf(s, m.title)).join("")}</span></button>
      <p class="fs-sub">${DOODLES.ornament}<span>${esc(m.date)}</span></p>
      <button class="fs-click" data-i="${i}">${NOTE_ICON}<b>Click</b></button></div></article>`;
  }).join("");
  carousel($("#memories"), $("#mem-dots"), $("#mem-nav"));

  // a missing photo or video becomes a doodle placeholder that names the file to add
  function wireMedia(root) {
  root.querySelectorAll("[data-src]").forEach((el) => {
    const swap = () => {
      const ph = document.createElement("div");
      ph.className = "ph";
      ph.innerHTML = `<svg class="doodle" viewBox="0 0 60 60">${ICONS.camera}</svg><span>add ${esc(el.dataset.src)}</span>`;
      el.replaceWith(ph);
    };
    if (el.tagName === "IMG" && el.complete && !el.naturalWidth) return swap();
    el.addEventListener("error", swap, { once: true });
    if (el.tagName === "IMG") {
      if (el.complete) el.classList.add("loaded"); else el.addEventListener("load", () => el.classList.add("loaded"), { once: true });
    }
  });
  root.querySelectorAll(".media").forEach((box) => {
    const track = $(".media-track", box), dots = box.querySelectorAll(".dots i");
    if (!dots.length) return;
    const count = $(".media-count", box), prev = $(".prev", box), next = $(".next", box);
    let idx = 0;
    const go = (i) => track.scrollTo({ left: i * track.clientWidth, behavior: calm ? "auto" : "smooth" });
    track.addEventListener("scroll", () => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      if (i === idx) return;
      idx = i;
      dots.forEach((d, n) => d.classList.toggle("on", n === i));
      count.textContent = `${i + 1}/${dots.length}`;
      prev.hidden = i === 0;
      next.hidden = i === dots.length - 1;
      [...track.children].forEach((el, n) => { if (n !== i && el.tagName === "VIDEO") el.pause(); });
    }, { passive: true });
    prev.onclick = () => go(idx - 1);
    next.onclick = () => go(idx + 1);
  });
  }
  wireMedia(document);

  /* ---------- photo viewer ---------- */
  const dlg = $("#chapter"), dlgBody = $("#chapter-body");
  let vList = [], vIdx = 0;
  function openViewer(list, i) {
    vList = list; vIdx = (i + list.length) % list.length;
    const it = vList[vIdx];
    dlgBody.innerHTML = `${it.sub ? `<span class="num">${esc(it.sub)}</span>` : ""}<h3>${esc(it.title || "")}</h3>` +
      (it.media && it.media.length ? `<figure class="polaroid">${media({ media: it.media }, it.title || "", it.stamp)}</figure>` : "") +
      (it.text ? `<p>${esc(it.text)}</p>` : "");
    wireMedia(dlgBody);
    dlgBody.scrollTop = 0;
    dlg.querySelectorAll(".chapter-nav button").forEach((b) => (b.hidden = vList.length < 2));
    if (!dlg.open) { dlg.showModal(); document.body.classList.add("locked"); }
  }
  dlg.addEventListener("click", (e) => {
    const act = e.target.dataset.go;
    if (e.target === dlg || act === "close") dlg.close();   // a tap on the dimmed backdrop lands on the dialog itself
    else if (act) openViewer(vList, vIdx + +act);
  });
  dlg.addEventListener("close", () => {
    document.body.classList.remove("locked");
    dlgBody.querySelectorAll("video").forEach((v) => v.pause());
  });
  dlg.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") openViewer(vList, vIdx + 1);
    if (e.key === "ArrowLeft") openViewer(vList, vIdx - 1);
  });
  // the scrapbook camera
  const SB = C.scrapbook || {}, sbList = [].concat(SB.media || []);
  if (!sbList.length) $("#scrap").remove();
  else {
    $("#scrap-title").textContent = SB.title || "Little Moments";
    ["#cam-s1", "#cam-s2", "#cam-s3"].forEach((id, i) => {
      const src = sbList[i % sbList.length];
      if (src && !isVideo(src)) $(id).style.backgroundImage = `url(${JSON.stringify(src)})`;
    });
    const sbItems = sbList.map((s, i) => ({ title: SB.title || "", sub: `${i + 1} of ${sbList.length}`, media: [s] }));
    $("#camera").addEventListener("click", () => openViewer(sbItems, 0));
  }
  const memItems = C.relive.map((m) => ({ title: m.title, sub: m.date, media: mediaOf(m), text: memText(m) }));
  $("#memories").addEventListener("click", (e) => {
    const t = e.target.closest("[data-i]");
    if (t) openViewer(memItems, +t.dataset.i);
  });
  const wallItems = C.timeline.map((t) => ({ title: t.caption, sub: t.date, media: mediaOf(t), stamp: filmStamp(t.date) }));
  $("#timeline").addEventListener("click", (e) => {
    const pol = e.target.closest(".sc-pol");
    if (pol) openViewer(wallItems, +pol.dataset.i);
  });

  const L = C.letter;
  $("#paper").innerHTML = `<p class="greet">${esc(L.greeting)}</p>` +
    L.parts.map((p) => `${p.heading ? `<h3>${esc(p.heading)}</h3>` : ""}<p>${esc(p.text)}</p>`).join("") +
    `<p class="sign">${esc(L.signOff)}<br>${esc(C.yourName)}</p>`;
  const lp = [].concat(L.photo || []);
  $("#letter-photo").innerHTML = lp[0] ? `<span class="tape" aria-hidden="true"></span><span class="sc-taped-img">${thumbOf(lp[0], "A photo for the letter")}</span>` : "";
  if (!lp[0]) $("#letter-photo").remove();
  $("#letter-doodle").innerHTML = DOODLES.couple;
  $("#final").textContent = L.finalMessage;

  document.querySelectorAll("h2").forEach((h) => h.insertAdjacentHTML("beforeend",
    `<svg class="squiggle" viewBox="0 0 120 10" aria-hidden="true"><path pathLength="1" d="M2 6 q14 -8 28 0 t28 0 t28 0 t28 0"/></svg>`));

  /* ---------- wrapped ---------- */
  const start = new Date(C.startDate + "T00:00");
  // before the first anniversary, count as of the anniversary itself so the card reads a full year
  const anniversary = new Date(start); anniversary.setFullYear(start.getFullYear() + 1);
  const now = new Date(Math.max(Date.now(), anniversary));
  const days = Math.max(0, Math.floor((now - start) / 864e5));
  let months = (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth() - (now.getDate() < start.getDate() ? 1 : 0);
  months = Math.max(0, months);
  const W = C.wrapped;
  const since = start.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  const qa = (label, key, ic, bg) => ({ bg, html: `${icon(ic)}<p class="s-label">${label}</p><p class="s-big">${esc(W[key].answer)}</p><p class="s-note">${esc(W[key].note)}</p>` });
  const slides = [
    { bg: "var(--wrap-1)", html: `${icon("heart")}<p class="s-label">${esc(C.yourName)} + ${esc(C.partnerName)}</p><p class="s-big">Our year, wrapped</p><p class="s-note">a lot happened. let's look back.</p>` },
    { bg: "var(--wrap-2)", html: `<p class="s-label">Total days together</p><p class="s-num" data-count="${days}">0</p><p class="s-note">every single one since ${esc(since)}</p>` },
    { bg: "var(--wrap-3)", html: `<p class="s-label">That is</p><p class="s-num" data-count="${months}">0</p><p class="s-big">months of us</p><p class="s-note">and about ${(days * 24).toLocaleString()} hours of being yours</p>` },
    qa("Favourite date", "favouriteDate", "cup", "var(--wrap-4)"),
    qa("Funniest memory", "funniestMemory", "sun", "var(--wrap-1)"),
    qa("Most-used nickname", "nickname", "chat", "var(--wrap-2)"),
    qa("Our song", "song", "star", "var(--wrap-3)"),
    qa("Most memorable conversation", "conversation", "moon", "var(--wrap-4)"),
    qa("Best adventure", "adventure", "camera", "var(--wrap-1)"),
    qa("Biggest achievement as a couple", "achievement", "flower", "var(--wrap-2)"),
    qa("Most unforgettable moment", "unforgettable", "heart", "var(--wrap-3)"),
    { bg: "var(--wrap-4)", html: `${icon("heart")}<p class="s-label">Top genre</p><p class="s-big">Us.</p><p class="s-note">here's to year two, ${esc(C.partnerName)}</p>` },
  ];
  $("#wrap-slides").innerHTML = slides.map((s) => `<div class="slide" style="--bg:${s.bg}">${s.html}</div>`).join("");
  $("#wrap-bars").innerHTML = slides.map(() => "<i></i>").join("");
  const slideEls = [...document.querySelectorAll(".slide")], bars = [...document.querySelectorAll("#wrap-bars i")];
  let cur = -1, shown = false;
  function show(i, dir = 1) {
    // dir: 1 going forward, -1 going back, so the words arrive from the side you are heading to
    $("#wrap-slides").style.setProperty("--d", dir);
    cur = (i + slides.length) % slides.length;
    slideEls.forEach((s, n) => s.classList.toggle("on", n === cur));
    bars.forEach((b, n) => b.classList.toggle("on", n <= cur));
    if (shown) {
      const c = slideEls[cur].cloneNode(true);
      c.querySelectorAll("[data-count]").forEach((el) => (el.textContent = el.dataset.count));
      $("#wrap-live").textContent = `Card ${cur + 1} of ${slides.length}: ${c.textContent.replace(/\s+/g, " ").trim()}`;
    }
    shown = true;
    slideEls[cur].querySelectorAll("[data-count]").forEach((el) => {
      const to = +el.dataset.count, t0 = performance.now();
      if (calm) return void (el.textContent = to);
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / 1400);
        el.textContent = Math.round(to * (1 - Math.pow(1 - p, 3)));
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }
  $(".wrap-nav.next").onclick = () => show(cur + 1);
  $(".wrap-nav.prev").onclick = () => show(cur - 1, -1);
  show(0);
  // swipe: a quick flick counts even when it is short, so use speed as well as distance
  const wrap = $("#wrap");
  let sx = null, st = 0, swiped = false;
  wrap.addEventListener("pointerdown", (e) => { sx = e.clientX; st = e.timeStamp; swiped = false; });
  wrap.addEventListener("pointerup", (e) => {
    if (sx === null) return;
    const dx = e.clientX - sx, v = Math.abs(dx) / (e.timeStamp - st || 1);
    sx = null;
    if (Math.abs(dx) > 40 || (Math.abs(dx) > 12 && v > 0.3)) { swiped = true; show(cur + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); }
  });
  wrap.addEventListener("pointercancel", () => (sx = null));
  wrap.addEventListener("click", (e) => { if (swiped) { e.stopPropagation(); swiped = false; } }, true);
  wrap.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") show(cur + 1);
    if (e.key === "ArrowLeft") show(cur - 1, -1);
  });

  /* ---------- scroll reveals and auto-played scenes ---------- */
  let observed = false;
  function observe() {
    if (observed) return;
    observed = true;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      if (e.target.id === "stage-start") stages.start("walk", lines.start);
      else if (e.target.id === "stage-end") stages.end("hug", lines.end);
      else if (e.target.id === "wrap") show(0);
      else {
        e.target.classList.add("in");
        if (e.target.id === "final" && !calm) {
          const r = e.target.getBoundingClientRect();
          burst(r.left + r.width / 2, r.top + r.height / 2, 18);
        }
      }
    }), { threshold: 0.25 });
    document.querySelectorAll(".reveal, .stage, #wrap, h2, #final").forEach((el) => io.observe(el));
    // the walkers only move while their strip is on screen
    const walkIO = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("go", e.isIntersecting)));
    document.querySelectorAll(".walk-strip").forEach((el) => walkIO.observe(el));
  }
})();
