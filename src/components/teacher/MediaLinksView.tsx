import React, { useEffect, useState } from 'react';
import {
  Plus,
  ExternalLink,
  Pencil,
  Trash2,
  Link2,
  Youtube,
  MessageCircle,
  Instagram,
  Facebook,
  Send,
  Globe,
} from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import type { MediaLinkRecord, MediaPlatform } from '../../shared/types.ts';
import { ConfirmDialog, EmptyState, Modal } from '../ui/Modal.tsx';

const PLATFORMS: MediaPlatform[] = ['YouTube', 'WhatsApp', 'Instagram', 'Facebook', 'Telegram', 'Website', 'Other'];

export function PlatformIcon({ platform, size = 18 }: { platform: MediaPlatform; size?: number }) {
  switch (platform) {
    case 'YouTube':
      return <Youtube size={size} className="text-red-600" />;
    case 'WhatsApp':
      return <MessageCircle size={size} className="text-emerald-600" />;
    case 'Instagram':
      return <Instagram size={size} className="text-pink-600" />;
    case 'Facebook':
      return <Facebook size={size} className="text-blue-700" />;
    case 'Telegram':
      return <Send size={size} className="text-sky-600" />;
    case 'Website':
      return <Globe size={size} className="text-[#1D4ED8]" />;
    default:
      return <Link2 size={size} className="text-slate-600" />;
  }
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function MediaLinksView({
  notify,
}: {
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [links, setLinks] = useState<MediaLinkRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MediaLinkRecord | null>(null);

  const [platform, setPlatform] = useState<MediaPlatform>('YouTube');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<MediaLinkRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiJson<{ links: MediaLinkRecord[] }>('/api/media-links');
      setLinks(res.links);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load media links.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setPlatform('YouTube');
    setTitle('');
    setUrl('');
    setDescription('');
    setSortOrder(String(links.length));
    setFormOpen(true);
  };

  const openEdit = (l: MediaLinkRecord) => {
    setEditing(l);
    setPlatform(l.platform);
    setTitle(l.title);
    setUrl(l.url);
    setDescription(l.description ?? '');
    setSortOrder(String(l.sortOrder));
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSafeHttpUrl(url.trim())) {
      notify('error', 'Please enter a valid URL starting with https:// or http://');
      return;
    }
    setSaving(true);
    try {
      const body = JSON.stringify({
        platform,
        title: title.trim(),
        url: url.trim(),
        description: description.trim() || undefined,
        sortOrder: Number(sortOrder) || 0,
      });
      if (editing) {
        await apiJson(`/api/teacher/media-links/${editing.id}`, { method: 'PUT', body });
        notify('success', 'Media link updated.');
      } else {
        await apiJson('/api/teacher/media-links', { method: 'POST', body });
        notify('success', 'Media link added.');
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save link.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiJson(`/api/teacher/media-links/${deleteTarget.id}`, { method: 'DELETE' });
      notify('success', 'Media link removed.');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete link.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">
            Link your YouTube, WhatsApp group, Instagram, Facebook, Telegram, or website so students can access them directly.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="h-9 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
        >
          <Plus size={15} />
          Add Media Link
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-32 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : links.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <EmptyState
            icon={<Link2 size={22} />}
            title="No media accounts linked yet"
            description="Add your YouTube channel, WhatsApp community, Telegram channel, or Instagram page to display them on the login page and student portal."
            action={
              <button
                type="button"
                onClick={openAdd}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
              >
                Add First Link
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {links.map((item) => (
            <div
              key={item.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-blue-300 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                  <PlatformIcon platform={item.platform} size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-slate-500">{item.platform}</p>
                  <h3 className="font-display font-semibold text-base text-slate-900 truncate">
                    {item.title}
                  </h3>
                  {item.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{item.description}</p>
                  )}
                  <p className="text-[11px] font-mono text-slate-400 truncate mt-1.5">{item.url}</p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                {isSafeHttpUrl(item.url) ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                  >
                    Open Link
                    <ExternalLink size={12} />
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">Invalid URL</span>
                )}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="p-1.5 rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50"
                    aria-label="Edit link"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50"
                    aria-label="Delete link"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Media Account Link' : 'Add Media Account Link'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Platform *</label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as MediaPlatform)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Display Order</label>
              <input
                type="number"
                min="0"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Title / Label *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Dhanush Tuition YouTube Lectures"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account URL *</label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://youtube.com/@yourchannel"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description (optional)</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Daily Maths & Science video classes"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Link'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Media Link?"
        message={deleteTarget ? `Remove "${deleteTarget.title}" from the tuition portal?` : ''}
        confirmLabel="Remove"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
