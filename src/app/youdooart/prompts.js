function readContext(value) {
  return (Array.isArray(value) ? value : [])
    .slice(-10)
    .map((m) => ({
      role: m?.role === 'assistant' ? 'assistant' : 'user',
      text: String(m?.text || '').replace(/\s+/g, ' ').trim().slice(0, 400),
    }))
    .filter((m) => m.text);
}

function contextBlock(list, heading = '此前的对话（按时间顺序，供理解指代和延续需求）') {
  if (!list.length) return '';
  const lines = list.map((m) => `${m.role === 'assistant' ? '助手' : '用户'}：${m.text}`);
  return `${heading}：\n${lines.join('\n')}\n\n`;
}


export function messages(action, body, prompt) {
  const arti = action === 'arti';
  if (action === 'plan') {
    const answers = body.answers && typeof body.answers === 'object'
      ? Object.entries(body.answers)
          .slice(0, 8)
          .map(([k, v]) => `${String(k).slice(0, 20)}：${String(v).slice(0, 120)}`)
          .join('\n')
      : '';
    const mode = ['fast', 'balanced', 'expert'].includes(body.mode) ? body.mode : 'expert';
    const modeLabel = { fast: '快速', balanced: '均衡', expert: '专家' }[mode];

    const system =
      '你是一位资深的设计总监兼提示词工程师。根据用户的设计需求和追问回答，判断其真实意图，只输出严格 JSON（不要 markdown 代码块，不要多余解释）。JSON 字段：\n' +
      'understand：2-3 句，归纳用户到底想要什么（主体/产品、画幅、风格、文字处理），使用与用户需求相同的语言。\n' +
      'risks：2-4 条短句，指出这次出图可能遇到的问题或风险（如文字错字、主体被裁切、风格跑偏、信息不足），每条不超过 40 字，使用与用户需求相同的语言。\n' +
      'prompt：一段可直接交给图片生成模型的中文提示词，包含主体、构图与视角、光线、材质、配色、画幅、文字处理方式，350 字以内。\n';

    const context = readContext(body.context);
    const user =
      `${contextBlock(context)}用户的原始需求：${prompt}\n` +
      (answers ? `用户对追问的回答：\n${answers}\n` : '') +
      `生成模式：${modeLabel}。请输出 JSON。`;

    const references = (Array.isArray(body.references) ? body.references : [])
      .filter((ref) => /^data:image\/(png|jpe?g|webp);base64,/.test(String(ref)))
      .slice(0, 2);
    const planContent = references.length
      ? [
          { type: 'text', text: `${user}\n（附带的图片是用户提供的参考图，请以此为准描述主体与风格。）` },
          ...references.map((url) => ({ type: 'image_url', image_url: { url } })),
        ]
      : user;

    return [{ role: 'system', content: system }, { role: 'user', content: planContent }];
  }
  const references = (Array.isArray(body.references) ? body.references : [])
    .filter((ref) => /^data:image\/(png|jpe?g|webp);base64,/.test(String(ref)))
    .slice(0, 2);

  const system = arti
    ? '你是 Youdooart 的设计助手 Arti。用用户的语言简洁回答，结合对话给出可执行的设计建议、文案或绘图提示词。只输出纯文本，可以分段。你只能进行文字交流，不声称已生成图片或操作画布。'
    :
    '你是一位资深设计总监，正在和用户确认出图前的关键信息。' +
    '请根据用户这次的具体需求（以及参考图，如果提供了的话）判断还需要确认什么，向用户提出最多 3 个问题；' +
    '如果信息已经足够明确，就返回空数组，不要为了提问而提问。' +
    '问题必须针对这一次的需求，不要套用固定模板；用与用户需求相同的语言提问；' +
    '每个问题给 2-4 个简短选项（每个不超过 16 个字），选项要具体、有区分度；第一个选项不一定是默认值。' +
    '只输出严格 JSON（不要 markdown 代码块）：{"questions":[{"title":"问题","options":["选项1","选项2","选项3"]}]}';

  const context = readContext(body.context);
  const textPart =
    `${contextBlock(context)}用户这次的设计需求：${prompt}\n` +
    '请给出需要确认的问题，若不需要就输出 {"questions":[]}。若此前的对话已经确认过同样的信息，就不要再问。';
  const content = references.length
    ? [
        { type: 'text', text: textPart },
        ...references.map((url) => ({ type: 'image_url', image_url: { url } })),
      ]
    : textPart;

  return [{ role: 'system', content: system },
    ...(arti ? context.map(({ role, text }) => ({ role, content: text })) : []),
    { role: 'user', content: arti ? prompt : content }];
}

