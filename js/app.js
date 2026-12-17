/* =========================================================
   AUTO COLLAGE - APPDIGI
   PRINT LAYOUT + PHOTO NUMBER PAIRING
========================================================= */


const state = {
    files: [],
    groups: new Map(),
    sizes: new Map(),
    placements: [],
    canvas: null,
    zoom: 0.5,
    generated: false,
    template: null,
    frames: [],
    canvasReady: false,
    drag: {
        active: false,
        placement: null,
        startX: 0,
        startY: 0,
        startLeft: 0,
        startTop: 0
    },
    crop: {
        item:null,
        aspect:1,
        sourceRect:null,
        zoom:1,
        display:null,
        selectionStage:null,
        imageOffsetX:0,
        imageOffsetY:0,
        movingImage:false,
        movingFrame:false,
        resizing:false,
        resizeHandle:null,
        startX:0,
        startY:0,
        startSelection:null,
        startOffsetX:0,
        startOffsetY:0,
        mode:"modal",
        canvasSelection:null,
        canvasDragging:false,
        canvasResizing:false,
        resizeHandle:null,
        startCanvasX:0,
        startCanvasY:0,
        startCanvasSelection:null
    }
};

const $ = s => document.querySelector(s);

const fileInput = $("#photoInput");
const fileList = $("#pairList");
const sizeList = $("#sizeControls");
const uploadSizeMode = $("#uploadSizeMode");

const canvasWidth = $("#canvasWidth");
const canvasHeight = $("#canvasHeight");
const dpiInput = $("#dpi");
const marginInput = $("#margin");
const gapInput = $("#gap");
const autoSpacing = $("#autoSpacing");

const generateBtn = $("#generateBtn");
const shuffleBtn = $("#shuffleBtn");
const resetBtn = $("#resetBtn");

const previewCanvas = $("#collageCanvas");
const canvasWorkspace = $("#canvasWorkspace");
const canvasWrapper = $("#canvasWrapper");

const zoomValue = $("#zoomValue");
const zoomOutBtn = $("#zoomOutBtn");
const zoomInBtn = $("#zoomInBtn");

const exportPngBtn = $("#exportPngBtn");
const exportJpgBtn = $("#exportJpgBtn");
const exportBtn = $("#exportBtn");

const pixelInfo = $("#pixelInfo");
const canvasRatio = $("#canvasRatio");
const previewInfo = $("#previewInfo");
const placedCount = $("#placedCount");
const photoCounter = $("#photoCounter");
const canvasSizeInfo = $("#canvasSizeInfo");
const resolutionInfo = $("#resolutionInfo");
const layoutStatus = $("#layoutStatus");
const fileWarning = $("#fileWarning");
const createCanvasBtn = $("#createCanvasBtn");
const addFrameBtn = $("#addFrameBtn");
const frameWidthInput = $("#frameWidth");
const frameHeightInput = $("#frameHeight");
const frameXInput = $("#frameX");
const frameYInput = $("#frameY");
const cropModal=$("#cropModal"),cropCanvas=$("#cropCanvas"),cropStage=$("#cropStage"),cropSelection=$("#cropSelection"),cropTitle=$("#cropTitle"),cropSubtitle=$("#cropSubtitle"),cropRatioLabel=$("#cropRatioLabel"),cropZoom=$("#cropZoom"),cropResetBtn=$("#cropResetBtn"),cropCloseBtn=$("#cropCloseBtn"),cropCancelBtn=$("#cropCancelBtn"),cropSaveBtn=$("#cropSaveBtn"),cropCanvasBtn=$("#cropCanvasBtn"),workspaceGenerateBtn=$("#workspaceGenerateBtn");

function cmToPx(cm, dpi) {
    return Number(cm) * Number(dpi) / 2.54;
}

function n(v, fallback = 0) {
    const x = Number(v);
    return Number.isFinite(x) ? x : fallback;
}

function esc(v) {
    return String(v)
        .replaceAll("&","&amp;")
        .replaceAll("<","&lt;")
        .replaceAll(">","&gt;")
        .replaceAll('"',"&quot;")
        .replaceAll("'","&#039;");
}

/* =========================================================
   FILE NAME PARSER
   PAIRING = NOMOR FOTO YANG SAMA
========================================================= */

function normalizePhotoId(value) {
    let s = String(value || "")
        .replace(/\bcopy\b(?:\s*\d+)?/ig, " ")
        .replace(/[()[\]]/g, " ")
        .trim();

    /*
     * Nomor foto adalah angka yang menempel/berdekatan
     * dengan nama foto, misalnya:
     * DSCF1123 -> 1123
     * DSCF 1123 -> 1123
     * 1123 -> 1123
     */
    const nums = s.match(/\d+/g);

    if (nums && nums.length) {
        return nums[nums.length - 1];
    }

    return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function parseFilename(filename) {
    const name = String(filename || "").replace(/\.[^/.]+$/, "").trim();

    // Ukuran pada nama file bersifat opsional. Jika tersedia, tetap dipakai
    // untuk mode Pas Foto Sekolah; jika tidak, foto diterima sebagai foto bebas.
    const sizeMatch = name.match(
        /(\d+(?:[.,]\d+)?)\s*[xX×]\s*(\d+(?:[.,]\d+)?)/i
    );

    if (!sizeMatch) {
        const id = normalizePhotoId(name) || name || "foto";
        return {
            valid: true,
            id,
            displayId: name || "Foto",
            width: null,
            height: null,
            sizeKey: "auto",
            explicitSize: false
        };
    }

    const width = n(sizeMatch[1].replace(",", "."));
    const height = n(sizeMatch[2].replace(",", "."));
    const beforeSize = name.slice(0, sizeMatch.index).trim();
    const afterSize = name.slice(sizeMatch.index + sizeMatch[0].length).trim();
    const rawId = beforeSize || afterSize || name;

    return {
        valid: true,
        id: normalizePhotoId(rawId) || rawId,
        displayId: rawId,
        width,
        height,
        sizeKey: `${width}x${height}`,
        explicitSize: true
    };
}
/* Read physical print dimensions embedded in JPEG/PNG metadata.
   This reads bytes only; it never rewrites or recompresses the uploaded File. */
async function readPhysicalSizeCm(file, naturalWidth, naturalHeight) {
    try {
        const buffer = await file.slice(0, Math.min(file.size, 2 * 1024 * 1024)).arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const view = new DataView(buffer);
        const inchToCm = 2.54;
        const valid = (w, h) => Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 && w < 100000 && h < 100000;

        // PNG pHYs: pixels per metre.
        if (bytes.length > 32 && bytes[0] === 0x89 && bytes[1] === 0x50) {
            let p = 8;
            while (p + 12 <= bytes.length) {
                const len = view.getUint32(p, false);
                const type = String.fromCharCode(bytes[p+4], bytes[p+5], bytes[p+6], bytes[p+7]);
                if (len > bytes.length || p + 12 + len > bytes.length) break;
                if (type === "pHYs" && len >= 9 && bytes[p+16] === 1) {
                    const xppm = view.getUint32(p+8, false), yppm = view.getUint32(p+12, false);
                    const w = naturalWidth * 100 / xppm, h = naturalHeight * 100 / yppm;
                    if (xppm && yppm && valid(w,h)) return {widthCm:w,heightCm:h,source:"PNG pHYs"};
                    break;
                }
                p += 12 + len;
            }
        }

        // JPEG JFIF density or EXIF X/YResolution + ResolutionUnit.
        if (bytes[0] === 0xFF && bytes[1] === 0xD8) {
            let density = null, p = 2;
            while (p + 4 < bytes.length && bytes[p] === 0xFF) {
                const marker = bytes[p+1];
                if (marker === 0xDA || marker === 0xD9) break;
                const len = view.getUint16(p+2, false), start = p+4;
                if (len < 2 || p+2+len > bytes.length) break;
                if (marker === 0xE0 && len >= 16 &&
                    bytes[start]===0x4A && bytes[start+1]===0x46 && bytes[start+2]===0x49 && bytes[start+3]===0x46) {
                    const unit = bytes[start+7], xd = view.getUint16(start+8,false), yd = view.getUint16(start+10,false);
                    if (xd && yd && (unit===1 || unit===2)) density = {
                        xPpcm: unit===1 ? xd/inchToCm : xd,
                        yPpcm: unit===1 ? yd/inchToCm : yd
                    };
                }
                if (marker === 0xE1 && len >= 14 &&
                    bytes[start]===0x45 && bytes[start+1]===0x78 && bytes[start+2]===0x69 && bytes[start+3]===0x66) {
                    const t = start+6, little = view.getUint16(t,false)===0x4949;
                    const u16 = q => view.getUint16(q,little), u32 = q => view.getUint32(q,little);
                    if (u16(t+2)===42) {
                        const ifd=t+u32(t+4), count=u16(ifd);
                        let xr=null, yr=null, unit=2;
                        for(let i=0;i<count;i++){
                            const q=ifd+2+i*12;
                            if(q+12>bytes.length) break;
                            const tag=u16(q), type=u16(q+2), countVal=u32(q+4);
                            if((tag===0x011A || tag===0x011B) && type===5 && countVal===1){
                                const v=t+u32(q+8);
                                if(v+8<=bytes.length){
                                    const value=u32(v)/Math.max(1,u32(v+4));
                                    if(tag===0x011A) xr=value; else yr=value;
                                }
                            } else if(tag===0x0128 && type===3) unit=u16(q+8);
                        }
                        if(xr && yr && (unit===2 || unit===3)) density={
                            xPpcm:unit===2 ? xr/inchToCm : xr,
                            yPpcm:unit===2 ? yr/inchToCm : yr
                        };
                    }
                }
                p += 2+len;
            }
            if(density && density.xPpcm && density.yPpcm){
                const w=naturalWidth/density.xPpcm, h=naturalHeight/density.yPpcm;
                if(valid(w,h)) return {widthCm:w,heightCm:h,source:"JPEG density metadata"};
            }
        }
    } catch (error) {
        console.warn("Metadata ukuran cetak tidak terbaca:", file.name, error);
    }
    return null;
}

/* =========================================================
   LOAD IMAGE
========================================================= */

function loadImage(file) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(file);

        img.onload = () => {
            URL.revokeObjectURL(url);
            resolve(img);
        };

        img.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("Gagal membaca " + file.name));
        };

        img.src = url;
    });
}

/* =========================================================
   UPLOAD
========================================================= */

async function processFiles(fileArray) {
    const files = Array.from(fileArray);

    state.files = [];
    state.groups.clear();
    state.sizes.clear();
    state.placements = [];
    state.generated = false;
    state.selectedPlacement = null;

    // Apply the complete saved example before assigning uploaded photos to slots.
    applyTemplateSettings();

    // Frame/layout tetap dipertahankan saat foto baru di-upload.
    // Jika contoh tersimpan tersedia, foto langsung mengisi slot sesuai urutan contoh.
    for (const file of files) {
        const parsed = parseFilename(file.name);

        const item = {
            file,
            name: file.name,
            ...parsed,
            image: null,
            naturalWidth: 0,
            naturalHeight: 0,
            physicalSize: null
        };

        try {
            const img = await loadImage(file);
            item.image = img;
            item.naturalWidth = img.naturalWidth;
            item.naturalHeight = img.naturalHeight;
            naturalWidth = img.naturalWidth;
            naturalHeight = img.naturalHeight;
            item.physicalSize = await readPhysicalSizeCm(file);
        } catch {
            item.error = true;
        }

        state.files.push(item);
    }

    assignAutomaticPhotoSizes();
    buildGroups();
    populateSavedTemplateFrames();
    renderPairs();
    renderSizeControls();
    applyTemplateQuantities();
    updateInfo();
}

