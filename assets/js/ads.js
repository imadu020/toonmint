/* ToonMint — ad loader. Adsterra wired 5 Dec 2026 (site 6255146).
   page-top = 728x90 banner · in-content = 300x250 banner (below the studio,
   never over the canvas/controls) · page-bottom = 300x250 banner + Native
   banner (below content). Empty slots remove themselves — nothing shows.
   No popunder, no social bar.
   Download pattern: the site's real Smartlink (the labelled Sponsored link
   in the footer) opens ONCE per session, in a new tab, alongside a genuine
   export download — the download itself is never blocked or delayed. */
window.SMARTLINK_URL = "https://araplhn.org/4/61b58e6d25be57e93412f6c7ef01283a";
window.ADS_CONFIG = {
  slots: {
    "page-top": "<script>atOptions={'key':'571b6e39a44da0003b174b8a58e79168','format':'iframe','height':90,'width':728,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/571b6e39a44da0003b174b8a58e79168/invoke.js\"></script>",
    "in-content": "<script>atOptions={'key':'571b6e39a44da0003b174b8a58e79168','format':'iframe','height':250,'width':300,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/571b6e39a44da0003b174b8a58e79168/invoke.js\"></script>",
    "page-bottom": "<script>atOptions={'key':'571b6e39a44da0003b174b8a58e79168','format':'iframe','height':250,'width':300,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/571b6e39a44da0003b174b8a58e79168/invoke.js\"></script><script async fetchpriority=\"high\" data-cfasync=\"false\" src=\"https://bauval.org/21/571b6e39a44da0003b174b8a58e79168/invoke.js\"></script><div id=\"container-571b6e39a44da0003b174b8a58e79168\"></div>"
  }
};
(function () {
  var cfg = window.ADS_CONFIG || { slots: {} };
  function fill(slot) {
    var code = cfg.slots[slot.getAttribute("data-slot")];
    if (!code) return false;
    var label = document.createElement("div");
    label.className = "ad-label";
    label.textContent = "Advertisement";
    slot.appendChild(label);
    var box = document.createElement("div");
    box.innerHTML = code;
    slot.appendChild(box);
    /* Adsterra codes are script tags — re-run them so they execute */
    box.querySelectorAll("script").forEach(function (old) {
      var s = document.createElement("script");
      for (var i = 0; i < old.attributes.length; i++) {
        s.setAttribute(old.attributes[i].name, old.attributes[i].value);
      }
      s.textContent = old.textContent;
      old.replaceWith(s);
    });
    slot.classList.add("filled");
    return true;
  }
  var smartlinkOpened = false;
  function openSmartlinkOnce() {
    if (smartlinkOpened) return;
    try {
      if (sessionStorage.getItem("toonmint-smartlink")) { smartlinkOpened = true; return; }
      sessionStorage.setItem("toonmint-smartlink", "1");
    } catch (e) { /* storage unavailable: the in-memory flag still gates it */ }
    smartlinkOpened = true;
    window.open(window.SMARTLINK_URL, "_blank", "noopener");
  }
  function wireDownloads() {
    /* Genuine download moments only: the MP4/GIF Download link in the export
       modal, and the PNG sprite-sheet / PNG frame buttons (they download
       directly). The handler never prevents or delays the download. */
    ["exportDownload", "btnExportSprite", "btnExportFrame"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("click", openSmartlinkOnce);
    });
  }
  function run() {
    document.querySelectorAll(".ad-slot[data-slot]").forEach(function (slot) {
      if (!fill(slot)) {
        /* No code yet: remove the empty slot so no blank box ever shows */
        setTimeout(function () { slot.remove(); }, 4500);
      }
    });
    wireDownloads();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else { run(); }
})();
