/**
 * AI Book Writer - Frontend Application
 * ======================================
 */

// ===== State =====
let currentStep = 1;
let outline = null;
let generatedChapters = {};
let progressInterval = null;
let editingChapter = null;

const STEP_NAMES = ['', 'API 配置', '书籍信息', '大纲编辑', '生成章节', '导出书稿'];

// ===== Toast Notifications =====
function showToast(message, type = 'info') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <span>${type === 'success' ? '✓' : type === 'error' ? '✗' : 'ℹ'}</span>
        <span>${message}</span>
    `;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.animation = 'fadeOut 0.3s ease forwards';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ===== localStorage =====
const Storage = {
    key: 'ai_book_writer_state',
    save() {
        const state = {
            step: currentStep,
            config: getConfig(),
            bookInfo: getBookInfo(),
            outline: outline,
            generatedChapters: generatedChapters
        };
        localStorage.setItem(this.key, JSON.stringify(state));
    },
    load() {
        try {
            const raw = localStorage.getItem(this.key);
            if (!raw) return false;
            const state = JSON.parse(raw);
            if (state.config) setConfig(state.config);
            if (state.bookInfo) setBookInfo(state.bookInfo);
            if (state.outline) {
                outline = state.outline;
                if (currentStep >= 3) renderOutline();
            }
            if (state.generatedChapters) {
                generatedChapters = state.generatedChapters;
            }
            return true;
        } catch (e) {
            console.error('Load state failed:', e);
            return false;
        }
    },
    clear() {
        localStorage.removeItem(this.key);
    }
};

// ===== Step Navigation =====
function goToStep(step) {
    if (step < 1 || step > 5) return;
    currentStep = step;

    // Update sidebar
    document.querySelectorAll('.nav-item').forEach((el, i) => {
        el.classList.remove('active', 'completed');
        if (i + 1 === step) el.classList.add('active');
        else if (i + 1 < step) el.classList.add('completed');
    });

    // Update top bar title
    const titleEl = document.getElementById('top-bar-title');
    if (titleEl) titleEl.textContent = STEP_NAMES[step];

    // Update panels
    document.querySelectorAll('.step-panel').forEach(el => el.classList.remove('active'));
    const panel = document.getElementById(`step-${step}`);
    if (panel) panel.classList.add('active');

    // Step-specific init
    if (step === 4) initGenerationPanel();
    if (step === 5) initExportPanel();

    Storage.save();
}

function nextStep() {
    if (currentStep < 5) goToStep(currentStep + 1);
}

function prevStep() {
    if (currentStep > 1) goToStep(currentStep - 1);
}

// ===== Provider Toggle =====
function initProviderToggle() {
    const select = document.getElementById('provider');
    if (!select) return;
    select.addEventListener('change', function() {
        document.querySelectorAll('.provider-fields').forEach(el => el.classList.remove('active'));
        const target = document.getElementById(`${this.value}-fields`);
        if (target) target.classList.add('active');
    });
}

// ===== Getters / Setters =====
function getConfig() {
    const provider = document.getElementById('provider')?.value || 'ollama';
    if (provider === 'ollama') {
        return {
            provider: 'ollama',
            host: document.getElementById('ollama-host')?.value || 'http://localhost:11434',
            model: document.getElementById('ollama-model')?.value || 'qwen2.5:14b'
        };
    } else {
        return {
            provider: 'openai',
            base_url: document.getElementById('openai-base-url')?.value || 'https://api.openai.com/v1',
            api_key: document.getElementById('openai-api-key')?.value || '',
            model: document.getElementById('openai-model')?.value || 'gpt-4o'
        };
    }
}

function setConfig(config) {
    if (!config) return;
    const provider = config.provider || 'ollama';
    const select = document.getElementById('provider');
    if (select) select.value = provider;
    document.querySelectorAll('.provider-fields').forEach(el => el.classList.remove('active'));
    const target = document.getElementById(`${provider}-fields`);
    if (target) target.classList.add('active');

    if (provider === 'ollama') {
        const hostEl = document.getElementById('ollama-host');
        const modelEl = document.getElementById('ollama-model');
        if (hostEl && config.host) hostEl.value = config.host;
        if (modelEl && config.model) modelEl.value = config.model;
    } else {
        const baseEl = document.getElementById('openai-base-url');
        const keyEl = document.getElementById('openai-api-key');
        const modelEl = document.getElementById('openai-model');
        if (baseEl && config.base_url) baseEl.value = config.base_url;
        if (keyEl && config.api_key) keyEl.value = config.api_key;
        if (modelEl && config.model) modelEl.value = config.model;
    }
}

function getBookInfo() {
    return {
        title: document.getElementById('book-title')?.value || '',
        subtitle: document.getElementById('book-subtitle')?.value || '',
        topic: document.getElementById('book-topic')?.value || '',
        target_words: parseInt(document.getElementById('book-words')?.value || '25000'),
        num_chapters: parseInt(document.getElementById('book-chapters')?.value || '10'),
        audience: document.getElementById('book-audience')?.value || '',
        tone: document.getElementById('book-tone')?.value || '',
        forbidden_words: (document.getElementById('book-forbidden')?.value || '').split(/[,，]/).map(s => s.trim()).filter(s => s),
        science_explanations: document.getElementById('book-science')?.value || '',
        action_items_per_chapter: 3
    };
}

function setBookInfo(info) {
    if (!info) return;
    const fields = {
        'book-title': info.title,
        'book-subtitle': info.subtitle,
        'book-topic': info.topic,
        'book-words': info.target_words,
        'book-chapters': info.num_chapters,
        'book-audience': info.audience,
        'book-tone': info.tone,
        'book-science': info.science_explanations
    };
    for (const [id, val] of Object.entries(fields)) {
        const el = document.getElementById(id);
        if (el && val !== undefined && val !== null) el.value = val;
    }
    if (info.forbidden_words && Array.isArray(info.forbidden_words)) {
        const el = document.getElementById('book-forbidden');
        if (el) el.value = info.forbidden_words.join('，');
    }
}

// ===== Step 1: Test Connection =====
async function testConnection() {
    const btn = document.getElementById('btn-test-connection');
    if (!btn) return;
    const originalText = btn.innerHTML;
    btn.innerHTML = '<span class="spinner"></span> 测试中...';
    btn.disabled = true;

    try {
        const res = await fetch('/api/test_connection', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(getConfig())
        });
        const data = await res.json();

        if (data.success) {
            showToast('连接成功！', 'success');
        } else {
            showToast('连接失败：' + data.error, 'error');
        }
    } catch (e) {
        showToast('请求错误：' + e.message, 'error');
    } finally {
        btn.innerHTML = originalText;
        btn.disabled = false;
    }
}

// ===== Step 2: Generate Outline =====
async function generateOutline() {
    const btn = document.getElementById('btn-gen-outline');
    const bookInfo = getBookInfo();

    if (!bookInfo.title || !bookInfo.topic) {
        showToast('请填写书名和主题', 'error');
        return;
    }

    if (btn) {
        btn.innerHTML = '<span class="spinner"></span> 生成中...';
        btn.disabled = true;
    }

    try {
        const res = await fetch('/api/generate_outline', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ config: getConfig(), book_info: bookInfo })
        });
        const data = await res.json();

        if (data.success) {
            outline = data.outline;
            renderOutline();
            showToast('大纲生成成功！', 'success');
            nextStep();
        } else {
            showToast('生成大纲失败：' + data.error, 'error');
        }
    } catch (e) {
        showToast('请求错误：' + e.message, 'error');
    } finally {
        if (btn) {
            btn.innerHTML = '生成大纲';
            btn.disabled = false;
        }
    }
}

// ===== Step 3: Outline Editor =====
function renderOutline() {
    const container = document.getElementById('outline-list');
    if (!container) return;
    container.innerHTML = '';

    if (!outline || !outline.chapters || !Array.isArray(outline.chapters)) {
        container.innerHTML = '<div style="padding:20px;color:var(--text-muted);text-align:center;">大纲加载失败，请重新生成</div>';
        return;
    }

    outline.chapters.forEach((ch, index) => {
        const item = document.createElement('div');
        item.className = 'outline-item';
        item.draggable = true;
        item.dataset.index = index;
        item.innerHTML = `
            <div class="ch-num">${ch.number}</div>
            <div class="ch-fields">
                <input type="text" class="ch-title" value="${escapeHtml(ch.title)}" placeholder="章节标题">
                <textarea class="ch-outline-text" placeholder="内容大纲">${escapeHtml(ch.outline)}</textarea>
            </div>
            <div class="ch-word-count">
                <label>字数</label>
                <input type="number" class="ch-words" value="${ch.target_words}" min="500" max="10000" step="100">
            </div>
            <div class="ch-actions">
                <button onclick="moveChapter(${index}, -1)" title="上移">↑</button>
                <button onclick="moveChapter(${index}, 1)" title="下移">↓</button>
                <button class="danger" onclick="removeChapter(${index})" title="删除">×</button>
            </div>
        `;

        // Drag events
        item.addEventListener('dragstart', handleDragStart);
        item.addEventListener('dragend', handleDragEnd);
        item.addEventListener('dragover', handleDragOver);
        item.addEventListener('drop', handleDrop);

        container.appendChild(item);
    });

    updateOutlineTotal();
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function updateOutlineTotal() {
    const chapters = getOutlineFromEditor();
    const total = chapters.reduce((sum, ch) => sum + (parseInt(ch.target_words) || 0), 0);
    const el = document.getElementById('outline-total');
    if (el) el.innerHTML = `目标总字数：<strong>${total.toLocaleString()}</strong> 字`;
}

let draggedItem = null;

function handleDragStart(e) {
    draggedItem = this;
    this.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
}

function handleDragEnd(e) {
    this.classList.remove('dragging');
    draggedItem = null;
    document.querySelectorAll('.outline-item').forEach(item => {
        item.style.borderTop = '';
    });
}

function handleDragOver(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
}

function handleDrop(e) {
    e.preventDefault();
    if (!draggedItem || draggedItem === this) return;

    const container = document.getElementById('outline-list');
    const items = [...container.querySelectorAll('.outline-item')];
    const fromIndex = items.indexOf(draggedItem);
    const toIndex = items.indexOf(this);

    if (fromIndex === -1 || toIndex === -1) return;

    const chapters = getOutlineFromEditor();
    const [moved] = chapters.splice(fromIndex, 1);
    chapters.splice(toIndex, 0, moved);
    chapters.forEach((ch, i) => ch.number = i + 1);
    outline = { chapters };
    renderOutline();
    Storage.save();
}

function addChapter() {
    const chapters = getOutlineFromEditor();
    const newNum = chapters.length + 1;
    chapters.push({
        number: newNum,
        title: `第${newNum}章`,
        outline: '',
        target_words: 2000
    });
    outline = { chapters };
    renderOutline();
    updateOutlineTotal();
    Storage.save();
}

function removeChapter(index) {
    const chapters = getOutlineFromEditor();
    chapters.splice(index, 1);
    chapters.forEach((ch, i) => ch.number = i + 1);
    outline = { chapters };
    renderOutline();
    updateOutlineTotal();
    Storage.save();
}

function moveChapter(index, direction) {
    const chapters = getOutlineFromEditor();
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= chapters.length) return;
    [chapters[index], chapters[newIndex]] = [chapters[newIndex], chapters[index]];
    chapters.forEach((ch, i) => ch.number = i + 1);
    outline = { chapters };
    renderOutline();
    Storage.save();
}

function getOutlineFromEditor() {
    const items = document.querySelectorAll('.outline-item');
    const chapters = [];
    items.forEach((item, i) => {
        chapters.push({
            number: i + 1,
            title: item.querySelector('.ch-title')?.value || '',
            outline: item.querySelector('.ch-outline-text')?.value || '',
            target_words: parseInt(item.querySelector('.ch-words')?.value || '2000')
        });
    });
    return chapters;
}

// ===== Step 4: Generation =====
function initGenerationPanel() {
    const container = document.getElementById('chapter-cards');
    if (!container) return;
    container.innerHTML = '';

    const chapters = getOutlineFromEditor();

    // Intro
    container.appendChild(createChapterCard('intro', '前言 / 引言', '', true));

    // Chapters
    chapters.forEach(ch => {
        container.appendChild(createChapterCard(
            `ch${ch.number}`,
            `第${ch.number}章：${ch.title}`,
            ch.outline,
            false
        ));
    });

    // Conclusion
    container.appendChild(createChapterCard('conclusion', '结论', '', true));

    // Reset UI
    const progressFill = document.getElementById('progress-fill');
    const progressText = document.getElementById('progress-text');
    if (progressFill) progressFill.style.width = '0%';
    if (progressText) progressText.textContent = '准备就绪';

    const btnExport = document.getElementById('btn-to-export');
    if (btnExport) btnExport.disabled = true;
}

function createChapterCard(key, title, outlineText, isSpecial) {
    const hasContent = generatedChapters[key] && generatedChapters[key].status === 'done';
    const status = hasContent ? 'done' : 'pending';
    const wordCount = hasContent ? generatedChapters[key].word_count : 0;

    const div = document.createElement('div');
    div.className = 'chapter-card';
    div.id = `card-${key}`;
    div.dataset.key = key;

    div.innerHTML = `
        <div class="chapter-card-header" onclick="toggleChapterCard('${key}')">
            <div class="left">
                <div class="ch-status-dot ${status}"></div>
                <span class="ch-title-text">${escapeHtml(title)}</span>
            </div>
            <div class="right">
                <span class="ch-wc" id="wc-${key}">${wordCount > 0 ? wordCount + ' 字' : ''}</span>
                <span class="ch-toggle">▼</span>
            </div>
        </div>
        <div class="chapter-card-body" id="body-${key}">
            <div class="chapter-card-content-preview" id="preview-${key}">
                ${hasContent ? escapeHtml(generatedChapters[key].content.substring(0, 500)) + (generatedChapters[key].content.length > 500 ? '...' : '') : '等待生成...'}
            </div>
            <div class="chapter-card-actions">
                <button class="btn btn-primary btn-small" id="btn-gen-${key}" onclick="generateSingleChapter('${key}')">生成</button>
                <button class="btn btn-ghost btn-small" id="btn-edit-${key}" onclick="startEditChapter('${key}')">编辑</button>
                <button class="btn btn-ghost btn-small hidden" id="btn-save-${key}" onclick="saveEditChapter('${key}')">保存</button>
                <button class="btn btn-ghost btn-small hidden" id="btn-cancel-${key}" onclick="cancelEditChapter('${key}')">取消</button>
            </div>
        </div>
    `;
    return div;
}

function toggleChapterCard(key) {
    const card = document.getElementById(`card-${key}`);
    if (card) card.classList.toggle('expanded');
}

async function generateSingleChapter(key) {
    const btn = document.getElementById(`btn-gen-${key}`);
    if (btn) {
        btn.innerHTML = '<span class="spinner"></span>';
        btn.disabled = true;
    }

    // Update UI status
    const card = document.getElementById(`card-${key}`);
    const dot = card?.querySelector('.ch-status-dot');
    if (dot) dot.className = 'ch-status-dot generating';

    const config = getConfig();
    const bookInfo = getBookInfo();
    const chapters = getOutlineFromEditor();

    try {
        let res, data;

        if (key === 'intro') {
            res = await fetch('/api/generate_intro', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ config, book_info: bookInfo, chapters })
            });
        } else if (key === 'conclusion') {
            res = await fetch('/api/generate_conclusion', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ config, book_info: bookInfo, chapters })
            });
        } else {
            const num = parseInt(key.replace('ch', ''));
            const chapter = chapters.find(c => c.number === num);
            if (!chapter) throw new Error('章节未找到');
            res = await fetch('/api/generate_chapter', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ config, book_info: bookInfo, chapter })
            });
        }

        data = await res.json();

        if (data.success) {
            generatedChapters[key] = {
                status: 'done',
                content: data.content,
                word_count: data.word_count
            };

            // Update card UI
            if (dot) dot.className = 'ch-status-dot done';
            const wcEl = document.getElementById(`wc-${key}`);
            if (wcEl) wcEl.textContent = data.word_count + ' 字';
            const previewEl = document.getElementById(`preview-${key}`);
            if (previewEl) previewEl.textContent = data.content.substring(0, 500) + (data.content.length > 500 ? '...' : '');

            // Expand card to show result
            if (card) card.classList.add('expanded');

            showToast(`${key === 'intro' ? '前言' : key === 'conclusion' ? '结论' : '章节'}生成成功`, 'success');
            Storage.save();
        } else {
            throw new Error(data.error);
        }
    } catch (e) {
        if (dot) dot.className = 'ch-status-dot error';
        const previewEl = document.getElementById(`preview-${key}`);
        if (previewEl) previewEl.textContent = '生成失败：' + e.message;
        showToast('生成失败：' + e.message, 'error');
    } finally {
        if (btn) {
            btn.innerHTML = '重新生成';
            btn.disabled = false;
        }
    }
}

function startEditChapter(key) {
    const card = document.getElementById(`card-${key}`);
    const body = document.getElementById(`body-${key}`);
    if (!card || !body) return;

    card.classList.add('expanded');

    const data = generatedChapters[key];
    if (!data || data.status !== 'done') {
        showToast('该章节尚未生成，无法编辑', 'error');
        return;
    }

    const previewEl = document.getElementById(`preview-${key}`);
    if (!previewEl) return;

    editingChapter = key;

    // Replace preview with textarea
    const textarea = document.createElement('textarea');
    textarea.className = 'chapter-editor';
    textarea.id = `editor-${key}`;
    textarea.value = data.content;
    previewEl.replaceWith(textarea);

    // Toggle buttons
    document.getElementById(`btn-edit-${key}`)?.classList.add('hidden');
    document.getElementById(`btn-gen-${key}`)?.classList.add('hidden');
    document.getElementById(`btn-save-${key}`)?.classList.remove('hidden');
    document.getElementById(`btn-cancel-${key}`)?.classList.remove('hidden');
}

function saveEditChapter(key) {
    const textarea = document.getElementById(`editor-${key}`);
    if (!textarea) return;

    const newContent = textarea.value;
    const wordCount = newContent.split(/\s+/).filter(w => w.length > 0).length;

    generatedChapters[key] = {
        status: 'done',
        content: newContent,
        word_count: wordCount
    };

    // Restore preview
    const preview = document.createElement('div');
    preview.className = 'chapter-card-content-preview';
    preview.id = `preview-${key}`;
    preview.textContent = newContent.substring(0, 500) + (newContent.length > 500 ? '...' : '');
    textarea.replaceWith(preview);

    // Update word count
    const wcEl = document.getElementById(`wc-${key}`);
    if (wcEl) wcEl.textContent = wordCount + ' 字';

    // Toggle buttons
    document.getElementById(`btn-edit-${key}`)?.classList.remove('hidden');
    document.getElementById(`btn-gen-${key}`)?.classList.remove('hidden');
    document.getElementById(`btn-save-${key}`)?.classList.add('hidden');
    document.getElementById(`btn-cancel-${key}`)?.classList.add('hidden');

    editingChapter = null;
    Storage.save();
    showToast('已保存修改', 'success');
}

function cancelEditChapter(key) {
    const textarea = document.getElementById(`editor-${key}`);
    if (!textarea) return;

    const data = generatedChapters[key];
    const preview = document.createElement('div');
    preview.className = 'chapter-card-content-preview';
    preview.id = `preview-${key}`;
    preview.textContent = data.content.substring(0, 500) + (data.content.length > 500 ? '...' : '');
    textarea.replaceWith(preview);

    document.getElementById(`btn-edit-${key}`)?.classList.remove('hidden');
    document.getElementById(`btn-gen-${key}`)?.classList.remove('hidden');
    document.getElementById(`btn-save-${key}`)?.classList.add('hidden');
    document.getElementById(`btn-cancel-${key}`)?.classList.add('hidden');

    editingChapter = null;
}

// Batch generation
async function startBatchGeneration() {
    const btn = document.getElementById('btn-start-gen');
    if (btn) {
        btn.innerHTML = '<span class="spinner"></span> 生成中...';
        btn.disabled = true;
    }

    outline = { chapters: getOutlineFromEditor() };

    try {
        const res = await fetch('/api/batch_generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                config: getConfig(),
                book_info: getBookInfo(),
                chapters: outline.chapters,
                include_intro: true,
                include_conclusion: true
            })
        });
        const data = await res.json();

        if (data.success) {
            showToast('批量生成已启动', 'info');
            progressInterval = setInterval(checkProgress, 2000);
        } else {
            throw new Error(data.error);
        }
    } catch (e) {
        showToast('启动失败：' + e.message, 'error');
        if (btn) {
            btn.innerHTML = '开始批量生成';
            btn.disabled = false;
        }
    }
}

async function checkProgress() {
    try {
        const res = await fetch('/api/progress');
        const state = await res.json();

        if (!state || typeof state !== 'object') return;

        const chapterStatus = state.chapter_status || {};
        const totalChapters = state.total_chapters || 0;
        const logs = state.logs || [];
        const isGenerating = state.is_generating || false;

        // Progress bar
        if (totalChapters > 0) {
            const done = Object.values(chapterStatus).filter(s =>
                s && typeof s === 'object' && s.status === 'done'
            ).length;
            const pct = (done / totalChapters * 100).toFixed(0);
            const fill = document.getElementById('progress-fill');
            const text = document.getElementById('progress-text');
            if (fill) fill.style.width = pct + '%';
            if (text) text.textContent = `${done} / ${totalChapters} 完成 (${pct}%)`;
        }

        // Update cards
        for (const [key, status] of Object.entries(chapterStatus)) {
            const card = document.getElementById(`card-${key}`);
            const dot = card?.querySelector('.ch-status-dot');
            const wcEl = document.getElementById(`wc-${key}`);
            const previewEl = document.getElementById(`preview-${key}`);
            const btn = document.getElementById(`btn-gen-${key}`);

            if (!card) continue;

            if (typeof status === 'object') {
                if (status.status === 'done') {
                    if (dot) dot.className = 'ch-status-dot done';
                    if (wcEl) wcEl.textContent = status.word_count + ' 字';
                    if (previewEl) previewEl.textContent = status.content.substring(0, 500) + (status.content.length > 500 ? '...' : '');
                    if (btn) {
                        btn.innerHTML = '重新生成';
                        btn.disabled = false;
                    }
                    generatedChapters[key] = status;
                } else if (status.status === 'error') {
                    if (dot) dot.className = 'ch-status-dot error';
                    if (previewEl) previewEl.textContent = '错误：' + status.error;
                    if (btn) {
                        btn.innerHTML = '重试';
                        btn.disabled = false;
                    }
                }
            } else if (status === 'generating') {
                if (dot) dot.className = 'ch-status-dot generating';
                if (btn) {
                    btn.innerHTML = '<span class="spinner"></span>';
                    btn.disabled = true;
                }
            }
        }

        // Logs
        if (Array.isArray(logs) && logs.length > 0) {
            updateLogPanel(logs);
        }

        // Completion
        if (!isGenerating && totalChapters > 0) {
            clearInterval(progressInterval);
            const btn = document.getElementById('btn-start-gen');
            if (btn) {
                btn.innerHTML = '开始批量生成';
                btn.disabled = false;
            }
            document.getElementById('btn-to-export')?.classList.remove('hidden');
            showToast('所有章节生成完成！', 'success');
            Storage.save();
        }
    } catch (e) {
        console.error('Progress check failed:', e);
    }
}

function updateLogPanel(messages) {
    const panel = document.getElementById('log-content');
    if (!panel) return;
    panel.innerHTML = messages.map(m => {
        let cls = '';
        if (m.includes('错误') || m.includes('error') || m.includes('failed')) cls = 'error';
        else if (m.includes('成功') || m.includes('done')) cls = 'success';
        return `<div class="log-entry ${cls}">${escapeHtml(m)}</div>`;
    }).join('');
    panel.scrollTop = panel.scrollHeight;
}

function toggleLogDrawer() {
    const drawer = document.getElementById('log-drawer');
    if (drawer) drawer.classList.toggle('expanded');
}

// ===== Step 5: Export =====
function initExportPanel() {
    const summary = document.getElementById('export-summary');
    const preview = document.getElementById('preview-content');
    const chapters = getOutlineFromEditor();

    let totalWords = 0;
    let content = '';
    let completedChapters = 0;

    // Title
    const bookInfo = getBookInfo();
    content += `# ${bookInfo.title}\n\n`;
    if (bookInfo.subtitle) content += `## ${bookInfo.subtitle}\n\n`;

    // Intro
    if (generatedChapters['intro']?.status === 'done') {
        content += `# 前言\n\n${generatedChapters['intro'].content}\n\n---\n\n`;
        totalWords += generatedChapters['intro'].word_count;
        completedChapters++;
    }

    // Chapters
    chapters.forEach(ch => {
        const key = `ch${ch.number}`;
        if (generatedChapters[key]?.status === 'done') {
            content += `# 第${ch.number}章：${ch.title}\n\n${generatedChapters[key].content}\n\n---\n\n`;
            totalWords += generatedChapters[key].word_count;
            completedChapters++;
        }
    });

    // Conclusion
    if (generatedChapters['conclusion']?.status === 'done') {
        content += `# 结论\n\n${generatedChapters['conclusion'].content}\n\n`;
        totalWords += generatedChapters['conclusion'].word_count;
        completedChapters++;
    }

    const totalSections = chapters.length + 2;
    const completionRate = Math.round((completedChapters / totalSections) * 100);

    if (summary) {
        summary.innerHTML = `
            <div class="export-stats">
                <div class="stat-card">
                    <div class="stat-value">${totalWords.toLocaleString()}</div>
                    <div class="stat-label">总字数</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${completedChapters}/${totalSections}</div>
                    <div class="stat-label">已完成章节</div>
                </div>
                <div class="stat-card">
                    <div class="stat-value">${completionRate}%</div>
                    <div class="stat-label">完成率</div>
                </div>
            </div>
        `;
    }

    if (preview) preview.textContent = content;

    // Store for export
    window._exportContent = content;
}

