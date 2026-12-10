// Names and bounds come from the six root meshes of assets/demo/robot.glb.
const parts = [
  ['body', '主机装甲', [0, 2.7555, 0.096], [2.168, 1.5909, 1.632]],
  ['optics', '光学传感器', [-0.0635, 2.78, 1.0408], [1.263, 0.932, 0.4225]],
  ['pack', '动力背包', [0.0817, 2.6791, -0.4571], [2.7405, 1.4116, 1.0878]],
  ['legs', '行走机构', [0, 1.13, -0.03], [2.631, 1.78, 1.12]],
  ['feet', '足部总成', [0, 0.164, 0.0368], [2.727, 0.315, 1.2935]],
  ['antenna', '通讯天线', [-0.1335, 3.8188, -0.0182], [1.271, 0.7903, 0.6915]],
];

export const robotPreview = {
  id: 'formlab-preview:robot',
  name: '巡检机器人 · 组装示例',
  src: './assets/demo/robot.glb',
  demo: true,
  assembly: {
    components: parts.map(([nodeName, name, center, size]) => ({
      partId: nodeName, nodeName, name, center, size, views: [],
    })),
  },
};
