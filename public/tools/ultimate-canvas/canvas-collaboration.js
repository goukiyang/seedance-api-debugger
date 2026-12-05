(function () {
    'use strict';

    function mount(region, options) {
        const escape = options.escape;
        let scope = null;
        const endpoint = context => '/api/tools/ultimate-canvas/document/collaboration?document_id=' + encodeURIComponent(context.id);
        const session = context => ({ headers: { 'x-app-session-user': context.userId }, cache: 'no-store' });

        function stateFor(context) {
            const key = JSON.stringify([context.userId, context.id]);
            if (scope?.key !== key) scope = { context, key, settings: null, nodeId: '', status: '' };
            scope.context = context;
            return scope;
        }

        function readDraft(key) {
            try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
        }

        function writeDraft(key, job) {
            if (job) sessionStorage.setItem(key, JSON.stringify(job));
            else sessionStorage.removeItem(key);
        }

        function draftKey(state, suffix = state.nodeId) { return `sd2:canvas-collaboration:${state.key}:${suffix}`; }

        async function loadSettings(state) {
            state.settings = await options.request(endpoint(state.context), session(state.context));
        }

        function render(context) {
            if (!context?.id || !context.userId) {
                region.replaceChildren();
                delete region.dataset.markup;
                return;
            }
            const state = stateFor(context);
            const message = `<p role="status" data-collaboration-status>${escape(state.status)}</p>`;
            let markup;
            if (context.owner) {
                const settings = state.settings;
                if (!settings && !state.busy && !state.status) {
                    state.busy = true;
                    void loadSettings(state).catch(error => { state.status = error.message; }).finally(() => {
                        state.busy = false;
                        if (options.isCurrent(state.context) && options.isVisible()) render(state.context);
                    });
                }
                markup = !settings ? (state.busy ? '<p>正在读取项目成员…</p>' : '<button type="button" data-collaboration-action="members">重新读取项目成员</button>')
                    : `<p>逐人邀请项目成员。受邀人可查看当前画布，能编辑的成员可修改文字和提示词。素材仍按原权限读取。</p>
                    ${settings.members.length ? `<ul>${settings.members.map(member => `<li class="canvas-inspector-row"><span>${escape(member.name)}<small>${member.read_only ? '仅查看' : '可编辑文字'}</small></span>
                    <button type="button" data-collaboration-action="${member.invited ? 'revoke' : 'invite'}" data-member="${escape(member.id)}" ${state.busy || !settings.can_invite && !member.invited ? 'disabled' : ''}>${member.invited ? '撤回邀请' : '邀请'}</button></li>`).join('')}</ul>`
                    : '<p>这个项目暂无可邀请的成员。</p>'}
                    ${settings.members.some(member => member.invited) ? '<button type="button" data-collaboration-action="link">复制受邀人打开链接</button>' : ''}`;
            } else {
                const { collaboration } = context;
                if (!collaboration) return;
                const nodes = context.nodes.filter(node => collaboration.editable_nodes.includes(node.id));
                if (!nodes.some(node => node.id === state.nodeId)) state.nodeId = nodes.find(node => node.id === context.selectedNode)?.id || nodes[0]?.id || '';
                const current = nodes.find(node => node.id === state.nodeId);
                const draft = readDraft(draftKey(state));
                const sourceText = current && nodeText(current);
                const text = draft?.text ?? sourceText;
                const stale = draft && draft.base_text !== sourceText && draft.text !== sourceText;
                const title = current && ['image', 'video'].includes(current.type) ? '提示词' : '正文';
                markup = `${collaboration.restricted_nodes.length ? `<p>${collaboration.restricted_nodes.length} 个节点包含受限或暂不可复用的内容，请在画布内查看对应位置。</p>` : ''}
                    ${collaboration.can_edit_text && current ? `<div class="canvas-collaboration-form" ${state.busy ? 'inert' : ''}>
                    <label>编辑节点<select data-collaboration-node>${nodes.map(node => `<option value="${escape(node.id)}" ${node.id === state.nodeId ? 'selected' : ''}>${escape(node.data.title || '未命名节点')}</option>`).join('')}</select></label>
                    <label>${title}<textarea data-collaboration-text>${escape(text || '')}</textarea></label>
                    ${stale ? `<details><summary>查看服务器最新文字</summary><p>${escape(sourceText)}</p></details><button type="button" data-collaboration-action="rebase">用我的草稿更新此版本</button>` : ''}
                    <div class="canvas-inspector-actions"><button type="button" data-collaboration-action="save" ${stale ? 'disabled' : ''}>保存文字</button>
                    <button type="button" data-collaboration-action="refresh">读取最新版本</button></div></div>` : '<p>你可以查看这份共享画布。</p>'}
                    ${collaboration.can_edit_text && context.projects.length ? `<div class="canvas-collaboration-form">
                    <label>复制画布到项目<select data-collaboration-project>${context.projects.map(project => `<option value="${escape(project.id)}" ${project.id === state.projectId ? 'selected' : ''}>${escape(project.display_name || project.name)}</option>`).join('')}</select></label>
                    <button type="button" data-collaboration-action="copy" ${state.busy ? 'disabled' : ''}>创建副本</button></div>` : ''}`;
            }
            const html = markup + message;
            if (region.dataset.markup === html) return;
            const focused = document.activeElement;
            const field = focused instanceof HTMLTextAreaElement && region.contains(focused) && focused.hasAttribute('data-collaboration-text');
            const caret = field ? [focused.selectionStart, focused.selectionEnd] : null;
            region.dataset.markup = html;
            region.innerHTML = html;
            if (caret) {
                const next = region.querySelector('[data-collaboration-text]');
                next?.focus();
                next?.setSelectionRange(...caret);
            }
        }

        function nodeText(node) {
            return String((['image', 'video'].includes(node.type) ? node.data.prompt : node.data.authoredText) ?? '');
        }

        region.addEventListener('input', event => {
            const state = scope;
            if (!event.target.matches('[data-collaboration-text]') || !state || !options.isVisible() || !options.isCurrent(state.context)) return;
            const key = draftKey(state);
            const draft = readDraft(key);
            const node = state.context.nodes.find(item => item.id === state.nodeId);
            if (!node) return;
            try {
                writeDraft(key, { node_id: node.id, base_text: draft?.base_text ?? nodeText(node), text: event.target.value, mutation_id: crypto.randomUUID() });
            } catch { region.querySelector('[data-collaboration-status]').textContent = '浏览器无法保存本机草稿。请先保留这段文字。'; }
        });

        region.addEventListener('change', event => {
            if (!scope || !options.isVisible() || !options.isCurrent(scope.context)) return;
            if (event.target.matches('[data-collaboration-node]')) {
                scope.nodeId = event.target.value;
                scope.status = '';
                render(scope.context);
                region.querySelector('[data-collaboration-node]')?.focus();
            } else if (event.target.matches('[data-collaboration-project]')) scope.projectId = event.target.value;
        });

        region.addEventListener('click', async event => {
            const action = event.target.closest('[data-collaboration-action]');
            const state = scope;
            if (!action || !state || state.busy || !options.isVisible() || !options.isCurrent(state.context)) return;
            const original = state.context;
            const command = action.dataset.collaborationAction;
            const pendingText = region.querySelector('[data-collaboration-text]')?.value;
            const target = region.querySelector('[data-collaboration-project]')?.value;
            state.busy = true;
            state.status = '';
            action.disabled = true;
            try {
                if (command === 'members') {
                    await loadSettings(state);
                } else if (command === 'link') {
                    const link = new URL('/tools/ultimate-canvas', location.origin);
                    link.searchParams.set('document_id', original.id);
                    await navigator.clipboard.writeText(link);
                    state.status = '邀请链接已复制。';
                } else if (command === 'invite' || command === 'revoke') {
                    await options.post(endpoint(original), { action: command, member_id: action.dataset.member }, session(original));
                    await loadSettings(state);
                    state.status = command === 'invite' ? '邀请已保存。' : '邀请已撤回。';
                } else if (command === 'refresh') {
                    await options.reload(original);
                    state.status = '已读取最新版本。本机草稿仍可查看。';
                } else if (command === 'copy' && target) {
                    const key = draftKey(state, `copy:${target}`);
                    let job = readDraft(key);
                    if (!job) {
                        const { copy } = await options.request(`${endpoint(original)}&target_project=${encodeURIComponent(target)}`, session(original));
                        job = { title: copy.title, document_json: copy.document_json, restricted: copy.restricted_nodes,
                            project_id: target, protocol_version: 2, base_revision: 0, mutation_id: crypto.randomUUID() };
                        writeDraft(key, job);
                    }
                    if (options.isCurrent(original)) {
                        const { restricted, ...payload } = job;
                        const result = await options.post('/api/tools/ultimate-canvas/document', payload, session(original));
                        if (options.isCurrent(original)) await options.open(result.document);
                        writeDraft(key, null);
                        options.notice(restricted ? `副本已创建，${restricted} 个节点需要重新选择素材或补齐内容。` : '副本已创建。');
                    }
                } else if (command === 'save' || command === 'rebase') {
                    const key = draftKey(state);
                    const node = original.nodes.find(item => item.id === state.nodeId);
                    const draft = readDraft(key);
                    const text = pendingText ?? draft?.text ?? nodeText(node);
                    const job = command === 'save' && draft?.text === text ? draft : {
                        node_id: node.id, base_text: command === 'rebase' ? nodeText(node) : draft?.base_text ?? nodeText(node), text, mutation_id: crypto.randomUUID()
                    };
                    writeDraft(key, job);
                    await options.post(endpoint(original), { action: 'text', ...job }, session(original));
                    if (options.isCurrent(original)) await options.reload(original);
                    if (readDraft(key)?.mutation_id === job.mutation_id) writeDraft(key, null);
                    state.status = '已保存文字。';
                }
            } catch (error) {
                if (error?.response?.code === 'shared_text_conflict' && options.isCurrent(original)) {
                    try { await options.reload(original); } catch { /* Display the original conflict and preserve the draft. */ }
                }
                state.status = error?.message || '操作失败，请重试。';
            } finally {
                state.busy = false;
                if (options.isCurrent(original) && options.isVisible()) render(options.current());
            }
        });

        return { render };
    }

    window.UltimateCanvasCollaboration = { mount };
})();
