(function () {
    'use strict';

    const ENDPOINT = '/api/tools/ultimate-canvas/document';
    const LAST_KEY = 'ultimate-canvas:last-library-document';
    const labels = { rename: '重命名', duplicate: '创建副本', archive: '移至归档', restore: '恢复到使用中', restore_revision: '恢复版本' };
    let options, root, ui, dialog, projects = [], documents = [];
    let projectId = '', status = 'active', query = '', cursor = null, snapshot = '';
    let sequence = 0, loading = false, busy = false, timer, relativeTimeTimer, previousFocus;
    let lastId = '', retryList = null, dialogJob = null;
    let parkedScroll = 0;
    const pendingMutations = new Map();
    let pendingCreate = null, historySequence = 0, historyState = null;
    let phase = 'initial', projectsReady = false, selectedInitialProject = false;
    const backgroundInert = new Map();
    let timeDisclosure = null, dismissedTimeTrigger = null, timeCloseTimer, timeBubbleSequence = 0;
    const relativeTimeFormat = new Intl.RelativeTimeFormat('zh-CN', { numeric: 'always' });

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function button(text, handler, className) {
        const node = el('button', className || 'uc-doc-button', text);
        node.type = 'button';
        node.addEventListener('click', handler);
        return node;
    }

    function idOf(doc) { return String(doc?.id || doc?.document_id || ''); }
    function current() { return options.getCurrentDocument() || null; }
    function key() { return JSON.stringify([projectId, status, query]); }
    function project() { return projects.find(item => String(item.id) === projectId); }
    function canCreate() {
        return isCreatableProject(project());
    }
    function isCreatableProject(item) {
        // can_generate is the bootstrap capability; reject an explicitly inactive project.
        return Boolean(item && item.can_generate === true && (!item.status || item.status === 'active'));
    }

    function imageUrl(value) {
        if (typeof value !== 'string' || !value.trim()) return '';
        try {
            const url = new URL(value, window.location.href);
            return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
        } catch { return ''; }
    }

    function avatar(owner) {
        const name = owner?.name || owner?.username;
        if (!name) return null;
        const wrap = el('span', 'uc-doc-owner');
        const face = el('span', 'uc-doc-avatar', Array.from(String(name))[0]);
        face.setAttribute('aria-hidden', 'true');
        const url = imageUrl(owner.avatar_url);
        if (url) {
            const img = el('img');
            img.alt = '';
            img.referrerPolicy = 'no-referrer';
            img.addEventListener('error', () => img.remove(), { once: true });
            img.src = url;
            face.append(img);
        }
        wrap.append(face, el('span', 'uc-doc-owner-name', name));
        return wrap;
    }

    function errorMessage(error, action) {
        const code = Number(error?.status || error?.statusCode);
        if (code === 401) return '登录已失效，请重新登录后再试。当前列表和输入已保留。';
        if (code === 403) return '没有操作权限，请联系项目管理员。';
        if (code === 404) return '画布已不存在或无法访问，请刷新列表。';
        if (code === 409) return '画布已被更新，请关闭此窗口并刷新列表后再试。';
        return action + '失败，请检查网络后重试。当前内容已保留。';
    }

    function definitelyRejected(error) {
        const code = Number(error?.status || error?.statusCode);
        return code >= 400 && code < 500 && code !== 408 && code !== 429;
    }

    function announce(message) {
        ui.message.textContent = message;
        try { options.notice?.(message); } catch { /* A toast must not change the operation result. */ }
    }

    function fail(error, action, retry) {
        ui.errorText.textContent = errorMessage(error, action);
        ui.error.hidden = false;
        retryList = retry || null;
        ui.retry.hidden = !retryList;
    }

    function clearError() {
        ui.error.hidden = true;
        retryList = null;
    }

    function syncProjects() {
        const source = options.getProjects();
        const list = Array.isArray(source) ? source : source?.context?.projects || source?.projects;
        if (!Array.isArray(list)) throw new Error('Projects unavailable');
        projects = list.filter(item => item && item.id && item.status !== 'deleted');
        if (!selectedInitialProject) {
            const selected = current()?.project_id || source?.context?.selected_project_id;
            if (projects.some(item => String(item.id) === String(selected))) projectId = String(selected);
            selectedInitialProject = true;
        }
        if (projectId && !project()) projectId = '';
        ui.project.replaceChildren(el('option', '', '全部项目'));
        ui.project.firstChild.value = '';
        projects.forEach(item => {
            const option = el('option', '', item.display_name || item.name || '未命名项目');
            option.value = item.id;
            ui.project.append(option);
        });
        ui.project.value = projectId;
        ui.manage.hidden = !projects.some(item => item.my_role === 'admin');
        ui.projectOwner.replaceChildren();
        const owner = avatar(project()?.owner);
        if (owner) ui.projectOwner.append(owner);
        projectsReady = true;
    }

    function updateControls() {
        const stale = snapshot !== key();
        const noProjects = projectsReady && projects.length === 0;
        ui.project.disabled = busy || noProjects;
        ui.search.disabled = busy || noProjects;
        ui.tabs.forEach(tab => {
            tab.disabled = busy || noProjects;
            tab.setAttribute('aria-pressed', String(tab.dataset.status === status));
        });
        ui.newButton.disabled = busy || loading || !projects.some(isCreatableProject);
        ui.refresh.disabled = busy || loading;
        const currentId = idOf(current());
        ui.close.hidden = false;
        ui.close.disabled = busy;
        ui.close.title = currentId ? '返回画布' : '取消选择并返回';
        ui.close.setAttribute('aria-label', currentId ? '返回画布' : '取消选择并返回');
        ui.more.disabled = busy || loading || stale;
        ui.more.hidden = !cursor;
        ui.more.textContent = loading ? '正在加载…' : '加载更多';
        ui.list.setAttribute('aria-busy', String(loading));
        ui.list.querySelectorAll('button').forEach(node => { node.disabled = busy || loading || stale || phase === 'error'; });
        ui.list.querySelectorAll('summary').forEach(node => {
            node.setAttribute('aria-disabled', String(busy || loading || stale || phase === 'error'));
            node.tabIndex = busy || loading || stale || phase === 'error' ? -1 : 0;
        });
        const resume = documents.find(doc => idOf(doc) === lastId && doc.status === 'active');
        ui.resume.hidden = !lastId || status !== 'active';
        ui.resume.disabled = busy || loading;
        ui.resume.textContent = resume && !stale ? '继续上次：' + (resume.title || '未命名画布') : '继续编辑上次画布';
        ui.message.textContent = loading ? '正在加载画布…' : stale && documents.length ? '下方保留上次列表，请重试加载当前筛选。' : '';
        renderState();
    }

    function renderState() {
        ui.state.hidden = documents.length > 0 && phase !== 'no-projects';
        ui.empty.hidden = true;
        ui.stateRetry.hidden = true;
        ui.stateNew.hidden = true;
        ui.stateClear.hidden = true;
        ui.stateAll.hidden = true;
        ui.state.setAttribute('aria-busy', String(loading));
        if (phase === 'initial' || loading) {
            ui.stateTitle.textContent = '正在加载画布';
            ui.stateDescription.textContent = '正在读取项目和画布列表…';
        } else if (phase === 'error') {
            ui.stateTitle.textContent = '暂时无法加载';
            ui.stateDescription.textContent = '读取失败不代表画布不存在。请重试。';
            ui.stateRetry.hidden = false;
        } else if (phase === 'no-projects') {
            ui.stateTitle.textContent = '暂无可访问项目';
            ui.stateDescription.textContent = '请联系管理员加入项目后刷新。';
            ui.stateRetry.hidden = false;
        } else if (!documents.length) {
            ui.stateTitle.textContent = query ? '没有匹配的画布' : status === 'archived' ? '暂无已归档画布' : '还没有画布';
            ui.stateDescription.textContent = query ? '换个名称搜索，或清空搜索条件。'
                : status === 'archived' ? '归档的画布会显示在这里。'
                    : projects.some(isCreatableProject) ? '在项目中新建第一张画布。' : '当前项目没有创建权限，请联系项目管理员。';
            ui.stateNew.hidden = Boolean(query) || status !== 'active' || !projects.some(isCreatableProject);
            ui.stateClear.hidden = !query;
            ui.stateAll.hidden = !projectId;
        }
        ui.stateRetry.disabled = busy || loading;
        ui.stateNew.disabled = busy || loading;
    }

    function relativeTimeLabel(value, now = Date.now()) {
        if (value === null || value === undefined || value === '') return '更新时间未知';
        const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
        if (!Number.isFinite(timestamp)) return '更新时间未知';
        const diff = timestamp - now;
        const age = Math.abs(diff);
        if (age < 45000) return diff > 0 ? '即将' : '刚刚';
        let amount, unit;
        if (age < 3600000) { amount = Math.round(age / 60000); unit = 'minute'; }
        else if (age < 86400000) { amount = Math.round(age / 3600000); unit = 'hour'; }
        else if (age < 604800000) { amount = Math.round(age / 86400000); unit = 'day'; }
        else if (age < 2592000000) { amount = Math.round(age / 604800000); unit = 'week'; }
        else {
            const earlier = new Date(Math.min(timestamp, now));
            const later = new Date(Math.max(timestamp, now));
            const incompleteMonth = later.getDate() < earlier.getDate()
                || (later.getDate() === earlier.getDate() && (later.getHours() < earlier.getHours()
                    || (later.getHours() === earlier.getHours() && later.getMinutes() < earlier.getMinutes())));
            amount = Math.max(1, (later.getFullYear() - earlier.getFullYear()) * 12
                + later.getMonth() - earlier.getMonth()
                - (incompleteMonth ? 1 : 0));
            if (amount >= 12) { amount = Math.max(1, Math.round(amount / 12)); unit = 'year'; }
            else unit = 'month';
        }
        return relativeTimeFormat.format(diff < 0 ? -amount : amount, unit);
    }

    function relativeTimeTone(value, now = Date.now()) {
        if (value === null || value === undefined || value === '') return 'unknown';
        const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
        if (!Number.isFinite(timestamp)) return 'unknown';
        const age = now - timestamp;
        if (age < 3600000) return 'fresh';
        if (age < 86400000) return 'recent';
        if (age < 604800000) return 'settled';
        if (age < 2592000000) return 'old';
        return 'stale';
    }

    function exactTimeLabel(value) {
        const date = new Date(value);
        if (value === null || value === undefined || value === '' || !Number.isFinite(date.getTime())) return '准确时间未知';
        const local = new Intl.DateTimeFormat('sv-SE', {
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
        }).format(date);
        const offset = -date.getTimezoneOffset();
        const sign = offset >= 0 ? '+' : '-';
        const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
        const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '本地时区';
        return `${local} (UTC${sign}${hours}:${minutes}, ${zone})`;
    }

    function positionTimeBubble() {
        if (!timeDisclosure) return;
        const { trigger, bubble } = timeDisclosure;
        if (!trigger.isConnected) { hideTimeBubble(false); return; }
        bubble.hidden = false;
        bubble.style.visibility = 'hidden';
        const triggerRect = trigger.getBoundingClientRect();
        const bubbleRect = bubble.getBoundingClientRect();
        const edge = 8;
        const left = Math.max(edge, Math.min(
            triggerRect.left + (triggerRect.width - bubbleRect.width) / 2,
            window.innerWidth - bubbleRect.width - edge
        ));
        const below = triggerRect.bottom + edge;
        const above = triggerRect.top - bubbleRect.height - edge;
        let top = below + bubbleRect.height <= window.innerHeight - edge
            ? below : above >= edge ? above
                : window.innerHeight - triggerRect.bottom >= triggerRect.top
                    ? Math.min(below, window.innerHeight - bubbleRect.height - edge)
                    : Math.max(edge, above);
        bubble.style.left = `${Math.round(left)}px`;
        bubble.style.top = `${Math.max(edge, Math.round(top))}px`;
        bubble.style.visibility = '';
    }

    function hideTimeBubble(dismiss) {
        clearTimeout(timeCloseTimer);
        if (!timeDisclosure) return;
        const { trigger, bubble } = timeDisclosure;
        if (dismiss) dismissedTimeTrigger = trigger;
        trigger.removeAttribute('aria-describedby');
        trigger.removeAttribute('aria-controls');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.setAttribute('aria-pressed', 'false');
        bubble.remove();
        timeDisclosure = null;
    }

    function showTimeBubble(trigger, pinned) {
        if (!trigger?.isConnected) return;
        if (timeDisclosure?.trigger !== trigger) hideTimeBubble(false);
        if (!timeDisclosure) {
            const bubble = el('span', 'uc-doc-time-bubble', trigger.dataset.exactTime);
            bubble.id = `uc-doc-time-bubble-${++timeBubbleSequence}`;
            bubble.setAttribute('role', 'tooltip');
            bubble.addEventListener('pointerenter', () => clearTimeout(timeCloseTimer));
            bubble.addEventListener('pointerleave', () => scheduleTimeHide(trigger));
            const host = dialog?.open && dialog.contains(trigger) ? dialog : document.body;
            host.append(bubble);
            timeDisclosure = { trigger, bubble, pinned: false };
        }
        if (pinned) timeDisclosure.pinned = true;
        trigger.setAttribute('aria-controls', timeDisclosure.bubble.id);
        trigger.setAttribute('aria-describedby', timeDisclosure.bubble.id);
        trigger.setAttribute('aria-expanded', 'true');
        trigger.setAttribute('aria-pressed', String(timeDisclosure.pinned));
        positionTimeBubble();
    }

    function scheduleTimeHide(trigger) {
        clearTimeout(timeCloseTimer);
        timeCloseTimer = setTimeout(() => {
            if (timeDisclosure?.trigger !== trigger || timeDisclosure.pinned) return;
            if (trigger.matches(':hover') || document.activeElement === trigger || timeDisclosure.bubble.matches(':hover')) return;
            hideTimeBubble(false);
        }, 90);
    }

    function timeControl(value) {
        const date = new Date(value);
        const valid = value !== null && value !== undefined && value !== '' && Number.isFinite(date.getTime());
        const relative = relativeTimeLabel(value);
        const trigger = button('', () => {}, 'uc-doc-time-trigger');
        trigger.dataset.exactTime = exactTimeLabel(value);
        trigger.dataset.timeAge = relativeTimeTone(value);
        trigger.setAttribute('aria-label', '查看准确时间：' + relative);
        trigger.setAttribute('aria-expanded', 'false');
        trigger.setAttribute('aria-pressed', 'false');
        const time = el('time', '', relative);
        if (valid) time.dateTime = date.toISOString();
        trigger.append(time);
        trigger.addEventListener('pointerenter', () => {
            if (dismissedTimeTrigger === trigger) dismissedTimeTrigger = null;
            showTimeBubble(trigger, false);
        });
        trigger.addEventListener('pointerleave', () => {
            if (dismissedTimeTrigger === trigger) dismissedTimeTrigger = null;
            scheduleTimeHide(trigger);
        });
        trigger.addEventListener('focus', () => {
            if (dismissedTimeTrigger !== trigger) showTimeBubble(trigger, false);
        });
        trigger.addEventListener('blur', () => {
            if (dismissedTimeTrigger === trigger) dismissedTimeTrigger = null;
            scheduleTimeHide(trigger);
        });
        trigger.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            if (timeDisclosure?.trigger === trigger && timeDisclosure.pinned) hideTimeBubble(true);
            else { dismissedTimeTrigger = null; showTimeBubble(trigger, true); }
        });
        return trigger;
    }

    function refreshRelativeTimes() {
        if (!root) return;
        root.querySelectorAll('.uc-doc-time-trigger').forEach(trigger => {
            const time = trigger.querySelector('time');
            const label = relativeTimeLabel(time?.dateTime);
            if (time) time.textContent = label;
            trigger.dataset.timeAge = relativeTimeTone(time?.dateTime);
            trigger.setAttribute('aria-label', '查看准确时间：' + label);
        });
    }

    function renderList() {
        const activeElement = document.activeElement;
        const focusedId = activeElement?.closest('[data-document-id]')?.dataset.documentId;
        const focusedTime = activeElement?.matches('.uc-doc-time-trigger');
        hideTimeBubble(false);
        if (dismissedTimeTrigger && !dismissedTimeTrigger.isConnected) dismissedTimeTrigger = null;
        ui.list.replaceChildren();
        documents.forEach(doc => {
            const row = el('li', 'uc-doc-row');
            row.dataset.documentId = idOf(doc);
            const open = button('', () => openDocument(doc), 'uc-doc-open');
            open.setAttribute('aria-label', (doc.status === 'archived' ? '已归档：' : '打开：') + (doc.title || '未命名画布'));
            const preview = el('span', 'uc-doc-preview');
            const placeholder = el('span', 'uc-doc-placeholder');
            const glyph = el('span', 'uc-doc-placeholder-icon', '▧');
            glyph.setAttribute('aria-hidden', 'true');
            placeholder.append(glyph, el('span', '', '暂无预览'));
            preview.append(placeholder);
            // Only the server-approved thumbnail is used. Never inspect document_json or node assets.
            const url = imageUrl(doc.thumbnail_url);
            if (url) {
                const img = el('img');
                img.alt = '';
                img.loading = 'lazy';
                img.referrerPolicy = 'no-referrer';
                img.addEventListener('load', () => { placeholder.hidden = true; }, { once: true });
                img.addEventListener('error', () => { img.remove(); placeholder.hidden = false; }, { once: true });
                img.src = url;
                preview.append(img);
            }
            const copy = el('span', 'uc-doc-copy');
            copy.append(el('strong', 'uc-doc-title', doc.title || '未命名画布'));
            const meta = el('span', 'uc-doc-meta');
            const owningProject = projects.find(item => String(item.id) === String(doc.project_id));
            meta.append(el('span', '', owningProject?.display_name || owningProject?.name || '项目不可用'));
            const owner = avatar(doc.owner || (doc.owner_name ? { name: doc.owner_name, avatar_url: doc.owner_avatar_url } : null));
            if (owner) meta.append(owner);
            meta.append(timeControl(doc.updated_at));
            if (doc.status === 'archived') meta.append(el('span', 'uc-doc-archived', '已归档'));
            open.append(preview, copy);
            const details = el('details', 'uc-doc-actions');
            const summary = el('summary', '', '⋯');
            summary.title = '更多操作';
            summary.setAttribute('aria-label', '更多操作：' + (doc.title || '未命名画布'));
            summary.addEventListener('click', event => {
                if (busy || loading || snapshot !== key() || phase === 'error') { event.preventDefault(); return; }
                ui.list.querySelectorAll('details[open]').forEach(other => { if (other !== details) other.open = false; });
            });
            const menu = el('div', 'uc-doc-action-menu');
            (doc.status === 'archived' ? ['restore'] : ['rename', 'duplicate', 'history', 'archive']).forEach(action => {
                menu.append(button(action === 'history' ? '版本历史' : labels[action], () => {
                    details.open = false;
                    if (action === 'history') showHistory(doc, summary);
                    else if (action === 'rename' || action === 'archive') showDialog(action, doc, summary);
                    else mutate(action, doc);
                }, 'uc-doc-menu-button'));
            });
            details.append(summary, menu);
            row.append(open, meta, details);
            ui.list.append(row);
        });
        ui.empty.hidden = documents.length > 0 || loading || !ui.error.hidden;
        ui.empty.textContent = query ? '没有找到匹配的画布' : status === 'archived' ? '暂无已归档画布' : '暂无画布';
        ui.count.textContent = documents.length ? '已加载 ' + documents.length + ' 个画布' : '';
        if (focusedId) {
            const row = Array.from(ui.list.children).find(item => item.dataset.documentId === focusedId);
            row?.querySelector(focusedTime ? '.uc-doc-time-trigger' : '.uc-doc-open')?.focus({ preventScroll: true });
        }
        updateControls();
    }

    async function load(append) {
        if (!root || busy || (append && (loading || !cursor || snapshot !== key()))) return false;
        const token = ++sequence;
        const requestedKey = key();
        const nextCursor = append ? cursor : '';
        loading = true;
        phase = 'loading';
        clearError();
        ui.empty.hidden = true;
        updateControls();
        try {
            const params = new URLSearchParams({ list: '1', project_id: projectId, status, q: query, cursor: nextCursor || '' });
            const data = await options.requestJson(ENDPOINT + '?' + params.toString(), { cache: 'no-store' });
            if (token !== sequence) return false;
            if (!Array.isArray(data?.documents)) throw new Error('Invalid document list');
            const valid = data.documents.filter(doc => idOf(doc) && doc.status === status && (!projectId || String(doc.project_id) === projectId));
            const merged = new Map((append ? documents : []).map(doc => [idOf(doc), doc]));
            valid.forEach(doc => merged.set(idOf(doc), doc));
            documents = Array.from(merged.values());
            // Pagination order is owned by the server; sorting only the loaded subset would move rows between pages.
            cursor = typeof data.next_cursor === 'string' && data.next_cursor !== nextCursor ? data.next_cursor : null;
            snapshot = requestedKey;
            phase = 'ready';
            return true;
        } catch (error) {
            if (token === sequence) { phase = 'error'; fail(error, '加载画布', () => load(append)); }
            return false;
        } finally {
            if (token === sequence) { loading = false; renderList(); }
        }
    }

    async function refresh() {
        if (!root || busy) return false;
        clearTimeout(timer);
        query = ui.search.value.trim();
        try { syncProjects(); } catch (error) {
            ++sequence;
            loading = false;
            phase = 'error';
            fail(error, '读取项目', refresh);
            updateControls();
            return false;
        }
        if (!projects.length) {
            ++sequence;
            loading = false;
            phase = 'no-projects';
            documents = [];
            cursor = null;
            snapshot = '';
            clearError();
            renderList();
            return true;
        }
        return load(false);
    }

    async function leave() {
        if ((await options.beforeLeave()) !== false) return true;
        const message = '当前画布尚未保存，未执行此操作。请先处理保存提示。';
        if (dialog.open) { ui.dialogError.textContent = message; ui.dialogError.hidden = false; }
        else { ui.errorText.textContent = message; ui.error.hidden = false; ui.retry.hidden = true; }
        return false;
    }

    function remember(doc) {
        lastId = idOf(doc);
        try { window.sessionStorage.setItem(LAST_KEY, lastId); } catch { /* Storage is optional. */ }
    }

    async function openDocument(doc, { returning = false, recent = false } = {}) {
        if (busy || (!returning && !recent && (loading || snapshot !== key() || phase === 'error'))) return false;
        if (!idOf(doc)) return false;
        if (doc.status && doc.status !== 'active') { announce('请先恢复画布，再打开编辑。'); return false; }
        busy = true;
        clearTimeout(timer);
        ++sequence;
        if (loading) phase = snapshot === key() ? 'ready' : 'error';
        loading = false;
        clearError();
        updateControls();
        try {
            if (!await leave()) return;
            if ((await options.openDocument(doc, { returning })) === false) throw new Error('Open declined');
            if (idOf(current()) !== idOf(doc)) throw new Error('Document not loaded');
            remember(doc);
            busy = false;
            closeAfterOpen();
            return true;
        } catch (error) { fail(error, '打开画布'); }
        finally { busy = false; updateControls(); }
    }

    function returnToEditor(reason = 'cancel') {
        const doc = current();
        // The current editor may be outside the selected project, search or archive tab.
        // Reopen through the parent to revalidate access and restore writable state.
        if (idOf(doc)) return openDocument(doc, { returning: true });
        return cancelInitialSelection(reason);
    }

    async function cancelInitialSelection(reason) {
        if (busy || dialog.open) return false;
        if (idOf(current())) return openDocument(current(), { returning: true });
        if (typeof options.onInitialCancel !== 'function') {
            ui.errorText.textContent = '暂时无法安全返回。请选择已有画布，或稍后重试。';
            ui.error.hidden = false;
            ui.retry.hidden = true;
            return false;
        }
        busy = true;
        updateControls();
        try {
            if (!await leave()) return false;
            // Optional app-owned exit; false keeps this chooser open, focusTarget restores focus.
            const result = await options.onInitialCancel({ reason, projectId });
            if (result === false) {
                ui.errorText.textContent = '仍在画布选择中，尚未离开。';
                ui.error.hidden = false;
                ui.retry.hidden = true;
                return false;
            }
            const focusTarget = result && typeof result === 'object' && result.focusTarget instanceof HTMLElement
                ? result.focusTarget : null;
            closeLibraryLayer(focusTarget);
            return true;
        } catch (error) {
            fail(error, '返回');
            return false;
        } finally {
            busy = false;
            updateControls();
        }
    }

    function mutationId() {
        if (window.crypto?.randomUUID) return window.crypto.randomUUID();
        const bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    }

    async function mutate(action, doc, title, job) {
        if (busy || loading || snapshot !== key() || phase === 'error') return false;
        busy = true;
        clearTimeout(timer);
        ++sequence;
        loading = false;
        clearError();
        updateControls();
        setDialogBusy(true);
        const attemptKey = JSON.stringify([idOf(doc), action, title, job?.targetRevision]);
        try {
            if (!Number.isInteger(doc.revision) || doc.revision < 0) throw new Error('Missing revision');
            const beforeRevision = current()?.revision;
            if (!await leave()) return false;
            const latest = current();
            if (idOf(latest) === idOf(doc) && Number.isInteger(latest.revision) && latest.revision !== beforeRevision) {
                doc = { ...doc, revision: latest.revision };
                if (job) job.doc = doc;
            }
            let payload = pendingMutations.get(attemptKey);
            if (!payload) {
                payload = { document_id: idOf(doc), action, base_revision: doc.revision, mutation_id: job?.mutationId || mutationId(), protocol_version: 2 };
                if (title !== undefined) payload.title = title;
                if (action === 'restore_revision') payload.target_revision = job.targetRevision;
                pendingMutations.set(attemptKey, payload);
            }
            const result = await options.requestJson(ENDPOINT, { method: 'PATCH', payload });
            if (result?.success === false || result?.error) throw new Error('Mutation rejected');
            pendingMutations.delete(attemptKey);
            if (dialog.open) dialog.close();
            busy = false;
            await load(false);
            announce(labels[action] + '成功');
            return true;
        } catch (error) {
            if (definitelyRejected(error)) {
                pendingMutations.delete(attemptKey);
                if (job) job.mutationId = null;
            }
            if (dialog.open) {
                ui.dialogError.textContent = errorMessage(error, labels[action]);
                ui.dialogError.hidden = false;
            } else fail(error, labels[action]);
            return false;
        } finally { busy = false; updateControls(); setDialogBusy(false); }
    }

    function setDialogBusy(value) {
        dialog.querySelectorAll('button, input, select').forEach(node => { node.disabled = value; });
        ui.submit.textContent = value ? '正在处理…' : dialogJob?.action === 'new' ? '创建画布' : labels[dialogJob?.action] || '确定';
        dialog.setAttribute('aria-busy', String(value));
    }

    function showPendingCreate(job) {
        if (!job.createRequest) return;
        ui.titleInput.disabled = true;
        ui.dialogProject.disabled = true;
        ui.submit.textContent = job.created ? '重新打开' : '重试创建';
        ui.dialogDescription.hidden = false;
        ui.dialogDescription.textContent = job.created
            ? '画布已创建，尚未打开。重试只会重新打开这张画布。'
            : '上次创建结果尚未确认，重试将沿用原项目、名称和请求，不会另发新建请求。';
    }

    function showDialog(action, doc, trigger) {
        if (busy || loading || dialog.open) return;
        dialogJob = action === 'new' && pendingCreate ? pendingCreate : { action, doc, trigger: trigger || document.activeElement, mutationId: null, title: null, created: null };
        if (action === 'new') pendingCreate = dialogJob;
        ui.history.hidden = true;
        ui.historyBack.hidden = true;
        ui.historyRetry.hidden = true;
        ui.submit.hidden = false;
        ui.dialogTitle.textContent = action === 'new' ? '新建画布' : action === 'archive' ? '归档画布' : '重命名';
        ui.dialogError.hidden = true;
        ui.titleLabel.hidden = action === 'archive';
        ui.titleInput.required = action !== 'archive';
        ui.titleInput.value = action === 'rename' ? doc.title || '' : dialogJob.createRequest?.title || '';
        ui.dialogProjectLabel.hidden = action !== 'new';
        ui.dialogProject.replaceChildren();
        projects.filter(isCreatableProject).forEach(item => {
            const option = el('option', '', item.display_name || item.name || '未命名项目');
            option.value = item.id;
            ui.dialogProject.append(option);
        });
        if (canCreate()) ui.dialogProject.value = projectId;
        if (dialogJob.createRequest) ui.dialogProject.value = dialogJob.createRequest.projectId;
        ui.dialogDescription.hidden = action !== 'archive';
        ui.dialogDescription.textContent = action === 'archive' ? '将“' + (doc.title || '未命名画布') + '”移动到已归档？可从已归档恢复到使用中，素材和历史仍可查找。' : '';
        setDialogBusy(false);
        showPendingCreate(dialogJob);
        dialog.showModal();
        (action === 'archive' ? ui.cancel : ui.titleInput.disabled ? ui.submit : ui.titleInput).focus();
        if (action === 'rename') ui.titleInput.select();
    }

    function renderHistory() {
        hideTimeBubble(false);
        dialogJob.action = 'history';
        ui.dialogTitle.textContent = '版本历史';
        ui.dialogDescription.hidden = false;
        ui.dialogDescription.textContent = historyState.doc.title || '未命名画布';
        ui.titleLabel.hidden = true;
        ui.titleInput.required = false;
        ui.dialogProjectLabel.hidden = true;
        ui.history.hidden = false;
        ui.historyBack.hidden = true;
        ui.historyRetry.hidden = true;
        ui.submit.hidden = true;
        ui.dialogError.hidden = true;
        ui.history.replaceChildren();
        if (!historyState.revisions.length) {
            ui.history.append(el('p', '', historyState.loading ? '正在读取版本…' : '暂无历史版本'));
            return;
        }
        const list = el('ol', 'uc-doc-history-list');
        historyState.revisions.forEach(revision => {
            const row = el('li', 'uc-doc-history-row');
            const detail = el('div');
            detail.append(el('strong', '', '版本 ' + revision.revision), el('p', '', revision.title || '未命名画布'), timeControl(revision.created_at));
            row.append(detail);
            if (revision.revision === historyState.doc.revision) row.append(el('span', 'uc-doc-count', '当前版本'));
            else row.append(button('预览', async () => {
                const token = ++historySequence;
                dialogJob.action = 'preview_revision';
                ui.historyBack.hidden = false;
                ui.history.replaceChildren(el('p', '', '正在读取版本差异…'));
                const params = new URLSearchParams({ document_id: idOf(historyState.doc), preview_revision: revision.revision });
                try {
                    const { preview } = await options.requestJson(ENDPOINT + '?' + params, { cache: 'no-store' });
                    if (token !== historySequence || !dialog.open || dialogJob.action !== 'preview_revision') return;
                    if (preview?.revision !== revision.revision) throw new Error('版本预览暂不可用。');
                    ui.history.replaceChildren(el('h3', '', '版本 ' + preview.revision + ' · ' + preview.title),
                        el('p', '', preview.node_count + ' 个节点，' + preview.connection_count + ' 条连线。与当前版本 ' + preview.current_revision + ' 对比。'));
                    const changes = el('ul');
                    for (const item of preview.changes) changes.append(el('li', '', item.title + ' · ' + item.change));
                    if (preview.change_count > preview.changes.length) changes.append(el('li', '', '另有 ' + (preview.change_count - preview.changes.length) + ' 项变化'));
                    ui.history.append(preview.change_count ? changes : el('p', '', '未发现镜头文字、规格或引用差异。'));
                    ui.history.append(button('恢复这个版本', () => confirmRevisionRestore(revision)));
                } catch (error) {
                    if (token === historySequence && dialog.open && dialogJob.action === 'preview_revision') {
                        ui.history.replaceChildren(el('p', '', errorMessage(error, '读取版本预览')));
                    }
                }
            }));
            list.append(row);
        });
        ui.history.append(list);

        function confirmRevisionRestore(revision) {
                dialogJob.action = 'restore_revision';
                dialogJob.targetRevision = revision.revision;
                dialogJob.mutationId = null;
                ui.history.hidden = true;
                ui.historyBack.hidden = false;
                ui.submit.hidden = false;
                ui.dialogTitle.textContent = '恢复版本';
                ui.dialogDescription.textContent = '恢复到版本 ' + revision.revision + '（' + exactTimeLabel(revision.created_at) + '）？当前画布内容将被此版本替换。';
                setDialogBusy(false);
                ui.cancel.focus();
        }
    }

    async function loadHistory() {
        const state = historyState;
        const token = ++historySequence;
        state.loading = true;
        renderHistory();
        ui.history.setAttribute('aria-busy', 'true');
        try {
            const params = new URLSearchParams({ history: '1', document_id: idOf(state.doc) });
            const data = await options.requestJson(ENDPOINT + '?' + params.toString(), { cache: 'no-store' });
            if (token !== historySequence || !dialog.open) return;
            if (!Array.isArray(data?.revisions)) throw new Error('Invalid revision list');
            state.revisions = data.revisions.filter(item => Number.isInteger(item.revision) && item.revision >= 0)
                .sort((a, b) => b.revision - a.revision).slice(0, 20);
            state.loading = false;
            renderHistory();
        } catch (error) {
            if (token !== historySequence || !dialog.open) return;
            ui.history.replaceChildren();
            ui.dialogError.textContent = errorMessage(error, '读取版本历史');
            ui.dialogError.hidden = false;
            ui.historyRetry.hidden = false;
        } finally {
            if (token === historySequence) { state.loading = false; ui.history.setAttribute('aria-busy', 'false'); }
        }
    }

    function showHistory(doc, trigger) {
        if (busy || loading || dialog.open) return;
        dialogJob = { action: 'history', doc, trigger, mutationId: null };
        historyState = { doc, revisions: [], loading: true };
        setDialogBusy(false);
        renderHistory();
        dialog.showModal();
        ui.cancel.focus();
        void loadHistory();
    }

    async function submitDialog(event) {
        event.preventDefault();
        if (busy || !dialogJob || dialogJob.action === 'history') return;
        const job = dialogJob;
        const title = ui.titleInput.value.trim();
        if (['new', 'rename'].includes(job.action) && !title) {
            ui.dialogError.textContent = '请输入画布名称。';
            ui.dialogError.hidden = false;
            ui.titleInput.focus();
            return;
        }
        ui.dialogError.hidden = true;
        if (job.action !== 'new') {
            if (!job.mutationId || job.title !== title) { job.mutationId = mutationId(); job.title = title; }
            await mutate(job.action, job.doc, job.action === 'rename' ? title : undefined, job);
            return;
        }
        const selected = ui.dialogProject.value;
        if (!projects.some(item => String(item.id) === selected && isCreatableProject(item))) {
            ui.dialogError.textContent = '请选择可创建画布的项目。';
            ui.dialogError.hidden = false;
            return;
        }
        busy = true;
        updateControls();
        setDialogBusy(true);
        try {
            if (!await leave()) return;
            // An uncertain create keeps its exact inputs and mutation ID on every retry.
            if (!job.createRequest) job.createRequest = { projectId: selected, title, mutation_id: mutationId(), protocol_version: 2, base_revision: 0 };
            if (!job.created) {
                const request = job.createRequest;
                const result = await options.createDocument(request.projectId, request.title, {
                    mutation_id: request.mutation_id, protocol_version: request.protocol_version, base_revision: request.base_revision
                });
                job.created = result?.document || result;
                if (!idOf(job.created)) { job.created = null; throw new Error('Missing created document'); }
            }
            if ((await options.openDocument(job.created)) === false) throw new Error('Open declined');
            if (idOf(current()) !== idOf(job.created)) throw new Error('Document not loaded');
            remember(job.created);
            pendingCreate = null;
            dialog.close();
            busy = false;
            closeAfterOpen();
            announce('画布已创建');
        } catch (error) {
            // Keep creation immutable even for an HTTP error: legacy callbacks may fail
            // while opening an already-created document. Never turn that into a fresh POST.
            ui.dialogError.textContent = errorMessage(error, job.created ? '打开新画布' : '创建画布');
            ui.dialogError.hidden = false;
        } finally {
            busy = false;
            updateControls();
            setDialogBusy(false);
            showPendingCreate(job);
        }
    }

    function mount(config) {
        ['requestJson', 'getProjects', 'getCurrentDocument', 'openDocument', 'createDocument', 'beforeLeave'].forEach(name => {
            if (typeof config?.[name] !== 'function') throw new TypeError('UltimateCanvasDocuments requires ' + name);
        });
        if (root) return root;
        options = config;
        try { lastId = window.sessionStorage.getItem(LAST_KEY) || ''; } catch { /* Storage is optional. */ }
        root = el('section', 'uc-doc-library');
        root.id = 'ultimate-canvas-documents';
        root.hidden = true;
        root.setAttribute('aria-label', '项目与画布');
        root.tabIndex = -1;
        const heading = el('div', 'uc-doc-heading');
        const title = el('h1', '', '项目与画布');
        const actions = el('div', 'uc-doc-heading-actions');
        ui = {};
        ui.close = button('×', () => returnToEditor('cancel'), 'uc-doc-button uc-doc-icon-button');
        ui.close.title = '返回画布';
        ui.close.setAttribute('aria-label', '返回画布');
        ui.newButton = button('新建画布', () => showDialog('new'), 'uc-doc-button uc-doc-primary');
        ui.manage = el('a', 'uc-doc-project-link', '项目管理');
        ui.manage.href = '/projects';
        ui.manage.target = '_top';
        ui.manage.hidden = true;
        ui.manage.addEventListener('click', async event => {
            event.preventDefault();
            if (busy) return;
            busy = true;
            updateControls();
            try { if (await leave()) window.top.location.href = ui.manage.href; }
            catch (error) { fail(error, '离开画布'); }
            finally { busy = false; updateControls(); }
        });
        const exit = el('a', 'uc-doc-project-link', '返回网站');
        exit.href = '/generate';
        exit.target = '_top';
        exit.addEventListener('click', async event => {
            event.preventDefault();
            if (busy) return;
            busy = true;
            updateControls();
            try { if (await leave()) window.top.location.href = exit.href; }
            catch (error) { fail(error, '离开画布'); }
            finally { busy = false; updateControls(); }
        });
        actions.append(exit, ui.manage, ui.newButton, ui.close);
        heading.append(title, actions);
        const filters = el('div', 'uc-doc-filters');
        const projectLabel = el('label', 'uc-doc-field');
        ui.project = el('select');
        projectLabel.append(el('span', '', '项目'), ui.project);
        ui.project.addEventListener('change', () => { projectId = ui.project.value; refresh(); });
        const searchLabel = el('label', 'uc-doc-field uc-doc-search');
        ui.search = el('input');
        ui.search.type = 'search';
        ui.search.placeholder = '按画布名称搜索';
        ui.search.maxLength = 120;
        searchLabel.append(el('span', 'uc-doc-sr-only', '搜索画布'), ui.search);
        ui.search.addEventListener('input', () => {
            clearTimeout(timer);
            query = ui.search.value.trim();
            ++sequence;
            loading = false;
            updateControls();
            timer = setTimeout(() => load(false), 300);
        });
        ui.refresh = button('↻', refresh, 'uc-doc-button uc-doc-icon-button');
        ui.refresh.title = '刷新列表';
        ui.refresh.setAttribute('aria-label', '刷新列表');
        ui.projectOwner = el('div', 'uc-doc-project-owner');
        filters.append(projectLabel, searchLabel, ui.refresh, ui.projectOwner);
        const subbar = el('div', 'uc-doc-subbar');
        const tabs = el('div', 'uc-doc-tabs');
        tabs.setAttribute('role', 'group');
        tabs.setAttribute('aria-label', '画布状态');
        ui.tabs = ['active', 'archived'].map(value => {
            const tab = button(value === 'active' ? '使用中' : '已归档', () => { status = value; refresh(); }, 'uc-doc-tab');
            tab.dataset.status = value;
            tabs.append(tab);
            return tab;
        });
        subbar.append(tabs, el('span', 'uc-doc-sort', '最近更新优先'));
        ui.resume = button('', () => {
            const doc = documents.find(item => idOf(item) === lastId && item.status === 'active');
            if (lastId) openDocument(doc || { id: lastId }, { recent: true });
        }, 'uc-doc-resume');
        ui.resume.hidden = true;
        ui.error = el('div', 'uc-doc-error');
        ui.error.hidden = true;
        ui.error.setAttribute('role', 'alert');
        ui.errorText = el('span');
        ui.retry = button('重试', () => { if (retryList) retryList(); });
        ui.error.append(ui.errorText, ui.retry);
        ui.message = el('p', 'uc-doc-message');
        ui.message.setAttribute('role', 'status');
        ui.list = el('ul', 'uc-doc-list');
        ui.list.setAttribute('aria-label', '画布列表');
        ui.empty = el('p', 'uc-doc-empty');
        ui.state = el('div', 'uc-doc-state');
        ui.state.setAttribute('role', 'status');
        ui.stateTitle = el('h2');
        ui.stateDescription = el('p');
        ui.stateRetry = button('重新加载', refresh);
        ui.stateNew = button('新建画布', () => showDialog('new'), 'uc-doc-button uc-doc-primary');
        ui.stateClear = button('清空关键词', () => { ui.search.value = ''; return refresh(); });
        ui.stateAll = button('在全部项目中找', () => { projectId = ''; return refresh(); });
        ui.state.append(ui.stateTitle, ui.stateDescription, ui.stateRetry, ui.stateNew, ui.stateClear, ui.stateAll);
        ui.more = button('加载更多', () => load(true));
        ui.more.hidden = true;
        ui.count = el('span', 'uc-doc-count');
        const footer = el('div', 'uc-doc-footer');
        footer.append(ui.count, ui.more);
        root.append(heading, filters, subbar, ui.resume, ui.error, ui.message, ui.list, ui.state, ui.empty, footer);
        dialog = el('dialog', 'uc-doc-dialog');
        dialog.setAttribute('aria-labelledby', 'uc-doc-dialog-title');
        dialog.setAttribute('aria-describedby', 'uc-doc-dialog-description');
        const form = el('form');
        ui.dialogTitle = el('h2');
        ui.dialogTitle.id = 'uc-doc-dialog-title';
        ui.dialogDescription = el('p');
        ui.dialogDescription.id = 'uc-doc-dialog-description';
        ui.titleLabel = el('label', 'uc-doc-field');
        ui.titleInput = el('input');
        ui.titleInput.maxLength = 120;
        ui.titleInput.autocomplete = 'off';
        ui.titleLabel.append(el('span', '', '画布名称'), ui.titleInput);
        ui.dialogProjectLabel = el('label', 'uc-doc-field');
        ui.dialogProject = el('select');
        ui.dialogProjectLabel.append(el('span', '', '所属项目'), ui.dialogProject);
        ui.dialogError = el('p', 'uc-doc-error');
        ui.dialogError.setAttribute('role', 'alert');
        ui.history = el('div', 'uc-doc-history');
        ui.history.hidden = true;
        ui.historyRetry = button('重新读取版本', loadHistory);
        ui.historyRetry.hidden = true;
        ui.historyBack = button('返回历史', () => { if (!busy) renderHistory(); });
        ui.historyBack.hidden = true;
        const dialogActions = el('div', 'uc-doc-dialog-actions');
        ui.cancel = button('取消', () => { if (!busy) dialog.close(); });
        ui.submit = el('button', 'uc-doc-button uc-doc-primary', '确定');
        ui.submit.type = 'submit';
        dialogActions.append(ui.historyBack, ui.cancel, ui.submit);
        form.append(ui.dialogTitle, ui.dialogDescription, ui.dialogProjectLabel, ui.titleLabel, ui.history, ui.dialogError, ui.historyRetry, dialogActions);
        form.addEventListener('submit', submitDialog);
        dialog.append(form);
        let inputComposing = false, outsidePress = null, outsideClick = null;
        const topDialog = () => [...document.querySelectorAll('dialog[open]')].at(-1);
        const resetOutsidePress = () => { outsidePress = null; outsideClick = null; };
        root.addEventListener('compositionstart', () => { inputComposing = true; });
        root.addEventListener('compositionend', () => { inputComposing = false; });
        form.addEventListener('keydown', event => {
            if ((inputComposing || event.isComposing || event.keyCode === 229) && ['Enter', 'Escape'].includes(event.key)) {
                // Keep the native form/cancel default from accepting an IME candidate as an action.
                event.preventDefault(); event.stopPropagation();
            }
        }, true);
        dialog.addEventListener('cancel', event => {
            event.preventDefault();
            if (busy || inputComposing || topDialog() !== dialog) return;
            if (timeDisclosure) hideTimeBubble(true);
            else dialog.close();
        });
        dialog.addEventListener('close', () => {
            inputComposing = false; resetOutsidePress();
            ++historySequence;
            if (timeDisclosure && dialog.contains(timeDisclosure.trigger)) hideTimeBubble(false);
            if (root.hidden || topDialog()) return;
            if (dialogJob?.trigger?.isConnected) dialogJob.trigger.focus({ preventScroll: true });
            else root.focus({ preventScroll: true });
        });
        root.append(dialog);
        // Keep the editor's document-level shortcuts from handling library input.
        ['keydown', 'keyup', 'keypress', 'paste', 'wheel', 'pointerdown', 'pointerup', 'click'].forEach(type => {
            root.addEventListener(type, event => {
                if (type === 'keydown' && event.key === 'Escape') {
                    if (inputComposing || event.isComposing || event.keyCode === 229) { event.preventDefault(); event.stopPropagation(); return; }
                    if (topDialog() && topDialog() !== dialog) { event.stopPropagation(); return; }
                    if (timeDisclosure) {
                        hideTimeBubble(true);
                        event.preventDefault();
                        event.stopImmediatePropagation();
                        return;
                    }
                    if (!dialog.open) {
                        event.preventDefault();
                        const menu = root.querySelector('details[open]');
                        if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
                        else returnToEditor('escape');
                    }
                }
                event.stopPropagation();
            });
        });
        root.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target : null;
            if (timeDisclosure && !target?.closest('.uc-doc-time-trigger')
                && !timeDisclosure.bubble.contains(event.target)) hideTimeBubble(true);
            if (!target?.closest('details')) root.querySelectorAll('details[open]').forEach(item => { item.open = false; });
        });
        const outsideLayer = event => {
            if (root.hidden || timeDisclosure?.bubble.contains(event.target)) return null;
            if (topDialog()) {
                if (topDialog() !== dialog) return null;
                const box = dialog.getBoundingClientRect();
                return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom ? dialog : null;
            }
            return root.contains(event.target) ? null : root;
        };
        document.addEventListener('pointerdown', event => {
            resetOutsidePress();
            const layer = event.button === 0 ? outsideLayer(event) : null;
            if (layer) outsidePress = { layer, pointerId: event.pointerId, x: event.clientX, y: event.clientY, time: timeDisclosure };
        }, true);
        document.addEventListener('pointermove', event => {
            if (outsidePress && (event.pointerId !== outsidePress.pointerId || Math.hypot(event.clientX - outsidePress.x, event.clientY - outsidePress.y) >= 6)) outsidePress = null;
        }, true);
        document.addEventListener('pointerup', event => {
            const press = outsidePress; outsidePress = null;
            outsideClick = press && press.pointerId === event.pointerId && outsideLayer(event) === press.layer
                && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6 ? press : null;
        }, true);
        document.addEventListener('pointercancel', resetOutsidePress, true);
        window.addEventListener('scroll', resetOutsidePress, true);
        document.addEventListener('click', event => {
            const press = outsideClick; outsideClick = null;
            if (!press || outsideLayer(event) !== press.layer) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (press.time && timeDisclosure === press.time) { hideTimeBubble(true); return; }
            if (busy) return;
            if (press.layer === dialog) dialog.close();
            else {
                const menu = root.querySelector('details[open]');
                if (menu) { menu.open = false; menu.querySelector('summary')?.focus(); }
                else void returnToEditor('outside');
            }
        }, true);
        root.addEventListener('scroll', positionTimeBubble, { passive: true });
        window.addEventListener('resize', positionTimeBubble);
        window.addEventListener('scroll', positionTimeBubble, true);
        document.body.append(root);
        updateControls();
        if (!new URLSearchParams(window.location.search).get('document_id')) void show();
        return root;
    }

    async function show(selection = {}) {
        if (!root) throw new Error('Mount UltimateCanvasDocuments first');
        if (selection.projectId) {
            projectId = String(selection.projectId);
            selectedInitialProject = true;
        }
        if (root.hidden) previousFocus = document.activeElement;
        root.hidden = false;
        document.body.classList.add('canvas-library-open');
        refreshRelativeTimes();
        clearInterval(relativeTimeTimer);
        relativeTimeTimer = setInterval(refreshRelativeTimes, 60000);
        const canvas = document.getElementById('canvas-container');
        if (canvas && !backgroundInert.has(canvas)) {
            backgroundInert.set(canvas, canvas.inert);
            canvas.inert = true;
        }
        if (!lastId) lastId = idOf(current());
        root.focus({ preventScroll: true });
        const previousFilters = !selection.projectId && snapshot === key() ? snapshot : '';
        const previouslyOpened = previousFilters ? documents.length : 0;
        root.scrollTop = 0;
        const ready = await refresh();
        if (ready && previousFilters && snapshot === previousFilters) {
            while (!root.hidden && snapshot === previousFilters && key() === previousFilters && documents.length < previouslyOpened && cursor) {
                const page = cursor;
                if (!await load(true) || page === cursor) break;
            }
            if (!root.hidden && snapshot === previousFilters && key() === previousFilters) root.scrollTop = parkedScroll;
        }
        return ready;
    }

    function hide() {
        if (!root || root.hidden || busy) return false;
        // Parent-only completion hook after openManagedDocument succeeds. User close/Escape
        // always takes returnToEditor, which reopens and restores writable state first.
        return closeAfterOpen();
    }

    function closeAfterOpen() {
        const loaded = current();
        if (!idOf(loaded) || !loaded.project_id || !Number.isInteger(loaded.revision)) return false;
        closeLibraryLayer();
        return true;
    }

    function closeLibraryLayer(focusTarget) {
        if (!root || root.hidden) return false;
        if (dialog.open) dialog.close();
        hideTimeBubble(false);
        dismissedTimeTrigger = null;
        clearTimeout(timer);
        clearInterval(relativeTimeTimer);
        ++sequence;
        loading = false;
        parkedScroll = root.scrollTop;
        root.hidden = true;
        document.body.classList.remove('canvas-library-open');
        backgroundInert.forEach((value, node) => { node.inert = value; });
        backgroundInert.clear();
        const target = focusTarget?.isConnected ? focusTarget
            : previousFocus?.isConnected ? previousFocus : options.getReturnFocusTarget?.();
        if (target?.isConnected && !target.closest?.('[inert]') && !target.disabled) target.focus({ preventScroll: true });
        return true;
    }

    window.UltimateCanvasDocuments = { mount, show, hide, refresh };
}());
