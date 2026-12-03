// Mockup map scene: the real USGS orthoimagery (public domain, img/aerial-usgs.jpg, zoom 16
// tiles stitched by docs/design/tools/stitch-usgs.py) with the sample property from
// packages/shared/src/sample.ts projected onto it. Markers are drawn at screen size, so the
// aerial can be framed at any zoom while chrome stays the size the spec gives.
(function () {
  // Pixel positions in the 2048 x 2048 mosaic (output of stitch-usgs.py).
  var SCENE = {
    boundary: [[512, 1424.3], [1397.5, 1424.3], [1397.5, 998.4], [1164.4, 998.4], [1164.4, 542.1], [512, 542.1]],
    areas: {
      'North 40': [[535.3, 907.2], [954.7, 907.2], [954.7, 572.5], [535.3, 572.5]],
      'Creek Bottom': [[605.2, 1333], [1024.6, 1333], [1164.4, 1120.1], [745, 1028.8], [605.2, 1150.5]],
    },
    stands: {
      'Creek Stand': { at: [791.6, 1211.4], icon: 'tree-pine' },
      'Big Oak Ladder': { at: [675.1, 706.4], icon: 'arrow-up-from-line' },
      'Field Blind': { at: [861.5, 828.1], icon: 'tent' },
    },
  };

  function icon(name, size) {
    return '<svg class="i" data-s="' + (size || 16) + '" viewBox="0 0 24 24">' + (window.ICONS[name] || '') + '</svg>';
  }
  window.icon = icon;
  // <i data-i="name" data-s="16"></i> -> inline lucide svg
  window.drawIcons = function (root) {
    (root || document).querySelectorAll('i[data-i]').forEach(function (el) {
      el.outerHTML = icon(el.dataset.i, el.dataset.s);
    });
  };

  /**
   * opts: { cx, cy, zoom, stands: { name: { sel, closed, sub, side } }, hunters: [{ at, initials,
   *   name, sub, stale, side }], you: { at, wind }, areas: bool, areaLabels: bool, dim: 0..1 }
   */
  window.mapScene = function (el, o) {
    var W = el.clientWidth, H = el.clientHeight, z = o.zoom || 1;
    var cx = o.cx != null ? o.cx : 900, cy = o.cy != null ? o.cy : 980;
    function P(p) { return [(p[0] - cx) * z + W / 2, (p[1] - cy) * z + H / 2]; }
    var html = '';
    var tl = P([0, 0]);
    html += '<img src="img/aerial-usgs.jpg" alt="" style="left:' + tl[0] + 'px;top:' + tl[1] + 'px;width:' + 2048 * z + 'px;height:' + 2048 * z + 'px">';
    el.style.opacity = o.dim ? 1 - o.dim : '';
    var pts = function (arr) { return arr.map(function (p) { var q = P(p); return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '); };
    var svg = '<svg class="lines" viewBox="0 0 ' + W + ' ' + H + '">';
    if (o.areas !== false) {
      Object.keys(SCENE.areas).forEach(function (k) {
        svg += '<polygon points="' + pts(SCENE.areas[k]) + '" fill="none" stroke="var(--map-casing)" stroke-opacity=".35" stroke-width="3"/>';
        svg += '<polygon points="' + pts(SCENE.areas[k]) + '" fill="var(--map-line)" fill-opacity=".06" stroke="var(--map-line)" stroke-width="1.5" stroke-dasharray="6 4"/>';
      });
    }
    svg += '<polygon points="' + pts(SCENE.boundary) + '" fill="none" stroke="var(--map-casing)" stroke-opacity=".55" stroke-width="5" stroke-linejoin="round"/>';
    svg += '<polygon points="' + pts(SCENE.boundary) + '" fill="none" stroke="var(--map-line)" stroke-width="2.5" stroke-linejoin="round"/>';
    if (o.you && o.you.wind != null) {
      var y = P(o.you.at), a = o.you.wind * Math.PI / 180, L = 120, s = 0.38;
      var p1 = [y[0] + Math.sin(a - s) * L, y[1] - Math.cos(a - s) * L], p2 = [y[0] + Math.sin(a + s) * L, y[1] - Math.cos(a + s) * L];
      svg += '<path d="M' + y[0] + ',' + y[1] + ' L' + p1 + ' A' + L + ',' + L + ' 0 0 1 ' + p2 + ' Z" fill="var(--primary)" fill-opacity=".16" stroke="var(--primary)" stroke-opacity=".55" stroke-width="1"/>';
    }
    svg += '</svg>';
    html += svg;
    if (o.areaLabels !== false && o.areas !== false) {
      Object.keys(SCENE.areas).forEach(function (k) {
        var a = SCENE.areas[k], xs = a.map(function (p) { return p[0]; }), ys = a.map(function (p) { return p[1]; });
        var q = P([(Math.min.apply(0, xs) + Math.max.apply(0, xs)) / 2, Math.min.apply(0, ys)]);
        html += '<div class="lbl area halo" style="left:' + q[0] + 'px;top:' + (q[1] + 12) + 'px">' + k + '</div>';
      });
    }
    var st = o.stands || {};
    Object.keys(SCENE.stands).forEach(function (k) {
      var s = SCENE.stands[k], c = st[k] || {}, q = P(s.at);
      if (c.hidden) return;
      html += '<div class="mk stand' + (c.sel ? ' sel' : '') + (c.closed ? ' closed' : '') + '" style="left:' + q[0] + 'px;top:' + q[1] + 'px">' + icon(s.icon, 16) + '</div>';
      if (o.labels !== false && !c.nolabel) {
        var left = c.side === 'left';
        html += '<div class="lbl halo" style="' + (left ? 'right:' + (W - q[0] + 20) : 'left:' + (q[0] + 20)) + 'px;top:' + q[1] + 'px;' + (left ? 'text-align:right' : '') + '">' + k + (c.sub ? '<small>' + c.sub + '</small>' : '') + '</div>';
      }
    });
    (o.hunters || []).forEach(function (h) {
      var q = P(h.at), left = h.side === 'left';
      html += '<div class="mk hunter' + (h.stale ? ' stale' : '') + '" style="left:' + q[0] + 'px;top:' + q[1] + 'px">' + h.initials + '</div>';
      if (h.name) html += '<div class="lbl halo" style="' + (left ? 'right:' + (W - q[0] + 22) : 'left:' + (q[0] + 22)) + 'px;top:' + q[1] + 'px;' + (left ? 'text-align:right' : '') + '">' + h.name + (h.sub ? '<small class="num">' + h.sub + '</small>' : '') + '</div>';
    });
    if (o.you) {
      var q = P(o.you.at);
      html += '<div class="mk you" style="left:' + q[0] + 'px;top:' + q[1] + 'px"></div>';
    }
    el.innerHTML = html;
  };

  // ?light switches a mockup to the daylight theme.
  if (/light/.test(location.search)) document.documentElement.className = document.documentElement.className.replace('dark', '') + ' light';
})();
