'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { removeProject, renameProject } from '../lib/projects';

// Render outside the scrolling sidebar and mobile drawer so neither clips
// the menu. Look up the current project by id in case another tab changed it.
export function useProjectMenu(projects) {
  const [anchor, setAnchor] = useState(null);
  const openMenu = (event, project) => {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const pointer = event.type === 'contextmenu' && (event.clientX || event.clientY);
    setAnchor({
      id: project.id,
      x: pointer ? event.clientX : rect.left,
      y: pointer ? event.clientY : rect.bottom + 4,
    });
  };
  const project = anchor && projects.find((item) => item.id === anchor.id);
  const menu = project && createPortal(
    <ProjectMenu key={project.id} project={project} anchor={anchor} onClose={() => setAnchor(null)} />,
    document.body
  );
  return { openMenu, menu, activeId: project?.id };
}

function ProjectMenu({ project, anchor, onClose }) {
  const [action, setAction] = useState(null);
  const [title, setTitle] = useState(project.title || '未命名');
  const [error, setError] = useState('');

  useEffect(() => {
    const closeOutside = (event) => {
      if (!event.target.closest?.('.pg-menu')) onClose();
    };
    const onKey = (event) => {
      if (event.key === 'Escape' && !event.isComposing) onClose();
    };
    document.addEventListener('keydown', onKey);
    if (!action) {
      document.addEventListener('pointerdown', closeOutside);
      window.addEventListener('resize', onClose);
      window.addEventListener('scroll', closeOutside, true);
    }
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('scroll', closeOutside, true);
    };
  }, [action, onClose]);

  if (!action) {
    const left = Math.max(10, Math.min(anchor.x, window.innerWidth - 168 - 10));
    const top = Math.max(10, Math.min(anchor.y, window.innerHeight - 88 - 10));
    return (
      <div className="ctx-menu pg-menu" role="menu" aria-label="项目操作" data-testid="pg-menu" style={{ left, top }}>
        <button type="button" className="ctx-item" role="menuitem" autoFocus onClick={() => setAction('rename')}>
          重命名
        </button>
        <div className="ctx-sep" />
        <button type="button" className="ctx-item danger" role="menuitem" onClick={() => setAction('delete')}>
          删除
        </button>
      </div>
    );
  }

  const rename = action === 'rename';
  const confirm = () => {
    if (rename && !title.trim()) return;
    const saved = rename ? renameProject(project.id, title) : removeProject(project.id);
    if (saved) onClose();
    else setError('未能保存更改，请检查浏览器存储空间后重试。');
  };

  return (
    <div className="overlay pg-overlay" role="presentation" onClick={onClose}>
      <div
        className="small-dialog pg-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={rename ? '重命名项目' : '删除项目'}
        onClick={(event) => event.stopPropagation()}
      >
        <h2>{rename ? '重命名项目' : '删除项目？'}</h2>
        <p className="sd-sub">
          {rename ? '改个更好找的名字，对话记录和图片都会保留。' : `「${project.title || '未命名'}」的对话记录和图片会一起被移除，此操作无法撤销。`}
        </p>
        {rename && (
          <input
            className="pg-dialog-input"
            value={title}
            maxLength={60}
            autoFocus
            aria-label="项目名称"
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                confirm();
              }
            }}
          />
        )}
        {error && <p className="sd-sub" role="alert">{error}</p>}
        <div className="sd-actions">
          <button className="btn-secondary" type="button" autoFocus={!rename} onClick={onClose}>取消</button>
          <button className={rename ? 'btn-primary' : 'btn-danger'} type="button" onClick={confirm} disabled={rename && !title.trim()}>
            {rename ? '保存' : '删除'}
          </button>
        </div>
        <button className="modal-close" aria-label="关闭" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>
    </div>
  );
}
