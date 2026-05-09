(function () {
  "use strict";

  const PAGE_MM = {
    a4: { w: 210, h: 297 },
    letter: { w: 215.9, h: 279.4 },
    legal: { w: 215.9, h: 355.6 },
    a3: { w: 297, h: 420 },
    a5: { w: 148, h: 210 },
  };

  const PT_PER_MM = 72 / 25.4;

  const dropzone = document.getElementById("dropzone");
  const fileInput = document.getElementById("file-input");
  const thumbsEl = document.getElementById("thumbs");
  const emptyState = document.getElementById("empty-state");
  const btnClear = document.getElementById("btn-clear");
  const btnPdf = document.getElementById("btn-pdf");
  const pageSizeEl = document.getElementById("page-size");
  const orientationEl = document.getElementById("orientation");
  const marginEl = document.getElementById("margin-mm");
  const qualityEl = document.getElementById("quality");

  /** @type {{ id: string, url: string, naturalW: number, naturalH: number }[]} */
  let items = [];
  let dragId = null;

  function mmToPt(mm) {
    return mm * PT_PER_MM;
  }

  function updateEmpty() {
    const has = items.length > 0;
    emptyState.classList.toggle("hidden", has);
    btnClear.disabled = !has;
    btnPdf.disabled = !has;
  }

  function revokeUrls() {
    items.forEach((i) => URL.revokeObjectURL(i.url));
  }

  function addFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) =>
      /^image\/(jpeg|png|webp|gif)$/i.test(f.type)
    );
    for (const file of files) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        items.push({
          id: crypto.randomUUID(),
          url,
          naturalW: img.naturalWidth,
          naturalH: img.naturalHeight,
        });
        renderThumbs();
        updateEmpty();
      };
      img.onerror = () => URL.revokeObjectURL(url);
      img.src = url;
    }
  }

  function renderThumbs() {
    thumbsEl.innerHTML = "";
    items.forEach((item, index) => {
      const wrap = document.createElement("div");
      wrap.className = "thumb";
      wrap.draggable = true;
      wrap.dataset.id = item.id;
      wrap.dataset.index = String(index);

      const img = document.createElement("img");
      img.src = item.url;
      img.alt = "ภาพตัวอย่าง";

      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "thumb-remove";
      rm.textContent = "ลบ";
      rm.addEventListener("click", (e) => {
        e.stopPropagation();
        removeItem(item.id);
      });

      wrap.appendChild(img);
      wrap.appendChild(rm);

      wrap.addEventListener("dragstart", (e) => {
        dragId = item.id;
        wrap.classList.add("dragging");
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", item.id);
      });
      wrap.addEventListener("dragend", () => {
        wrap.classList.remove("dragging");
        dragId = null;
      });
      wrap.addEventListener("dragover", (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      });
      wrap.addEventListener("drop", (e) => {
        e.preventDefault();
        const fromId = e.dataTransfer.getData("text/plain") || dragId;
        if (!fromId || fromId === item.id) return;
        const fromIdx = items.findIndex((x) => x.id === fromId);
        const toIdx = items.findIndex((x) => x.id === item.id);
        if (fromIdx < 0 || toIdx < 0) return;
        const [moved] = items.splice(fromIdx, 1);
        items.splice(toIdx, 0, moved);
        renderThumbs();
      });

      thumbsEl.appendChild(wrap);
    });
  }

  function removeItem(id) {
    const idx = items.findIndex((x) => x.id === id);
    if (idx < 0) return;
    const [removed] = items.splice(idx, 1);
    URL.revokeObjectURL(removed.url);
    renderThumbs();
    updateEmpty();
  }

  function clearAll() {
    revokeUrls();
    items = [];
    renderThumbs();
    updateEmpty();
  }

  /**
   * @param {string} paperKey
   * @param {string} orient
   * @param {number} imgW
   * @param {number} imgH
   */
  function getPageDimensionsPt(paperKey, orient, imgW, imgH) {
    if (paperKey === "fit") {
      return { mode: "fit" };
    }

    const mm = PAGE_MM[paperKey];
    let w = mmToPt(mm.w);
    let h = mmToPt(mm.h);

    if (orient === "portrait" && w > h) [w, h] = [h, w];
    if (orient === "landscape" && h > w) [w, h] = [h, w];
    if (orient === "auto") {
      const imgWide = imgW > imgH;
      const pagePortrait = h > w;
      if (imgWide === pagePortrait) [w, h] = [h, w];
    }

    return { mode: "fixed", w, h };
  }

  async function imageToJpegDataUrl(srcUrl, quality) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = srcUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL("image/jpeg", quality);
  }

  async function buildPdf() {
    const { PDFDocument } = PDFLib;
    const pdf = await PDFDocument.create();
    const marginMm = Math.max(0, Number(marginEl.value) || 0);
    const marginPt = mmToPt(marginMm);
    const quality = Number(qualityEl.value) || 0.85;
    const paperKey = pageSizeEl.value;
    const orient = orientationEl.value;

    for (const item of items) {
      const dataUrl = await imageToJpegDataUrl(item.url, quality);
      const b64 = dataUrl.split(",")[1];
      const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const embed = await pdf.embedJpg(bytes);

      const pageSpec = getPageDimensionsPt(
        paperKey,
        orient,
        embed.width,
        embed.height
      );

      if (pageSpec.mode === "fit") {
        const pageW = embed.width + marginPt * 2;
        const pageH = embed.height + marginPt * 2;
        const page = pdf.addPage([pageW, pageH]);
        page.drawImage(embed, {
          x: marginPt,
          y: marginPt,
          width: embed.width,
          height: embed.height,
        });
        continue;
      }

      const pageW = pageSpec.w;
      const pageH = pageSpec.h;
      const iw = embed.width;
      const ih = embed.height;
      const innerW = pageW - marginPt * 2;
      const innerH = pageH - marginPt * 2;
      const scale = Math.min(innerW / iw, innerH / ih);
      const drawW = iw * scale;
      const drawH = ih * scale;
      const x = marginPt + (innerW - drawW) / 2;
      const y = marginPt + (innerH - drawH) / 2;

      const page = pdf.addPage([pageW, pageH]);
      page.drawImage(embed, { x, y, width: drawW, height: drawH });
    }

    const out = await pdf.save();
    const blob = new Blob([out], { type: "application/pdf" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "images.pdf";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  dropzone.addEventListener("click", () => fileInput.click());
  dropzone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener("change", () => {
    addFiles(fileInput.files);
    fileInput.value = "";
  });

  ["dragenter", "dragover"].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add("dragover");
    });
  });

  ["dragleave", "drop"].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove("dragover");
    });
  });

  dropzone.addEventListener("drop", (e) => {
    addFiles(e.dataTransfer.files);
  });

  btnClear.addEventListener("click", clearAll);

  btnPdf.addEventListener("click", async () => {
    if (!items.length || typeof PDFLib === "undefined") return;
    btnPdf.disabled = true;
    const label = btnPdf.textContent;
    btnPdf.textContent = "กำลังสร้าง…";
    try {
      await buildPdf();
    } catch (err) {
      console.error(err);
      alert("สร้าง PDF ไม่สำเร็จ ลองลดจำนวนรูปหรือคุณภาพ");
    } finally {
      btnPdf.textContent = label;
      btnPdf.disabled = false;
      updateEmpty();
    }
  });

  updateEmpty();
})();
