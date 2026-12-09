/* Local PNG, PDF, JSON and link export. No external services. */
(function (global) {
  'use strict';

  function downloadBlob(blob, filename) {
    if (global.navigator && global.navigator.msSaveOrOpenBlob) {
      global.navigator.msSaveOrOpenBlob(blob, filename);
      return true;
    }
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    setTimeout(function () {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }, 1500);
    return true;
  }

  function downloadJson(object, filename) {
    var text = JSON.stringify(object, null, 2);
    var blob = new Blob([text], { type: 'application/json' });
    return downloadBlob(blob, filename);
  }

  function svgToCanvas(svg, scale, background) {
    return new Promise(function (resolve, reject) {
      var clone = svg.cloneNode(true);
      var box = (svg.getAttribute('viewBox') || '0 0 600 600').split(/\s+/);
      var width = Math.max(1, Math.round(parseFloat(box[2]) * (scale || 2)));
      var height = Math.max(1, Math.round(parseFloat(box[3]) * (scale || 2)));
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      clone.setAttribute('width', width);
      clone.setAttribute('height', height);
      clone.removeAttribute('class');
      var data = new XMLSerializer().serializeToString(clone);
      var image = new Image();
      image.onload = function () {
        var canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = background || '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(image, 0, 0, width, height);
        resolve(canvas);
      };
      image.onerror = function () {
        reject(new Error('svgImage'));
      };
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data);
    });
  }

  function canvasToJpegBytes(canvas) {
    var data = canvas.toDataURL('image/jpeg', 0.92);
    var binary = global.atob(data.split(',')[1]);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function textBytes(text) {
    var bytes = new Uint8Array(text.length);
    for (var i = 0; i < text.length; i += 1) {
      bytes[i] = text.charCodeAt(i) & 0xff;
    }
    return bytes;
  }

  function escapePdf(text) {
    return String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  }

  function buildPdf(jpeg, imageWidth, imageHeight, title) {
    var landscape = imageWidth >= imageHeight;
    var pageWidth = landscape ? 842 : 595;
    var pageHeight = landscape ? 595 : 842;
    var margin = 36;
    var scale = Math.min((pageWidth - 2 * margin) / imageWidth, (pageHeight - 2 * margin) / imageHeight);
    var drawWidth = imageWidth * scale;
    var drawHeight = imageHeight * scale;
    var x = (pageWidth - drawWidth) / 2;
    var y = (pageHeight - drawHeight) / 2;
    var content = 'q\n' + drawWidth.toFixed(2) + ' 0 0 ' + drawHeight.toFixed(2) + ' ' +
      x.toFixed(2) + ' ' + y.toFixed(2) + ' cm\n/Im0 Do\nQ\n';

    var chunks = [];
    var length = 0;
    var offsets = {};

    function add(value) {
      var bytes = typeof value === 'string' ? textBytes(value) : value;
      chunks.push(bytes);
      length += bytes.length;
    }

    function begin(objectNumber) {
      offsets[objectNumber] = length;
      add(objectNumber + ' 0 obj\n');
    }

    add('%PDF-1.4\n');
    add('%\xFF\xFF\xFF\xFF\n');

    begin(1);
    add('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    begin(2);
    add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
    begin(3);
    add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageWidth + ' ' + pageHeight + '] ' +
      '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n');
    begin(4);
    add('<< /Type /XObject /Subtype /Image /Width ' + imageWidth + ' /Height ' + imageHeight +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n');
    add(jpeg);
    add('\nendstream\nendobj\n');
    begin(5);
    add('<< /Length ' + textBytes(content).length + ' >>\nstream\n' + content + 'endstream\nendobj\n');
    begin(6);
    add('<< /Title (' + escapePdf(title || 'Sol') + ') /Producer (Sol) >>\nendobj\n');

    var xrefOffset = length;
    add('xref\n0 7\n0000000000 65535 f \n');
    for (var i = 1; i <= 6; i += 1) {
      var offset = String(offsets[i]);
      while (offset.length < 10) { offset = '0' + offset; }
      add(offset + ' 00000 n \n');
    }
    add('trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n');

    var output = new Uint8Array(length);
    var position = 0;
    for (var c = 0; c < chunks.length; c += 1) {
      output.set(chunks[c], position);
      position += chunks[c].length;
    }
    return new Blob([output], { type: 'application/pdf' });
  }

  function downloadPng(svg, filename, background) {
    return svgToCanvas(svg, 2, background).then(function (canvas) {
      if (canvas.toBlob) {
        return new Promise(function (resolve, reject) {
          canvas.toBlob(function (blob) {
            if (!blob) { reject(new Error('png')); return; }
            downloadBlob(blob, filename);
            resolve(true);
          }, 'image/png');
        });
      }
      var data = canvas.toDataURL('image/png');
      var binary = global.atob(data.split(',')[1]);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i += 1) { bytes[i] = binary.charCodeAt(i); }
      downloadBlob(new Blob([bytes], { type: 'image/png' }), filename);
      return true;
    });
  }

  function downloadPdf(svg, filename, title, background) {
    return svgToCanvas(svg, 2, background).then(function (canvas) {
      var jpeg = canvasToJpegBytes(canvas);
      downloadBlob(buildPdf(jpeg, canvas.width, canvas.height, title), filename);
      return true;
    });
  }

  function copyText(text) {
    if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
      return global.navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () {
        return fallbackCopy(text);
      });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'readonly');
    area.style.position = 'fixed';
    area.style.top = '0';
    area.style.left = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function shareOrCopy(url, title) {
    if (global.navigator && global.navigator.share) {
      return global.navigator.share({ title: title, url: url }).then(function () {
        return 'shared';
      }).catch(function (error) {
        if (error && error.name === 'AbortError') { return 'cancelled'; }
        return copyText(url).then(function (ok) { return ok ? 'copied' : 'failed'; });
      });
    }
    return copyText(url).then(function (ok) { return ok ? 'copied' : 'failed'; });
  }

  global.SolExport = {
    downloadBlob: downloadBlob,
    downloadJson: downloadJson,
    downloadPng: downloadPng,
    downloadPdf: downloadPdf,
    buildPdf: buildPdf,
    copyText: copyText,
    shareOrCopy: shareOrCopy
  };
})(window);
