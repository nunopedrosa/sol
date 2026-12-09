/* Shadow geometry for a rectangular footprint at a given sun position. */
(function (global) {
  'use strict';

  var DEG = Math.PI / 180;

  function convexHull(points) {
    var pts = points.slice(0).sort(function (a, b) {
      if (a[0] === b[0]) { return a[1] - b[1]; }
      return a[0] - b[0];
    });
    function cross(o, a, b) {
      return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    }
    var lower = [];
    for (var i = 0; i < pts.length; i += 1) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) {
        lower.pop();
      }
      lower.push(pts[i]);
    }
    var upper = [];
    for (var j = pts.length - 1; j >= 0; j -= 1) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[j]) <= 0) {
        upper.pop();
      }
      upper.push(pts[j]);
    }
    lower.pop();
    upper.pop();
    return lower.concat(upper);
  }

  /* Coordinates are x = east, y = north. Bearing is clockwise from north. */
  function forSun(sun, height, width, depth, bearing) {
    if (!sun || sun.altitude <= 0) {
      return null;
    }
    var length = height / Math.tan(sun.altitude * DEG);
    var direction = (sun.azimuth + 180) % 360;
    var dx = Math.sin(direction * DEG) * length;
    var dy = Math.cos(direction * DEG) * length;

    var halfWidth = width / 2;
    var halfDepth = depth / 2;
    var corners = [
      [-halfWidth, -halfDepth],
      [halfWidth, -halfDepth],
      [halfWidth, halfDepth],
      [-halfWidth, halfDepth]
    ];

    var b = bearing * DEG;
    var cb = Math.cos(b);
    var sb = Math.sin(b);
    var base = [];
    for (var i = 0; i < corners.length; i += 1) {
      base.push([
        corners[i][0] * cb + corners[i][1] * sb,
        -corners[i][0] * sb + corners[i][1] * cb
      ]);
    }

    var projected = [];
    for (var j = 0; j < base.length; j += 1) {
      projected.push([base[j][0] + dx, base[j][1] + dy]);
    }

    return {
      length: length,
      direction: direction,
      dx: dx,
      dy: dy,
      height: height,
      width: width,
      depth: depth,
      bearing: bearing,
      base: base,
      projected: projected,
      hull: convexHull(base.concat(projected))
    };
  }

  function extent(shadow) {
    var max = 0;
    var points = shadow.hull.concat(shadow.base);
    for (var i = 0; i < points.length; i += 1) {
      max = Math.max(max, Math.abs(points[i][0]), Math.abs(points[i][1]));
    }
    return Math.max(max, 0.001);
  }

  global.SolShadow = {
    convexHull: convexHull,
    forSun: forSun,
    extent: extent
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.SolShadow;
  }
})(typeof window !== 'undefined' ? window : this);