/* =========================================================
   AUTO ASSIGN RANDOM-NAMED PHOTOS TO SAVED TEMPLATE SLOTS
========================================================= */
function assignAutomaticPhotoSizes() {
    const automatic = state.files.filter(item => item.valid && !item.explicitSize);
    if (!automatic.length) return;
    const slots = (state.template?.frames || []).map(slot => {
        const sizeKey = String(slot.sizeKey || (n(slot.width) + "x" + n(slot.height)));
        const match = sizeKey.match(/^(\d+(?:[.,]\d+)?)x(\d+(?:[.,]\d+)?)$/i);
        if (!match) return null;
        return { sizeKey, width: n(slot.width, n(match[1].replace(",", "."))), height: n(slot.height, n(match[2].replace(",", "."))) };
    }).filter(Boolean);
    const selectedMode = uploadSizeMode?.value || "custom";
    const shortEdgeCm = 3;
    const customWidth = Math.max(0, n(document.querySelector("#customWidthCm")?.value, 0));
    const customHeight = Math.max(0, n(document.querySelector("#customHeightCm")?.value, 0));
    automatic.forEach((item, index) => {
        item.sizeNeedsInput = false;
        const slot = slots.length ? slots[index % slots.length] : null;
        const naturalW = Math.max(1, n(item.naturalWidth, 1));
        const naturalH = Math.max(1, n(item.naturalHeight, 1));
        const portrait = naturalH >= naturalW;
        let width, height, sizeKey, sizeLabel;
        if (slot) { width = slot.width; height = slot.height; sizeKey = slot.sizeKey; sizeLabel = sizeKey; }
        else if (selectedMode === "2x3") { width = 2; height = 3; sizeKey = "2x3"; sizeLabel = "2 × 3 cm"; }
        else if (selectedMode === "3x4") { width = 3; height = 4; sizeKey = "3x4"; sizeLabel = "3 × 4 cm"; }
        else {
            // Prefer the actual print dimensions embedded by the source app/device.
            // If metadata is absent, preserve aspect ratio for layout only; the source
            // File object and its bytes remain untouched.
            if (item.physicalSize) {
                width = item.physicalSize.widthCm;
                height = item.physicalSize.heightCm;
            } else if (customWidth > 0 && customHeight > 0) {
                width = customWidth;
                height = customHeight;
            } else {
                // A pixel ratio cannot reveal centimetres. Keep a temporary
                // preview size, but block final export until the user supplies
                // the physical size rather than silently assuming 2x3/3x4.
                width = portrait ? shortEdgeCm * naturalW / naturalH : shortEdgeCm;
                height = portrait ? shortEdgeCm : shortEdgeCm * naturalH / naturalW;
                item.sizeNeedsInput = true;
            }
            width = Math.max(.1, width); height = Math.max(.1, height);
            sizeKey = "custom-" + (index + 1);
            sizeLabel = item.physicalSize
                ? "Asli · " + width.toFixed(2) + " × " + height.toFixed(2) + " cm"
                : item.sizeNeedsInput
                    ? "Ukuran fisik belum diketahui · perlu diisi"
                    : "Custom · " + width.toFixed(2) + " × " + height.toFixed(2) + " cm";
        }
        item.id = "auto-" + (index + 1);
        item.displayId = item.name.replace(/\.[^/.]+$/, "") || ("Foto " + (index + 1));
        item.sizeKey = sizeKey; item.width = width; item.height = height;
        item.sizeLabel = sizeLabel; item.autoAssigned = true;
    });
}

/* =========================================================
   INSTANT TEMPLATE PREVIEW
   Foto langsung ditempatkan ke slot contoh setelah upload.
========================================================= */

function populateSavedTemplateFrames() {
    if (!state.canvas) syncCanvasToInputs();
    if (!state.canvas) return;

    const usable = state.files.filter(item => item.valid && item.image);
    if (!usable.length) {
        state.frames = [];
        state.placements = [];
        state.generated = false;
        renderCollage();
        return;
    }

    // Prefer the saved example; if none exists, use manually-created frames.
    const savedSlots = state.template?.frames || [];
    const manualSlots = state.frames || [];
    const slots = savedSlots.length ? savedSlots : manualSlots;

    const queue = usable.map((source, index) => {
        const slot = slots[index] || null;
        let width = n(slot?.width, n(source.width, 0));
        let height = n(slot?.height, n(source.height, 0));
        let sizeKey = String(slot?.sizeKey || source.sizeKey || "");

        // Custom uploads retain their original aspect ratio.
        if (!(width > 0 && height > 0)) {
            const ratio = Math.max(.0001, n(source.naturalWidth, 2) / Math.max(1, n(source.naturalHeight, 3)));
            height = 3; width = height * ratio;
        }
        if (!sizeKey || sizeKey === "auto") sizeKey = width + "x" + height;

        return {
            id: source.id || "upload-" + (index + 1),
            sizeKey,
            source,
            widthCm: width,
            heightCm: height,
            crop: slot?.crop || source.crop || null,
            rotation: n(slot?.rotation, n(source.rotation, 0)),
            _frameId: slot?._frameId || "upload-frame-" + index
        };
    });

    let placements = null;

    // Saved layout is authoritative: fill its positions first, then place any
    // extra uploads into remaining canvas space without reusing a source.
    if (savedSlots.length) {
        placements = createTemplatePlacements(queue);
    } else if (slots.length) {
        placements = queue.slice(0, slots.length).map((item, index) => {
            const slot = slots[index];
            return {
                ...item,
                x: n(slot.x), y: n(slot.y),
                width: n(slot.width, item.widthCm),
                height: n(slot.height, item.heightCm)
            };
        });
    }

    // If there are too few saved frames, fall back to a full non-duplicating layout.
    if (!placements || placements.length !== queue.length || state.templateOverflow?.length) {
        const packed = packPhotos(queue, state.canvas.widthCm, state.canvas.heightCm,
            Math.max(0, n(marginInput?.value, .5)), Math.max(0, n(gapInput?.value, .3)));
        if (!packed.success) {
            console.warn("Live upload preview:", packed.reason);
            placements = queue.map((item, index) => ({
                ...item,
                x: 0,
                y: Math.min(index * item.heightCm, Math.max(0, state.canvas.heightCm - item.heightCm)),
                width: item.widthCm,
                height: item.heightCm
            }));
        } else {
            placements = packed.placements;
        }
    }

    state.placements = placements;
    state.generated = true;
    state.selectedPlacement = null;
    renderCollage();
    updateInfo();
}


/* =========================================================
   GROUP BY PHOTO NUMBER
========================================================= */

function buildGroups() {
    state.groups.clear();
    state.sizes.clear();

    for (const item of state.files) {
        if (!item.valid || !item.id) continue;

        if (!state.groups.has(item.id)) {
            state.groups.set(item.id, {
                id: item.id,
                displayId: item.displayId,
                autoAssigned: !!item.autoAssigned,
                files: new Map()
            });
        }

        const group = state.groups.get(item.id);

        if (!group.files.has(item.sizeKey)) {
            group.files.set(item.sizeKey, item);
        }

        if (!state.sizes.has(item.sizeKey)) {
            state.sizes.set(item.sizeKey, {
                key: item.sizeKey,
                width: item.width,
                height: item.height,
                label: item.sizeLabel || item.sizeKey
            });
        }
    }
}

/* =========================================================
   PAIR DISPLAY
========================================================= */

function renderPairs() {
    if (!fileList) return;

    if (!state.files.length) {
        fileList.innerHTML =
            '<div class="empty-state">Belum ada foto</div>';
        return;
    }

    let html = "";

    for (const group of state.groups.values()) {
        const sizeKeys = group.autoAssigned ? [...group.files.keys()] : [...state.sizes.keys()];
        const complete = group.autoAssigned || sizeKeys.every(k => group.files.has(k));

        html += `
            <div class="file-group">
                <div class="file-group-header">
                    <strong>${group.autoAssigned ? "Foto " : "Foto #"}${esc(group.displayId || group.id)}</strong>
                    <span class="${complete ? "pair-ok" : "pair-warning"}">
                        ${complete ? "✓ Siap" : "Tidak lengkap"}
                    </span>
                </div>
                <div class="file-group-files">
        `;

        for (const key of sizeKeys) {
            const item = group.files.get(key);

            html += item
                ? `
                    <div class="file-row file-present">
                        <span>✓</span>
                        <span>${esc(item.name)}</span>
                    </div>
                  `
                : `
                    <div class="file-row file-missing">
                        <span>—</span>
                        <span>${esc(key)} belum ada</span>
                    </div>
                  `;
        }

        html += "</div></div>";
    }

    const invalid = state.files.filter(x => !x.valid);

    if (invalid.length) {
        html += `
            <div class="invalid-files">
                <strong>⚠ Format tidak dikenali</strong>
        `;

        for (const item of invalid) {
            html += `
                <div>
                    ${esc(item.name)}
                    <small>Contoh: DSCF1123 2x3.jpg</small>
                </div>
            `;
        }

        html += "</div>";
    }

    fileList.innerHTML = html;

    if (fileWarning) {
        const incomplete = [...state.groups.values()]
            .filter(g => !g.autoAssigned && [...state.sizes.keys()].some(k => !g.files.has(k)));

        fileWarning.textContent = incomplete.length
            ? "Ada pasangan foto yang belum lengkap. Foto tidak akan dipasangkan dengan nomor lain."
            : "";

        fileWarning.classList.toggle("hidden", incomplete.length === 0);
    }
}

/* =========================================================
   SIZE CONTROLS
========================================================= */

function renderSizeControls() {
    if (!sizeList) return;

    if (!state.sizes.size) {
        sizeList.innerHTML =
            '<div class="empty-state small">Upload foto terlebih dahulu.</div>';
        return;
    }

    let html = "";

    for (const size of state.sizes.values()) {
        let available = 0;

        for (const group of state.groups.values()) {
            if (group.files.has(size.key)) available++;
        }

        html += `
            <div class="size-row">
                <div>
                    <strong>${esc(size.label || size.key)}</strong>
                    <small>${size.width} × ${size.height} cm</small>
                </div>
                <input
                    class="size-quantity"
                    type="number"
                    min="0"
                    step="1"
                    value="${available}"
                    data-size="${esc(size.key)}"
                >
            </div>
        `;
    }

    sizeList.innerHTML = html;
}

const customWidthInput = document.querySelector("#customWidthCm");
const customHeightInput = document.querySelector("#customHeightCm");
[customWidthInput, customHeightInput].forEach(input => {
    if (input) input.addEventListener("change", () => {
        assignAutomaticPhotoSizes();
        buildGroups();
        populateSavedTemplateFrames();
        renderPairs();
        renderSizeControls();
        updateInfo();
    });
});

if (uploadSizeMode) {
    uploadSizeMode.addEventListener("change", () => {
        assignAutomaticPhotoSizes(); buildGroups(); populateSavedTemplateFrames();
        renderPairs(); renderSizeControls(); updateInfo();
    });
}

function getQuantities() {
    const result = new Map();

    document.querySelectorAll(".size-quantity").forEach(input => {
        result.set(
            input.dataset.size,
            Math.max(0, Math.floor(n(input.value, 0)))
        );
    });

    return result;
}

/* =========================================================
   PRINT QUEUE
========================================================= */

function createPrintQueue() {
    const queue = [];

    for (const [sizeKey, quantity] of getQuantities()) {
        if (quantity <= 0) continue;

        const sources = [];

        for (const group of state.groups.values()) {
            const source = group.files.get(sizeKey);
            if (source) sources.push({ id: group.id, source });
        }

        if (!sources.length) {
            throw new Error("Tidak ada foto " + sizeKey + " yang valid.");
        }

        const uniqueAutomaticSources = sources.length > 0 && sources.every(entry => entry.source.autoAssigned);
        const requestedCount = uniqueAutomaticSources ? Math.min(quantity, sources.length) : quantity;
        for (let i = 0; i < requestedCount; i++) {
            const selected = uniqueAutomaticSources ? sources[i] : sources[i % sources.length];

            queue.push({
                id: selected.id,
                sizeKey,
                source: selected.source,
                widthCm: selected.source.width,
                heightCm: selected.source.height
            });
        }
    }

    return queue;
}

/* =========================================================
   PACKING
========================================================= */

