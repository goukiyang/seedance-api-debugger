import { esc, icon } from "./icons.mjs";
import { pickImages } from "./sd2-bridge.mjs?v=3";
import { inspectGlb } from "./generation.mjs";
import { names, roles } from "./routing.mjs";
import { checkerCells, checkerSizes, createUvChecker, defaultCheckerSize, setupUvPreview } from "./uv-preview.mjs?v=2";

const initialView = {
  orbit: "25deg 74deg auto",
  field: 35,
  exposure: 1.05,
  shadow: 0.65,
};
const settingsDefaults = {
  exposure: initialView.exposure, field: initialView.field, shadow: initialView.shadow, spin: false,
  background: "#252730", environment: "solid", skyExposure: 1, skyAngle: 0, grid: false,
  lens: true, tone: "neutral", contrast: 1, vignette: 0, sharpen: 0,
  light: 0, lightColor: "#fff2db", ambient: 1, wire: false, wireColor: "#171717",
  uvWire: true, uvChecker: false, uvCheckerSize: defaultCheckerSize,
};
const presetKey = "formlab-preview-settings-v1";
const control = (key, label, min, max, step, value, suffix = "") =>
  '<label class="preview-range"><span>' +
  label +
  "</span><output>" +
  value +
  suffix +
  "</output>" +
  '<input type="range" data-preview-setting="' +
  key +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '" value="' +
  value +
  '" aria-label="' +
  label +
  '" data-suffix="' +
  suffix +
  '"></label>';
const card = (title, glyph, body, open = false) =>
  '<details class="preview-card"' +
  (open ? " open" : "") +
  "><summary>" +
  icon(glyph, 17) +
  "<strong>" +
  title +
  "</strong>" +
  icon("down", 14) +
  '</summary><div class="preview-card-body">' +
  body +
  "</div></details>";
const button = (key, label, glyph) =>
  '<button type="button" data-preview="' +
  key +
  '">' +
  icon(glyph, 15) +
  label +
  "</button>";
const toggle = (key, label) => '<label class="preview-check"><input type="checkbox" data-preview-setting="' +
  key + '"> ' + label + '</label>';
const color = (key, label) => '<label class="preview-color"><span>' + label +
  '</span><input type="color" aria-label="' + label + '" data-preview-setting="' + key + '"></label>';
const select = (key, label, choices) => '<label class="preview-material-choice"><span>' + label +
  '</span><select aria-label="' + label + '" data-preview-setting="' + key + '">' +
  choices.map(([value, name]) => '<option value="' + value + '">' + name + '</option>').join("") +
  '</select></label>';
const line = (label, value) =>
  "<div><dt>" + label + "</dt><dd>" + esc(value) + "</dd></div>";
const toLinear = (v) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const toHex = (v) =>
  Math.round(
    255 *
      Math.min(
        1,
        Math.max(
          0,
          v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055,
        ),
      ),
  )
    .toString(16)
    .padStart(2, "0");
const slots = {
  front: "0deg 90deg auto",
  side: "90deg 90deg auto",
  back: "180deg 90deg auto",
};
const viewModes = [
  ["white", "白模"],
  ["texture", "纹理"],
  ["normal", "法线"],
];
const diagnosticModes = [
  ["albedo", "反照率"], ["roughness", "粗糙度"], ["metalness", "金属度"], ["checker", "棋盘格"],
];
const lightingModes = [
  ["unlit", "无光照"],
  ["pbr", "PBR"],
];
const modeButtons = (setting, options, selected) =>
  options
    .map(
      ([value, label]) =>
        '<button type="button" data-preview="' +
        setting +
        '" data-value="' +
        value +
        '" aria-pressed="' +
        (value === selected) +
        '" disabled>' +
        (setting === "view-mode"
          ? '<span class="preview-mode-icon" aria-hidden="true"></span>'
          : "") +
        label +
        "</button>",
    )
    .join("");

