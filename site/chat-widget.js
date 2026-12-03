/*
 * Puente Capital chat widget: text + voice chat with the Claude assistant.
 *
 * Add to any page, just before </body>:
 *   <script src="/chat-widget.js" defer></script>
 *
 * Flags (attributes on the script tag):
 *   data-voice="off"   hide the microphone and spoken replies (voice is on by default)
 *
 * Talks to the Netlify functions: /api/chat, /api/transcribe, /api/speak.
 * No API keys live here. They stay in Netlify environment variables.
 */
(function () {
  "use strict";

  var script = document.currentScript;
  var VOICE_FLAG = !script || script.getAttribute("data-voice") !== "off";
  var VOICE_SUPPORTED =
    !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
    typeof window.MediaRecorder !== "undefined" &&
    !!(window.AudioContext || window.webkitAudioContext);
  var VOICE = VOICE_FLAG && VOICE_SUPPORTED;
  var MAX_RECORD_MS = 30000;
  var GREETING =
    "Hi, I'm Puente's assistant. Ask me anything about fast funding for your business. Hablamos español.";

  var history = []; // {role, content}
  var busy = false;
  var recorder = null;
  var recordTimer = null;
  var audioCtx = null;
  var currentSource = null;
  var lastVoiceLang = null;
  var speakReplies = load("puente-speak", "0") === "1";

  function load(k, d) {
    try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; }
  }
  function save(k, v) {
    try { localStorage.setItem(k, v); } catch (e) { /* storage blocked: fine */ }
  }

  // ---------- styles ----------
  var css = `
.pc-chat-launch{position:fixed;right:16px;bottom:16px;z-index:1100;display:flex;align-items:center;gap:8px;
  min-height:56px;padding:0 20px;border:0;border-radius:999px;background:#F2784B;color:#0B2545;
  font:600 16px/1 Inter,system-ui,sans-serif;box-shadow:0 8px 24px rgba(11,37,69,.25);cursor:pointer}
.pc-chat-launch:hover{background:#D9602F;color:#fff}
.pc-chat-launch svg{width:22px;height:22px}
.pc-chat{position:fixed;right:16px;bottom:16px;z-index:1101;width:min(380px,calc(100vw - 32px));
  height:min(560px,calc(100vh - 32px));display:none;flex-direction:column;background:#fff;color:#102A43;
  border:1px solid #D9E2EC;border-radius:16px;box-shadow:0 16px 48px rgba(11,37,69,.28);overflow:hidden;text-align:left;
  font:400 16px/1.5 Inter,system-ui,sans-serif}
.pc-chat.pc-open{display:flex}
.pc-head{display:flex;align-items:center;gap:8px;padding:12px 12px 12px 16px;background:#0B2545;color:#fff}
.pc-head strong{flex:1;font-weight:600}
.pc-head small{display:block;font-size:12px;color:#A6B4C3;font-weight:400}
.pc-icon{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;flex:none;
  border:0;border-radius:12px;background:transparent;color:inherit;cursor:pointer}
.pc-icon svg{width:22px;height:22px}
.pc-head .pc-icon:hover{background:rgba(255,255,255,.12)}
.pc-icon[aria-pressed="true"]{color:#7BD389}
.pc-log{flex:1;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:10px;background:#F0F4F8}
.pc-msg{max-width:85%;padding:10px 14px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word}
.pc-bot{align-self:flex-start;background:#fff;border:1px solid #D9E2EC}
.pc-user{align-self:flex-end;background:#0E7C86;color:#fff}
.pc-status{align-self:center;font-size:14px;color:#627D98}
.pc-form{display:flex;align-items:center;gap:6px;padding:10px;border-top:1px solid #D9E2EC;background:#fff}
.pc-input{flex:1;min-width:0;height:48px;padding:0 14px;border:1px solid #BCCCDC;border-radius:10px;
  font:inherit;font-size:16px;color:#102A43;background:#fff}
.pc-input:focus{outline:none;border-color:#0E7C86;box-shadow:0 0 0 3px rgba(14,124,134,.3)}
.pc-form .pc-icon{color:#0E7C86}
.pc-form .pc-icon:hover{background:#F0F4F8}
.pc-send{background:#F2784B!important;color:#0B2545!important}
.pc-send:hover{background:#D9602F!important;color:#fff!important}
.pc-mic.pc-rec{background:#DC2626!important;color:#fff!important;animation:pc-pulse 1.2s infinite}
@keyframes pc-pulse{50%{box-shadow:0 0 0 6px rgba(220,38,38,.25)}}
.pc-note{padding:0 12px 10px;font-size:12px;color:#627D98;background:#fff}
.pc-chat button:focus-visible,.pc-chat-launch:focus-visible{outline:3px solid #0E7C86;outline-offset:2px}
.pc-chat button:disabled{opacity:.5;cursor:not-allowed}
@media (prefers-reduced-motion:reduce){.pc-mic.pc-rec{animation:none}}
@media (prefers-color-scheme:dark){
  .pc-chat{background:#0A0F1A;color:#F5F7FA;border-color:#1F3350}
  .pc-log{background:#0B2545}.pc-bot{background:#11203A;border-color:#1F3350;color:#F5F7FA}
  .pc-form,.pc-note{background:#0A0F1A;border-color:#1F3350}
  .pc-input{background:#11203A;border-color:#1F3350;color:#F5F7FA}
  .pc-form .pc-icon{color:#14B8A6}.pc-form .pc-icon:hover{background:#11203A}
}`;
  var style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);

  // ---------- icons ----------
  var I = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.4-4 8-9 8a9.8 9.8 0 0 1-4-.8L3 20l1.4-3.7A7.6 7.6 0 0 1 3 12c0-4.4 4-8 9-8s9 3.6 9 8Z"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path stroke-linecap="round" d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12h14M13 6l6 6-6 6"/></svg>',
    speaker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path stroke-linejoin="round" d="M11 5 6 9H3v6h3l5 4V5Z"/><path stroke-linecap="round" d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>',
  };

  // ---------- DOM ----------
  var launch = el("button", "pc-chat-launch", I.chat + "<span>Chat with us</span>");
  launch.type = "button";
  launch.setAttribute("aria-label", "Open chat with Puente Capital");

  var panel = el("section", "pc-chat");
  panel.setAttribute("aria-label", "Puente Capital chat");
  panel.innerHTML =
    '<div class="pc-head"><strong>Puente Capital<small>Real answers, short and straight</small></strong>' +
    (VOICE ? '<button type="button" class="pc-icon pc-speak" aria-label="Read replies aloud" aria-pressed="false">' + I.speaker + "</button>" : "") +
    '<button type="button" class="pc-icon pc-close" aria-label="Close chat">' + I.close + "</button></div>" +
    '<div class="pc-log" role="log" aria-live="polite"></div>' +
    '<form class="pc-form">' +
    (VOICE ? '<button type="button" class="pc-icon pc-mic" aria-label="Talk: tap to start recording">' + I.mic + "</button>" : "") +
    '<input class="pc-input" type="text" autocomplete="off" maxlength="1000" aria-label="Type your message" placeholder="Type or tap the mic…">' +
    '<button type="submit" class="pc-icon pc-send" aria-label="Send message">' + I.send + "</button></form>" +
    '<div class="pc-note">Information only, not an offer or approval. Please don’t share account numbers or SSNs here.</div>';

  document.body.appendChild(launch);
  document.body.appendChild(panel);

  var log = panel.querySelector(".pc-log");
  var form = panel.querySelector(".pc-form");
  var input = panel.querySelector(".pc-input");
  var sendBtn = panel.querySelector(".pc-send");
  var micBtn = panel.querySelector(".pc-mic");
  var speakBtn = panel.querySelector(".pc-speak");
  if (!VOICE) input.placeholder = "Type your question…";

  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html) n.innerHTML = html;
    return n;
  }
  function addMsg(text, who) {
    var m = el("div", "pc-msg " + (who === "user" ? "pc-user" : who === "bot" ? "pc-bot" : "pc-status"));
    m.textContent = text;
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
    return m;
  }
  function setBusy(b) {
    busy = b;
    sendBtn.disabled = b;
    if (micBtn && !recorder) micBtn.disabled = b;
  }
  function setSpeak(on) {
    speakReplies = on;
    save("puente-speak", on ? "1" : "0");
    if (speakBtn) {
      speakBtn.setAttribute("aria-pressed", on ? "true" : "false");
      speakBtn.setAttribute("aria-label", on ? "Stop reading replies aloud" : "Read replies aloud");
    }
    if (!on) stopAudio();
  }

  var greeted = false;
  function open() {
    panel.classList.add("pc-open");
    launch.style.display = "none";
    if (!greeted) { addMsg(GREETING, "bot"); greeted = true; }
    input.focus();
  }
  function close() {
    panel.classList.remove("pc-open");
    launch.style.display = "";
    stopRecording(true);
    stopAudio();
    launch.focus();
  }
  launch.addEventListener("click", open);
  panel.querySelector(".pc-close").addEventListener("click", close);
  panel.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
  if (speakBtn) {
    setSpeak(speakReplies);
    speakBtn.addEventListener("click", function () { unlockAudio(); setSpeak(!speakReplies); });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || busy) return;
    input.value = "";
    unlockAudio();
    lastVoiceLang = null;
    send(text);
  });

  // ---------- chat ----------
  function send(text) {
    history.push({ role: "user", content: text });
    addMsg(text, "user");
    setBusy(true);
    var bubble = addMsg("…", "bot");
    var reply = "";

    fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages: history }),
    })
      .then(function (res) {
        if (!res.ok || !res.body) throw new Error("chat " + res.status);
        var reader = res.body.getReader();
        var dec = new TextDecoder();
        function pump() {
          return reader.read().then(function (r) {
            if (r.done) return;
            reply += dec.decode(r.value, { stream: true });
            bubble.textContent = reply;
            log.scrollTop = log.scrollHeight;
            return pump();
          });
        }
        return pump();
      })
      .then(function () {
        reply = reply.trim();
        if (!reply) throw new Error("empty");
        history.push({ role: "assistant", content: reply });
        if (speakReplies) speak(reply);
      })
      .catch(function () {
        history.pop();
        bubble.textContent = "Sorry, I couldn't connect. Please try again, or call us to talk to a specialist.";
      })
      .then(function () { setBusy(false); });
  }

  // ---------- voice: record -> transcribe ----------
  if (micBtn) micBtn.addEventListener("click", function () {
    unlockAudio();
    if (recorder) stopRecording(false); else startRecording();
  });

  function pickMime() {
    var types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
    for (var i = 0; i < types.length; i++) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) return types[i];
    }
    return "";
  }

  function startRecording() {
    if (busy) return;
    stopAudio();
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var mime = pickMime();
      var chunks = [];
      var rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      rec.discard = false;
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        if (rec.discard) return;
        var blob = new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" });
        transcribe(blob);
      };
      recorder = rec;
      rec.start();
      micBtn.classList.add("pc-rec");
      micBtn.innerHTML = I.stop;
      micBtn.setAttribute("aria-label", "Stop recording and send");
      input.placeholder = "Listening… tap stop when you're done";
      recordTimer = setTimeout(function () { stopRecording(false); }, MAX_RECORD_MS);
    }).catch(function () {
      addMsg("I couldn't use your microphone. Check your browser's mic permission, or type instead.", "status");
    });
  }

  function stopRecording(discard) {
    clearTimeout(recordTimer);
    if (!recorder) return;
    var rec = recorder;
    recorder = null;
    rec.discard = !!discard;
    if (rec.state !== "inactive") rec.stop();
    micBtn.classList.remove("pc-rec");
    micBtn.innerHTML = I.mic;
    micBtn.setAttribute("aria-label", "Talk: tap to start recording");
    input.placeholder = "Type or tap the mic…";
  }

  function transcribe(blob) {
    if (blob.size < 1000) { addMsg("I didn't catch that. Tap the mic and try again.", "status"); return; }
    setBusy(true);
    var status = addMsg("Transcribing…", "status");
    fetch("/api/transcribe", { method: "POST", headers: { "content-type": blob.type }, body: blob })
      .then(function (res) { if (!res.ok) throw new Error("stt " + res.status); return res.json(); })
      .then(function (data) {
        status.remove();
        setBusy(false);
        var text = (data.transcript || "").trim();
        if (!text) { addMsg("I didn't catch that. Tap the mic and try again.", "status"); return; }
        lastVoiceLang = data.language;
        if (!speakReplies) setSpeak(true); // talked to us, so talk back
        send(text);
      })
      .catch(function () {
        status.textContent = "Voice isn't working right now. Please type your question.";
        setBusy(false);
      });
  }

  // ---------- voice: speak replies ----------
  function unlockAudio() {
    // Browsers only allow audio after a tap; create/resume the context during one.
    if (!VOICE) return;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") audioCtx.resume();
  }

  function stopAudio() {
    if (currentSource) { try { currentSource.stop(); } catch (e) {} currentSource = null; }
  }

  function guessLang(text) {
    if (lastVoiceLang && /^es/i.test(lastVoiceLang)) return "es";
    if (lastVoiceLang && /^en/i.test(lastVoiceLang)) return "en";
    var es = (text.match(/[ñ¿¡áéíóú]|\b(el|la|los|las|usted|para|que|negocio|dinero|hablamos)\b/gi) || []).length;
    return es >= 2 ? "es" : "en";
  }

  function speak(text) {
    if (!audioCtx) return;
    fetch("/api/speak", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: text, lang: guessLang(text) }),
    })
      .then(function (res) { if (!res.ok) throw new Error("tts " + res.status); return res.arrayBuffer(); })
      .then(function (buf) {
        return new Promise(function (resolve, reject) { audioCtx.decodeAudioData(buf, resolve, reject); });
      })
      .then(function (audio) {
        if (!speakReplies) return;
        stopAudio();
        var src = audioCtx.createBufferSource();
        src.buffer = audio;
        src.connect(audioCtx.destination);
        src.onended = function () { if (currentSource === src) currentSource = null; };
        currentSource = src;
        src.start();
      })
      .catch(function () { /* text reply is already on screen; skip audio quietly */ });
  }
})();
