import { esc } from "./icons.mjs";
import { pickImages } from "./sd2-bridge.mjs?v=3";
import { options } from "./panels.mjs";

const titles = {
  texture: "重新生成贴图", uv: "智能 UV", rig: "自动绑骨", decimate: "重拓扑与减面", convert: "转换为 FBX",
};
const field = (label, control) => '<label class="field"><span>' + label + '</span>' + control + '</label>';
const select = (name, choices, value) => '<select name="' + name + '">' + options(choices, value) + '</select>';
const check = (name, label, checked = true) => '<label class="preview-check"><input name="' + name +
  '" type="checkbox"' + (checked ? ' checked' : '') + '> ' + label + '</label>';
const submit = [['cancel', '取消', 'btn'], ['ok', '提交给 Tripo3D', 'primary']];
const views = [['front', '正视图'], ['left', '左视图'], ['back', '背视图'], ['right', '右视图']];

function textureForm(assets) {
  const candidates = assets.map((a) => [a.id, a.name]);
  return field("贴图参考", select("guide", [["text", "文本"], ["single", "单参考图"], ["multi", "多视图参考"]], "text")) +
    '<div data-guide="text">' + field("贴图描述", '<textarea name="prompt" maxlength="1200" rows="3" placeholder="例如磨砂金属，保留涂装和磨损边缘"></textarea>') + '</div>' +
    '<div data-guide="single" hidden>' + field("参考图", select("single", [["", "选择素材"], ...candidates], "")) + '</div>' +
    '<div data-guide="multi" hidden>' + views.map(([role, name]) =>
      field(name, select(role, [["", "选择素材"], ...assets.filter((a) => a.role === role).map((a) => [a.id, a.name])], "")),
    ).join("") + '</div>' +
    field("贴图尺寸", select("size", [["2k", "2K"], ["4k", "4K"], ["8k", "8K"]], "2k")) +
    check("pbr", "生成 PBR 贴图") + check("delight", "贴图去光", false);
}

export async function configureProcessing(api, model, type) {
  const title = titles[type];
  if (!title) return;
  if (type === "uv" && model.stats?.faces > 80000) throw Error("智能 UV 最多支持 80,000 个等效三角面，请先重拓扑或减面。");
  const project = api.project();
  if (!api.available().tripo) return api.services();
  const assets = project.assets.filter((a) => a.group === project.group && !a.flowSheet);
  const fields = {
    texture: () => textureForm(assets),
    uv: () => check("bake", "将原贴图烘焙到新 UV"),
    rig: () => field("输出格式", select("format", [["glb", "GLB · 在线预览"], ["fbx", "FBX · 下载"]], "glb")) +
      '<p>提交后会先检查模型能否绑骨，再按识别出的骨架类型生成。</p>',
    decimate: () => field("目标面数", '<input name="faces" required type="number" min="500" max="20000" step="1" value="10000">') +
      check("quad", "四边面 · FBX 输出", false) + check("bake", "烘焙贴图") + check("smartUV", "同时重新展开 UV", false),
    convert: () => '<p>将当前 GLB 转为 FBX 文件，可从历史记录下载。</p>',
  };
  const reply = await api.modal(title,
    '<p><strong>' + esc(model.name) + '</strong></p>' + fields[type]() +
      '<p class="section-note">提交后，FormLab 会向所选区域的 Tripo3D 发送模型和已选参考素材，并使用该账户的额度。处理结果会保存为新模型。</p>',
    submit, () => {
      const form = document.querySelector("#modal-form");
      const guide = form.elements.guide;
      if (guide) {
        const show = () => {
          for (const pane of form.querySelectorAll("[data-guide]")) {
            pane.hidden = pane.dataset.guide !== guide.value;
            for (const control of pane.querySelectorAll("input,select,textarea")) control.disabled = pane.hidden;
          }
          form.elements.prompt.required = guide.value === "text";
          form.elements.single.required = guide.value === "single";
          form.elements.front.required = guide.value === "multi";
        };
        guide.onchange = show;
        show();
      }
      if (form.elements.quad) form.elements.quad.onchange = () => {
        form.elements.faces.max = form.elements.quad.checked ? "10000" : "20000";
        form.elements.faces.value = Math.min(Number(form.elements.faces.value), Number(form.elements.faces.max));
      };
    });
  if (!reply || api.project() !== project) return;
  let settings = {}, references = [];
  if (type === "texture") {
    settings = { guide: reply.guide, prompt: reply.prompt?.trim(), size: reply.size, pbr: !!reply.pbr, delight: !!reply.delight };
    if (reply.guide === "single") references = assets.filter((a) => a.id === reply.single);
    if (reply.guide === "multi") {
      references = views.map(([role]) => assets.find((a) => a.id === reply[role] && a.role === role)).filter(Boolean);
      if (references.length < 2) throw Error("请至少选一张正视图和另一张视图");
    }
    if (settings.guide === "text" && !settings.prompt) throw Error("请填写贴图描述");
  }
  if (type === "uv") settings = { bake: !!reply.bake };
  if (type === "rig") settings = { format: reply.format };
  if (type === "convert") settings = { format: "fbx" };
  if (type === "decimate") settings = { faces: Number(reply.faces), quad: !!reply.quad,
    bake: !!reply.bake, smartUV: !!reply.smartUV, format: reply.quad ? "fbx" : "glb" };
  await api.enqueue(model, title, type, settings, references);
  api.notice(title + "已加入队列");
}

export async function textureTools(api, model, image) {
  const modes = [["height", "估算高度图"], ["normal", "估算法线图"], ["tile", "四方连续"],
    ["detail", "局部细节增强"], ["age", "做旧"]];
  let selected;
  const reply = await api.modal("贴图处理",
    field("处理方式", select("mode", modes, "height")) +
    field("处理强度", '<input name="strength" type="number" min="0" max="100" value="55" required>') +
    field("纹理图片", '<button type="button" class="btn" data-texture-picker>从素材库选择</button>' +
      '<small data-texture-name role="status"></small>') +
    '<p class="section-note">' + (image ? '留空使用当前材质的基色贴图。' : '请选择图片作为纹理输入。') +
    '高度和法线从亮度估算，结果保存为 PNG。</p>',
    [['cancel', '取消', 'btn'], ['ok', '处理并导出', 'primary']], () => {
      const button = document.querySelector("[data-texture-picker]");
      const status = document.querySelector("[data-texture-name]");
      button.onclick = async () => {
        button.disabled = true;
        try {
          const [file] = await pickImages(false, "texture");
          if (file && button.isConnected) {
            selected = file;
            status.textContent = file.name;
          }
        } catch (error) { status.textContent = error.message; }
        finally { button.disabled = false; }
      };
    });
  if (!reply) return;
  const own = selected ? await createImageBitmap(selected) : null;
  const source = own || image;
  if (!source) throw Error("没有可处理的贴图");
  try {
    const { transformTexture } = await import("./workbench-textures.mjs");
    const canvas = transformTexture(source, reply.mode, Number(reply.strength) / 100);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve));
    if (!blob) throw Error("无法导出处理后的贴图");
    api.save(blob, model.name + "-" + modes.find(([value]) => value === reply.mode)[1] + ".png");
  } finally { own?.close(); }
}
