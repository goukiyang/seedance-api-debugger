import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import sharp from 'sharp';
import { videoPendingStatusLabel } from '../src/components/generate/video-submission-state';
import { isSeedanceArkModel } from '../src/lib/provider/seedance-models';
import { seedanceLocalReferenceTransport } from '../src/lib/provider/reference-image-transport';
import { buildSeedanceVideoPayload, redactInlineImageTransport } from '../src/lib/provider/jimeng';
import { videoDeliveryStageForTask, videoPlayableAvailableForTask } from '../src/lib/video/delivery-status';
import type { CreateVideoInput } from '../src/types';

async function main() {
  const root = process.cwd();
  const source = readFileSync('src/app/api/tasks/create/route.ts', 'utf8');
  const ast = ts.createSourceFile('route.ts', source, ts.ScriptTarget.Latest, true);
  const branches: ts.IfStatement[] = [];
  const calls: ts.CallExpression[] = [], declarations: ts.VariableDeclaration[] = [], assignments: ts.BinaryExpression[] = [];
  const identifier = (node: ts.Node | undefined, name: string): node is ts.Identifier => Boolean(node && ts.isIdentifier(node) && node.text === name);
  const property = (object: ts.ObjectLiteralExpression, name: string) => {
    const matches = object.properties.filter((item): item is ts.PropertyAssignment => ts.isPropertyAssignment(item)
      && (ts.isIdentifier(item.name) || ts.isStringLiteral(item.name)) && item.name.text === name);
    assert.equal(matches.length, 1, `Expected one ${name} property`);
    return matches[0].initializer;
  };
  function visit(node: ts.Node) {
    if (ts.isIfStatement(node) && node.expression.getText(ast).startsWith("requestedProvider === 'seedance'")
      && node.thenStatement.getText(ast).includes('await seedanceLocalReferenceTransport(')) branches.push(node);
    if (ts.isCallExpression(node)) calls.push(node);
    if (ts.isVariableDeclaration(node)) declarations.push(node);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) assignments.push(node);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.equal(branches.length, 1);
  const branch = branches[0];
  assert.equal(branch.expression.getText(ast), "requestedProvider === 'seedance'", 'Every Seedance caller must prepare its authorized local originals');
  const authorization = source.indexOf('await getAuthorizedReferenceImagesForUse(user, generationReferenceImageIds)');
  assert.ok(authorization > 0 && authorization < branch.pos);
  assert.ok(branch.end < source.indexOf('const task = await tx.videoTask.create('), 'prepare before accepting/freezing a new task');
  const ledger = source.slice(source.indexOf('const providerRequest = await createProviderApiRequest('), source.indexOf('providerRequestId = providerRequest.id;'));
  assert.ok(ledger.length > 0 && !ledger.includes('seedanceReferenceTransport'), 'durable identity must remain URL-based');
  const createCalls = calls.filter(call => identifier(call.expression, 'freezeVideoRetry'));
  assert.equal(createCalls.length, 1);
  const createCall = createCalls[0];
  assert.equal(createCall.arguments.length, 3, 'Freeze request and account before background dispatch');
  assert.equal(createCall.arguments[2].getText(ast), 'api?.admission.ark', 'Use the account already bound to the customer API quote');
  const createOptions = createCall.arguments[1];
  assert.ok(ts.isObjectLiteralExpression(createOptions));
  const frozenInput = property(createOptions, 'input');
  assert.ok(ts.isConditionalExpression(frozenInput));
  const createInput = frozenInput.whenFalse;
  assert.ok(ts.isObjectLiteralExpression(createInput));
  assert.equal(createInput.properties.length, 2);
  for (const [index, name] of Array.from(['providerInput', 'seedanceReferenceTransport'].entries())) {
    const spread = createInput.properties[index];
    assert.ok(ts.isSpreadAssignment(spread) && identifier(spread.expression, name));
  }
  const dispatchCalls = calls.filter(call => identifier(call.expression, 'dispatchFrozenVideoRetry'));
  assert.equal(dispatchCalls.length, 1);
  assert.ok(dispatchCalls[0].pos > createCall.end);
  assert.ok(ts.isArrowFunction(dispatchCalls[0].arguments[2]), 'Preserve the diagnostic callback');
  const sensitiveRecipe = property(createOptions, 'sensitiveRecipe');
  assert.ok(ts.isCallExpression(sensitiveRecipe) && identifier(sensitiveRecipe.expression, 'Boolean')
    && sensitiveRecipe.arguments.length === 1,
  'Private provider logging must follow the validated multiview state, not a browser field');
  for (const variant of ['ordinary', 'rotation', 'groups', 'action']) {
    const options = runInNewContext(`(${createOptions.getText(ast)})`, {
      groupRefs: variant === 'groups' ? [{}] : [], multiviewGeneration: variant === 'rotation' ? {} : null,
      multiviewAction: variant === 'action' ? { action: { origins: ['synthetic-action'] } } : null,
      videoGroups: { origins: ['synthetic-group'] },
      requestedProvider: 'seedance', H3_VIDEO_PROVIDER: 'h3', h3GeneratePayload: null,
      providerInput: {}, seedanceReferenceTransport: {}, referenceVideoDelivery: undefined,
      privateMultiviewOrigins: () => ['synthetic-rotation'],
    });
    assert.equal(options.sensitiveRecipe, variant !== 'ordinary');
    assert.deepEqual(Object.keys(options).sort(), ['provider', 'input', 'sensitiveRecipe', 'referenceVideoDelivery', 'privateOrigins'].sort());
    assert.equal(options.referenceVideoDelivery, undefined, 'Image-only multiview has no local-video delivery plan');
    assert.deepEqual(Array.from(options.privateOrigins), variant === 'ordinary' ? [] : [`synthetic-${variant === 'groups' ? 'group' : variant}`]);
  }
  const retryFile = readFileSync('src/lib/generation-retry/video.ts', 'utf8');
  const retryAst = ts.createSourceFile('retry.ts', retryFile, ts.ScriptTarget.Latest, true);
  const sends: ts.CallExpression[] = [];
  const visitRetry = (node: ts.Node) => {
    if (ts.isCallExpression(node)) sends.push(node);
    ts.forEachChild(node, visitRetry);
  };
  visitRetry(retryAst);
  const send = sends.filter(call => identifier(call.expression, 'createVideoTask'));
  assert.equal(send.length, 1);
  assert.equal(send[0].arguments.length, 3);
  const sendOptions = send[0].arguments[2];
  assert.ok(ts.isObjectLiteralExpression(sendOptions));
  for (const key of ['sensitiveRecipe', 'privateOrigins']) {
    const value = property(sendOptions, key);
    assert.ok(ts.isPropertyAccessExpression(value) && identifier(value.expression, 'frozen') && value.name.text === key);
  }
  assert.ok(sends.some(call => identifier(call.expression, 'markRetrySent') && call.end < send[0].pos));

  for (const name of ['seedanceLocalReferenceTransport', 'seedanceArkLocalReferenceTransport']) {
    const transports = calls.filter(call => identifier(call.expression, name));
    assert.equal(transports.length, 1);
    const call = transports[0];
    assert.ok(call.pos > branch.pos && call.end < branch.end);
    assert.equal(call.arguments.length, 4);
    assert.ok(identifier(call.arguments[1], 'images'));
    assert.ok(identifier(call.arguments[2], 'undefined'));
    assert.ok(identifier(call.arguments[3], 'privateImages'));
  }
  const transportInput = (name: string) => {
    const matches = declarations.filter(node => node.pos > branch.pos && node.end < branch.end && identifier(node.name, name));
    assert.equal(matches.length, 1);
    assert.ok(matches[0].initializer);
    return matches[0].initializer;
  };
  const authorizedReferences = transportInput('images');
  assert.ok(ts.isArrayLiteralExpression(authorizedReferences));
  const personalReference = {}, actionReference = {};
  for (const actionImageForTransport of [null, actionReference]) {
    const references = runInNewContext(`(${authorizedReferences.getText(ast)})`, {
      generationReferenceImages: [personalReference], actionImageForTransport,
    });
    assert.deepEqual(Array.from(references), actionImageForTransport ? [personalReference, actionReference] : [personalReference]);
  }
  const privateReferences = transportInput('privateImages');
  assert.ok(ts.isConditionalExpression(privateReferences) && identifier(privateReferences.condition, 'multiviewSystemReference'));
  assert.ok(ts.isArrayLiteralExpression(privateReferences.whenTrue) && privateReferences.whenTrue.elements.length === 1);
  assert.ok(ts.isArrayLiteralExpression(privateReferences.whenFalse) && privateReferences.whenFalse.elements.length === 0);
  const privateReference = privateReferences.whenTrue.elements[0];
  assert.ok(ts.isObjectLiteralExpression(privateReference) && privateReference.properties.length === 2);
  for (const field of ['mimeType', 'bytes']) {
    const value = property(privateReference, field);
    assert.ok(ts.isPropertyAccessExpression(value) && identifier(value.expression, 'multiviewSystemReference') && value.name.text === field);
  }
  const referenceWrites = assignments.filter(node => identifier(node.left, 'generationReferenceImages'));
  assert.equal(referenceWrites.length, 1);
  const referenceSource = referenceWrites[0].right;
  assert.ok(ts.isConditionalExpression(referenceSource) && ts.isAwaitExpression(referenceSource.whenTrue));
  const authorizedCall = referenceSource.whenTrue.expression;
  assert.ok(ts.isCallExpression(authorizedCall) && identifier(authorizedCall.expression, 'getAuthorizedReferenceImagesForUse')
    && authorizedCall.arguments.length === 2 && identifier(authorizedCall.arguments[0], 'user')
    && identifier(authorizedCall.arguments[1], 'generationReferenceImageIds'));
  assert.ok(ts.isArrayLiteralExpression(referenceSource.whenFalse) && referenceSource.whenFalse.elements.length === 0);
  const referenceMutations = calls.filter(call => ts.isPropertyAccessExpression(call.expression)
    && identifier(call.expression.expression, 'generationReferenceImages') && call.expression.name.text !== 'map');
  assert.equal(referenceMutations.length, 0, 'Private references must not be appended to the authorized personal references');
  const snapshotCalls = calls.filter(call => identifier(call.expression, 'createTaskSnapshot'));
  assert.equal(snapshotCalls.length, 1);
  const snapshotInput = snapshotCalls[0].arguments[0];
  assert.ok(ts.isObjectLiteralExpression(snapshotInput) && identifier(property(snapshotInput, 'input'), 'providerInput'),
    'Transient private inline bytes must not be persisted as the input snapshot');
  const providerInputs = declarations.filter(node => identifier(node.name, 'providerInput'));
  assert.equal(providerInputs.length, 1);
  assert.ok(providerInputs[0].initializer && ts.isObjectLiteralExpression(providerInputs[0].initializer));
  assert.ok(identifier(property(providerInputs[0].initializer, 'reference_image_urls'), 'referenceImageUrls'));
  assert.ok(!providerInputs[0].initializer.getText(ast).includes('multiviewSystemReference'));
  const taskParams = declarations.filter(node => identifier(node.name, 'taskParams'));
  assert.equal(taskParams.length, 1);
  assert.ok(taskParams[0].initializer && ts.isObjectLiteralExpression(taskParams[0].initializer));
  assert.ok(identifier(property(taskParams[0].initializer, 'referenceImageIds'), 'generationReferenceImageIds'));
  const code = ts.transpileModule(`async function prepare() {
    const selectedModel = providerInput.model;
    let seedanceReferenceTransport = {};
    ${branch.getText(ast)}
    return seedanceReferenceTransport;
  }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const folder = mkdtempSync(path.join(os.tmpdir(), 'seedance-original-'));
  mkdirSync(path.join(folder, 'public/uploads/assets'), { recursive: true });
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=', 'base64');
  const guideBytes = await sharp({ create: { width: 2, height: 2, channels: 4,
    background: { r: 64, g: 32, b: 16, alpha: 1 } } }).png().toBuffer();
  const hash = (value: Buffer) => createHash('sha256').update(value).digest('hex');
  const guide = { assetId: 'synthetic-private-guide', referenceImageId: 'synthetic-private-guide-reference',
    sourceUrl: 'https://sd2.youdooart.com/uploads/assets/private-guide-not-a-public-file.png',
    mimeType: 'image/png' as const, bytes: guideBytes, sha256: hash(guideBytes) };
  assert.notEqual(guide.sha256, hash(bytes));
  const local = '/uploads/assets/original.png', url = `https://sd2.youdooart.com${local}`;
  const file = path.join(folder, 'public', local);
  writeFileSync(file, bytes, { flag: 'wx' });
  const asset = { original_url: url, type: 'image', status: 'active', mime_type: 'image/png', file_size: bytes.length };
  const input: CreateVideoInput = { generation_mode: 'all_in_one_reference', prompt: 'synthetic rotation', reference_image_urls: [url], model: 'dreamina-seedance-2-5-260628', client_request_id: 'synthetic-original-request' };
  const before = structuredClone(input);
  let transportCount = 0, networkCalls = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { networkCalls++; throw new Error('Network prohibited in original-transport fixture'); };
  const context: Record<string, any> = {
    Error, isSeedanceArkModel,
    requestedProvider: 'seedance', multiviewGeneration: { presetId: 'multiview-360' }, body: {},
    multiviewSystemReference: null, multiviewAction: null, actionImageForTransport: null,
    cleanSourceMetadata: (value: unknown) => value || {}, requestSource: { source_metadata: {} },
    providerInput: input, requestCallbackUrl: undefined, generationReferenceImages: [{ url, asset }],
    seedanceLocalReferenceTransport: async (...args: Parameters<typeof seedanceLocalReferenceTransport>) => {
      transportCount++;
      assert.deepEqual(Array.from(args[1]), context.actionImageForTransport
        ? [...context.generationReferenceImages, context.actionImageForTransport] : context.generationReferenceImages);
      assert.equal(args[2], undefined);
      assert.equal(args[3]?.length, context.multiviewSystemReference ? 1 : 0);
      if (context.multiviewSystemReference) {
        assert.equal(args[3]![0].mimeType, 'image/png'); assert.equal(args[3]![0].bytes, guideBytes);
      }
      return seedanceLocalReferenceTransport(...args);
    },
    errorJson: (error: string, status: number) => ({ error, status }),
  };
  runInNewContext(code, context);
  const checks: string[] = [];
  checks.push('actual_ast_provider_input_transport_spread_diagnostic_and_validated_multiview_sensitive_flag');
  checks.push('private_bytes_separate_from_authorized_personal_references_and_durable_input_snapshot');
  process.chdir(folder);
  try {
    for (const model of ['dreamina-seedance-2-0-260128', 'dreamina-seedance-2-5-260628']) {
      context.providerInput = { ...input, model };
      const patch = await context.prepare();
      assert.equal(patch.status, undefined, `Preparation must succeed, not hide a VM error: ${patch.error || ''}`);
      const payload = buildSeedanceVideoPayload({ ...context.providerInput, ...patch });
      assert.equal(payload.model, model);
      assert.equal(payload.clientRequestId, input.client_request_id);
      assert.ok(Array.isArray(payload.content));
      const image = payload.content.find((item: { type: string }) => item.type === 'image_url');
      assert.equal(image?.image_url?.url, `data:image/png;base64,${bytes.toString('base64')}`);
      assert.ok(!JSON.stringify(redactInlineImageTransport({ payload })).includes(bytes.toString('base64')));
    }
    assert.deepEqual(input, before); assert.deepEqual(readFileSync(file), bytes);
    checks.push('actual_multiview_branch_both_models_exact_original_bytes_no_url_fetch_or_snapshot_mutation');
    const authorizedBefore = structuredClone(context.generationReferenceImages), guideBefore = Buffer.from(guideBytes);
    context.multiviewSystemReference = guide;
    assert.equal(existsSync(path.join(folder, 'public/uploads/assets/private-guide-not-a-public-file.png')), false);
    for (const model of ['dreamina-seedance-2-0-260128', 'dreamina-seedance-2-5-260628']) {
      context.providerInput = { ...input, model };
      const providerBefore = structuredClone(context.providerInput);
      const patch = await context.prepare();
      assert.equal(patch.status, undefined, `Private preparation must succeed: ${patch.error || ''}`);
      assert.deepEqual(Array.from(patch.reference_image_base64_data), [
        `data:image/png;base64,${bytes.toString('base64')}`, `data:image/png;base64,${guideBytes.toString('base64')}`,
      ]);
      const payload = buildSeedanceVideoPayload({ ...context.providerInput, ...patch });
      assert.equal(payload.model, model); assert.ok(Array.isArray(payload.content));
      const images = payload.content.filter((item: { type: string }) => item.type === 'image_url');
      assert.equal(images.length, 2);
      for (const [index, expected] of Array.from([bytes, guideBytes].entries())) {
        const dataUrl = images[index].image_url.url;
        assert.equal(dataUrl, `data:image/png;base64,${expected.toString('base64')}`);
        assert.equal(hash(Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64')), hash(expected));
      }
      assert.ok(!JSON.stringify(payload).includes(guide.sourceUrl));
      for (const value of [bytes, guideBytes]) assert.ok(!JSON.stringify(redactInlineImageTransport({ payload })).includes(value.toString('base64')));
      assert.deepEqual(context.providerInput, providerBefore);
      assert.deepEqual(context.generationReferenceImages, authorizedBefore);
      assert.deepEqual(context.providerInput.reference_image_urls, [url]);
      assert.ok(!JSON.stringify(context.providerInput).includes(guide.assetId));
      assert.ok(!JSON.stringify(context.providerInput).includes(guide.sourceUrl));
      assert.ok(!JSON.stringify(context.providerInput).includes(guideBytes.toString('base64')));
      assert.deepEqual(guideBytes, guideBefore); assert.equal(hash(guideBytes), guide.sha256);
    }
    assert.equal(networkCalls, 0); assert.deepEqual(input, before); assert.deepEqual(readFileSync(file), bytes);
    checks.push('both_models_personal_image1_then_private_image2_exact_hashes_without_public_guide_file_url_or_network_read');
    context.multiviewSystemReference = null;
    context.multiviewGeneration = null;
    context.body = { multiview_generation: { presetId: 'forged' }, client_name: 'multiview',
      multiviewSystemReference: guide, source_metadata: { protected_module: 'forged' } };
    const called = transportCount;
    const ordinary = await context.prepare();
    assert.equal(transportCount, called + 1, 'Ordinary video must use the same authorized original transport');
    assert.deepEqual(Array.from(ordinary.reference_image_base64_data), [`data:image/png;base64,${bytes.toString('base64')}`]);
    assert.ok(!JSON.stringify(ordinary).includes(guideBytes.toString('base64')), 'Unvalidated browser fields must not add a private reference');
    context.body = { canvas_document_id: 'existing-canvas' };
    assert.ok((await context.prepare()).reference_image_base64_data);
    for (const provider of ['h3', 'ark', 'veo', 'kling']) {
      context.requestedProvider = provider;
      const beforeProvider = transportCount;
      assert.equal(Object.keys(await context.prepare()).length, 0);
      assert.equal(transportCount, beforeProvider, 'Other providers must not invoke Seedance transport');
    }
    checks.push('ordinary_authorized_video_and_existing_canvas_transport_without_private_browser_field_or_other_provider_changes');
    context.requestedProvider = 'seedance'; context.body = {}; context.multiviewGeneration = null;
    const secondLocal = '/uploads/assets/second-original.png', secondUrl = `https://sd2.youdooart.com${secondLocal}`;
    const secondFile = path.join(folder, 'public', secondLocal);
    writeFileSync(secondFile, guideBytes, { flag: 'wx' });
    const second = { url: secondUrl, asset: { ...asset, original_url: secondUrl, file_size: guideBytes.length } };
    const external = 'https://example.invalid/ordinary-external.png';
    const imageUrl = (value: Buffer) => `data:image/png;base64,${value.toString('base64')}`;
    const originals = new Map([[file, hash(bytes)], [secondFile, hash(guideBytes)]]);
    for (const model of ['dreamina-seedance-2-0-260128', 'dreamina-seedance-2-5-260628']) {
      context.generationReferenceImages = [{ url, asset }, second];
      for (const mode of ['all_in_one_reference', 'first_last_frame', 'smart_multi_frame'] as const) {
        context.providerInput = { ...input, model, generation_mode: mode,
          reference_image_urls: [secondUrl, external, url], first_frame_url: secondUrl, last_frame_url: url,
          frame_image_urls: [secondUrl, url, secondUrl] };
        const originalInput = structuredClone(context.providerInput);
        const patch = await context.prepare();
        assert.equal(patch.status, undefined, `Ordinary ${mode} must prepare: ${patch.error || ''}`);
        const payload = buildSeedanceVideoPayload({ ...context.providerInput, ...patch });
        const images = (payload.content as Array<{ type: string; image_url?: { url: string }; role?: string }>)
          .filter(item => item.type === 'image_url');
        const expected = mode === 'all_in_one_reference' ? [imageUrl(guideBytes), external, imageUrl(bytes)]
          : mode === 'first_last_frame' ? [imageUrl(guideBytes), imageUrl(bytes)]
            : [imageUrl(guideBytes), imageUrl(bytes), imageUrl(guideBytes)];
        assert.deepEqual(images.map(item => item.image_url?.url), expected);
        if (mode === 'all_in_one_reference') assert.ok(images.every(item => item.role === 'reference_image'));
        if (mode === 'first_last_frame') assert.deepEqual(images.map(item => item.role), ['first_frame', 'last_frame']);
        assert.equal(payload.clientRequestId, input.client_request_id, 'Inline preparation must preserve the original request identity');
        assert.deepEqual(context.providerInput, originalInput, 'Durable input stays URL-based');
      }
    }
    for (const [originalFile, originalHash] of Array.from(originals)) assert.equal(hash(readFileSync(originalFile)), originalHash);
    checks.push('ordinary_both_models_all_reference_first_last_and_multi_frame_order_original_hashes_external_url_and_request_identity_preserved');
    context.providerInput = { ...input, prompt: 'x'.repeat(8_000_001), reference_image_urls: [url, url, url] };
    context.generationReferenceImages = [{ url, asset }];
    const oversized = await context.prepare();
    assert.equal(oversized.status, 400);
    assert.match(oversized.error, /8MB/, 'The complete compressed request must fit before freezing or dispatch');
    checks.push('ordinary_complete_8mb_limit_rejects_before_freezing_or_dispatch');
    context.providerInput = input;
    context.generationReferenceImages = [];
    assert.equal(Object.keys(await context.prepare()).length, 0, 'no unauthorized filesystem source');
    context.generationReferenceImages = [{ url, asset: { ...asset, status: 'deleted' } }];
    assert.equal(Object.keys(await context.prepare()).length, 0);
    context.generationReferenceImages = [{ url, asset: { ...asset, file_size: bytes.length + 1 } }];
    assert.equal((await context.prepare()).status, 400, 'changed source must reject before provider/freeze');
    context.generationReferenceImages = [{ url, asset: { ...asset, file_size: 30_000_000 } }];
    assert.equal((await context.prepare()).status, 400);
    const outside = path.join(folder, 'outside.png'); writeFileSync(outside, bytes, { flag: 'wx' });
    symlinkSync(outside, path.join(folder, 'public/uploads/assets/escape.png'));
    const escape = 'https://sd2.youdooart.com/uploads/assets/escape.png';
    context.providerInput = { ...input, reference_image_urls: [escape] };
    context.generationReferenceImages = [{ url: escape, asset: { ...asset, original_url: escape } }];
    assert.equal((await context.prepare()).status, 400);
    checks.push('authorized_record_required_deleted_changed_oversize_and_path_escape_guarded');
    assert.equal(networkCalls, 0);
  } finally { process.chdir(root); globalThis.fetch = originalFetch; rmSync(folder, { recursive: true, force: true }); }

  const permissionSource = readFileSync('src/lib/reference-albums/permissions.ts', 'utf8');
  const permissionAst = ts.createSourceFile('permissions.ts', permissionSource, ts.ScriptTarget.Latest, true);
  const permissionFunctions = permissionAst.statements.filter((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node)
    && Boolean(node.name && ['getAuthorizedReferenceImagesForUse', 'uniquePreserveOrder'].includes(node.name.text)));
  assert.equal(permissionFunctions.length, 2);
  const permissionCode = ts.transpileModule(permissionFunctions.map(node => node.getText(permissionAst).replace(/^export\s+/, '')).join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const permissionReads: string[] = [], fixtureUser = { id: 'synthetic-owner' };
  const permissionContext: Record<string, any> = {
    assertCanUseReferenceImage: async (user: unknown, id: string) => {
      assert.equal(user, fixtureUser); permissionReads.push(id);
      if (id === 'denied') throw new Error('synthetic reference denied');
      return { id };
    },
    AuthError: Error,
  };
  runInNewContext(permissionCode, permissionContext);
  const allowed = await permissionContext.getAuthorizedReferenceImagesForUse(fixtureUser, ['second', 'first', 'second']);
  assert.deepEqual(Array.from(allowed, (value: { id: string }) => value.id), ['second', 'first']);
  assert.deepEqual(permissionReads, ['second', 'first']);
  await assert.rejects(permissionContext.getAuthorizedReferenceImagesForUse(fixtureUser, ['first', 'denied', 'second']), /synthetic reference denied/);
  assert.deepEqual(permissionReads, ['second', 'first', 'first', 'denied']);
  checks.push('actual_authorization_entry_checks_each_reference_in_order_and_stops_on_denied_before_transport');

  const assetsSource = readFileSync('src/app/assets/page.tsx', 'utf8');
  const assetsAst = ts.createSourceFile('page.tsx', assetsSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const labelFunctions = assetsAst.statements.filter((node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === 'statusLabel');
  assert.equal(labelFunctions.length, 1);
  const labels: Record<string, any> = { videoPendingStatusLabel };
  runInNewContext(ts.transpileModule(labelFunctions[0].getText(assetsAst), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, labels);
  assert.equal(labels.statusLabel('submission_unknown'), '提交结果待确认');
  for (const [status, label] of Object.entries({ succeeded: '已完成', running: '生成中', submitted: '排队中', failed: '失败', cancelled: '已取消', active: '可用', hidden: '已隐藏', deleted: '已删除' })) {
    assert.equal(labels.statusLabel(status), label);
  }
  assert.equal(labels.statusLabel('unrecognized'), 'unrecognized');
  checks.push('actual_assets_status_label_submission_unknown_translated_existing_labels_preserved');

  for (const task of [
    { local_status: 'submission_unknown' },
    { local_status: 'submission_unknown', result_last_frame_url: '/synthetic/last-frame.png' },
    { local_status: 'submission_unknown', result_video_url: 'h3-internal-output://synthetic' },
    { local_status: 'submission_unknown', result_video_url: 'https://example.invalid/preview.mp4' },
  ]) {
    const originalTask = structuredClone(task);
    const stage = videoDeliveryStageForTask(task);
    assert.equal(stage.key, 'unavailable');
    assert.equal(stage.label, '等待提交确认，暂无可下载视频');
    assert.equal(stage.stableDownloadReady, false);
    assert.equal(stage.previewAvailable, Boolean(task.result_last_frame_url || videoPlayableAvailableForTask(task)));
    assert.deepEqual(task, originalTask, 'Display must not transition unknown tasks or change billing inputs');
  }
  for (const status of ['running', 'submitted']) assert.equal(videoDeliveryStageForTask({ local_status: status }).key, 'generating');
  assert.equal(videoDeliveryStageForTask({ local_status: 'succeeded', public_video_url: '/synthetic/video.mp4' }).key, 'ready');
  assert.equal(videoDeliveryStageForTask({ local_status: 'succeeded', delivery_status: 'failed' }).key, 'failed');
  assert.equal(videoDeliveryStageForTask({ local_status: 'succeeded', local_video_path: '/synthetic/video.mp4' }).key, 'preparing');
  assert.equal(videoDeliveryStageForTask({ local_status: 'succeeded' }).key, 'unavailable');
  checks.push('actual_delivery_unknown_waiting_without_false_generating_and_existing_preview_or_terminal_behavior_preserved');

  const sourcePaths = [
    'scripts/multiview-reference-transport-engineering.ts', 'src/app/api/tasks/create/route.ts',
    'src/app/assets/page.tsx', 'src/lib/video/delivery-status.ts', 'src/lib/provider/reference-image-transport.ts',
    'src/lib/provider/jimeng.ts', 'src/lib/generation-retry/video.ts', 'src/lib/reference-albums/permissions.ts',
    'src/lib/assets/site-url.ts', 'src/types/index.ts', 'scripts/server-runtime.cjs',
  ];
  const sourceSha256 = Object.fromEntries(sourcePaths.map(sourcePath => [sourcePath,
    createHash('sha256').update(readFileSync(sourcePath)).digest('hex')]));
  console.log(JSON.stringify({ completed: true, checks, count: checks.length, sourceSha256,
    productionWrites: 0, generationCalls: 0, billingChanges: 0,
    isolation: { temporaryOriginals: true, originalsRemoved: !existsSync(folder), databaseCalls: 0, networkCalls, providerSubmissions: 0,
      browserCalls: 0, realUploads: 0, productionAccess: false } }));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