export function parseReply(action, rawText) {
  if (action === 'arti') return { reply: rawText.trim() };
  const obj = JSON.parse(rawText.slice(rawText.indexOf('{'), rawText.lastIndexOf('}') + 1));
  const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  if (action === 'plan') {
    const plan = {
      understand: clean(obj.understand ?? obj.summary, 600),
      risks: Array.isArray(obj.risks)
        ? obj.risks.map((r) => clean(r, 120)).filter(Boolean).slice(0, 4)
        : [],
      prompt: clean(obj.prompt ?? obj.image_prompt, 1200),
    };

    return { plan };
  }
  const keys = ['A', 'B', 'C', 'D'];
  const questions = (Array.isArray(obj.questions) ? obj.questions : [])
    .slice(0, 3)
    .map((q, i) => ({
      id: `q${i + 1}`,
      title: clean(q?.title ?? q?.question, 120),
      options: (Array.isArray(q?.options) ? q.options : [])
        .slice(0, 4)
        .map((opt, j) => ({
          key: keys[j],
          label: clean(typeof opt === 'string' ? opt : opt?.label ?? opt?.text, 60),
        }))
        .filter((opt) => opt.label),
    }))
    .filter((q) => q.title && q.options.length >= 2);

  return { questions };
}

export function editPrompt(body) {
  const tool = ['cutout', 'enhance', 'edit', 'mockup'].includes(body.tool) ? body.tool : 'edit';
  const note = String(body.prompt || '').trim().slice(0, 800);

  const PRODUCTS = {
    tote: 'a natural canvas tote bag photographed in soft daylight, front view',
    mug: 'a matte ceramic mug standing on a light desk, three-quarter view',
    box: 'a premium paper packaging box on a seamless studio background',
    poster: 'a framed poster hanging on a minimal gallery wall',
    phone: 'a smartphone case with the artwork printed on the back',
    tee: 'a cotton T-shirt worn by a model, front view',
  };

  let prompt;
  if (tool === 'cutout') {
    prompt =
      'Remove the background completely and output a clean cutout on a fully transparent background. ' +
      'Keep every subject pixel-accurate, including fine hair strands, fur and semi-transparent edges. ' +
      'Do not crop, retouch, recolor, add shadows or add any new object.';
  } else if (tool === 'enhance') {
    prompt =
      'Upscale and restore this image: sharpen fine details, remove blur, noise and compression artifacts, ' +
      'keeping the exact same composition, subject, colors, lighting and framing. ' +
      'Do not add, remove or restyle anything.';
  } else if (tool === 'mockup') {
    const product = PRODUCTS[body.product] || PRODUCTS.tote;
    prompt =
      'Turn the design, logo or artwork in the provided image into a photorealistic product mockup on ' +
      `${product}. Keep the artwork itself exactly as given (shape, type, colors). ` +
      'Realistic materials, natural lighting and perspective, clean background, no extra text or watermark.' +
      (note ? ` Additional direction: ${note}.` : '');
  } else {
    const region = body.region || null;
    const rx = Number(region?.x);
    const ry = Number(region?.y);
    const rw = Number(region?.w);
    const rh = Number(region?.h);
    const hasRegion = [rx, ry, rw, rh].every(Number.isFinite) && rw > 0.01 && rh > 0.01;
    const regionText = hasRegion
      ? ` Only change the selected rectangle (${Math.round(rx * 100)}%..${Math.round((rx + rw) * 100)}% horizontally, ` +
        `${Math.round(ry * 100)}%..${Math.round((ry + rh) * 100)}% vertically); leave the rest of the image untouched.`
      : '';
    const context = readContext(body.context);
    const contextNote = context.length
      ? ` Previous conversation (keep the same subject, style and identity unless the instruction says otherwise): ` +
        context.map((m) => `${m.role}: ${m.text}`).join(' | ') + '.'
      : '';
    prompt =
      `Edit the provided image following this instruction: "${note || 'improve the image'}".` +
      regionText +
      ' Change only what the instruction requires. Keep the layout, colors, lighting and style of everything else identical.' +
      contextNote;
  }

  return prompt;
}