function packPhotos(queue, canvasW, canvasH, margin, gap) {
    // Flexible rectangle packing: photos do not need to line up into
    // identical rows. Each photo keeps its physical size and is placed
    // into the first available top-left position, including spaces below
    // shorter photos, while respecting canvas edges and the requested gap.
    const availableWidth = canvasW - margin * 2;
    const availableHeight = canvasH - margin * 2;
    const sorted = [...queue].sort((a, b) =>
        (b.widthCm * b.heightCm) - (a.widthCm * a.heightCm) ||
        Math.max(b.widthCm, b.heightCm) - Math.max(a.widthCm, a.heightCm)
    );
    const placements = [];
    const EPS = 0.0001;

    for (const item of sorted) {
        const w = item.widthCm;
        const h = item.heightCm;

        if (w > availableWidth + EPS || h > availableHeight + EPS) {
            return {
                success: false,
                reason: `Foto #${item.id} berukuran ${w} × ${h} cm tidak muat di area canvas ${availableWidth.toFixed(2)} × ${availableHeight.toFixed(2)} cm. Perbesar canvas atau kecilkan margin.`
            };
        }

        const xs = new Set([margin]);
        const ys = new Set([margin]);
        for (const p of placements) {
            xs.add(p.x + p.width + gap);
            ys.add(p.y + p.height + gap);
        }

        const candidates = [];
        for (const y of ys) {
            for (const x of xs) {
                if (x < margin - EPS || y < margin - EPS ||
                    x + w > canvasW - margin + EPS ||
                    y + h > canvasH - margin + EPS) continue;

                const clear = placements.every(p =>
                    x + w + gap <= p.x + EPS ||
                    x >= p.x + p.width + gap - EPS ||
                    y + h + gap <= p.y + EPS ||
                    y >= p.y + p.height + gap - EPS
                );
                if (clear) candidates.push({ x, y });
            }
        }

        // Prefer the highest available position, then the leftmost.
        // This naturally creates staggered rows when photo sizes differ.
        candidates.sort((a, b) => a.y - b.y || a.x - b.x);
        if (!candidates.length) {
            return {
                success: false,
                reason: `Canvas tidak cukup untuk menempatkan semua foto. Foto #${item.id} tidak menemukan ruang kosong. Kurangi jumlah foto/margin/jarak atau perbesar canvas.`
            };
        }

        const pos = candidates[0];
        placements.push({
            ...item,
            x: pos.x,
            y: pos.y,
            width: w,
            height: h
        });
    }

    return { success: true, placements };
}

function applyAutoSpacing(result, canvasW, margin) {
    if (!result.success || !result.placements.length) return result;

    // Center the complete flexible layout as one group. Do not center each
    // individual row/photo, because that would break the packing and could
    // cause overlaps or push photos beyond the canvas.
    const minX = Math.min(...result.placements.map(p => p.x));
    const maxX = Math.max(...result.placements.map(p => p.x + p.width));
    const usedWidth = maxX - minX;
    const availableWidth = canvasW - margin * 2;
    if (usedWidth > availableWidth) return result;

    const offset = margin + (availableWidth - usedWidth) / 2 - minX;
    result.placements.forEach(p => { p.x += offset; });
    return result;
}

function validatePlacements(items, canvasW, canvasH) {
    const EPS = 0.0001;

    for (const a of items) {
        if (
            a.x < -EPS ||
            a.y < -EPS ||
            a.x + a.width > canvasW + EPS ||
            a.y + a.height > canvasH + EPS
        ) {
            return {
                valid: false,
                message: `Foto #${a.id} keluar dari canvas.`
            };
        }
    }

    for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
            const a = items[i];
            const b = items[j];

            const overlapX =
                a.x < b.x + b.width - EPS &&
                a.x + a.width > b.x + EPS;

            const overlapY =
                a.y < b.y + b.height - EPS &&
                a.y + a.height > b.y + EPS;

            if (overlapX && overlapY) {
                return {
                    valid: false,
                    message: `Foto #${a.id} dan #${b.id} bertumpuk.`
                };
            }
        }
    }

    return { valid: true };
}

/* =========================================================
   CANVAS
========================================================= */

