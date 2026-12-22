(function () {
    'use strict';

    const endpoint = '/api/tools/ultimate-canvas/styles';
    const validCredits = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10000000
        && Math.abs(value * 100 - Math.round(value * 100)) <= Math.min(0.00001, Number.EPSILON * Math.max(1, value * 100) * 4);
    function billingQuoteFields(quote) {
        if (!validCredits(quote?.estimatedCredits) || !Number.isFinite(Date.parse(quote?.expiresAt)) || Date.parse(quote.expiresAt) <= Date.now()
            || typeof quote?.billingQuoteId !== 'string' || !quote.billingQuoteId
            || !['fixed', 'actual'].includes(quote.billingMode)
            || quote.billingMode === 'fixed' && !(typeof quote.pricingRevision === 'string' && quote.pricingRevision.length > 0)) {
            throw new Error('报价已过期或不完整，未提交生成。');
        }
        return { billingQuoteId: quote.billingQuoteId, maxEstimatedCost: quote.estimatedCredits,
            ...(quote.pricingRevision ? { pricingRevision: quote.pricingRevision } : {}) };
    }

    function create(hooks) {
        const clean = value => typeof value === 'string' ? value.trim() : '';
        const polling = new Map();
        const billingPolling = new Map();
        const billingPending = rows => (rows || []).some(item => item.billing?.pollUntil
            && Date.parse(item.billing.pollUntil) > Date.now()
            && ['awaiting_response', 'pending', 'reconciling'].includes(item.billing.status));
        async function resumeBilling(nodeId) {
            const node = hooks.getNode(nodeId), job = node?.data?.imageBillingJob;
            if (!job || billingPolling.has(node) || !current(node, job.context)) return;
            const operation = (async () => {
                let failures = 0;
                for (let attempt = 0; attempt < 100 && current(node, job.context) && node.data.imageBillingJob === job; attempt++) {
                    if (document.hidden) { await new Promise(resolve => setTimeout(resolve, 15000)); continue; }
                    try {
                        const result = await json(`${endpoint}/results`, { ...job.context, nodeId: node.id,
                            moduleId: job.moduleId, batchId: job.batchId, requestId: job.requestId, count: job.count, action: 'billing' });
                        if (!current(node, job.context) || node.data.imageBillingJob !== job) return;
                        hooks.billing?.(node.id, result.billing || []);
                        failures = 0;
                        if (!billingPending(result.billing)) {
                            if (node.data.imageBillingJob === job && job.state !== 'settled') {
                                job.state = 'settled';
                                hooks.save('canvas_image_billing_finished');
                            }
                            return;
                        }
                    } catch (error) { if ([401, 403, 404].includes(error.status) || ++failures >= 3) return; }
                    await new Promise(resolve => setTimeout(resolve, 15000));
                }
            })();
            billingPolling.set(node, operation);
            try { await operation; } finally { if (billingPolling.get(node) === operation) billingPolling.delete(node); }
        }
        const pendingFavorites = new Map();
        const actualQuotes = new Map();
        const sameContext = (a, b) => ['userId', 'projectId', 'cardId', 'documentId'].every(key => a?.[key] === b?.[key]);
        const current = (node, context) => hooks.getNode(node.id) === node && sameContext(context, hooks.context());
        const json = (url, payload, signal) => hooks.request(url, {
            ...(payload ? { method: 'POST', payload } : {}), cache: 'no-store', signal: signal || AbortSignal.timeout(30000)
        });
        const roleInput = input => {
            const nodeId = input.nodeId;
            const payload = nodeId ? hooks.getGenerationPayload?.(nodeId) : null;
            if (payload?.canvasReferences) {
                input.canvas_references = payload.canvasReferences;
                input.required_capabilities = ['canvas.references.v1'];
            }
            hooks.attachRoleMediaContext?.(input); return input;
        };
        const quoteSnapshot = nodeId => hooks.getQuoteSnapshot?.(nodeId) || '';
        const quoteInputsMatch = (node, context, snapshot) => current(node, context)
            && context.writable === hooks.context().writable
            && typeof snapshot === 'string' && snapshot.length > 0 && quoteSnapshot(node.id) === snapshot;
        function validActualQuote(quote, revision, pricingRevision) {
            const expiresAt = Date.parse(quote?.expiresAt);
            return (quote?.billingMode === 'actual' && quote.actualChargeEnabled === true || quote?.billingMode === 'fixed' && typeof quote.pricingRevision === 'string' && quote.pricingRevision.length > 0)
                && typeof quote.billingQuoteId === 'string' && quote.billingQuoteId.length > 0
                && Number.isSafeInteger(quote.revision) && quote.revision === revision
                && Number.isFinite(quote.estimatedCredits) && quote.estimatedCredits >= 0
                && validCredits(quote.estimatedCredits)
                && (!pricingRevision || quote.pricingRevision === pricingRevision)
                && Number.isFinite(expiresAt) && expiresAt > Date.now();
        }
        function imageChannelFor(settings) {
            const channelId = clean(settings?.channelId);
            return channelId || '';
        }
        function expectedImageChannelFor(settings) {
            return clean(settings?.effectiveChannelId) || imageChannelFor(settings);
        }
        function hasImageChannelSnapshot(value, channelId) {
            return Boolean(channelId && value?.channelId === channelId
                && typeof value.configRevision === 'string' && value.configRevision.length > 0);
        }
        function validImageChannelQuote(quote, channelId, expectedChannelId = channelId) {
            if (!channelId) return true;
            if (!hasImageChannelSnapshot(quote?.imageChannel, expectedChannelId)
                || quote.status !== 'estimate' || quote.chargeEnabled !== false
                || typeof quote.actualQuoteRequired !== 'boolean') return false;
            return quote.actualQuoteRequired
                ? quote.unitCredits === null && quote.estimatedCredits === null
                : validCredits(quote.unitCredits) && validCredits(quote.estimatedCredits);
        }
        function sameImageChannelSnapshot(left, right) {
            return left?.channelId === right?.channelId && left?.configRevision === right?.configRevision;
        }
        function imageChannelHistory(settings, channelId, imageChannel) {
            if (!channelId) return {};
            return {
                channelId,
                imageChannel: { ...imageChannel },
                imageChannelLabel: clean(imageChannel?.label) || clean(settings?.imageChannelLabel),
                imageSupplierName: clean(imageChannel?.supplierName) || clean(settings?.imageSupplierName)
            };
        }
        const showQuote = (nodeId, quote) => hooks.showQuote?.(nodeId, quote);
        const clearQuote = nodeId => hooks.clearQuote?.(nodeId);

        function invalidateQuote(nodeId) {
            const entry = actualQuotes.get(String(nodeId));
            entry?.controller?.abort();
            actualQuotes.delete(String(nodeId));
            hooks.clearActualQuote?.(nodeId);
        }

        function ordinaryModuleId(node, context) {
            const id = node.data?.canvasImageModuleId;
            const owner = node.data?.canvasImageModuleOwnerId;
            if (owner === context.userId && id === `default-${context.userId}`) return id;
            if (owner === context.userId && typeof id === 'string'
                && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return id;
            const nextId = `default-${context.userId}`;
            node.data = { ...(node.data || {}), canvasImageModuleId: nextId, canvasImageModuleOwnerId: context.userId };
            hooks.save('canvas_image_quote_module');
            return nextId;
        }

        function buildActualQuoteInput(node, safeQuote, context) {
            const payload = hooks.getGenerationPayload?.(node.id);
            if (!payload || payload.nodeId !== node.id) return null;
            const style = node.data?.canvasStyle;
            const requestId = crypto.randomUUID();
            const prompt = payload.prompt || '';
            if (style) {
                const channelId = imageChannelFor(payload.settings);
                const imageChannel = channelId ? safeQuote.imageChannel : undefined;
                if (channelId && !hasImageChannelSnapshot(imageChannel, expectedImageChannelFor(payload.settings))) {
                    throw new Error('风格通道报价修订无效；未提交生成，请重新核对。');
                }
                return {
                    endpoint: `${endpoint}/generate`,
                    revision: style.settingsRevision,
                    input: roleInput({ ...context, nodeId: node.id, moduleId: style.moduleId, requestId,
                        settingsRevision: style.settingsRevision, moduleRevision: style.moduleRevision,
                        ...(channelId ? { channelId, imageChannel } : safeQuote.imageChannel ? { channelId: 'original', imageChannel: safeQuote.imageChannel } : {}),
                        prompt, ...(payload.promptMentions ? { promptMentions: payload.promptMentions } : {}),
                        referenceImageIds: payload.referenceImageIds || [],
                        settings: { model: style.model, quality: style.quality, resolution: style.resolution,
                            count: style.count, ratio: style.aspectRatio, ...(channelId ? { channelId } : {}) } })
                };
            }
            const settings = payload.settings || {};
            return {
                endpoint: '/api/tools/ultimate-canvas/images/generate',
                revision: safeQuote.revision,
                input: roleInput({ projectId: context.projectId, cardId: context.cardId, documentId: context.documentId,
                    nodeId: node.id, requestId, moduleId: ordinaryModuleId(node, context), prompt,
                    ...(payload.promptMentions ? { promptMentions: payload.promptMentions } : {}),
                    settingsRevision: safeQuote.revision, referenceImageIds: payload.referenceImageIds || [],
                    ...(imageChannelFor(settings) || safeQuote.imageChannel ? {
                        channelId: settings.channelId || 'original', imageChannel: safeQuote.imageChannel
                    } : {}),
                    settings: { model: settings.model, quality: settings.quality, resolution: settings.resolution,
                        ratio: settings.requestedRatio || settings.ratio, count: settings.count,
                        ...(imageChannelFor(settings) ? { channelId: settings.channelId } : {}) } })
            };
        }

        async function getActualQuoteEntry(nodeId, safeQuote) {
            const node = hooks.getNode(nodeId);
            const context = hooks.context();
            const generationPayload = node && hooks.getGenerationPayload?.(nodeId);
            const settings = generationPayload?.settings || {};
            const style = node?.data?.canvasStyle;
            const channelId = imageChannelFor(settings);
            const expectedModel = style?.model || settings.model;
            const expectedCount = style?.count ?? settings.count;
            if (!node || node.type !== 'image' || !context.userId || !generationPayload || !context.writable || !context.projectId
                || !context.documentId  || !(safeQuote?.actualQuoteRequired === true || safeQuote?.pricingQuoteRequired === true)
                || safeQuote.kind !== 'image' || safeQuote.projectId !== context.projectId
                || safeQuote.model !== expectedModel || safeQuote.count !== expectedCount
                || safeQuote.status !== 'estimate' || !Number.isSafeInteger(safeQuote.revision)
                || channelId && !validImageChannelQuote(safeQuote, channelId, expectedImageChannelFor(settings))
                || node.data?.styleJob) throw new Error('报价或画布状态未就绪；未提交生成。');
            if (!style) ordinaryModuleId(node, context);
            const snapshot = quoteSnapshot(nodeId);
            if (!snapshot) throw new Error('画布节点未保存；未获取报价。');

            const cached = actualQuotes.get(String(nodeId));
            if (cached?.snapshot === snapshot && cached.revision === safeQuote.revision && cached.pricingRevision === safeQuote.pricingRevision) {
                if (cached.promise) return cached.promise;
                if (validActualQuote(cached.quote, cached.revision, safeQuote.pricingRevision)) return cached;
            }
            invalidateQuote(nodeId);
            const controller = new AbortController();
            const entry = { snapshot, revision: safeQuote.revision, pricingRevision: safeQuote.pricingRevision, controller, quote: null, promise: null };
            actualQuotes.set(String(nodeId), entry);
            entry.promise = (async () => {
                const timeout = window.setTimeout(() => controller.abort(), 30000);
                try {
                    if (!await hooks.flush('canvas_image_quote_prepare') || !quoteInputsMatch(node, context, snapshot)) {
                        throw new Error('画布已变化或尚未保存；未获取报价。');
                    }
                    const request = buildActualQuoteInput(node, safeQuote, context);
                    if (!request || request.revision !== safeQuote.revision) throw new Error('报价版本已变化；未获取报价。');
                    const quote = await json(request.endpoint, { ...request.input, action: 'quote' }, controller.signal);
                    const currentModuleId = node.data?.canvasStyle?.moduleId || node.data?.canvasImageModuleId;
                    if (actualQuotes.get(String(nodeId)) !== entry || controller.signal.aborted
                        || request.input.moduleId !== currentModuleId
                        || request.input.channelId && !sameImageChannelSnapshot(quote?.imageChannel, request.input.imageChannel)
                        || !validActualQuote(quote, entry.revision, entry.pricingRevision) || !quoteInputsMatch(node, context, snapshot)) {
                        throw new Error('报价已过期或参数已变化；未提交生成。');
                    }
                    entry.quote = quote;
                    entry.input = request.input;
                    entry.kind = node.data?.canvasStyle ? 'style' : 'ordinary';
                    return entry;
                } finally { window.clearTimeout(timeout); }
            })().catch(error => {
                if (actualQuotes.get(String(nodeId)) === entry) actualQuotes.delete(String(nodeId));
                throw error;
            }).finally(() => { entry.promise = null; });
            return entry.promise;
        }

        async function prefetchActualQuote(nodeId, safeQuote) {
            try { return (await getActualQuoteEntry(nodeId, safeQuote)).quote; }
            catch { return null; }
        }

        function cachedActualQuote(nodeId, snapshot, revision, pricingRevision) {
            const entry = actualQuotes.get(String(nodeId));
            const node = hooks.getNode(nodeId);
            const expectedModuleId = node?.data?.canvasStyle?.moduleId || node?.data?.canvasImageModuleId;
            return entry?.snapshot === snapshot && entry.revision === revision && entry.pricingRevision === pricingRevision
                && entry.input?.moduleId === expectedModuleId
                && validActualQuote(entry.quote, revision, pricingRevision) ? entry : null;
        }

        async function open(nodeId) {
            const node = hooks.getNode(nodeId);
            const context = hooks.context();
            if (!node || node.type !== 'image') return;
            if (!context.writable || !context.projectId || !context.documentId ) {
                hooks.notice('请先打开可编辑画布，并选择项目和视频卡。', 'warn');
                return;
            }
            if (node.data?.styleJob) {
                hooks.notice('请先等待当前风格任务完成，再切换风格。', 'warn');
                return;
            }
            window.UltimateCanvasStyleGallery.open({
                ...context, nodeId, icon: window.UltimateCanvasIcons, notice: hooks.notice,
                loadPage: async ({ cursor, query, category, model, tab, recentIds, signal }) => {
                    const params = new URLSearchParams({ query: query || '', category: category || '', model: model || '', tab: tab === 'gallery' ? 'all' : tab });
                    if (cursor) params.set('cursor', cursor);
                    params.set('recentIds', JSON.stringify(recentIds || []));
                    const result = await json(`${endpoint}?${params}`, null, signal);
                    for (const item of result.items || []) item.favoriteUnconfirmed = pendingFavorites.has(`${context.userId}/${item.key}`);
                    return result;
                },
                onFavorite: async (item, active) => {
                    if (!sameContext(context, hooks.context())) throw new Error('画布已切换，请重新打开风格广场。');
                    const id = `${context.userId}/${item.key}`;
                    let payload = pendingFavorites.get(id);
                    if (!payload) {
                        payload = { key: item.key, action: 'like', active, expectedVersion: item.reactionVersion || 0, requestId: crypto.randomUUID() };
                        pendingFavorites.set(id, payload);
                    }
                    try {
                        const result = await hooks.request('/api/content-reactions', {
                            method: 'PUT', signal: AbortSignal.timeout(15000), payload
                        });
                        pendingFavorites.delete(id);
                        item.favoriteUnconfirmed = false;
                        item.reactionVersion = result.state.version;
                        item.favorited = Boolean(result.state.liked || result.state.favorited);
                        window.parent.postMessage({ type: 'sd2-canvas-reactions-changed', userId: context.userId, key: result.state.key }, location.origin);
                        return Boolean(result.state.liked || result.state.favorited);
                    } catch (error) {
                        if (Number.isInteger(error.status) && error.status < 500) pendingFavorites.delete(id);
                        item.favoriteUnconfirmed = pendingFavorites.has(id);
                        if (error.status === 409) {
                            const result = await json('/api/content-reactions/state', { keys: [item.key] });
                            const state = result.states?.[item.key];
                            if (state) { item.reactionVersion = state.version; item.favorited = Boolean(state.liked || state.favorited); }
                        }
                        throw error;
                    }
                },
                onRefreshFavorite: async item => {
                    if (!sameContext(context, hooks.context())) throw new Error('画布已切换，请重新打开风格广场。');
                    const result = await json('/api/content-reactions/state', { keys: [item.key] });
                    if (!sameContext(context, hooks.context())) throw new Error('画布已切换，请重新打开风格广场。');
                    const state = result.states?.[item.key];
                    if (!state) throw new Error('喜欢状态暂时无法读取');
                    return { ...state, unconfirmed: pendingFavorites.has(`${context.userId}/${item.key}`) };
                },
                onApply: async item => {
                    if (!current(node, context)) throw new Error('画布已切换，请重新打开风格广场。');
                    if (!await hooks.flush('before_canvas_style_apply')) throw new Error('画布尚未保存，未应用风格。请恢复连接后重试。');
                    if (!current(node, context)) throw new Error('画布已切换，请重新打开风格广场。');
                    const applied = await json(`${endpoint}/apply`, { ...context, nodeId, presetId: item.id });
                    if (!current(node, context)) throw new Error('画布已切换，模板已保存到个人模块，未改动新画布。');
                    const previous = node.data?.canvasStyle?.previous || {
                        prompt: node.data?.prompt || '', imageSettings: { ...node.data?.imageSettings }, mode: node.data?.mode || 'text-to-image'
                    };
                    const oldPrompt = node.data?.prompt || '';
                    const replacing = node.data?.canvasStyle;
                    const userPrompt = replacing && oldPrompt === replacing.appliedPrompt ? previous.prompt : oldPrompt;
                    const prompt = [applied.prompt, userPrompt && userPrompt !== applied.prompt ? userPrompt : ''].filter(Boolean).join('\n\n');
                    node.data = { ...node.data, prompt, mode: 'text-to-image',
                        canvasStyle: { ...applied, key: item.key, name: item.name, appliedBy: context.userId, previous, appliedPrompt: prompt },
                        imageSettings: { ...node.data?.imageSettings, model: applied.model, quality: applied.quality,
                            resolution: applied.resolution, ratio: applied.aspectRatio, count: applied.count, size: '' }
                    };
                    hooks.setPrompt(nodeId, prompt);
                    hooks.render(nodeId);
                    hooks.save('canvas_style_apply');
                    hooks.notice(`已应用「${item.name}」，尚未开始生成。`, 'info');
                }
            });
        }

        function clear(nodeId) {
            const node = hooks.getNode(nodeId);
            const style = node?.data?.canvasStyle;
            if (!style) return;
            if (node.data.styleJob) { hooks.notice('当前风格任务尚未结束，暂不能移除。', 'warn'); return; }
            if (node.data.prompt === style.appliedPrompt) node.data.prompt = style.previous?.prompt || '';
            node.data.imageSettings = { ...(style.previous?.imageSettings || {}) };
            node.data.mode = style.previous?.mode || 'text-to-image';
            delete node.data.canvasStyle;
            hooks.setPrompt(nodeId, node.data.prompt);
            hooks.render(nodeId);
            hooks.save('canvas_style_remove');
        }

        function contextError() {
            const error = new Error('画布已切换，任务保留在原画布中。');
            error.name = 'AbortError';
            return error;
        }

        async function waitForResult(node, job) {
            if (polling.has(node)) return polling.get(node);
            const operation = (async () => {
                let failures = 0;
                let projectedResult = '';
                for (let attempt = 0; attempt < 100; attempt++) {
                    if (!current(node, job.context)) throw contextError();
                    let result;
                    try {
                        result = await json(`${endpoint}/results`, { ...job.context, nodeId: node.id,
                            moduleId: job.moduleId, batchId: job.batchId, requestId: job.requestId, count: job.count });
                        failures = 0;
                    } catch (error) {
                        if ([401, 403, 404].includes(error.status) || ++failures >= 3) throw error;
                        hooks.status(node.id, 'warn', '结果暂时读取失败，正在重试；不会重新生成。');
                        await new Promise(resolve => window.setTimeout(resolve, 4000 * failures));
                        continue;
                    }
                    if (!current(node, job.context)) throw contextError();
                    if (result.status === 'not_found') {
                        job.state = 'unconfirmed';
                        hooks.save('canvas_style_submission_unknown');
                        throw new Error(job.kind === 'ordinary' || job.input?.roleMediaContext
                            ? '提交尚未确认，请查看生成状态；不会重新发送或扣点。'
                            : '提交尚未确认。点击生成可安全重试原请求，不会重复扣费。');
                    }
                    if (result.submission_unconfirmed || ['unconfirmed', 'uncertain'].includes(result.status)) {
                        job.state = 'review';
                        const message = result.error || '结果待核对，请勿重复提交';
                        hooks.save('canvas_style_submission_unknown');
                        if (!result.activeCount) {
                            if (!result.assets?.length) throw new Error(message);
                            hooks.billing?.(node.id, result.billing || []);
                            const { billing, billingPending, ...available } = result;
                            return { ...available, partial: true, message };
                        }
                    }
                    if (!result.pending) {
                        if (!['succeeded', 'failed', 'cancelled'].includes(result.status)) {
                            job.state = 'review';
                            hooks.save('canvas_style_submission_unknown');
                            throw new Error(result.error || '结果状态待核对，请查询原任务；不会重新生成。');
                        }
                        hooks.billing?.(node.id, result.billing || []);
                        if ((result.billing || []).some(item => item.assetId && item.billing)) {
                            node.data.imageBillingJob = { context: job.context, moduleId: job.moduleId,
                                batchId: job.batchId, requestId: job.requestId, count: job.count,
                                state: billingPending(result.billing) ? 'pending' : 'settled' };
                            if (billingPending(result.billing)) void resumeBilling(node.id);
                        }
                        node.data.generationStatus = result.status;
                        node.data.generationError = result.error || (result.status === 'cancelled' ? '生成已取消，输入和参考已保留。' : null);
                        delete node.data.styleJob;
                        hooks.save('canvas_style_finished');
                        hooks.quoteConsumed?.(node.id);
                        if (!result.assets?.length) throw new Error(node.data.generationError || '生成未交付图片，输入和参考已保留。');
                        const { billing, billingPending: pendingBilling, ...publicResult } = result;
                        return { ...publicResult, partial: result.status !== 'succeeded' || Boolean(result.error),
                            message: result.error ? `已保存 ${result.assets.length} 张图片；${result.error}` : `已生成 ${result.assets.length} 张图片，并保存到资产库。` };
                    }
                    if (job.state !== 'review') job.state = 'running';
                    if (result.assets?.length) {
                        const projection = JSON.stringify([result.status, result.error, result.assets.map(asset => asset.assetId)]);
                        if (projection !== projectedResult) {
                            projectedResult = projection;
                            hooks.billing?.(node.id, result.billing || []);
                            const { billing, billingPending: pendingBilling, ...available } = result;
                            hooks.apply(node.id, job.payload, { ...available, partial: true });
                        }
                    }
                    hooks.status(node.id, result.error ? 'warn' : 'loading', result.error || `${job.kind === 'ordinary' ? '图片' : '风格'}生成中 · 已完成 ${Number(result.completedCount) || 0}/${Number(result.totalCount) || job.count} 张`);
                    await new Promise(resolve => window.setTimeout(resolve, document.hidden ? 15000 : attempt < 5 ? 3000 : 6000));
                }
                throw new Error('任务仍在处理中，状态检查已暂停。点击“查看生成状态”继续，不会重新生成。');
            })();
            polling.set(node, operation);
            try { return await operation; }
            finally { if (polling.get(node) === operation) polling.delete(node); if (current(node, job.context)) hooks.render(node.id); }
        }

        async function generate(payload, resolvedPrompt = payload.prompt) {
            const node = hooks.getNode(payload.nodeId);
            const style = node?.data?.canvasStyle;
            const context = hooks.context();
            if (!style || style.appliedBy !== context.userId) throw new Error('请重新应用此风格后生成。');
            const selectedChannelId = imageChannelFor(payload.settings);
            let job = node.data.styleJob;
            if (job && !sameContext(job.context, context)) throw new Error('此任务属于原项目或视频卡，请返回原画布查看。');
            if (job?.state === 'review' || (job?.input?.roleMediaContext && !job.batchId)) {
                return { ...await waitForResult(node, job), canvasStylePayload: job.payload };
            }
            if (job?.quoteExpiresAt && !job.batchId && Date.parse(job.quoteExpiresAt) <= Date.now()) {
                clearQuote(node.id);
                try {
                    return { ...await waitForResult(node, job), canvasStylePayload: job.payload };
                } catch (error) {
                    if (current(node, context)) hooks.status(node.id, 'warn', '报价已过期；仅查询原请求，未重新提交生成。');
                    throw new Error(`报价已过期；未重新提交生成。${error.message ? ` ${error.message}` : ''}`);
                }
            }
            if (!job) {
                job = { requestId: payload.requestId || crypto.randomUUID(), moduleId: style.moduleId,
                    context: { userId: context.userId, projectId: context.projectId, cardId: context.cardId, documentId: context.documentId },
                    count: style.count, payload, state: 'submitting',
                    input: { ...context, nodeId: node.id, moduleId: style.moduleId,
                        settingsRevision: style.settingsRevision, moduleRevision: style.moduleRevision,
                        ...(selectedChannelId ? { channelId: selectedChannelId } : {}),
                        prompt: resolvedPrompt, ...(payload.promptMentions ? { promptMentions: payload.promptMentions } : {}), referenceImageIds: payload.referenceImageIds || [],
                        settings: { model: style.model, quality: style.quality, resolution: style.resolution,
                            count: style.count, ratio: style.aspectRatio, ...(selectedChannelId ? { channelId: selectedChannelId } : {}) } }
                };
                job.input.requestId = job.requestId;
                roleInput(job.input);
                const snapshot = quoteSnapshot(node.id);
                let quote;
                try {
                    quote = await json('/api/tools/ultimate-canvas/quote', { kind: 'image', project_id: context.projectId,
                        model: style.model, count: style.count, quality: style.quality, resolution: style.resolution,
                        ratio: style.aspectRatio || 'auto', ...(selectedChannelId ? { channelId: selectedChannelId } : {}) });
                } catch (error) {
                    clearQuote(node.id);
                    throw error;
                }
                if (quote?.kind !== 'image' || quote.projectId !== context.projectId || quote.model !== style.model
                    || quote.count !== style.count || typeof quote.actualQuoteRequired !== 'boolean'
                    || !Number.isSafeInteger(quote.revision) || quote.revision !== style.settingsRevision
                    || selectedChannelId && !validImageChannelQuote(quote, selectedChannelId, expectedImageChannelFor(payload.settings))
                    || quote.actualQuoteRequired && (quote.unitCredits !== null || quote.estimatedCredits !== null)
                    || !quoteInputsMatch(node, context, snapshot)) {
                    clearQuote(node.id);
                    throw new Error('风格参数或报价资格已变化，请重新应用风格后重试；未提交生成。');
                }
                if (selectedChannelId) {
                    job.input.channelId = selectedChannelId;
                    job.input.imageChannel = { ...quote.imageChannel };
                    job.input.settings.channelId = selectedChannelId;
                    const history = imageChannelHistory(payload.settings, selectedChannelId, quote.imageChannel);
                    job.payload = { ...payload, settings: { ...payload.settings, ...history } };
                }
                else if (quote.imageChannel) {
                    job.input.channelId = 'original';
                    job.input.imageChannel = { ...quote.imageChannel };
                }
                if (quote.actualQuoteRequired || quote.pricingQuoteRequired) {
                    let actualEntry;
                    try {
                        actualEntry = cachedActualQuote(node.id, snapshot, style.settingsRevision, quote.pricingRevision)
                            || await getActualQuoteEntry(node.id, quote);
                    } catch (error) {
                        clearQuote(node.id);
                        throw error;
                    }
                    const actualQuote = actualEntry.quote;
                    if (actualEntry.kind !== 'style' || !validActualQuote(actualQuote, style.settingsRevision, quote.pricingRevision)
                        || selectedChannelId && !sameImageChannelSnapshot(actualEntry.input.imageChannel, quote.imageChannel)
                        || !quoteInputsMatch(node, context, snapshot)) {
                        clearQuote(node.id);
                        throw new Error('完整报价已失效或参数已变化；本次未提交，请重新获取并确认。');
                    }
                    job.requestId = actualEntry.input.requestId;
                    job.input = actualEntry.input;
                    const maxEstimatedCost = actualQuote.estimatedCredits;
                    showQuote(node.id, actualQuote);
                    let confirmed = false;
                    try {
                        confirmed = await hooks.confirm({ title: '生成图片',
                            message: `本次 ${style.count} 张图片，报价约 ${maxEstimatedCost} 点。`,
                            detail: '确认后按实际费用核对；报价过期或参数变化时不会提交。',
                            confirmLabel: `确认 ${maxEstimatedCost} 点` });
                    } catch (error) {
                        clearQuote(node.id);
                        throw error;
                    }
                    if (!confirmed) {
                        clearQuote(node.id);
                        throw new Error('已取消，未提交风格图片生成。');
                    }
                    if (!validActualQuote(actualQuote, style.settingsRevision, quote.pricingRevision)
                        || !quoteInputsMatch(node, context, snapshot)) {
                        clearQuote(node.id);
                        throw new Error('报价已过期或风格参数已变化；本次未提交，请重新获取并确认。');
                    }
                    Object.assign(job.input, billingQuoteFields(actualQuote));
                    job.quoteExpiresAt = actualQuote.expiresAt;
                } else invalidateQuote(node.id);
                node.data.styleJob = job;
                hooks.render(node.id);
                hooks.save('canvas_style_submit_prepare');
                if (!await hooks.flush('canvas_style_submit_prepare')) {
                    delete node.data.styleJob;
                    clearQuote(node.id);
                    throw new Error('画布尚未保存，未提交生成。请恢复连接后再试。');
                }
                if (job.quoteExpiresAt && Date.parse(job.quoteExpiresAt) <= Date.now()) {
                    delete node.data.styleJob;
                    if (current(node, context)) hooks.save('canvas_style_quote_expired');
                    invalidateQuote(node.id);
                    clearQuote(node.id);
                    throw new Error('本次报价已过期，请重新点击获取报价；未提交生成。');
                }
            }
            if (!current(node, job.context)) throw contextError();
            if (!job.batchId) {
                try {
                    const accepted = await json(`${endpoint}/generate`, job.input);
                    job.batchId = accepted.batchId;
                    job.state = 'running';
                    invalidateQuote(node.id);
                    clearQuote(node.id);
                    if (current(node, job.context)) hooks.save('canvas_style_submitted');
                } catch (error) {
                    invalidateQuote(node.id);
                    clearQuote(node.id);
                    if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) {
                        delete node.data.styleJob;
                    } else job.state = 'unconfirmed';
                    if (current(node, job.context)) hooks.save('canvas_style_submission_error');
                    throw error;
                }
            }
            const result = await waitForResult(node, job);
            return { ...result, canvasStylePayload: job.payload };
        }

        async function generateOrdinary(payload, resolvedPrompt) {
            const node = hooks.getNode(payload.nodeId), context = hooks.context();
            if (!node || node.type !== 'image') throw new Error('图片节点不存在');
            let job = node.data.styleJob;
            if (job) {
                if (job.kind !== 'ordinary' || !sameContext(job.context, context)) throw new Error('请先查询原图片任务');
                return { ...await waitForResult(node, job), canvasStylePayload: job.payload };
            }
            if (payload.referenceImageIds?.length) {
                const params = new URLSearchParams({ projectId: context.projectId, cardId: context.cardId || '', documentId: context.documentId, nodeId: node.id });
                payload.referenceImageIds.forEach(id => params.append('referenceImageId', id));
                const eligibility = await json(`/api/tools/ultimate-canvas/images/generate?${params}`);
                if (!current(node, context)) throw contextError();
                if (!eligibility.durable) {
                    throw new Error('此参考图无法安全恢复生成，未提交；请选择已有持久原件记录的参考图');
                }
            }
            const settings = structuredClone(payload.settings);
            const snapshot = quoteSnapshot(node.id);
            const quote = await json('/api/tools/ultimate-canvas/quote', { kind: 'image', project_id: context.projectId,
                model: settings.model, count: settings.count, quality: settings.quality, resolution: settings.resolution,
                size: settings.size || '1K', ratio: settings.requestedRatio || settings.ratio,
                ...(imageChannelFor(settings) ? { channelId: settings.channelId } : {}) });
            if (imageChannelFor(settings)
                && !validImageChannelQuote(quote, settings.channelId, expectedImageChannelFor(settings))) {
                throw new Error('当前通道报价快照无效；未提交生成，请重新核对。');
            }
            job = { kind: 'ordinary', requestId: crypto.randomUUID(), moduleId: ordinaryModuleId(node, context), count: settings.count,
                context: { userId: context.userId, projectId: context.projectId, cardId: context.cardId, documentId: context.documentId },
                payload, state: 'unconfirmed' };
            job.input = { projectId: context.projectId, cardId: context.cardId, documentId: context.documentId,
                nodeId: node.id, requestId: job.requestId, moduleId: job.moduleId, prompt: resolvedPrompt,
                ...(payload.promptMentions ? { promptMentions: payload.promptMentions } : {}),
                settingsRevision: quote.revision,
                referenceImageIds: payload.referenceImageIds || [], settings: { model: settings.model,
                    quality: settings.quality, resolution: settings.resolution, ratio: settings.requestedRatio || settings.ratio, count: settings.count,
                    ...(imageChannelFor(settings) ? { channelId: settings.channelId } : {}) },
                ...(imageChannelFor(settings) || quote.imageChannel ? { channelId: settings.channelId || 'original', imageChannel: quote.imageChannel } : {}) };
            roleInput(job.input);
            if (quote?.kind !== 'image' || quote.projectId !== context.projectId
                || quote.model !== settings.model || quote.count !== settings.count
                || quote.status !== 'estimate' || quote.chargeEnabled !== false
                || typeof quote.actualQuoteRequired !== 'boolean'
                || !Number.isSafeInteger(quote.revision)
                || quote.actualQuoteRequired && (quote.unitCredits !== null || quote.estimatedCredits !== null)
                || !quote.actualQuoteRequired && !validCredits(quote.estimatedCredits)
                || !quoteInputsMatch(node, context, snapshot)) {
                throw new Error('当前图片报价无效或参数已变化，请重新核对；未提交生成。');
            }
            if (quote.actualQuoteRequired || quote.pricingQuoteRequired) {
                let actualEntry;
                try {
                    actualEntry = cachedActualQuote(node.id, snapshot, quote.revision, quote.pricingRevision)
                        || await getActualQuoteEntry(node.id, quote);
                }
                catch (error) {
                    clearQuote(node.id);
                    throw error;
                }
                const actualQuote = actualEntry.quote;
                if (actualEntry.kind !== 'ordinary') {
                    invalidateQuote(node.id);
                    throw new Error('图片报价与当前节点不匹配；未提交生成。');
                }
                if (!validActualQuote(actualQuote, quote.revision, quote.pricingRevision) || !quoteInputsMatch(node, context, snapshot)) {
                    clearQuote(node.id);
                    throw new Error('完整报价已失效或参数已变化；本次未提交，请重新获取并确认。');
                }
                const maxEstimatedCost = actualQuote.estimatedCredits;
                showQuote(node.id, actualQuote);
                let confirmed = false;
                try {
                    confirmed = await hooks.confirm({ title: '生成图片',
                        message: `本次 ${settings.count} 张图片，报价约 ${maxEstimatedCost} 点。`,
                        detail: '确认后按实际费用核对；报价过期或参数变化时不会提交。',
                        confirmLabel: `确认 ${maxEstimatedCost} 点` });
                } catch (error) {
                    clearQuote(node.id);
                    throw error;
                }
                if (!confirmed) {
                    clearQuote(node.id);
                    throw new Error('已取消，未提交图片生成。');
                }
                if (!validActualQuote(actualQuote, quote.revision, quote.pricingRevision) || !quoteInputsMatch(node, context, snapshot)) {
                    clearQuote(node.id);
                    throw new Error('报价已过期或图片参数已变化；本次未提交，请重新获取并确认。');
                }
                job.requestId = actualEntry.input.requestId;
                job.moduleId = actualEntry.input.moduleId;
                job.input = actualEntry.input;
                Object.assign(job.input, billingQuoteFields(actualQuote));
                job.quoteExpiresAt = actualQuote.expiresAt;
            } else {
                invalidateQuote(node.id);
                if (!await hooks.confirm({ title: '生成图片', message: `本次 ${settings.count} 张图片，预计 ${quote.estimatedCredits} 点。`, confirmLabel: `确认 ${quote.estimatedCredits} 点` })) throw new Error('已取消，未提交图片生成');
                if (!quoteInputsMatch(node, context, snapshot)) throw new Error('图片参数已变化，请重新核对报价；未提交生成。');
                job.input.maxEstimatedCost = quote.estimatedCredits;
            }
            node.data.styleJob = job;
            hooks.save('ordinary_image_before_submit');
            if (!await hooks.flush('ordinary_image_before_submit')) {
                delete node.data.styleJob;
                hooks.save('ordinary_image_not_sent');
                clearQuote(node.id);
                throw new Error('图片请求未发出，画布尚未保存；请先重试保存');
            }
            if (!quoteInputsMatch(node, context, snapshot)) {
                delete node.data.styleJob;
                hooks.save('ordinary_image_quote_invalidated');
                clearQuote(node.id);
                throw new Error('图片参数或画布已变化；本次未提交，请重新确认。');
            }
            if (job.quoteExpiresAt && Date.parse(job.quoteExpiresAt) <= Date.now()) {
                delete node.data.styleJob;
                hooks.save('ordinary_image_quote_expired');
                clearQuote(node.id);
                throw new Error('本次报价已过期，请重新点击获取报价；未提交生成。');
            }
            let accepted;
            try { accepted = await json('/api/tools/ultimate-canvas/images/generate', job.input); }
            catch (error) {
                invalidateQuote(node.id);
                clearQuote(node.id);
                if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) {
                    delete node.data.styleJob;
                    if (current(node, context)) hooks.save('ordinary_image_rejected');
                }
                throw error;
            }
            job.batchId = accepted.batchId; job.state = 'running';
            invalidateQuote(node.id);
            clearQuote(node.id);
            if (current(node, context)) hooks.save('ordinary_image_submitted');
            return { ...await waitForResult(node, job), canvasStylePayload: job.payload };
        }

        async function resume(nodeId) {
            const node = hooks.getNode(nodeId);
            const job = node?.data?.styleJob;
            if (!job || polling.has(node)) return;
            if (!sameContext(job.context, hooks.context())) {
                hooks.status(nodeId, 'warn', '此任务属于原项目、视频卡或账号，请回到原画布查看。');
                return;
            }
            try {
                const result = await waitForResult(node, job);
                if (current(node, job.context)) hooks.apply(nodeId, job.payload, result);
            } catch (error) {
                if (current(node, job.context)) {
                    hooks.status(nodeId, 'warn', error.message || '结果读取失败，可点击查看生成状态重试。');
                    hooks.render(nodeId);
                }
            }
        }

        async function cancelQueued(nodeId) {
            const node = hooks.getNode(nodeId), job = node?.data?.styleJob;
            if (!job || !current(node, job.context) || !hooks.context().writable || job.cancelling) return;
            job.cancelling = true;
            try {
                if (!await hooks.confirm({ title: '取消排队', message: '只取消尚未向供应商请求的排队任务，并释放对应预留。', detail: '已受理、已完成或结果未知的任务继续保留；不是取消供应商任务。', confirmLabel: '取消未受理排队' })) return;
                const result = await json(`${endpoint}/results`, { ...job.context, nodeId: node.id,
                    moduleId: job.moduleId, batchId: job.batchId, requestId: job.requestId, count: job.count, action: 'cancel-queued' });
                if (!current(node, job.context)) return;
                hooks.notice(`${Number(result.cancelled) || 0} 个未受理排队任务已取消。已受理或未知记录仍保留。`, 'info');
                await resume(nodeId);
            } catch (error) { hooks.notice(error.message || '取消未确认，请查询原任务；没有重新生成。', 'warn'); }
            finally { delete job.cancelling; if (current(node, job.context)) hooks.render(nodeId); }
        }

        return { open, clear, generate, generateOrdinary, resume, resumeBilling, cancelQueued,
            prefetchActualQuote, invalidateQuote };
    }

    window.UltimateCanvasStyles = { create, billingQuoteFields };
}());