function assemblyControls(assembly, demo) {
  return card(
    "3D 图层",
    "stack",
    '<fieldset class="preview-assembly" disabled><legend class="preview-visually-hidden">组装图层</legend>' +
    '<div class="preview-assembly-modes" role="group" aria-label="组装查看方式">' +
    '<button type="button" data-preview="assembly-view" data-part-mode="all" aria-pressed="true">组合查看</button>' +
    '<button type="button" data-preview="assembly-view" data-part-mode="part" aria-pressed="false">部件查看</button>' +
    '</div><div class="preview-layer-actions"><span data-layer-count aria-live="polite"></span>' +
    '<button type="button" data-preview="show-all-layers">全部显示</button>' +
    '<button type="button" data-preview="hide-all-layers">全部隐藏</button></div>' +
    '<ul class="preview-assembly-list" aria-label="部件图层">' +
    assembly.components.map((part, index) => (
      '<li class="preview-layer"><button type="button" class="preview-layer-focus" data-preview="assembly-part" ' +
      'data-part-index="' + index + '" aria-pressed="false">' +
      icon("cube", 15) + '<span><strong>' + esc(part.name) + '</strong>' +
      (demo ? '' : '<small>' + esc(part.views.map((v) => roles[v]).join(' · ')) +
        (part.views.some((v) => v === 'front' || v === 'back') && part.views.some((v) => v === 'left' || v === 'right')
          ? '' : ' · 位置估算') + '</small>') + '</span></button>' +
      '<button type="button" class="preview-layer-toggle" role="switch" data-preview="toggle-layer" ' +
      'data-layer-index="' + index + '" aria-label="' + esc('显示 ' + part.name + ' 图层') + '" aria-checked="true">' +
      '<span class="layer-eye-open">' + icon("eye", 16) + '</span>' +
      '<span class="layer-eye-closed">' + icon("eye-off", 16) + '</span></button></li>'
    )).join("") + '</ul>' +
    (demo ? '' : '<p class="preview-assembly-note">' +
      (assembly.reference ? '以原画和整体模型对齐' : '以原画选区对齐') + '</p>') +
    '</fieldset>',
    true,
  );
}

