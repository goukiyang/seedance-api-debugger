'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import Link from '../lib/navigation';
import { brand } from '../lib/workspace';
import { Icon } from './Icon';
import { withBase } from '../lib/base';

const Service = createContext(null);
export function useServiceStatus() { return useContext(Service); }
export function useLocalMode() { return useServiceStatus() === false; }

export default function Workspace({ children }) {
  const [configured, setConfigured] = useState(null);
  const [guide, setGuide] = useState(false);
  const serviceUnavailable = configured === false;
  useEffect(() => {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 5000);
    let mounted = true;
    fetch(withBase('/api/status'), { cache: 'no-store', signal: ctrl.signal }).then((res) => res.ok ? res.json() : null)
      .then((data) => { if (mounted) setConfigured(data?.aiConfigured === true); })
      .catch(() => { if (mounted) setConfigured(false); })
      .finally(() => clearTimeout(timeout));
    const show = () => setGuide(true);
    window.addEventListener('workspace-guide', show);
    return () => { mounted = false; clearTimeout(timeout); ctrl.abort(); window.removeEventListener('workspace-guide', show); };
  }, []);
  useEffect(() => {
    if (!guide) return;
    const escape = (e) => { if (e.key === 'Escape') setGuide(false); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [guide]);
  return <Service.Provider value={configured}>
    {children}
    {guide && <div className="overlay workspace-help" onClick={() => setGuide(false)}>
      <div className="small-dialog" role="dialog" aria-modal="true" aria-label="使用说明" onClick={(e) => e.stopPropagation()}>
        <h2>{serviceUnavailable ? 'SD2 服务暂不可用' : brand}</h2>
        <p className="sd-sub">{serviceUnavailable ? '暂时无法连接本站 AI 服务。你仍可继续导入图片、编辑图层和导出画布。' : '用模板起草需求，或按所选模型的上限添加参考图。只有主动发送后才会请求 AI。'}</p>
        <div className="help-topic"><b>图片和项目存在哪里？</b><p>素材和对话保存在当前浏览器，不会同步到另一台设备。历史保留最近 12 个项目，每个项目最多 6 张压缩图。重要作品请及时下载。</p></div>
        <div className="help-topic"><b>如何分享作品？</b><p>在完整画布点击「分享」，下载单页 PNG 或导出可编辑的画布文件。不要把本机网址当作分享链接。</p></div>
        <div className="help-topic"><b>{configured === true ? 'AI 已配置' : serviceUnavailable ? 'AI 服务暂不可用' : '正在确认 AI 服务'}</b><p>{configured === true ? '生成与图片处理会将描述和相关图片发送至配置的模型服务，并可能产生费用。' : serviceUnavailable ? '请刷新页面后重试。恢复连接前，本站不会提交新的 AI 生成或图片处理。' : '正在连接本站服务，请稍候。'}</p></div>
        <div className="sd-actions"><button autoFocus className="btn-secondary" onClick={() => serviceUnavailable ? location.reload() : setGuide(false)}>{serviceUnavailable ? '刷新重试' : '知道了'}</button>
          <Link className="pg-btn" href="/canvas/" onClick={() => setGuide(false)}>打开画布</Link></div>
        <button className="modal-close" aria-label="关闭使用说明" onClick={() => setGuide(false)}><Icon name="close" size={16} /></button>
      </div>
    </div>}
  </Service.Provider>;
}
