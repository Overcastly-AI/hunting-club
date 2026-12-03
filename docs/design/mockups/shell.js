// The admin sidebar (shadcn Sidebar, variant inset), shared by the admin mockups.
// <aside data-sidebar="My club"></aside> is replaced with the sidebar, that item selected.
(function () {
  var html = "<aside class=\"sidebar\">\n    <div class=\"sb-head\">\n      <span class=\"avatar sq\" style=\"background:var(--accent)\">OR</span>\n      <div class=\"t\"><b>Oak Ridge Hunt Club</b><span class=\"num\">Club plan \u00b7 640 acres</span></div>\n      <i data-i=\"chevrons-up-down\" data-s=\"16\"></i>\n    </div>\n    <nav class=\"sb-group\">\n      <div class=\"sb-glabel\">Club</div>\n      <a class=\"sb-item\"><i data-i=\"map\"></i>My club</a>\n      <a class=\"sb-item\"><i data-i=\"users\"></i>Roster</a>\n      <a class=\"sb-item\"><i data-i=\"tree-pine\"></i>Stands and areas</a>\n      <a class=\"sb-item\"><i data-i=\"clipboard-list\"></i>Harvests</a>\n      <a class=\"sb-item\"><i data-i=\"package\"></i>Map packs</a>\n    </nav>\n    <nav class=\"sb-group\">\n      <div class=\"sb-glabel\">Account</div>\n      <a class=\"sb-item\"><i data-i=\"credit-card\"></i>Billing<span class=\"badge warning num\">Trial \u00b7 2 days</span></a>\n      <a class=\"sb-item\"><i data-i=\"settings\"></i>Club settings</a>\n    </nav>\n    <div class=\"sb-foot\">\n      <div class=\"sb-head\">\n        <span class=\"avatar\">DM</span>\n        <div class=\"t\"><b>Dale Morgan</b><span>Club admin</span></div>\n        <i data-i=\"chevrons-up-down\" data-s=\"16\"></i>\n      </div>\n    </div>\n  </aside>";
  document.querySelectorAll('aside[data-sidebar]').forEach(function (el) {
    var on = el.dataset.sidebar;
    el.outerHTML = html.replace(new RegExp('<a class="sb-item">(<i[^>]*></i>)' + on + '(<|$)'), '<a class="sb-item on">$1' + on + '$2');
  });
})();