function layout(model, mode, lighting, tuanjie) {
  return (
    '<div class="preview-workspace"><section class="preview-stage" aria-label="实时 3D 预览">' +
    '<model-viewer camera-controls touch-action="pan-y" interaction-prompt="none" alt="' +
    esc(model.name) +
    '" camera-orbit="' +
    initialView.orbit +
    '" field-of-view="' +
    initialView.field +
    'deg" exposure="' +
    initialView.exposure +
    '" shadow-intensity="' +
    initialView.shadow +
    '"></model-viewer>' +
    '<div class="preview-vignette" aria-hidden="true"></div>' +
    '<svg class="preview-filter" width="0" height="0" aria-hidden="true"><filter id="formlab-preview-sharpen" color-interpolation-filters="sRGB"><feConvolveMatrix order="3" preserveAlpha="true"></feConvolveMatrix></filter></svg>' +
    '<section class="preview-uv" aria-label="UV0 二维检查器" hidden><header><strong>UV0</strong>' +
    button("reset-uv", "复位 UV", "fit") + '</header><canvas tabindex="0" aria-label="UV 贴图和线框"></canvas><p class="preview-uv-note" role="status"></p></section>' +
    '<div class="preview-stage-message" role="status">正在载入模型</div>' +
    (model.assembly ? '<p class="preview-layers-empty" data-layers-empty role="status" hidden>图层已全部隐藏</p>' : '') +
    '<div class="preview-view-tools"><div class="preview-display-modes" role="group" aria-label="显示模式">' +
    modeButtons("view-mode", viewModes, mode) +
    '</div><div class="preview-camera-tools" role="group" aria-label="快速视角">' +
    '<button type="button" data-preview="front">正面</button><button type="button" data-preview="side">侧面</button>' +
    '<button type="button" data-preview="back">背面</button>' +
    button("reset-view", "重置视角", "fit") +
    "</div></div>" +
    '</section><aside class="preview-rail preview-left" aria-label="模型与显示">' +
    card(
      "模型信息",
      "cube",
      '<label class="preview-material-choice" data-model-list hidden>' +
        '<span>当前模型</span><select data-preview="model-choice" aria-label="当前模型"></select></label>' +
        '<div class="preview-subject"><strong>' +
        esc(model.name) +
        '</strong><small>' + (model.assembly ? '组合 GLB' : (model.format || "glb").toUpperCase()) +
        '</small></div><dl class="preview-info"></dl>' +
        '<div data-preview-animations hidden><label class="preview-material-choice"><span>动画</span>' +
        '<select data-preview="animation-choice"></select></label>' + button("toggle-animation", "播放 / 暂停", "play") + '</div>',
      true,
    ) +
    (model.assembly ? assemblyControls(model.assembly, model.demo) : "") +
    card(
      "预览参数",
      "sliders",
      '<div class="preview-small-actions">' + button("save-defaults", "设为默认", "check") +
        button("restore-defaults", "恢复默认", "undo") + '</div>' +
        '<div class="preview-lighting" role="group" aria-label="视口布局">' +
        modeButtons("viewport", [["3d", "3D"], ["split", "3D + UV"], ["uv", "UV"]], "3d") + '</div>' +
        toggle("uvWire", "叠加 UV 线框") + toggle("uvChecker", "UV 棋盘底图") +
        '<div data-checker-size hidden>' +
        control("uvCheckerSize", "方格大小", 1, checkerSizes.length, 1, defaultCheckerSize) + '</div>',
      true,
    ) +
    card("环境与灯光", "wand",
      select("environment", "天空盒", [["solid", "纯色"], ["softbox", "棚拍 HDRI"], ["studio", "工作室 HDRI"], ["outdoor", "室外 HDRI"],
        ["night", "夜晚 HDRI"], ["custom", "自定义天空盒"]]) +
      color("background", "纯色背景") +
      button("pick-sky", "从素材库选择天空图", "image") +
      '<label class="preview-material-choice"><span>本地 HDR 天空盒</span><input type="file" data-preview-environment accept=".hdr"></label>' +
      control("skyExposure", "背景曝光", 0.1, 3, 0.05, 1) +
      control("skyAngle", "天空盒旋转", 0, 360, 1, 0, "°") + toggle("grid", "地面网格") +
      control("light", "主灯强度", 0, 6, 0.05, 0) + color("lightColor", "灯光颜色") +
      control("ambient", "环境光", 0, 3, 0.05, 1) + control("shadow", "阴影", 0, 1, 0.05, initialView.shadow),
    ) +
    card("摄像机与后处理", "sliders",
      control("field", "视场角", 15, 100, 1, initialView.field, "°") + toggle("spin", "自动旋转") +
      toggle("lens", "启用后处理") +
      select("tone", "色调模式", [["neutral", "Neutral"], ["aces", "ACES"], ["agx", "AgX"], ["linear", "Standard"]]) +
      control("exposure", "曝光", 0.1, 3, 0.05, initialView.exposure) +
      control("contrast", "对比度", 0.4, 2, 0.05, 1) +
      control("vignette", "暗角", 0, 1, 0.05, 0) + control("sharpen", "锐化", 0, 1, 0.05, 0),
    ) +
    '</aside><aside class="preview-rail preview-right" aria-label="材质与导出">' +
    card(
      "材质",
      "wand",
      '<fieldset class="preview-material" disabled><legend class="preview-visually-hidden">实时材质</legend>' +
        '<label class="preview-material-choice"><span>材质</span><select data-preview="material-choice" aria-label="材质"></select></label>' +
        '<div class="preview-sphere"><model-viewer data-material-sphere loading="eager" ' +
        'interaction-prompt="none" camera-orbit="25deg 76deg auto" field-of-view="28deg" ' +
        'alt="当前材质的材质球"></model-viewer></div>' +
        '<div class="preview-lighting" role="group" aria-label="纹理和材质球光照">' +
        modeButtons("lighting", lightingModes, lighting) +
        "</div>" +
        '<label class="preview-color"><span>基色</span><input type="color" aria-label="基色" data-preview-setting="base"></label>' +
        control("rough", "粗糙度", 0, 1, 0.01, 1) +
        control("metal", "金属度", 0, 1, 0.01, 0) +
        button("reset-material", "恢复原材质", "undo") +
        '</fieldset><p class="preview-material-note" hidden>这个模型没有可编辑材质。</p>',
      true,
    ) +
    card("材质通道与线框", "views",
      '<div class="preview-lighting preview-channel-grid" role="group" aria-label="检查通道">' +
        modeButtons("view-mode", diagnosticModes, mode) + '</div>' +
        toggle("wire", "叠加模型线框") + color("wireColor", "线框颜色"),
      true,
    ) +
    card("模型处理", "stack",
      '<div class="preview-processing">' + button("import-model", "导入模型", "upload") +
        button("process-views", "三视图", "views") + button("process-split", "图片拆件", "lasso") +
        button("generate-model", "从原画生成 3D", "wand") +
        button("process-texture", "重新生成贴图", "image") + button("process-uv", "智能 UV", "views") +
        button("process-rig", "自动绑骨", "cube") + button("process-decimate", "重拓扑与减面", "sliders") +
        button("process-convert", "转换为 FBX", "download") + button("process-assembly", "对齐与组装", "stack") +
        button("process-smooth", "自动平滑组", "wand") +
        button("process-member-3d", "站内 3D 演练", "cube") +
        button("texture-tools", "贴图处理", "image") + '</div><div data-preview-process-status></div>',
    ) +
    card(
      "导出",
      "download",
      '<button type="button" class="preview-export-main" data-action="export-model">' +
        icon("download", 16) +
        (model.smoothedFrom ? "下载平滑 GLB" : model.assembly ? "下载组合 GLB" : "下载原始 " + (model.format || "glb").toUpperCase()) + "</button>" +
        (tuanjie ? button("send-tuanjie", "发送到团结引擎", "upload") +
          '<p class="preview-note" role="status" data-tuanjie-status hidden></p>' : '') +
        button("save-image", "保存预览 PNG", "image") +
        button("save-uv", "导出 UV 检查图", "image"),
    ) +
    "</aside></div>"
  );
}

