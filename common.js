const GITHUB_OWNER = 'kekenny1018-alt';
const GITHUB_REPO = 'uma_battle_record';
const IMAGE_CACHE_KEY = 'uma_cached_images_v1';

let AVAILABLE_IMAGES = JSON.parse(localStorage.getItem(IMAGE_CACHE_KEY)) || ["unknown.jpg"];

async function loadImagesFromGitHub(forceRefresh = false) {
    if (!forceRefresh && AVAILABLE_IMAGES.length > 1) {
        initAvatarGrid();
        return;
    }

    try {
        const response = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/img`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = await response.json();

        const fetchedImages = data
            .filter(file => file.type === 'file' && file.name.match(/\.(jpg|jpeg|png)$/i))
            .map(file => file.name);

        AVAILABLE_IMAGES = ["unknown.jpg", ...fetchedImages.filter(n => n !== "unknown.jpg")];
        localStorage.setItem(IMAGE_CACHE_KEY, JSON.stringify(AVAILABLE_IMAGES));
        initAvatarGrid();

        if (forceRefresh) {
            alert(`圖庫更新完成！共載入 ${AVAILABLE_IMAGES.length - 1} 張馬娘頭像。`);
        }
    } catch (error) {
        console.error("抓取圖庫失敗:", error);
        initAvatarGrid();
        if (forceRefresh) {
            alert("更新圖庫失敗，可能已達 GitHub API 每小時請求上限，請稍後再試。");
        }
    }
}

function getBaseName(name) {
    return name.split('(')[0];
}

function formatName(name) {
    return name.replace(/\((.*?)\)/g, '<br>$1');
}

function initAvatarGrid() {
    const grid = document.getElementById('avatar_grid');
    if (!grid || AVAILABLE_IMAGES.length === 0) return;

    grid.innerHTML = AVAILABLE_IMAGES.map(filename => {
        const baseName = filename.split('.').slice(0, -1).join('.');
        const isUnknown = filename === "unknown.jpg";
        const displayName = isUnknown ? "請選擇" : formatName(baseName);
        return `
        <div class="avatar-picker-wrapper" data-name="${baseName}" data-is-unknown="${isUnknown}" onclick="selectAvatar('${filename}')">
            <img src="img/${filename}" class="avatar-picker-img" title="${baseName}" loading="lazy" onerror="this.src=''; this.style.backgroundColor='#444'">
            <span class="avatar-picker-name">${displayName}</span>
        </div>`;
    }).join('');
}

function openAvatarModal() {
    document.getElementById('avatar_modal').style.display = 'flex';
    const searchInput = document.getElementById('avatar_search');
    searchInput.value = '';
    filterAvatars();
    searchInput.focus();
}

function filterAvatars() {
    const query = document.getElementById('avatar_search').value.toLowerCase();
    document.querySelectorAll('.avatar-picker-wrapper').forEach(item => {
        const name = item.getAttribute('data-name').toLowerCase();
        const isUnknown = item.getAttribute('data-is-unknown') === "true";
        item.style.display = (name.includes(query) || isUnknown) ? 'flex' : 'none';
    });
}

function selectAvatar(filename) {
    document.getElementById('preview_avatar').src = `img/${filename}`;
    document.getElementById('selected_filename').value = filename;
    document.getElementById('new_horse_name').value = filename !== "unknown.jpg"
        ? filename.split('.').slice(0, -1).join('.')
        : "";
    closeModal('avatar_modal');
}

function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
}

window.addEventListener('click', function(e) {
    if (e.target.classList.contains('modal-overlay')) {
        e.target.style.display = "none";
    }
});

// --- JSON 存檔匯出與匯入 ---
function exportBackupJSON(modeKey, filenamePrefix) {
    const payload = {
        mode: modeKey,
        exportedAt: new Date().toISOString(),
        tournament: localStorage.getItem(`${modeKey}_tournament`) || "",
        roster: JSON.parse(localStorage.getItem(`${modeKey}_roster`) || "[]"),
        records: JSON.parse(localStorage.getItem(`${modeKey}_records`) || "[]")
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenamePrefix}_備份_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

function triggerImportJSON(expectedModeKey) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = event => {
            try {
                const data = JSON.parse(event.target.result);
                if (data.mode && data.mode !== expectedModeKey) {
                    return alert("這份備份檔屬於另一個賽事模式，無法匯入此頁面！");
                }
                if (!Array.isArray(data.roster) || !Array.isArray(data.records)) {
                    return alert("存檔格式不正確！");
                }
                if (confirm(`確定匯入此存檔嗎？目前頁面上的紀錄將會被覆蓋（共 ${data.records.length} 筆戰績）。`)) {
                    localStorage.setItem(`${expectedModeKey}_tournament`, data.tournament || "");
                    localStorage.setItem(`${expectedModeKey}_roster`, JSON.stringify(data.roster));
                    localStorage.setItem(`${expectedModeKey}_records`, JSON.stringify(data.records));
                    location.reload();
                }
            } catch (err) {
                alert("讀取 JSON 檔案失敗，請確認檔案未損毀。");
            }
        };
        reader.readAsText(file);
    };
    input.click();
}

// --- 截圖引擎 (回歸穩定版 html2canvas + 手機匯出防擠壓) ---
function generateImageFromHTMLString(htmlContent, filename, widthPx = 1100) {
    document.getElementById('export_loading').style.display = 'flex';

    const wrapper = document.createElement('div');
    wrapper.style.position = 'fixed';
    wrapper.style.top = '0';
    wrapper.style.left = '0';
    wrapper.style.zIndex = '-1000';
    wrapper.style.pointerEvents = 'none';

    const sandbox = document.createElement('div');
    sandbox.style.width = `${widthPx}px`;
    sandbox.style.backgroundColor = '#1a1a24';
    sandbox.style.color = '#f5f5f5';
    sandbox.style.padding = '36px';
    sandbox.style.boxSizing = 'border-box';
    sandbox.innerHTML = htmlContent;

    wrapper.appendChild(sandbox);
    document.body.appendChild(wrapper);

    // 等待所有馬娘頭像載入完成再截圖（最多等 3 秒防卡死）
    const imgs = Array.from(sandbox.querySelectorAll('img'));
    const waitImages = Promise.all(imgs.map(img => {
        if (img.complete) return Promise.resolve();
        return new Promise(resolve => {
            img.onload = resolve;
            img.onerror = resolve;
            setTimeout(resolve, 3000);
        });
    }));

    waitImages.then(() => new Promise(r => setTimeout(r, 300))).then(() => {
        return html2canvas(sandbox, {
            backgroundColor: '#1a1a24',
            scale: 1.5,
            useCORS: true,
            imageTimeout: 3000,
            scrollX: 0,
            scrollY: 0,
            windowWidth: widthPx + 100
        });
    }).then(canvas => {
        document.body.removeChild(wrapper);
        document.getElementById('export_loading').style.display = 'none';

        const imgData = canvas.toDataURL('image/png');
        const expImg = document.getElementById('exported_image');
        expImg.src = imgData;

        const dlBtn = document.getElementById('download_btn');
        dlBtn.href = imgData;
        dlBtn.download = filename;

        const previewModal = document.getElementById('summary_preview_modal');
        if (previewModal) previewModal.style.display = 'none';
        document.getElementById('export_modal').style.display = 'flex';
    }).catch(err => {
        if (document.body.contains(wrapper)) document.body.removeChild(wrapper);
        document.getElementById('export_loading').style.display = 'none';
        alert("產生圖片失敗：" + err);
    });
}
function copyImageToClipboard() {
    const img = document.getElementById('exported_image');
    fetch(img.src)
        .then(res => res.blob())
        .then(blob => {
            navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
                .then(() => alert('圖片已複製到剪貼簿！'))
                .catch(() => alert('瀏覽器不支援直接寫入剪貼簿，請使用下載按鈕或長按/右鍵儲存圖片。'));
        });
}