function createCanvasState() {
    const widthCm = n(canvasWidth?.value, 30);
    const heightCm = n(canvasHeight?.value, 40);
    const dpi = n(dpiInput?.value, 300);

    const widthPx = Math.round(cmToPx(widthCm, dpi));
    const heightPx = Math.round(cmToPx(heightCm, dpi));

    if ((widthPx * heightPx) / 1000000 > 100) {
        throw new Error("Canvas terlalu besar. Turunkan DPI atau ukuran canvas.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = widthPx;
    canvas.height = heightPx;

    return { canvas, widthCm, heightCm, dpi, widthPx, heightPx };
}

// Keep the actual drawing canvas synchronized with the latest size fields.
// Previously, changing width/height after the first crop left the internal
// canvas at its old dimensions, so generated photos could appear on a stale canvas.
function syncCanvasToInputs() {
    const widthCm = n(canvasWidth?.value, 30);
    const heightCm = n(canvasHeight?.value, 40);
    const dpi = n(dpiInput?.value, 300);
    const current = state.canvas;

    const changed = !current ||
        Math.abs(current.widthCm - widthCm) > 0.0001 ||
        Math.abs(current.heightCm - heightCm) > 0.0001 ||
        current.dpi !== dpi;

    if (!changed) return;

    const next = createCanvasState();
    state.canvas = next;
    state.canvasReady = true;
    state.placements = [];
    state.generated = false;

    // Keep only manual frames that still fit inside the resized canvas.
    state.frames = state.frames.filter(frame =>
        n(frame.x) >= 0 &&
        n(frame.y) >= 0 &&
        n(frame.x) + n(frame.width) <= next.widthCm + 0.0001 &&
        n(frame.y) + n(frame.height) <= next.heightCm + 0.0001
    );
}

function drawPhotoRaw(ctx,item,x,y,w,h){
    if(!item.source.image)return;

    ctx.filter="none";
    ctx.imageSmoothingEnabled=true;
    if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality="high";

    const img=item.source.image;
    const c=item.crop || item.source.crop;

    if(c && c.canvas){
        const iw=img.naturalWidth;
        const ih=img.naturalHeight;
        const r=c.canvas.sourceRect;

        // NON-DESTRUCTIVE CANVAS CROP:
        // Foto asli tidak pernah diubah. Canvas/frame hanya
        // menentukan bagian foto mana yang terlihat di slot.
        if(r && r.width>0 && r.height>0){
            const sx=Math.max(0,Math.min(iw-1,n(r.x)*iw));
            const sy=Math.max(0,Math.min(ih-1,n(r.y)*ih));
            const sw=Math.max(1,Math.min(iw-sx,n(r.width)*iw));
            const sh=Math.max(1,Math.min(ih-sy,n(r.height)*ih));

            ctx.save();
            ctx.beginPath();
            ctx.rect(x,y,w,h);
            ctx.clip();
            ctx.drawImage(img,sx,sy,sw,sh,x,y,w,h);
            ctx.restore();
            return;
        }

        // Backward compatibility untuk template crop lama.
        const cover=Math.max(w/iw,h/ih);
        const scale=cover*(Number(c.zoom)||1);
        const dw=iw*scale;
        const dh=ih*scale;
        const cx=Math.max(0,Math.min(1,Number(c.centerX)||0.5));
        const cy=Math.max(0,Math.min(1,Number(c.centerY)||0.5));
        const dx=x+w/2-(cx*dw);
        const dy=y+h/2-(cy*dh);

        ctx.save();
        ctx.beginPath();
        ctx.rect(x,y,w,h);
        ctx.clip();
        ctx.drawImage(img,dx,dy,dw,dh);
        ctx.restore();
        return;
    }

    const sr=img.naturalWidth/img.naturalHeight,tr=w/h;
    let dw,dh;
    if(sr>tr){dw=w;dh=w/sr}else{dh=h;dw=h*sr}
    ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
}

function drawPhoto(ctx,item,x,y,w,h){
    const rotation=((n(item.rotation,0)%360)+360)%360;
    if(!rotation){ drawPhotoRaw(ctx,item,x,y,w,h); return; }

    ctx.save();
    // The frame has already changed orientation with the photo.
    // For quarter turns, draw in the inverse dimensions before rotation so
    // the rotated image exactly fills the newly oriented frame.
    ctx.beginPath();
    ctx.rect(x,y,w,h);
    ctx.clip();
    ctx.translate(x+w/2,y+h/2);
    ctx.rotate(rotation*Math.PI/180);
    const quarterTurn=rotation===90||rotation===270;
    drawPhotoRaw(ctx,item,
        quarterTurn ? -h/2 : -w/2,
        quarterTurn ? -w/2 : -h/2,
        quarterTurn ? h : w,
        quarterTurn ? w : h
    );
    ctx.restore();
}

function renderCollage() {
    if (!state.canvas) return;

    const { canvas, dpi } = state.canvas;
    const ctx = canvas.getContext("2d", { alpha: false });

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Preserve a previously cropped/flattened canvas as the base layer.
    // New frames and placements are drawn above it.
    if (state.canvas.baseImage) {
        ctx.drawImage(state.canvas.baseImage, 0, 0, canvas.width, canvas.height);
    }

    const drawItems = state.placements.length ? state.placements : state.frames;
    for (const item of drawItems) {
        // Keep physical frame dimensions unchanged. Only the visual bounds
        // swap for quarter-turn rotations, around the original frame center.
        const baseX = cmToPx(item.x, dpi);
        const baseY = cmToPx(item.y, dpi);
        const baseW = cmToPx(item.width, dpi);
        const baseH = cmToPx(item.height, dpi);
        const rotation = ((n(item.rotation, 0) % 360) + 360) % 360;
        const quarterTurn = rotation === 90 || rotation === 270;
        const w = quarterTurn ? baseH : baseW;
        const h = quarterTurn ? baseW : baseH;
        const x = baseX + (baseW - w) / 2;
        const y = baseY + (baseH - h) / 2;

        if (item.source?.image) {
            drawPhoto(ctx, item, x, y, w, h);
            if (item === state.selectedPlacement) {
                ctx.save();
                ctx.strokeStyle = "#2563eb";
                ctx.lineWidth = Math.max(3, dpi / 45);
                ctx.setLineDash([Math.max(8, dpi / 24), Math.max(4, dpi / 48)]);
                ctx.strokeRect(x, y, w, h);
                ctx.restore();
            }
        } else {
            ctx.save();
            ctx.fillStyle = "#e9edf2";
            ctx.fillRect(x, y, w, h);
            ctx.strokeStyle = "#7c8794";
            ctx.lineWidth = Math.max(2, dpi / 150);
            ctx.setLineDash([Math.max(8, dpi / 30), Math.max(5, dpi / 60)]);
            ctx.strokeRect(x, y, w, h);
            ctx.setLineDash([]);
            ctx.fillStyle = "#667085";
            ctx.font = `600 ${Math.max(18, dpi / 18)}px Arial`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(item.sizeKey || "FRAME", x + w / 2, y + h / 2);
            ctx.restore();
        }
    }

    renderPreview();
}

function renderPreview() {
    if (!previewCanvas || !state.canvas?.canvas) return;

    const source = state.canvas.canvas;
    if (!source.width || !source.height) return;

    // The preview bitmap always retains the exact output pixel dimensions.
    // Only its CSS display size changes; export quality is unaffected.
    if (previewCanvas.width !== source.width) previewCanvas.width = source.width;
    if (previewCanvas.height !== source.height) previewCanvas.height = source.height;

    const ctx = previewCanvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    ctx.drawImage(source, 0, 0);

    // Fit to the available stage using ONE scale factor for both axes.
    // This prevents width and height constraints from stretching the ratio.
    const stage = document.querySelector(".canvas-stage");
    const stageWidth = Math.max(1, (stage?.clientWidth || window.innerWidth) - 28);
    const stageHeight = Math.max(1, (stage?.clientHeight || window.innerHeight * 0.65) - 28);
    const fitScale = Math.min(stageWidth / source.width, stageHeight / source.height);
    // 50% is the default "fit" view; zoom controls scale relative to that fit.
    const zoomScale = Math.min(3, Math.max(0.3, n(state.zoom, 0.5) / 0.5));
    const displayScale = Math.max(0.001, fitScale * zoomScale);

    const displayWidth = (source.width * displayScale).toFixed(3) + "px";
    const displayHeight = (source.height * displayScale).toFixed(3) + "px";
    previewCanvas.style.setProperty("width", displayWidth);
    previewCanvas.style.setProperty("height", displayHeight);

    // The wrapper is only a holder, not a second visible sheet/frame.
    const wrapper = document.getElementById("canvasWrapper");
    if (wrapper) {
        wrapper.style.setProperty("width", displayWidth);
        wrapper.style.setProperty("height", displayHeight);
    }
}

// Re-fit after the workspace layout has actually settled, not only on window resize.
window.addEventListener("resize", renderPreview);
if (typeof ResizeObserver !== "undefined") {
    const canvasStage = document.querySelector(".canvas-stage");
    if (canvasStage) {
        const canvasStageObserver = new ResizeObserver(() => renderPreview());
        canvasStageObserver.observe(canvasStage);
    }
}
requestAnimationFrame(() => renderPreview());

/* =========================================================
   COLLAGE TEMPLATE
   Menyimpan layout, bukan foto.
========================================================= */

const TEMPLATE_KEY = "autocollage-template-v1";
function templateStorageKey() {
    const mode = document.querySelector("#batchModeSelect")?.value || "school";
    return mode === "sequential" ? "autocollage-template-sequential-v1" : TEMPLATE_KEY;
}

function loadTemplate() {
    try {
        const key = templateStorageKey();
        const raw = localStorage.getItem(key) || (key === TEMPLATE_KEY ? localStorage.getItem(TEMPLATE_KEY) : null);
        state.template = raw ? JSON.parse(raw) : null;
    } catch {
        state.template = null;
    }
}

// A saved example is the source of truth for all layout settings.
// Apply it before building the print queue so the preview and final output agree.
function applyTemplateSettings() {
    const t = state.template;
    if (!t) return;
    if (canvasWidth && Number.isFinite(Number(t.widthCm))) canvasWidth.value = String(t.widthCm);
    if (canvasHeight && Number.isFinite(Number(t.heightCm))) canvasHeight.value = String(t.heightCm);
    if (dpiInput && Number.isFinite(Number(t.dpi))) dpiInput.value = String(t.dpi);
    if (marginInput && Number.isFinite(Number(t.marginCm))) marginInput.value = String(t.marginCm);
    if (gapInput && Number.isFinite(Number(t.gapCm))) gapInput.value = String(t.gapCm);
    if (autoSpacing && typeof t.autoSpacing === "boolean") autoSpacing.checked = t.autoSpacing;
    syncCanvasToInputs();
}

function applyTemplateQuantities() {
    const quantities = state.template?.quantities;
    if (!quantities || typeof quantities !== "object") return;
    document.querySelectorAll(".size-quantity").forEach(input => {
        if (Object.prototype.hasOwnProperty.call(quantities, input.dataset.size)) {
            input.value = String(Math.max(0, Math.floor(n(quantities[input.dataset.size], 0))));
        }
    });
}

function saveTemplate() {
    if (!state.canvas) { alert("Buat atau crop canvas terlebih dahulu."); return; }
    const sourceFrames = state.generated && state.placements.length ? state.placements : state.frames;
    if (!sourceFrames.length) { alert("Buat minimal satu frame atau jalankan Auto Collage sebelum menyimpan contoh."); return; }
    const frameCounts = {};
    for (const p of sourceFrames) {
        const key = p.sizeKey || p.source?.sizeKey || `${p.width}x${p.height}`;
        frameCounts[key] = (frameCounts[key] || 0) + 1;
    }
    const enteredQuantities = Object.fromEntries(getQuantities());
    const template = {
        version: 5, widthCm: state.canvas.widthCm, heightCm: state.canvas.heightCm, dpi: state.canvas.dpi,
        marginCm: Math.max(0, n(marginInput?.value, .5)),
        gapCm: Math.max(0, n(gapInput?.value, .3)),
        autoSpacing: !!autoSpacing?.checked,
        // Save the requested print count separately from the manually saved positions.
        quantities: Object.keys(enteredQuantities).length ? enteredQuantities : frameCounts,
        frames: sourceFrames.map((p, index) => ({
            index, sizeKey: p.sizeKey || p.source?.sizeKey || `${p.width}x${p.height}`,
            x: n(p.x), y: n(p.y), width: n(p.width), height: n(p.height),
            crop: p.crop ? JSON.parse(JSON.stringify(p.crop)) : null,
            rotation: n(p.rotation, 0)
        }))
    };
    try {
        localStorage.setItem(templateStorageKey(), JSON.stringify(template));
        state.template = template; updateTemplateButton(); renderTemplatePreview();
        alert("Contoh " + (document.querySelector("#batchModeSelect")?.value === "sequential" ? "Pasangan Berurutan" : "Pas Foto Sekolah") + " berhasil disimpan terpisah. Contoh ini digunakan saat mode tersebut dipilih dan ukuran canvas sesuai.");
    } catch (e) { console.error(e); alert("Gagal menyimpan contoh. Penyimpanan browser mungkin penuh."); }
}

function clearTemplate() {
    try { localStorage.removeItem(templateStorageKey()); } catch {}
    state.template = null; state.templateMissing = []; state.templateOverflow = [];
    updateTemplateButton(); renderTemplatePreview();
}

function updateTemplateButton() {
    const btn = document.querySelector("#saveTemplateBtn");
    if (btn) btn.textContent = state.template ? (document.querySelector("#batchModeSelect")?.value === "sequential" ? "Contoh Berurutan Tersimpan ✓" : "Contoh Sekolah Tersimpan ✓") : "Simpan sebagai Contoh";
}

function renderTemplatePreview() {
    const panel = document.querySelector("#templatePanel");
    const canvas = document.querySelector("#templatePreviewCanvas");
    const meta = document.querySelector("#templatePreviewMeta");
    if (!panel || !canvas || !meta) return;
    const t = state.template;
    const hasTemplate = !!(t && t.frames?.length);
    panel.classList.toggle("has-template", hasTemplate);
    const status = document.querySelector("#templateStatus");
    if (status) status.textContent = hasTemplate ? "AKTIF" : "KOSONG";
    if (!hasTemplate) {
        meta.textContent = "Belum ada contoh. Atur canvas, lalu klik Simpan sebagai Contoh.";
        const ctx = canvas.getContext("2d");
        if (ctx) {
            canvas.width = 180; canvas.height = 220;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = "#f4f6fb"; ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.strokeStyle = "#cbd2df"; ctx.setLineDash([5,4]); ctx.strokeRect(18,18,144,184); ctx.setLineDash([]);
            ctx.fillStyle = "#8993a5"; ctx.font = "12px Arial"; ctx.textAlign = "center"; ctx.fillText("Contoh layout",90,112);
        }
        return;
    }
    const cw = Math.max(1,n(t.widthCm,30)), ch = Math.max(1,n(t.heightCm,40));
    const scale = Math.min(220/cw,260/ch);
    canvas.width = Math.max(1,Math.round(cw*scale)); canvas.height = Math.max(1,Math.round(ch*scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle="#fff"; ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle="#b9c2d2"; ctx.lineWidth=1; ctx.strokeRect(.5,.5,canvas.width-1,canvas.height-1);
    t.frames.forEach((p,i)=>{
        const baseW=n(p.width)*scale,baseH=n(p.height)*scale;
        const rotation=((n(p.rotation,0)%360)+360)%360;
        const quarterTurn=rotation===90||rotation===270;
        const w=quarterTurn?baseH:baseW,h=quarterTurn?baseW:baseH;
        const x=n(p.x)*scale+(baseW-w)/2,y=n(p.y)*scale+(baseH-h)/2;
        ctx.fillStyle=i%2?"#dfe5ff":"#e7ebf2"; ctx.fillRect(x,y,w,h);
        ctx.strokeStyle="#5966b3"; ctx.lineWidth=1; ctx.strokeRect(x+.5,y+.5,Math.max(0,w-1),Math.max(0,h-1));
    });
    meta.textContent = `${cw} × ${ch} cm · ${t.frames.length} posisi foto`;
}

function findFreeTemplateSpot(width,height,occupied,canvasW,canvasH,margin,gap) {
    const xs=new Set([margin]),ys=new Set([margin]);
    for(const p of occupied){
        xs.add(p.x+p.width+gap); ys.add(p.y+p.height+gap);
        xs.add(Math.max(margin,p.x-width-gap)); ys.add(Math.max(margin,p.y-height-gap));
    }
    const candidates=[];
    for(const y of ys) for(const x of xs) candidates.push({x,y});
    candidates.sort((a,b)=>a.y-b.y||a.x-b.x);
    for(const pos of candidates){
        if(pos.x<margin-.0001||pos.y<margin-.0001||pos.x+width>canvasW-margin+.0001||pos.y+height>canvasH-margin+.0001)continue;
        const overlap=occupied.some(p=>pos.x<p.x+p.width-.0001&&pos.x+width>p.x+.0001&&pos.y<p.y+p.height-.0001&&pos.y+height>p.y+.0001);
        if(!overlap)return pos;
    }
    return null;
}

function createTemplatePlacements(queue) {
    const t=state.template; state.templateMissing=[]; state.templateOverflow=[];
    if(!t||Math.abs(n(t.widthCm)-state.canvas.widthCm)>.0001||Math.abs(n(t.heightCm)-state.canvas.heightCm)>.0001)return null;
    const slots=t.frames||t.placements||[]; if(!slots.length)return null;
    const used=new Set(),placements=[],missing=[];
    for(const slot of slots){
        const index=queue.findIndex((item,i)=>!used.has(i)&&item.sizeKey===slot.sizeKey);
        if(index<0){missing.push(slot.sizeKey);continue;}
        used.add(index);
        const item=queue[index];
        placements.push({...item,x:n(slot.x),y:n(slot.y),width:n(slot.width,item.widthCm),height:n(slot.height,item.heightCm),crop:slot.crop||item.crop||null,rotation:n(slot.rotation,item.rotation||0)});
    }
    const margin=Math.max(0,n(marginInput?.value,.5)),gap=Math.max(0,n(gapInput?.value,.3));
    for(let i=0;i<queue.length;i++){
        if(used.has(i))continue;
        const item=queue[i],width=n(item.widthCm),height=n(item.heightCm);
        const pos=findFreeTemplateSpot(width,height,placements,state.canvas.widthCm,state.canvas.heightCm,margin,gap);
        if(!pos){state.templateOverflow.push(item);continue;}
        used.add(i); placements.push({...item,...pos,width,height});
    }
    state.templateMissing=missing;
    return placements.length?placements:null;
}

loadTemplate();
applyTemplateSettings();
const batchModeSelect = document.querySelector("#batchModeSelect");
if (batchModeSelect) {
    batchModeSelect.addEventListener("change", () => {
        loadTemplate();
        state.templateMissing = [];
        state.templateOverflow = [];
        applyTemplateSettings();
        if (state.files.length) {
            assignAutomaticPhotoSizes();
            buildGroups();
            populateSavedTemplateFrames();
            renderPairs();
            renderSizeControls();
            applyTemplateQuantities();
        }
        updateTemplateButton();
        renderTemplatePreview();
        updateInfo();
    });
}

/* =========================================================
   GENERATE
========================================================= */

function generateCollage() {
    try {
        if (!state.files.length) {
            alert("Canvas dan frame sudah bisa dibuat tanpa foto. Upload foto terlebih dahulu untuk menjalankan Auto Collage.");
            return;
        }

        const unknownSizes = state.files.filter(item => item.valid && item.sizeNeedsInput);
        if (unknownSizes.length) {
            alert("Ukuran fisik foto tidak ditemukan di metadata. Isi Lebar dan Tinggi Custom (cm) terlebih dahulu agar aplikasi tidak menebak atau mengubah ukuran cetak.");
            return;
        }

        const incomplete = [...state.groups.values()]
            .filter(g => !g.autoAssigned && [...state.sizes.keys()].some(k => !g.files.has(k)));

        if (incomplete.length) {
            const names = incomplete.map(g => "#" + g.id).join(", ");
            if (!confirm(
                "Pasangan belum lengkap: " + names +
                "\n\nFoto tidak akan dipasangkan dengan nomor lain. Lanjutkan?"
            )) return;
        }

        applyTemplateSettings();
        renderSizeControls();
        applyTemplateQuantities();

        const queue = createPrintQueue();
        if (!queue.length) {
            alert("Jumlah foto yang ingin dicetak masih 0.");
            return;
        }

        const margin = Math.max(0, n(marginInput?.value, 0.5));
        const gap = Math.max(0, n(gapInput?.value, 0.3));

        let templatePlacements = createTemplatePlacements(queue);

        // Frame crop tool can create a single empty frame before upload.
        // Do not mistake that one frame for the entire canvas: unless every
        // requested photo fits into explicit frames, auto-pack all photos
        // across the full canvas. A saved example layout still takes priority.
        if (state.frames.length && !templatePlacements) {
            const usedIndexes = new Set();
            const framePlacements = [];

            for (const frame of state.frames) {
                let index = -1;
                const source = frame.source || null;

                if (source) {
                    index = queue.findIndex((item, i) =>
                        !usedIndexes.has(i) && item.source === source
                    );
                } else {
                    index = queue.findIndex((item, i) =>
                        !usedIndexes.has(i) && item.sizeKey === frame.sizeKey
                    );
                }

                if (index < 0) continue;
                usedIndexes.add(index);
                const item = queue[index];
                framePlacements.push({
                    ...item,
                    x: frame.x,
                    y: frame.y,
                    width: frame.width,
                    height: frame.height,
                    crop: frame.crop || item.crop || null,
                    rotation: n(frame.rotation, item.rotation || 0)
                });
            }

            // Use manual frames only when they account for every requested
            // photo. Otherwise the normal packing algorithm fills the canvas.
            if (framePlacements.length === queue.length) {
                templatePlacements = framePlacements;
            }
        }

        if (state.templateOverflow?.length) {
            alert("Contoh tersimpan tidak memiliki ruang cukup untuk semua foto tambahan. Kurangi jumlah foto, ubah ukuran canvas, atau simpan contoh dengan jumlah posisi yang lebih banyak.");
            return;
        }

        if (templatePlacements?.length) {
            const valid = validatePlacements(
                templatePlacements,
                state.canvas.widthCm,
                state.canvas.heightCm
            );
            if (!valid.valid) {
                alert("Layout frame tidak valid: " + valid.message);
                return;
            }
            state.placements = templatePlacements;
        } else {
            let result = packPhotos(
                queue,
                state.canvas.widthCm,
                state.canvas.heightCm,
                margin,
                gap
            );

            if (!result.success) {
                alert(result.reason);
                return;
            }

            if (autoSpacing?.checked) {
                result = applyAutoSpacing(result, state.canvas.widthCm, margin);
            }

            const valid = validatePlacements(
                result.placements,
                state.canvas.widthCm,
                state.canvas.heightCm
            );
            if (!valid.valid) {
                alert(valid.message);
                return;
            }

            state.placements = result.placements;
        }

        state.generated = true;
        renderCollage();
        updateInfo();

        if (state.templateMissing?.length) {
            alert("Beberapa frame belum terisi karena foto dengan ukuran berikut tidak tersedia: " +
                [...new Set(state.templateMissing)].join(", "));
        }
    } catch (e) {
        console.error(e);
        alert(e.message || "Terjadi kesalahan.");
    }
}

/* =========================================================
   SHUFFLE
========================================================= */

function shuffle(array) {
    const a = [...array];

    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }

    return a;
}

function shuffleLayout() {
    if (!state.generated) {
        generateCollage();
        return;
    }

    const queue = shuffle(state.placements).map(x => ({
        id: x.id,
        sizeKey: x.sizeKey,
        source: x.source,
        widthCm: x.width,
        heightCm: x.height
    }));

    const margin = Math.max(0, n(marginInput?.value, 0.5));
    const gap = Math.max(0, n(gapInput?.value, 0.3));

    let result = packPhotos(
        queue,
        state.canvas.widthCm,
        state.canvas.heightCm,
        margin,
        gap
    );

    if (!result.success) {
        alert(result.reason);
        return;
    }

    if (autoSpacing?.checked) {
        result = applyAutoSpacing(
            result,
            state.canvas.widthCm,
            margin
        );
    }

    state.placements = result.placements;
    renderCollage();
    updateInfo();
}


/* =========================================================
   WORKSPACE DRAG
   Drag foto yang sudah berada di collage.
   Canvas/kertas tetap memiliki ukuran fisik yang sama.
========================================================= */

function workspacePoint(e) {
    const r = previewCanvas.getBoundingClientRect();
    // Use the actual displayed-to-backing-store ratio. state.zoom can differ
    // from the CSS scale after browser resizing or zoom clamping.
    return {
        x: (e.clientX - r.left) * (previewCanvas.width / Math.max(1, r.width)),
        y: (e.clientY - r.top) * (previewCanvas.height / Math.max(1, r.height))
    };
}

function findPlacementAtPoint(px, py) {
    const dpi = state.canvas?.dpi || 300;
    const xCm = px / cmToPx(1, dpi);
    const yCm = py / cmToPx(1, dpi);
    const source = state.generated && state.placements.length
        ? state.placements
        : state.frames;

    for (let i = source.length - 1; i >= 0; i--) {
        const p = source[i];
        const rotation = ((n(p.rotation, 0) % 360) + 360) % 360;
        const quarterTurn = rotation === 90 || rotation === 270;
        const visualW = quarterTurn ? n(p.height) : n(p.width);
        const visualH = quarterTurn ? n(p.width) : n(p.height);
        const visualX = n(p.x) + (n(p.width) - visualW) / 2;
        const visualY = n(p.y) + (n(p.height) - visualH) / 2;
        if (
            xCm >= visualX &&
            xCm <= visualX + visualW &&
            yCm >= visualY &&
            yCm <= visualY + visualH
        ) {
            return p;
        }
    }
    return null;
}

function startWorkspaceDrag(e) {
    if (!state.canvas || !previewCanvas) return;

    const point = workspacePoint(e);
    const placement = findPlacementAtPoint(point.x, point.y);
    if (!placement) return;

    e.preventDefault();

    state.drag.active = true;
    state.selectedPlacement = placement;
    state.drag.placement = placement;
    state.drag.startX = point.x;
    state.drag.startY = point.y;
    state.drag.startLeft = placement.x;
    state.drag.startTop = placement.y;

    previewCanvas.style.cursor = "grabbing";

    try {
        previewCanvas.setPointerCapture(e.pointerId);
    } catch {}
}

function moveWorkspaceDrag(e) {
    if (!state.drag.active || !state.drag.placement || !state.canvas) return;

    e.preventDefault();

    const point = workspacePoint(e);
    const dpi = state.canvas.dpi;
    const dxCm = (point.x - state.drag.startX) / cmToPx(1, dpi);
    const dyCm = (point.y - state.drag.startY) / cmToPx(1, dpi);

    const p = state.drag.placement;
    const rotation = ((n(p.rotation, 0) % 360) + 360) % 360;
    const quarterTurn = rotation === 90 || rotation === 270;
    const visualW = quarterTurn ? n(p.height) : n(p.width);
    const visualH = quarterTurn ? n(p.width) : n(p.height);
    const minX = (visualW - n(p.width)) / 2;
    const minY = (visualH - n(p.height)) / 2;
    const maxX = state.canvas.widthCm - (visualW + n(p.width)) / 2;
    const maxY = state.canvas.heightCm - (visualH + n(p.height)) / 2;
    p.x = Math.max(minX, Math.min(maxX, state.drag.startLeft + dxCm));
    p.y = Math.max(minY, Math.min(maxY, state.drag.startTop + dyCm));

    // Keep the saved crop frame in sync with its generated placement.
    // Otherwise a frame can appear to move but jump back on the next render.
    if (state.generated && state.frames.length) {
        const frame = state.frames.find(f =>
            (p._frameId && f._frameId === p._frameId) ||
            (p.source && f.source === p.source)
        );
        if (frame) {
            frame.x = p.x;
            frame.y = p.y;
        }
    }

    renderCollage();
}

function endWorkspaceDrag(e) {
    if (!state.drag.active) return;

    state.drag.active = false;
    state.drag.placement = null;
    if (previewCanvas) previewCanvas.style.cursor = "grab";

    try {
        previewCanvas.releasePointerCapture(e.pointerId);
    } catch {}
}

if (previewCanvas) {
    previewCanvas.style.touchAction = "none";
    previewCanvas.addEventListener("pointerdown", startWorkspaceDrag);
    previewCanvas.addEventListener("pointermove", moveWorkspaceDrag, { passive: false });
    previewCanvas.addEventListener("pointerup", endWorkspaceDrag);
    previewCanvas.addEventListener("pointercancel", endWorkspaceDrag);
    previewCanvas.addEventListener("lostpointercapture", endWorkspaceDrag);
}

function deleteSelectedPhoto() {
    const target = state.selectedPlacement;
    if (!target) return false;

    const frameId = target._frameId || null;
    const source = target.source || null;

    // Remove only this placement and its linked saved frame. Prefer the
    // stable frame ID so another placement using the same source is untouched.
    const matchesTarget = item => {
        if (item === target) return true;
        if (frameId && item._frameId) return item._frameId === frameId;
        return false;
    };

    state.placements = state.placements.filter(item => !matchesTarget(item));
    state.frames = state.frames.filter(item => {
        if (matchesTarget(item)) return false;
        // Older/manual frames may not have a frame ID; link them by source.
        if (!frameId && source && item.source === source) return false;
        return true;
    });

    state.selectedPlacement = null;
    state.drag.active = false;
    state.drag.placement = null;
    if (previewCanvas) previewCanvas.style.cursor = "grab";

    renderCollage();
    updateInfo();
    return true;
}

// Delete removes the selected canvas photo, but never steals the key while
// the user is typing in a form field or editing text.
document.addEventListener("keydown", e => {
    if (e.key !== "Delete" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (cropModal && !cropModal.classList.contains("hidden")) return;

    const active = document.activeElement;
    const tag = active?.tagName?.toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select" || active?.isContentEditable) return;
    if (!state.selectedPlacement) return;

    e.preventDefault();
    deleteSelectedPhoto();
});

function rotateSelectedPhoto(degrees) {
    const target = state.selectedPlacement;
    if (!target) { alert("Klik foto pada canvas terlebih dahulu untuk memilihnya."); return; }

    const next=(((n(target.rotation,0)+degrees)%360)+360)%360;

    // Rotation is visual only: never rewrite the physical frame dimensions
    // or its stored top-left position. renderCollage() derives the rotated
    // landscape/portrait outline around the same center.
    target.rotation=next;

    // Keep linked template frames and generated placements in sync without
    // mutating their original geometry.
    const linkedItems=[...state.frames,...state.placements].filter(item=>
        item!==target && (
            (item._frameId && item._frameId===target._frameId) ||
            (item.source && item.source===target.source)
        )
    );
    for(const linked of linkedItems) linked.rotation=next;

    renderCollage();
    updateInfo();
}
document.querySelector("#rotatePhotoLeftBtn")?.addEventListener("click", () => rotateSelectedPhoto(-90));
document.querySelector("#rotatePhotoRightBtn")?.addEventListener("click", () => rotateSelectedPhoto(90));


/* =========================================================
   CROP CANVAS EDITOR
   - Canvas/frame = area that will be used for the photo
   - Source photo is never modified
   - White handles resize the canvas/frame
   - Drag inside the frame moves the frame
   - Drag outside the frame moves the photo
========================================================= */

const cropOrientationBtn=document.querySelector("#cropOrientationBtn");
let cropHasSelection=false;

// Display physical dimensions in cm without forced trailing zeroes.
// Keep full-precision values in calculations; this helper is for input presentation only.
function formatCropCm(value){
    const rounded=Math.round((Number(value)||0)*100)/100;
    return String(rounded);
}

function cropImageFor(item){
    return item?.image || item?.source?.image || null;
}

function cropDisplay(){
    const image=cropImageFor(state.crop.item);
    if(!image) return null;
    const sw=Math.max(1,cropStage.clientWidth);
    const sh=Math.max(1,cropStage.clientHeight);
    const selection=state.crop.selectionStage;
    const base=selection
        ? Math.max(selection.width/image.naturalWidth,selection.height/image.naturalHeight)
        : Math.min(sw/image.naturalWidth,sh/image.naturalHeight);
    const scale=base*Math.max(1,Number(state.crop.zoom)||1);
    return {
        scale,
        width:image.naturalWidth*scale,
        height:image.naturalHeight*scale,
        left:(sw-image.naturalWidth*scale)/2,
        top:(sh-image.naturalHeight*scale)/2
    };
}

function cropClampFrame(){
    if(!state.crop.selectionStage||!cropStage)return;

    const sw=cropStage.clientWidth;
    const sh=cropStage.clientHeight;
    const ratio=Math.max(.05,state.crop.aspect||1);
    const min=36;

    let r={...state.crop.selectionStage};
    r.width=Math.max(min,r.width);
    r.height=r.width/ratio;

    if(r.height>sh*.94){
        r.height=sh*.94;
        r.width=r.height*ratio;
    }
    if(r.width>sw*.94){
        r.width=sw*.94;
        r.height=r.width/ratio;
    }

    r.x=Math.max(0,Math.min(sw-r.width,r.x));
    r.y=Math.max(0,Math.min(sh-r.height,r.y));

    state.crop.selectionStage=r;
}

function cropClampImage(){
    if(!state.crop.item||!state.crop.selectionStage)return;
    const d=cropDisplay();
    if(!d||!d.scale)return;
    state.crop.display=d;
    const sel=state.crop.selectionStage;
    let left=d.left+(state.crop.imageOffsetX||0)*d.scale;
    let top=d.top+(state.crop.imageOffsetY||0)*d.scale;
    if(d.width>=sel.width) left=Math.max(sel.x+sel.width-d.width,Math.min(left,sel.x));
    else left=sel.x+(sel.width-d.width)/2;
    if(d.height>=sel.height) top=Math.max(sel.y+sel.height-d.height,Math.min(top,sel.y));
    else top=sel.y+(sel.height-d.height)/2;
    state.crop.imageOffsetX=(left-d.left)/d.scale;
    state.crop.imageOffsetY=(top-d.top)/d.scale;
}

function cropRender(){
    if(!state.crop.item||!cropStage||!cropCanvas||!cropSelection)return;
    const image=cropImageFor(state.crop.item);
    const d=image ? cropDisplay() : null;

    if(!d){
        const sw=Math.max(1,cropStage.clientWidth), sh=Math.max(1,cropStage.clientHeight);
        if(cropCanvas.width!==sw) cropCanvas.width=sw;
        if(cropCanvas.height!==sh) cropCanvas.height=sh;
        Object.assign(cropCanvas.style,{position:"absolute",left:"0px",top:"0px",width:sw+"px",height:sh+"px",zIndex:"1"});
        const ctx=cropCanvas.getContext("2d");
        if(ctx){
            ctx.clearRect(0,0,sw,sh);
            ctx.fillStyle="#20252b"; ctx.fillRect(0,0,sw,sh);
            const r=state.crop.selectionStage;
            if(r){
                ctx.save(); ctx.fillStyle="#e9edf2"; ctx.fillRect(r.x,r.y,r.width,r.height);
                ctx.strokeStyle="#667085"; ctx.lineWidth=2; ctx.setLineDash([8,5]);
                ctx.strokeRect(r.x,r.y,r.width,r.height); ctx.setLineDash([]);
                ctx.fillStyle="#667085"; ctx.font="600 18px Arial";
                ctx.textAlign="center"; ctx.textBaseline="middle";
                ctx.fillText("FRAME KOSONG",r.x+r.width/2,r.y+r.height/2); ctx.restore();
            }
        }
    }else{
        state.crop.display=d;
        const pixelRatio=Math.max(1,window.devicePixelRatio||1);
        const cw=Math.max(1,Math.round(d.width*pixelRatio)), ch=Math.max(1,Math.round(d.height*pixelRatio));
        if(cropCanvas.width!==cw) cropCanvas.width=cw;
        if(cropCanvas.height!==ch) cropCanvas.height=ch;
        Object.assign(cropCanvas.style,{
            position:"absolute",
            left:(d.left+(state.crop.imageOffsetX||0)*d.scale)+"px",
            top:(d.top+(state.crop.imageOffsetY||0)*d.scale)+"px",
            width:d.width+"px",height:d.height+"px",
            pointerEvents:"auto",touchAction:"none",zIndex:"1"
        });
        const ctx=cropCanvas.getContext("2d");
        if(ctx){ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,cropCanvas.width,cropCanvas.height);ctx.filter="none";ctx.drawImage(image,0,0,cropCanvas.width,cropCanvas.height);}
    }
    const r=state.crop.selectionStage;
    if(r){
        cropSelection.style.left=r.x+"px"; cropSelection.style.top=r.y+"px";
        cropSelection.style.width=r.width+"px"; cropSelection.style.height=r.height+"px";
        cropSelection.style.zIndex="3";
    }
}

function cropInitSelection(){
    const d=cropDisplay();
    if(!d)return;

    const ratio=Math.max(.05,state.crop.aspect||1);
    const sw=cropStage.clientWidth;
    const sh=cropStage.clientHeight;

    let w=Math.min(sw*.70,sh*.70*ratio,d.width*.85);
    let h=w/ratio;

    if(h>sh*.80){
        h=sh*.80;
        w=h*ratio;
    }
    if(w>sw*.80){
        w=sw*.80;
        h=w/ratio;
    }

    state.crop.selectionStage={
        x:(sw-w)/2,
        y:(sh-h)/2,
        width:w,
        height:h
    };

    state.crop.lastStageWidth=sw;
    state.crop.lastStageHeight=sh;
    cropHasSelection=true;
}

function cropSourceRectFromSelection(){
    const image=cropImageFor(state.crop.item), s=state.crop.selectionStage;
    if(!state.crop.item||!image||!s)return null;
    const d=cropDisplay();
    if(!d||!d.scale)return null;
    state.crop.display=d;
    const imageLeft=d.left+(state.crop.imageOffsetX||0)*d.scale;
    const imageTop=d.top+(state.crop.imageOffsetY||0)*d.scale;
    const x=(s.x-imageLeft)/d.scale/image.naturalWidth;
    const y=(s.y-imageTop)/d.scale/image.naturalHeight;
    const w=s.width/d.scale/image.naturalWidth;
    const h=s.height/d.scale/image.naturalHeight;
    const left=Math.max(0,Math.min(1,x)), top=Math.max(0,Math.min(1,y));
    const right=Math.max(left+0.0001,Math.min(1,x+w));
    const bottom=Math.max(top+0.0001,Math.min(1,y+h));
    state.crop.sourceRect={x:left,y:top,width:right-left,height:bottom-top};
    return state.crop.sourceRect;
}


function openCrop(item){
    if(!item)return;
    state.crop.item=item;
    const image=cropImageFor(item);
    const saved=item.crop?.canvas || item.source?.crop?.canvas || null;
    state.crop.zoom=Math.max(1,n(saved?.zoom,1));
    if(cropZoom) cropZoom.value=String(state.crop.zoom);
    state.crop.imageOffsetX=0;
    state.crop.imageOffsetY=0;
    state.crop.sourceRect=saved?.sourceRect ? {...saved.sourceRect} : null;

    const hasImage=!!image;
    const isCanvasCrop = !!item._isCanvasCrop;
    cropTitle.textContent = isCanvasCrop
        ? "Potong Ukuran Kanvas"
        : (hasImage ? "Atur Frame Foto" : "Buat / Atur Frame Foto");
    cropSubtitle.textContent = isCanvasCrop
        ? "Atur batas potong. Kanvas utama akan mengikuti area yang dipilih."
        : (hasImage ? "Geser foto di dalam frame; foto asli tidak diubah." : "Frame kosong — foto dapat dipasangkan setelahnya.");
    cropZoom.disabled=!hasImage;

    const width=Math.max(.1,n(item.width,item.source?.width||2));
    const height=Math.max(.1,n(item.height,item.source?.height||3));
    state.crop.aspect=width/height;
    cropModal.classList.remove("hidden");

    requestAnimationFrame(()=>{
        const sw=Math.max(1,cropStage.clientWidth), sh=Math.max(1,cropStage.clientHeight);
        const ratio=Math.max(.05,state.crop.aspect);
        let w=Math.min(sw*.62,sh*.62*ratio), h=w/ratio;
        if(h>sh*.62){h=sh*.62;w=h*ratio;}
        state.crop.selectionStage={x:(sw-w)/2,y:(sh-h)/2,width:w,height:h};
        cropRatioLabel.textContent="Rasio: "+(ratio>=1?"Landscape":"Portrait");
        if(frameWidthInput) frameWidthInput.value=formatCropCm(width);
        if(frameHeightInput) frameHeightInput.value=formatCropCm(height);
        if(frameXInput) frameXInput.value=n(item.x,1);
        if(frameYInput) frameYInput.value=n(item.y,1);

        const d=cropDisplay();
        if(d && image && saved?.sourceRect){
            const sr=saved.sourceRect;
            const imageLeft=state.crop.selectionStage.x-n(sr.x)*image.naturalWidth*d.scale;
            const imageTop=state.crop.selectionStage.y-n(sr.y)*image.naturalHeight*d.scale;
            state.crop.imageOffsetX=(imageLeft-d.left)/d.scale;
            state.crop.imageOffsetY=(imageTop-d.top)/d.scale;
        }
        state.crop.lastStageWidth=sw; state.crop.lastStageHeight=sh;
        cropHasSelection=true;
        cropClampFrame(); cropClampImage(); cropSourceRectFromSelection(); cropRender();
    });
}
function closeCrop(){
    cropModal.classList.add("hidden");
    state.crop.item=null;
    state.crop.sourceRect=null;
    state.crop.selectionStage=null;
    state.crop.movingImage=false;
    state.crop.movingFrame=false;
    state.crop.resizing=false;
    state.crop.resizeHandle=null;
    cropHasSelection=false;
}

function cropPos(e){
    const r=cropStage.getBoundingClientRect();
    return {
        x:e.clientX-r.left,
        y:e.clientY-r.top
    };
}

function cropStartImage(e){
    e.preventDefault(); e.stopPropagation();
    const p=cropPos(e);
    state.crop.startX=p.x; state.crop.startY=p.y;
    state.crop.startOffsetX=state.crop.imageOffsetX||0;
    state.crop.startOffsetY=state.crop.imageOffsetY||0;
    const r=state.crop.selectionStage;
    const inside=r&&p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height;
    const edge=inside&&(p.x-r.x<12||r.x+r.width-p.x<12||p.y-r.y<12||r.y+r.height-p.y<12);
    if(edge){state.crop.startSelection={...r};state.crop.movingFrame=true;}
    else{state.crop.movingImage=!!cropImageFor(state.crop.item);}
    try{cropStage.setPointerCapture(e.pointerId)}catch{}
}

function cropMoveFrame(e){
    if(!state.crop.movingFrame||!state.crop.selectionStage)return;
    e.preventDefault();

    const p=cropPos(e);
    const s=state.crop.startSelection;
    const sw=cropStage.clientWidth;
    const sh=cropStage.clientHeight;

    let x=s.x+(p.x-state.crop.startX);
    let y=s.y+(p.y-state.crop.startY);

    x=Math.max(0,Math.min(sw-s.width,x));
    y=Math.max(0,Math.min(sh-s.height,y));

    state.crop.selectionStage={x,y,width:s.width,height:s.height};
    cropClampImage();
    cropSourceRectFromSelection();
    cropRender();
}

function cropMoveImage(e){
    if(!state.crop.movingImage)return;
    e.preventDefault();

    const d=state.crop.display||cropDisplay();
    const p=cropPos(e);

    state.crop.imageOffsetX=
        state.crop.startOffsetX+(p.x-state.crop.startX)/d.scale;
    state.crop.imageOffsetY=
        state.crop.startOffsetY+(p.y-state.crop.startY)/d.scale;

    cropClampImage();
    cropSourceRectFromSelection();
    cropRender();
}

function cropStartResize(e,handle){
    e.preventDefault();
    e.stopPropagation();

    const p=cropPos(e);
    state.crop.startX=p.x;
    state.crop.startY=p.y;
    state.crop.startSelection={...state.crop.selectionStage};
    state.crop.resizing=true;
    state.crop.resizeHandle=handle;

    try{cropStage.setPointerCapture(e.pointerId)}catch{}
}

function cropMoveResize(e){
    if(!state.crop.resizing||!state.crop.startSelection)return;
    e.preventDefault();
    e.stopPropagation();

    const p=cropPos(e);
    const s=state.crop.startSelection;
    const ratio=Math.max(.05,state.crop.aspect||1);
    const h=state.crop.resizeHandle||"se";

    const dx=p.x-state.crop.startX;
    const dy=p.y-state.crop.startY;

    // Use the dragged axis. Corners preserve the canvas ratio.
    let delta;
    if(h==="e"||h==="w"){
        delta=dx*(h==="w"?-1:1);
    }else if(h==="n"||h==="s"){
        delta=dy*(h==="n"?-1:1);
    }else{
        const sx=h.includes("w")?-1:1;
        const sy=h.includes("n")?-1:1;
        const dxOut=dx*sx;
        const dyOut=dy*sy;
        delta=Math.abs(dxOut)>Math.abs(dyOut)?dxOut:dyOut;
    }

    const sw=cropStage.clientWidth;
    const sh=cropStage.clientHeight;
    const minW=36;
    const minH=36;

    let w=s.width+delta;
    let hh=w/ratio;

    // For north/west handles the opposite edge stays fixed.
    if(w<minW){
        w=minW;
        hh=w/ratio;
    }
    if(hh<minH){
        hh=minH;
        w=hh*ratio;
    }

    const maxW=Math.min(sw*.96,sh*.96*ratio);
    const maxH=maxW/ratio;
    if(w>maxW){
        w=maxW;
        hh=maxH;
    }

    let x=h.includes("w")?s.x+s.width-w:s.x;
    let y=h.includes("n")?s.y+s.height-hh:s.y;

    if(x<0){
        x=0;
        w=s.x+s.width;
        hh=w/ratio;
    }
    if(y<0){
        y=0;
        hh=s.y+s.height;
        w=hh*ratio;
    }
    if(x+w>sw){
        w=sw-x;
        hh=w/ratio;
    }
    if(y+hh>sh){
        hh=sh-y;
        w=hh*ratio;
    }

    state.crop.selectionStage={
        x,
        y,
        width:Math.max(minW,w),
        height:Math.max(minH,hh)
    };

    // Handle resize juga mengubah ukuran fisik frame.
    const currentW=Math.max(.1,n(state.crop.item?.width,2));
    const currentH=Math.max(.1,n(state.crop.item?.height,3));
    const startW=Math.max(1,n(s.width));
    const scaleW=Math.max(.1,w/startW);
    const nextW=currentW*scaleW;
    const nextH=currentH*scaleW;
    if(frameWidthInput) frameWidthInput.value=formatCropCm(nextW);
    if(frameHeightInput) frameHeightInput.value=formatCropCm(nextH);

    cropClampFrame();
    cropClampImage();
    cropSourceRectFromSelection();
    cropRender();
}

function cropEnd(e){
    state.crop.movingImage=false;
    state.crop.movingFrame=false;
    state.crop.resizing=false;
    state.crop.resizeHandle=null;
    try{cropStage.releasePointerCapture(e.pointerId)}catch{}
}

function cropToggleOrientation(){
    if(!state.crop.item)return;

    state.crop.aspect=1/Math.max(.05,state.crop.aspect||1);

    if(frameWidthInput && frameHeightInput){
        const w=n(frameWidthInput.value,2);
        const h=n(frameHeightInput.value,3);
        frameWidthInput.value=formatCropCm(h);
        frameHeightInput.value=formatCropCm(w);
    }

    const r=state.crop.selectionStage;
    const cx=r.x+r.width/2;
    const cy=r.y+r.height/2;

    let w=r.height*state.crop.aspect;
    let h=w/state.crop.aspect;

    const sw=cropStage.clientWidth;
    const sh=cropStage.clientHeight;
    const maxW=Math.min(sw*.88,sh*.88*state.crop.aspect);
    const maxH=maxW/state.crop.aspect;

    if(w>maxW){w=maxW;h=w/state.crop.aspect}
    if(h>maxH){h=maxH;w=h*state.crop.aspect}

    state.crop.selectionStage={
        x:Math.max(0,Math.min(sw-w,cx-w/2)),
        y:Math.max(0,Math.min(sh-h,cy-h/2)),
        width:w,
        height:h
    };

    cropRatioLabel.textContent=
        "Rasio: "+(state.crop.aspect>=1?"Landscape":"Portrait");

    cropClampImage();
    cropSourceRectFromSelection();
    cropRender();
}

function saveCrop(){
    if(!state.crop.item||!cropHasSelection)return;
    const item=state.crop.item, image=cropImageFor(state.crop.item);

    // Crop Canvas mode changes the dimensions of the ONE working canvas.
    // It does not add a smaller frame on top of a permanent 30 x 40 canvas.
    if(item._isCanvasCrop){
        cropSourceRectFromSelection();
        const sr=state.crop.sourceRect;
        if(!sr || !state.canvas){
            alert("Area crop belum valid. Silakan atur ulang crop.");
            return;
        }
        const oldCanvas=state.canvas;
        const oldWidth=oldCanvas.widthCm;
        const oldHeight=oldCanvas.heightCm;
        const dpi=oldCanvas.dpi;

        // Convert the visible crop rectangle to exact source bitmap pixels.
        // This keeps the cropped artwork instead of creating a blank canvas.
        const sx=Math.max(0,Math.floor(sr.x*image.naturalWidth));
        const sy=Math.max(0,Math.floor(sr.y*image.naturalHeight));
        const ex=Math.min(image.naturalWidth,Math.ceil((sr.x+sr.width)*image.naturalWidth));
        const ey=Math.min(image.naturalHeight,Math.ceil((sr.y+sr.height)*image.naturalHeight));
        const sw=Math.max(1,ex-sx);
        const sh=Math.max(1,ey-sy);

        const widthCm=Math.max(0.1,oldWidth*(sw/image.naturalWidth));
        const heightCm=Math.max(0.1,oldHeight*(sh/image.naturalHeight));
        const widthPx=Math.max(1,Math.round(cmToPx(widthCm,dpi)));
        const heightPx=Math.max(1,Math.round(cmToPx(heightCm,dpi)));
        if((widthPx*heightPx)/1000000>100){
            alert("Ukuran crop terlalu besar. Turunkan DPI atau kecilkan area crop.");
            return;
        }

        if(canvasWidth) canvasWidth.value=formatCropCm(widthCm);
        if(canvasHeight) canvasHeight.value=formatCropCm(heightCm);

        const croppedBase=document.createElement("canvas");
        croppedBase.width=widthPx;
        croppedBase.height=heightPx;
        const baseCtx=croppedBase.getContext("2d");
        if(!baseCtx){
            alert("Tidak dapat membuat hasil crop. Silakan coba lagi.");
            return;
        }
        baseCtx.fillStyle="#ffffff";
        baseCtx.fillRect(0,0,widthPx,heightPx);
        baseCtx.imageSmoothingEnabled=true;
        if("imageSmoothingQuality" in baseCtx) baseCtx.imageSmoothingQuality="high";
        baseCtx.drawImage(image,sx,sy,sw,sh,0,0,widthPx,heightPx);

        state.canvas=createCanvasState();
        state.canvas.baseImage=croppedBase;
        state.canvasReady=true;
        state.frames=[];
        state.placements=[];
        state.generated=false;
        state.selectedPlacement=null;
        closeCrop();
        renderCollage();
        updateInfo();
        return;
    }

    const width=Math.max(.1,n(frameWidthInput?.value,item.width||2));
    const height=Math.max(.1,n(frameHeightInput?.value,item.height||3));
    const canvasW=n(state.canvas?.widthCm,30), canvasH=n(state.canvas?.heightCm,40);
    const posX=Math.max(0,Math.min(Math.max(0,canvasW-width),n(frameXInput?.value,item.x||0)));
    const posY=Math.max(0,Math.min(Math.max(0,canvasH-height),n(frameYInput?.value,item.y||0)));

    item._frameId=item._frameId||("frame-"+Date.now()+"-"+Math.random().toString(36).slice(2,7));
    item.x=posX; item.y=posY; item.width=width; item.height=height;
    const source=item.source && item.source.image ? item.source : (item.image ? item : null);
    item.sizeKey=source ? source.sizeKey : (width+"x"+height);

    if(image){
        cropSourceRectFromSelection();
        const sr=state.crop.sourceRect;
        if(sr){
            item.crop={canvas:{
                width,height,ratio:width/height,zoom:Math.max(1,n(state.crop.zoom,1)),
                sourceRect:{x:Math.max(0,Math.min(1,n(sr.x))),y:Math.max(0,Math.min(1,n(sr.y))),
                    width:Math.max(.0001,Math.min(1,n(sr.width))),height:Math.max(.0001,Math.min(1,n(sr.height)))}
            }};
        }
    }else delete item.crop;

    const existing=state.frames.findIndex(x=>x._frameId===item._frameId || (source&&x.source===source));
    const frame={_frameId:item._frameId,sizeKey:item.sizeKey,x:posX,y:posY,width,height,source,crop:image&&item.crop?item.crop:null};
    if(existing>=0){frame._frameId=state.frames[existing]._frameId;Object.assign(state.frames[existing],frame);item._frameId=frame._frameId;}
    else{state.frames.push(frame);item._frameId=frame._frameId;}

    closeCrop(); state.generated=false; state.placements=[];
    renderCollage(); updateInfo();
}

let cropResizeTimer=null;
window.addEventListener("resize",()=>{
    if(!state.crop?.item||cropModal?.classList.contains("hidden"))return;
    clearTimeout(cropResizeTimer);
    cropResizeTimer=setTimeout(()=>{
        const old=state.crop.selectionStage;
        if(!old)return;

        const sw=cropStage.clientWidth;
        const sh=cropStage.clientHeight;
        const oldW=Math.max(1,state.crop.lastStageWidth||sw);
        const oldH=Math.max(1,state.crop.lastStageHeight||sh);

        state.crop.selectionStage={
            x:old.x/oldW*sw,
            y:old.y/oldH*sh,
            width:old.width/oldW*sw,
            height:old.height/oldH*sh
        };

        state.crop.lastStageWidth=sw;
        state.crop.lastStageHeight=sh;
        cropClampFrame();
        cropClampImage();
        cropSourceRectFromSelection();
        cropRender();
    },30);
});

if(cropStage){
    cropStage.addEventListener("pointerdown",e=>{
        const handle=e.target.closest(".crop-handle");

        if(handle){
            const cls=[...handle.classList]
                .find(x=>x.startsWith("crop-handle-"));

            if(cls){
                cropStartResize(
                    e,
                    cls.replace("crop-handle-","")
                );
                return;
            }
        }

        if(e.target===cropStage||e.target===cropCanvas||e.target.closest("#cropSelection")){
            cropStartImage(e);
        }
    });

    cropStage.addEventListener("pointermove",e=>{
        if(state.crop.resizing)cropMoveResize(e);
        else if(state.crop.movingFrame)cropMoveFrame(e);
        else if(state.crop.movingImage)cropMoveImage(e);
    },{passive:false});

    cropStage.addEventListener("pointerup",cropEnd);
    cropStage.addEventListener("pointercancel",cropEnd);
    cropStage.addEventListener("lostpointercapture",cropEnd);
}

if(cropZoom){
    cropZoom.addEventListener("input",()=>{
        state.crop.zoom=Math.max(1,n(cropZoom.value,1));
        cropClampImage();
        cropSourceRectFromSelection();
        cropRender();
    });
}

function syncCropFrameRatio(){
    if(!state.crop.item || cropModal?.classList.contains("hidden")) return;
    const width=Math.max(.1,n(frameWidthInput?.value,2));
    const height=Math.max(.1,n(frameHeightInput?.value,3));
    state.crop.aspect=width/height;
    const old=state.crop.selectionStage;
    if(old){
        const sw=Math.max(1,cropStage.clientWidth), sh=Math.max(1,cropStage.clientHeight);
        const cx=old.x+old.width/2, cy=old.y+old.height/2;
        let w=Math.min(old.width,sw*.92,sh*.92*state.crop.aspect);
        let h=w/state.crop.aspect;
        if(h>sh*.92){h=sh*.92;w=h*state.crop.aspect;}
        if(w>sw*.92){w=sw*.92;h=w/state.crop.aspect;}
        state.crop.selectionStage={
            x:Math.max(0,Math.min(sw-w,cx-w/2)),
            y:Math.max(0,Math.min(sh-h,cy-h/2)),
            width:w,height:h
        };
        cropClampImage();
        cropSourceRectFromSelection();
        cropRender();
    }
    if(cropRatioLabel) cropRatioLabel.textContent="Rasio: "+(state.crop.aspect>=1?"Landscape":"Portrait");
}
[frameWidthInput,frameHeightInput].forEach(input=>{
    if(input) input.addEventListener("input",syncCropFrameRatio);
});

if(cropResetBtn){
    cropResetBtn.addEventListener("click",()=>{
        if(!state.crop.item)return;

        state.crop.zoom=1;
        cropZoom.value="1";
        state.crop.aspect=
            Math.max(.05,n(frameWidthInput?.value,state.crop.item.width||2)/
                Math.max(.1,n(frameHeightInput?.value,state.crop.item.height||3)));
        if(frameWidthInput) frameWidthInput.value=n(state.crop.item.width,2);
        if(frameHeightInput) frameHeightInput.value=n(state.crop.item.height,3);
        state.crop.imageOffsetX=0;
        state.crop.imageOffsetY=0;

        cropInitSelection();
        cropClampImage();
        cropSourceRectFromSelection();
        cropRender();
    });
}

if(cropOrientationBtn)
    cropOrientationBtn.addEventListener("click",cropToggleOrientation);

if(cropCloseBtn)
    cropCloseBtn.addEventListener("click",closeCrop);

if(cropCancelBtn)
    cropCancelBtn.addEventListener("click",closeCrop);

if(cropSaveBtn)
    cropSaveBtn.addEventListener("click",saveCrop);

document.addEventListener("keydown",e=>{
    if(cropModal?.classList.contains("hidden"))return;

    if(e.key==="Escape"){
        closeCrop();
        return;
    }

    if(e.key==="Enter"){
        e.preventDefault();
        saveCrop();
    }
});


function openCanvasCrop(){
    try{
        if(!state.canvas) ensureCanvas();
        if(!state.canvas?.canvas) return;

        // A temporary snapshot is used only inside the crop editor.
        // Saving updates the dimensions of the single visible working canvas.
        const snapshot=new Image();
        snapshot.onload=()=>{
            openCrop({
                _isCanvasCrop:true,
                image:snapshot,
                width:state.canvas.widthCm,
                height:state.canvas.heightCm,
                x:0,
                y:0,
                crop:null
            });
            requestAnimationFrame(()=>{
                if(state.crop.item?._isCanvasCrop){
                    cropSourceRectFromSelection();
                    const sr=state.crop.sourceRect;
                    if(sr){
                        if(frameWidthInput) frameWidthInput.value=formatCropCm(state.canvas.widthCm*sr.width);
                        if(frameHeightInput) frameHeightInput.value=formatCropCm(state.canvas.heightCm*sr.height);
                        state.crop.aspect=Math.max(.05,n(frameWidthInput?.value,1)/Math.max(.1,n(frameHeightInput?.value,1)));
                        cropRatioLabel.textContent="Rasio: "+(state.crop.aspect>=1?"Landscape":"Portrait");
                    }
                }
            });
        };
        snapshot.onerror=()=>alert("Tidak dapat membuka kanvas untuk dipotong.");
        snapshot.src=state.canvas.canvas.toDataURL("image/png");
    }catch(e){
        alert(e.message||"Gagal membuka crop kanvas.");
    }
}

if(cropCanvasBtn)
    cropCanvasBtn.addEventListener("click",()=>{
        const selected=state.selectedPlacement;
        if(selected && (selected.source?.image || selected.image)){
            openCrop(selected);
            return;
        }
        openCanvasCrop();
    });

if(workspaceGenerateBtn)
    workspaceGenerateBtn.addEventListener("click",generateCollage);

/* =========================================================
   CANVAS + FRAME FIRST WORKFLOW
========================================================= */

function ensureCanvas(){
    syncCanvasToInputs();
    state.canvasReady=true;
    renderCollage();
    updateInfo();
}

function addEmptyFrame(){
    ensureCanvas();
    const width=Math.max(.1,n(frameWidthInput?.value,2));
    const height=Math.max(.1,n(frameHeightInput?.value,3));
    const frame={
        _frameId:"frame-"+Date.now()+"-"+Math.random().toString(36).slice(2,7),
        sizeKey:`${width}x${height}`,
        x:Math.max(0,(state.canvas.widthCm-width)/2),
        y:Math.max(0,(state.canvas.heightCm-height)/2),
        width,
        height,
        source:null
    };
    state.frames.push(frame);
    openCrop(frame);
}

if(createCanvasBtn){
    createCanvasBtn.addEventListener("click",()=>{
        try{
            state.canvas=createCanvasState();
            state.canvasReady=true;
            state.frames=[];
            state.placements=[];
            state.generated=false;
            renderCollage();
            updateInfo();
        }catch(e){alert(e.message||"Gagal membuat canvas.");}
    });
}
if(addFrameBtn) addFrameBtn.addEventListener("click",addEmptyFrame);

/* =========================================================
   TEMPLATE BUTTON
========================================================= */

const saveTemplateBtn = document.querySelector("#saveTemplateBtn");

if (saveTemplateBtn) {
    saveTemplateBtn.addEventListener("click", saveTemplate);
    updateTemplateButton();
}
renderTemplatePreview();

const clearTemplateBtn = document.querySelector("#clearTemplateBtn");
if (clearTemplateBtn) clearTemplateBtn.addEventListener("click", clearTemplate);

/* =========================================================
   EXPORT
========================================================= */

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");

    a.href = url;
    a.download = filename;

    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getCollageExportName() {
    // parseFilename() sudah menyimpan nama dasar ke displayId:
    // "DSCF8631 2X3.jpg" dan "DSCF8631 3X4.jpg" menjadi "DSCF8631".
    const firstPhoto = state.files.find(item => item && item.name);
    if (!firstPhoto) return "Auto-Collage";

    const dot = firstPhoto.name.lastIndexOf(".");
    const originalName = (dot > 0 ? firstPhoto.name.slice(0, dot) : firstPhoto.name).trim();
    let baseName = String(firstPhoto.displayId || originalName).trim();

    // Jika displayId masih memuat ukuran, buang bagian ukuran di akhir nama.
    baseName = baseName.replace(/\s+\d+(?:[.,]\d+)?\s*[xX×]\s*\d+(?:[.,]\d+)?\s*$/, "").trim();

    // Ganti hanya karakter yang memang dilarang pada nama file Windows.
    baseName = baseName.replace(/[<>:"\/|?*]/g, "_").replace(/\\/g, "_").replace(/[\u0000-\u001F]/g, "").trim();
    return baseName || "Auto-Collage";
}

function exportImage(type) {
    if (!state.canvas || !state.generated) {
        alert("Buat Auto Collage terlebih dahulu.");
        return;
    }

    const { canvas, widthCm, heightCm, dpi } = state.canvas;

    if (type === "jpg") {
        canvas.toBlob(
            blob => {
                if (!blob) {
                    alert("Gagal membuat JPG.");
                    return;
                }

                downloadBlob(blob, `${getCollageExportName()}.jpg`);
            },
            "image/jpeg",
            1.0
        );
    } else {
        canvas.toBlob(
            blob => {
                if (!blob) {
                    alert("Gagal membuat PNG.");
                    return;
                }

                downloadBlob(
                    blob,
                    `auto-collage-${widthCm}x${heightCm}cm-${dpi}dpi.png`
                );
            },
            "image/png"
        );
    }
}

/* =========================================================
   INFO
========================================================= */

function updateInfo() {
    const width = n(canvasWidth?.value, 30);
    const height = n(canvasHeight?.value, 40);
    const dpi = n(dpiInput?.value, 300);

    const widthPx = Math.round(cmToPx(width, dpi));
    const heightPx = Math.round(cmToPx(height, dpi));

    if (pixelInfo) {
        pixelInfo.textContent = `${widthPx} × ${heightPx} px`;
    }

    if (canvasRatio) {
        const ratio = height ? width / height : 0;
        canvasRatio.textContent = ratio.toFixed(3);
    }

    if (previewInfo) {
        previewInfo.textContent = `${width} × ${height} cm`;
    }

    if (canvasSizeInfo) {
        canvasSizeInfo.textContent = `${width} × ${height} cm`;
    }

    if (resolutionInfo) {
        resolutionInfo.textContent = `${dpi} DPI`;
    }

    if (photoCounter) {
        photoCounter.textContent =
            String(state.files.length);
    }

    if (placedCount) {
        placedCount.textContent =
            String(state.generated ? state.placements.length : state.frames.length);
    }

    if (layoutStatus) {
        layoutStatus.textContent =
            state.generated
                ? "Berhasil"
                : "Belum dibuat";
    }
}

/* =========================================================
   ZOOM
========================================================= */

function setZoom(value) {
    state.zoom = Math.min(1.5, Math.max(0.15, value));

    if (zoomValue) {
        zoomValue.textContent =
            Math.round(state.zoom * 100) + "%";
    }

    renderPreview();
}

if (zoomOutBtn) {
    zoomOutBtn.addEventListener(
        "click",
        () => setZoom(state.zoom - 0.1)
    );
}

if (zoomInBtn) {
    zoomInBtn.addEventListener(
        "click",
        () => setZoom(state.zoom + 0.1)
    );
}

/* =========================================================
   EVENTS
========================================================= */

if (fileInput) {
    fileInput.addEventListener("change", e => {
        processFiles(e.target.files);
    });
}

if (generateBtn) {
    generateBtn.addEventListener("click", generateCollage);
}

if (shuffleBtn) {
    shuffleBtn.addEventListener("click", shuffleLayout);
}

if (resetBtn) {
    resetBtn.addEventListener("click", () => {
        state.files = [];
        state.groups.clear();
        state.sizes.clear();
        state.placements = [];
        state.frames = [];
        state.selectedPlacement = null;
        state.canvas = null;
        state.canvasReady = false;
        state.generated = false;

        if (fileInput) fileInput.value = "";
        if (fileList) {
            fileList.innerHTML =
                '<div class="empty-state">Belum ada foto</div>';
        }
        if (sizeList) {
            sizeList.innerHTML =
                '<div class="empty-state small">Upload foto terlebih dahulu.</div>';
        }
        if (fileWarning) fileWarning.classList.add("hidden");

        updateInfo();
    });
}

[
    canvasWidth,
    canvasHeight,
    dpiInput
].forEach(input => {
    if (input) input.addEventListener("input", updateInfo);
});

if (exportPngBtn) {
    exportPngBtn.addEventListener("click", () => exportImage("png"));
}

if (exportJpgBtn) {
    exportJpgBtn.addEventListener("click", () => exportImage("jpg"));
}

/*
 * Fallback jika tombol lama #exportBtn masih ada.
 * Tombol lama akan menjadi Export JPG agar sesuai permintaan.
 */
if (exportBtn) {
    exportBtn.addEventListener("click", () => exportImage("jpg"));
}

updateInfo();
setZoom(state.zoom);



/* =========================================================
   APP BACKGROUND COLOR
========================================================= */

const appBgColor = document.querySelector("#appBgColor");
const appBgColorText = document.querySelector("#appBgColorText");

function normalizeHex(value) {
    const v = String(value || "").trim();
    return /^#[0-9a-fA-F]{6}$/.test(v) ? v.toUpperCase() : null;
}

function applyAppBackground(color) {
    const hex = normalizeHex(color) || "#EEF1F4";

    document.documentElement.style.setProperty(
        "--app-bg",
        hex
    );

    document.body.style.backgroundColor = hex;

    const workspace = document.querySelector(".workspace");
    const canvasArea = document.querySelector(".canvas-workspace");

    if (workspace) workspace.style.backgroundColor = hex;
    if (canvasArea) canvasArea.style.backgroundColor = hex;

    if (appBgColor && appBgColor.value !== hex) {
        appBgColor.value = hex;
    }

    if (appBgColorText && appBgColorText.value !== hex) {
        appBgColorText.value = hex;
    }

    try {
        localStorage.setItem("autocollage-app-bg", hex);
    } catch {}
}

if (appBgColor) {
    appBgColor.addEventListener("input", () => {
        applyAppBackground(appBgColor.value);
    });
}

if (appBgColorText) {
    appBgColorText.addEventListener("input", () => {
        const hex = normalizeHex(appBgColorText.value);
        if (hex) applyAppBackground(hex);
    });

    appBgColorText.addEventListener("change", () => {
        applyAppBackground(appBgColorText.value);
    });
}

let savedAppBg = null;

try {
    savedAppBg = localStorage.getItem("autocollage-app-bg");
} catch {}

applyAppBackground(savedAppBg || "#EEF1F4");