export function setupModelPreview(area, api) {
  let current,
    controller,
    objectURL,
    viewer,
    display,
    uv,
    customSky,
    originals = [],
    materialIndex = 0;
  const openCards = new Map();
  const uvChecker = createUvChecker();
  const activeChecker = () => settings.uvChecker ? uvChecker(settings.uvCheckerSize) : null;
  let mode = "texture";
  let lighting = "pbr";
  let defaults = {};
  try { defaults = JSON.parse(localStorage.getItem(presetKey)) || {}; } catch {}
  let settings = { ...settingsDefaults, ...defaults };
  let viewport = "3d";
  let partIndex = null;
  let lastPart = 0;
  let hiddenLayers = new Set();
  let assemblyCamera;
  let partRadius;
  const cardTitle = (el) => el.querySelector("summary strong").textContent;
  const get = (selector) => area.querySelector(selector);
  const selectedMaterial = () => originals[materialIndex]?.pbr;
  function clear(remember = false) {
    if (remember && viewer) for (const el of area.querySelectorAll("details.preview-card"))
      openCards.set(cardTitle(el), el.open);
    controller?.abort();
    uv?.dispose();
    uv = null;
    if (customSky) URL.revokeObjectURL(customSky.split("#")[0]);
    customSky = null;
    if (settings.environment === "custom") settings.environment = "solid";
    display?.dispose();
    display = null;
    area.replaceChildren();
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = null;
    viewer = null;
    current = null;
    originals = [];
    materialIndex = 0;
    partIndex = null;
    lastPart = 0;
    hiddenLayers = new Set();
    assemblyCamera = null;
    partRadius = null;
  }
  function updateModelChoice(model, models) {
    const label = get("[data-model-list]"),
      select = label.querySelector("select");
    label.hidden = models.length < 2;
    const options = models
      .map(
        (m) => '<option value="' + esc(m.id) + '">' + esc(m.name) + "</option>",
      )
      .join("");
    if (select._options !== options) {
      select.innerHTML = options;
      select._options = options;
    }
    select.value = model.id;
  }
  function stats(model) {
    const s = model.stats;
    const fields = [
      [
        "来源",
        model.demo
          ? "内置示例"
          : names[model.source] || model.source || "项目模型",
      ],
      ["三角面", s?.faces?.toLocaleString() ?? "—"],
      ["顶点", s?.vertices?.toLocaleString() ?? "—"],
      ["网格", s?.meshes?.toLocaleString() ?? "—"],
      ["UV", s?.uv ?? "—"],
      ["材质", s?.materials?.toLocaleString() ?? "—"],
      ["贴图", s?.textures?.toLocaleString() ?? "—"],
      ...(s?.skins ? [["骨架", s.skins]] : []),
      ...(model.assembly ? [["部件", model.assembly.components.length]] : []),
    ];
    const html = fields.map(([label, value]) => line(label, value)).join("");
    const el = get(".preview-info");
    if (el._fields !== html) {
      el.innerHTML = html;
      el._fields = html;
    }
  }
  function displayValue(input) {
    const output = input.closest("label")?.querySelector("output");
    if (output) output.value = input.dataset.previewSetting === "uvCheckerSize"
      ? checkerCells(input.valueAsNumber) + " × " + checkerCells(input.valueAsNumber)
      : input.value + input.dataset.suffix;
  }
  function setField(key, value) {
    const input = get('[data-preview-setting="' + key + '"]');
    if (input.type === "checkbox") input.checked = !!value;
    else input.value = value;
    displayValue(input);
  }
  function reflectMaterial() {
    const mat = selectedMaterial();
    if (!mat) return;
    setField("base", "#" + mat.baseColorFactor.slice(0, 3).map(toHex).join(""));
    setField("rough", mat.roughnessFactor ?? 1);
    setField("metal", mat.metallicFactor ?? 0);
  }
  function refreshDisplay() {
    const pattern = activeChecker();
    const activeMode = pattern ? "checker" : mode;
    get("[data-checker-size]").hidden = !pattern;
    for (const choice of area.querySelectorAll('button[data-preview="view-mode"]'))
      choice.setAttribute("aria-pressed", choice.dataset.value === activeMode);
    display?.update(activeMode, lighting, selectedMaterial(), pattern);
    viewer.shadowIntensity =
      !["white", "texture"].includes(activeMode) || (activeMode === "texture" && lighting === "unlit")
        ? 0
        : settings.shadow;
    refreshUv();
  }
  function refreshUv() {
    if (viewport === "3d" || !display || !uv) return;
    const result = uv.set(display.meshes(), mode, display.nativeMaterial(selectedMaterial()), settings.uvWire, activeChecker());
    get(".preview-uv-note").textContent = !result.available ? "当前可见网格没有 UV0" :
      result.sampled ? "高面数模型 · 采样显示 UV 线框" : result.texture ? "UV0 · 贴图" : "UV0 · 棋盘底图";
  }
  function switchViewport(value) {
    viewport = value;
    const stage = get(".preview-stage");
    stage.dataset.viewport = value;
    get(".preview-uv").hidden = value === "3d";
    for (const el of area.querySelectorAll('[data-preview="viewport"]'))
      el.setAttribute("aria-pressed", el.dataset.value === value);
    get('[data-preview="save-image"]').disabled = value === "uv" || !display;
    refreshUv();
  }
  function applySettings() {
    const stage = get(".preview-stage");
    const environment = ["softbox", "studio", "outdoor", "night"].includes(settings.environment)
      ? new URL("./assets/preview-environments/" + settings.environment + ".hdr", import.meta.url).href
      : settings.environment === "custom" ? customSky : null;
    viewer.environmentImage = environment;
    viewer.skyboxImage = environment;
    viewer.toneMapping = settings.lens ? settings.tone : "none";
    viewer.exposure = settings.lens ? settings.exposure : 1;
    viewer.fieldOfView = settings.field + "deg";
    viewer.autoRotate = settings.spin;
    const background = settings.background || settingsDefaults.background;
    stage.style.background = environment ? background : "#" + background.slice(1).match(/../g)
      .map((value) => toHex(toLinear(parseInt(value, 16) / 255) * settings.skyExposure)).join("");
    const amount = settings.lens ? settings.sharpen : 0;
    get(".preview-filter feConvolveMatrix").setAttribute("kernelMatrix",
      "0 " + -amount + " 0 " + -amount + " " + (1 + 4 * amount) + " " + -amount + " 0 " + -amount + " 0");
    viewer.style.filter = settings.lens ? "contrast(" + settings.contrast + ")" +
      (amount ? " url(#formlab-preview-sharpen)" : "") : "";
    get(".preview-vignette").style.opacity = settings.lens ? settings.vignette : 0;
    display?.settings(settings);
    viewer.shadowIntensity = !["white", "texture"].includes(mode) || (mode === "texture" && lighting === "unlit") ? 0 : settings.shadow;
  }
  function processStatus(model) {
    const el = get("[data-preview-process-status]");
    const job = api.processStatus?.(model);
    if (!job) { el.replaceChildren(); el._markup = ""; return; }
    const state = { queued: "排队中", submitting: "正在提交", running: "处理中", paused: "已暂停",
      failed: "处理失败", uncertain: "提交待核对", done: "处理完成" }[job.state] || job.state;
    const html = '<p class="preview-note" role="status">' + esc(job.name + ' · ' + state +
      (job.state === "running" ? " " + (job.progress || 0) + "%" : "") + (job.error ? " · " + job.error : "")) + '</p>' +
      (job.state === "done" ? button("process-result", "打开结果", "cube") : "");
    if (el._markup !== html) { el.innerHTML = html; el._markup = html; }
  }
  function reflectLayers() {
    const total = current.assembly.components.length;
    const solo = partIndex !== null;
    display.showLayers(partIndex, hiddenLayers);
    const shown = total - hiddenLayers.size;
    get("[data-layer-count]").textContent = solo ? "单独查看" : "显示 " + shown + " / " + total;
    get("[data-layers-empty]").hidden = solo || shown > 0;
    get('[data-preview="show-all-layers"]').disabled = !solo && shown === total;
    get('[data-preview="hide-all-layers"]').disabled = !solo && shown === 0;
    for (const button of area.querySelectorAll("[data-layer-index]")) {
      const index = Number(button.dataset.layerIndex);
      const visible = !hiddenLayers.has(index);
      button.setAttribute("aria-checked", visible);
      button.title = (visible ? "隐藏" : "显示") + current.assembly.components[index].name;
      button.closest(".preview-layer").classList.toggle("is-hidden", !visible);
    }
    for (const button of area.querySelectorAll("[data-part-mode]"))
      button.setAttribute("aria-pressed", button.dataset.partMode === (solo ? "part" : "all"));
    for (const button of area.querySelectorAll("[data-part-index]"))
      button.setAttribute("aria-pressed", partIndex === Number(button.dataset.partIndex));
    refreshUv();
  }
  function viewAssembly(index, reset = false) {
    const parts = current?.assembly?.components;
    if (!display || !parts) return;
    const part = index === null ? null : parts[index];
    if (index !== null && !part) return;
    if (part && partIndex === null) {
      const { theta, phi, radius } = viewer.getCameraOrbit();
      const { x, y, z } = viewer.getCameraTarget();
      assemblyCamera = {
        orbit: theta + "rad " + phi + "rad " + radius + "m",
        target: x + "m " + y + "m " + z + "m",
      };
    }
    partIndex = index;
    if (part) {
      lastPart = index;
      viewer.cameraTarget = part.center.map((v) => v + "m").join(" ");
      const { theta, phi } = viewer.getCameraOrbit();
      const size = Math.hypot(...part.size);
      const radius = size / (2 * Math.tan(viewer.getFieldOfView() * Math.PI / 360)) * 1.18;
      partRadius = Math.max(radius, 0.001) + "m";
      viewer.minCameraOrbit = "auto auto 0m";
      viewer.cameraOrbit = (reset ? "25deg 74deg" : theta + "rad " + phi + "rad") + " " + partRadius;
    } else if (assemblyCamera) {
      partRadius = null;
      viewer.cameraTarget = assemblyCamera.target;
      viewer.minCameraOrbit = "auto auto auto";
      viewer.cameraOrbit = assemblyCamera.orbit;
      assemblyCamera = null;
    }
    reflectLayers();
  }
  function ready(el, createModelDisplay, signal) {
    display = createModelDisplay(el, current.assembly?.components);
    applySettings();
    originals = (el.model?.materials || []).map((m, index) => {
      const pbr = m.pbrMetallicRoughness;
      return {
        label: m.name || "材质 " + (index + 1),
        pbr,
        base: [...pbr.baseColorFactor],
        rough: pbr.roughnessFactor ?? 1,
        metal: pbr.metallicFactor ?? 0,
      };
    });
    get('[data-preview="material-choice"]').innerHTML = originals
      .map(
        (m, index) =>
          '<option value="' + index + '">' + esc(m.label) + "</option>",
      )
      .join("");
    get(".preview-material").disabled = !originals.length;
    get(".preview-material-note").hidden = !!originals.length;
    const animations = el.availableAnimations || [];
    get("[data-preview-animations]").hidden = !animations.length;
    get('[data-preview="animation-choice"]').innerHTML = animations.map((name) =>
      '<option>' + esc(name) + '</option>').join("");
    reflectMaterial();
    const sphere = get("[data-material-sphere]");
    sphere.addEventListener(
      "load",
      () => {
        display.setSphere(sphere);
        refreshDisplay();
      },
      { once: true, signal },
    );
    if (originals.length)
      sphere.src = new URL(
        "./assets/material-sphere.glb",
        import.meta.url,
      ).href;
    area
      .querySelectorAll("button[data-value]")
      .forEach((button) => (button.disabled = false));
    refreshDisplay();
    get(".preview-stage-message").hidden = true;
    get(".preview-stage").dataset.state = "ready";
    get('[data-preview="save-image"]').disabled = viewport === "uv";
    if (current.assembly) {
      get(".preview-assembly").disabled = false;
      reflectLayers();
    }
  }
  async function show(model, models, force = false) {
    if (
      current === model &&
      area.firstElementChild &&
      !force
    ) {
      if (model) {
        stats(model);
        updateModelChoice(model, models);
        processStatus(model);
      }
      return;
    }
    clear(true);
    current = model;
    if (!model) {
      area.innerHTML =
        '<div class="empty preview-empty">' +
        icon("cube", 42) +
        "<strong>等待生成模型</strong><small>从节点画布选择一个模型结果。</small></div>";
      return;
    }
    if (Array.isArray(model.assembly?.hiddenLayers))
      hiddenLayers = new Set(model.assembly.hiddenLayers.filter((index) =>
        Number.isInteger(index) && index >= 0 && index < model.assembly.components.length,
      ));
    area.innerHTML = layout(model, mode, lighting, !!api.sendTuanjie);
    updateModelChoice(model, models);
    area
      .querySelectorAll("details.preview-card")
      .forEach((el) => {
        if (openCards.has(cardTitle(el))) el.open = openCards.get(cardTitle(el));
      });
    const el = (viewer = get(".preview-stage model-viewer"));
    uv = setupUvPreview(get(".preview-uv canvas"));
    for (const [key, value] of Object.entries(settings)) {
      if (Object.hasOwn(settingsDefaults, key)) setField(key, value);
    }
    switchViewport(viewport);
    applySettings();
    processStatus(model);
    const ticket = (controller = new AbortController());
    const live = () => viewer === el && !ticket.signal.aborted;
    const fail = (err) => {
      if (!live()) return;
      const msg = get(".preview-stage-message");
      msg.hidden = false;
      msg.innerHTML =
        "<strong>" +
        esc(err.message) +
        "</strong>" +
        button("retry-load", "重新载入", "refresh");
      get(".preview-stage").dataset.state = "error";
      get(".preview-material").disabled = true;
      get('[data-preview="save-image"]').disabled = true;
    };
    stats(model);
    get('[data-preview="save-image"]').disabled = true;
    try {
      const [{ createModelDisplay }, r] = await Promise.all([
        import("./model-display.mjs?v=2"),
        fetch(model.src, { signal: ticket.signal }),
      ]);
      if (!r.ok) throw Error("模型文件读取失败");
      let blob = await r.blob();
      if (model.format === "fbx") {
        const { fbxPreviewBlob } = await import("./fbx-preview.mjs");
        blob = await fbxPreviewBlob(blob);
      }
      if (!live()) return;
      if (!model.stats || model.stats.vertices == null) {
        const checked = inspectGlb(await blob.arrayBuffer()).stats;
        if (live()) model.stats = { ...model.stats, ...checked };
      }
      if (!live()) return;
      stats(model);
      objectURL = URL.createObjectURL(blob);
      el.addEventListener(
        "load",
        () => ready(el, createModelDisplay, ticket.signal),
        {
          once: true,
          signal: ticket.signal,
        },
      );
      el.addEventListener("error", () => fail(Error("浏览器无法预览此模型")), {
        once: true,
        signal: ticket.signal,
      });
      el.src = objectURL;
    } catch (err) {
      fail(err);
    }
  }
  area.addEventListener("input", (e) => {
    const input = e.target;
    const key = input.dataset.previewSetting;
    if (!key || !viewer) return;
    const value = input.valueAsNumber;
    displayValue(input);
    if (Object.hasOwn(settingsDefaults, key)) {
      settings[key] = input.type === "checkbox" ? input.checked : input.type === "range" ? value : input.value;
      if (key === "uvChecker" || key === "uvCheckerSize") refreshDisplay();
      else if (key === "uvWire") refreshUv();
      else applySettings();
      return;
    }
    const mat = selectedMaterial();
    if (!mat) return;
    if (key === "rough") mat.setRoughnessFactor(value);
    if (key === "metal") mat.setMetallicFactor(value);
    if (key === "base") {
      const rgb = input.value
        .slice(1)
        .match(/../g)
        .map((v) => toLinear(parseInt(v, 16) / 255));
      mat.setBaseColorFactor([...rgb, mat.baseColorFactor[3]]);
    }
    if (key === "base" || key === "rough" || key === "metal") refreshDisplay();
  });
  async function setCustomSky(file, trigger) {
    const hdr = /\.hdr$/i.test(file.name);
    if (file.size > 12_000_000) throw Error("天空盒图片需小于 12 MB");
    if (hdr) {
      const header = await file.slice(0, 100).text();
      if (!/^#\?(RADIANCE|RGBE)/.test(header)) throw Error("无法识别 HDR 天空盒");
    } else (await createImageBitmap(file)).close();
    if (!trigger.isConnected) return;
    if (customSky) URL.revokeObjectURL(customSky.split("#")[0]);
    customSky = URL.createObjectURL(file) + (hdr ? "#.hdr" : "");
    settings.environment = "custom";
    setField("environment", "custom");
    applySettings();
  }
  area.addEventListener("change", async (e) => {
    const el = e.target;
    if (el.hasAttribute("data-preview-environment") && el.files[0]) {
      const file = el.files[0];
      try { await setCustomSky(file, el); } catch (error) { api.notice(error.message); }
      return;
    }
    if (el.dataset.preview === "model-choice") api.selectModel(el.value);
    if (el.dataset.preview === "animation-choice") viewer.animationName = el.value;
    if (el.dataset.preview === "material-choice") {
      materialIndex = Number(el.value);
      reflectMaterial();
      refreshDisplay();
    }
  });
  area.addEventListener("click", async (e) => {
    const button = e.target.closest("button[data-preview]");
    const action = button?.dataset.preview;
    if (!action || !viewer) return;
    if (action === "viewport") return switchViewport(button.dataset.value);
    if (action === "pick-sky") {
      button.disabled = true;
      try {
        const [file] = await pickImages(false, "sky");
        if (file) await setCustomSky(file, button);
      } catch (error) { api.notice(error.message); }
      finally { button.disabled = false; }
      return;
    }
    if (action === "reset-uv") return uv.reset();
    if (action === "save-uv") {
      if (viewport === "3d") switchViewport("uv");
      if (!display?.meshes().some(([mesh]) => mesh.geometry.getAttribute("uv"))) return api.notice("没有可导出的 UV");
      const name = current.name;
      uv.export((blob) => blob && api.save(blob, name + "-UV.png"));
      return;
    }
    if (action === "save-defaults" || action === "restore-defaults") {
      try {
        if (action === "save-defaults") {
          defaults = { ...settings, ...(settings.environment === "custom" && { environment: "solid" }) };
          localStorage.setItem(presetKey, JSON.stringify(defaults));
          return api.notice("已保存默认预览配置");
        }
        settings = { ...settingsDefaults, ...defaults };
        for (const key of Object.keys(settingsDefaults)) setField(key, settings[key]);
        applySettings();
        refreshDisplay();
        return api.notice("已恢复默认预览配置");
      } catch (error) { return api.notice(error.message); }
    }
    if (action === "toggle-animation") return viewer.paused ? viewer.play() : viewer.pause();
    if (action === "send-tuanjie") {
      const status = get("[data-tuanjie-status]");
      button.disabled = true;
      const showStatus = (message) => {
        status.hidden = false;
        status.textContent = message;
      };
      try { await api.sendTuanjie(current, showStatus); }
      catch (error) { showStatus(error.message); }
      finally { button.disabled = false; }
      return;
    }
    if (action === "process-smooth") {
      button.disabled = true;
      try { await api.process?.(action, current); }
      catch (error) { api.notice(error.message); }
      finally { button.disabled = false; }
      return;
    }
    if (action === "import-model" || action === "generate-model" || action.startsWith("process-"))
      return Promise.resolve(api.process?.(action, current)).catch((error) => api.notice(error.message));
    if (action === "texture-tools") {
      const image = display?.nativeMaterial(selectedMaterial())?.map?.image;
      return Promise.resolve(api.textureTools?.(current, image)).catch((error) => api.notice(error.message));
    }
    if (action === "assembly-view")
      return viewAssembly(button.dataset.partMode === "all" ? null : lastPart);
    if (action === "assembly-part") return viewAssembly(Number(button.dataset.partIndex));
    if (action === "toggle-layer" || action === "show-all-layers" || action === "hide-all-layers") {
      if (action === "toggle-layer") {
        const index = Number(button.dataset.layerIndex);
        if (!hiddenLayers.delete(index)) hiddenLayers.add(index);
      } else {
        hiddenLayers.clear();
        if (action === "hide-all-layers")
          current.assembly.components.forEach((_, index) => hiddenLayers.add(index));
      }
      api.layersChanged(current, [...hiddenLayers]);
      return viewAssembly(null);
    }
    if (action === "view-mode" || action === "lighting") {
      if (action === "view-mode") {
        settings.uvChecker = button.dataset.value === "checker";
        if (!settings.uvChecker) mode = button.dataset.value;
        setField("uvChecker", settings.uvChecker);
      } else lighting = button.dataset.value;
      for (const choice of area.querySelectorAll(
        'button[data-preview="' + action + '"]',
      ))
        choice.setAttribute("aria-pressed", choice === button);
      refreshDisplay();
    }
    if (Object.hasOwn(slots, action))
      viewer.cameraOrbit = partRadius ? slots[action].replace("auto", partRadius) : slots[action];
    if (action === "retry-load") show(current, api.models(), true);
    if (action === "reset-view") {
      if (partIndex !== null) return viewAssembly(partIndex, true);
      viewer.cameraOrbit = initialView.orbit;
      viewer.cameraTarget = "auto auto auto";
      viewer.fieldOfView = initialView.field + "deg";
      settings.field = initialView.field;
      setField("field", initialView.field);
      viewer.resetTurntableRotation?.();
    }
    if (action === "reset-material") {
      const m = originals[materialIndex];
      if (!m) return;
      m.pbr.setBaseColorFactor(m.base);
      m.pbr.setRoughnessFactor(m.rough);
      m.pbr.setMetallicFactor(m.metal);
      reflectMaterial();
      refreshDisplay();
    }
    if (action === "save-image") {
      const el = viewer,
        model = current;
      try {
        let blob = await el.toBlob({ mimeType: "image/png" });
        if (!blob?.size) throw Error("未能保存预览，请确认模型已载入");
        const image = await createImageBitmap(blob);
        try {
          const frame = document.createElement("canvas");
          frame.width = image.width;
          frame.height = image.height;
          const ctx = frame.getContext("2d");
          ctx.fillStyle = settings.background;
          ctx.fillRect(0, 0, frame.width, frame.height);
          ctx.filter = el.style.filter || "none";
          ctx.drawImage(image, 0, 0);
          ctx.filter = "none";
          if (settings.lens && settings.vignette > 0) {
            const radius = Math.hypot(frame.width, frame.height) / 2;
            const shade = ctx.createRadialGradient(frame.width / 2, frame.height / 2, radius * 0.4,
              frame.width / 2, frame.height / 2, radius);
            shade.addColorStop(0, "transparent");
            shade.addColorStop(1, "rgba(0,0,0," + settings.vignette * 0.7 + ")");
            ctx.fillStyle = shade;
            ctx.fillRect(0, 0, frame.width, frame.height);
          }
          blob = await new Promise((resolve) => frame.toBlob(resolve)) || blob;
        } finally { image.close(); }
        api.save(blob, model.name + "-预览.png");
      } catch (err) {
        api.notice(err.message);
      }
    }
  });
  return { show, clear };
}