async function exportManuscript() {
    const content = window._exportContent;
    if (!content || content.length < 50) {
        showToast('没有可导出的内容，请先生成章节', 'error');
        return;
    }

    const bookInfo = getBookInfo();
    const chaptersData = {};

    if (generatedChapters['intro']) {
        chaptersData['intro'] = { ...generatedChapters['intro'], title: '前言' };
    }
    getOutlineFromEditor().forEach(ch => {
        const key = `ch${ch.number}`;
        if (generatedChapters[key]) {
            chaptersData[key] = { ...generatedChapters[key], title: `第${ch.number}章：${ch.title}` };
        }
    });
    if (generatedChapters['conclusion']) {
        chaptersData['conclusion'] = { ...generatedChapters['conclusion'], title: '结论' };
    }

    try {
        const res = await fetch('/api/export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ book_info: bookInfo, chapters_data: chaptersData })
        });
        const data = await res.json();

        if (data.success) {
            showToast('导出成功！', 'success');
            window.location.href = '/api/download/' + encodeURIComponent(data.filename);
        } else {
            showToast('导出失败：' + data.error, 'error');
        }
    } catch (e) {
        showToast('请求错误：' + e.message, 'error');
    }
}

function copyToClipboard() {
    const content = window._exportContent;
    if (!content) {
        showToast('没有可复制的内容', 'error');
        return;
    }
    navigator.clipboard.writeText(content).then(() => {
        showToast('已复制到剪贴板', 'success');
    }).catch(() => {
        showToast('复制失败', 'error');
    });
}

// ===== Mobile Menu =====
function toggleMobileMenu() {
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.toggle('open');
}

// ===== Initialization =====
document.addEventListener('DOMContentLoaded', function() {
    // Init provider toggle
    initProviderToggle();

    // Sidebar nav clicks
    document.querySelectorAll('.nav-item').forEach(el => {
        el.addEventListener('click', () => {
            const step = parseInt(el.dataset.step);
            if (step <= currentStep || step === currentStep + 1) {
                goToStep(step);
            }
        });
    });

    // Load saved state
    if (Storage.load()) {
        showToast('已恢复上次的工作进度', 'info');
    }

    // Auto-save on input changes
    document.querySelectorAll('input, textarea, select').forEach(el => {
        el.addEventListener('change', () => Storage.save());
    });

    // Initial step render
    goToStep(currentStep);
});
