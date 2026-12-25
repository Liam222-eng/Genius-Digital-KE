import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import {
  HANDOFF_STATUSES,
  SERVICE_CATEGORIES,
  type AdminMemberRecord,
  type AuditLogRecord,
  type ChatHandoffRecord,
  type FaqItem,
  type HandoffStatus,
  type PortfolioItem,
  type ServiceItem,
  type SiteSettings,
} from '../../types/models';
import { PORTFOLIO_CATEGORIES } from '../../data/defaults';
import { formatDateTime, formatKes, slugifyId } from '../../lib/format';
import {
  addAdminMember,
  deleteFaqItem,
  deletePortfolioItem,
  deleteServiceItem,
  removeAdminMember,
  saveFaqItem,
  savePortfolioItem,
  saveServiceItem,
  saveSiteSettings,
  updateHandoffStatus,
} from '../../lib/repository';

export function ServicesAdminPanel({
  services,
  onReload,
  onNotify,
}: {
  services: ServiceItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [deliverablesText, setDeliverablesText] = useState('');
  const [saving, setSaving] = useState(false);

  const openEdit = (svc: ServiceItem) => {
    setIsNew(false);
    setEditing({ ...svc });
    setDeliverablesText((svc.deliverables || []).join('\n'));
  };

  const openNew = () => {
    setIsNew(true);
    setEditing({
      id: `service-${Date.now()}`,
      title: '',
      slug: '',
      category: SERVICE_CATEGORIES[0],
      shortSummary: '',
      description: '',
      deliverables: [],
      processNote: '',
      startingPriceKes: 0,
      unitLabel: 'Per project (estimate)',
      scopeNote: '',
      imageUrl: '',
      featuredOnHome: false,
      sortOrder: services.length + 1,
      active: true,
    });
    setDeliverablesText('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim()) return;
    setSaving(true);
    try {
      const slug = editing.slug.trim() || slugifyId(editing.title);
      const id = isNew ? slug : editing.id;
      await saveServiceItem(
        {
          ...editing,
          id,
          slug,
          deliverables: deliverablesText
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .slice(0, 10),
        },
        isNew,
      );
      setEditing(null);
      await onReload();
      onNotify(`Saved service "${editing.title}".`);
    } catch {
      onNotify('Could not save service. Please check fields and permissions.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (svc: ServiceItem) => {
    try {
      await deleteServiceItem(svc.id, svc.title);
      await onReload();
      onNotify(`Deleted service "${svc.title}".`);
    } catch {
      onNotify('Could not delete service.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Services & Starting Prices</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            Changes sync immediately to the Services, Pricing, Quote Builder, and Assistant pages.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Service
        </button>
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-[#0F2532] border border-[#00BFA5]/60 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-[#F4F7FA]">
            {isNew ? 'New Service' : `Edit: ${editing.title}`}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Title *</span>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Category</span>
              <select
                required
                value={editing.category}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              >
                {SERVICE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
                {!SERVICE_CATEGORIES.includes(editing.category as (typeof SERVICE_CATEGORIES)[number]) && (
                  <option value={editing.category}>{editing.category}</option>
                )}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Starting Price (KES)</span>
              <input
                type="number"
                min={0}
                step={100}
                required
                value={editing.startingPriceKes}
                onChange={(e) =>
                  setEditing({ ...editing, startingPriceKes: Number(e.target.value) || 0 })
                }
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Unit Label</span>
              <input
                type="text"
                required
                value={editing.unitLabel}
                onChange={(e) => setEditing({ ...editing, unitLabel: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Display Order</span>
              <input
                type="number"
                min={0}
                value={editing.sortOrder}
                onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
              />
            </label>
            <label className="flex items-center gap-2 pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#F4F7FA]">Published on site</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Service Image URL (optional)</span>
              <input
                type="text"
                maxLength={400}
                value={editing.imageUrl || ''}
                onChange={(e) => setEditing({ ...editing, imageUrl: e.target.value })}
                placeholder="/src/assets/... or https://..."
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="flex items-center gap-2 sm:pt-5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editing.featuredOnHome)}
                onChange={(e) => setEditing({ ...editing, featuredOnHome: e.target.checked })}
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#F4F7FA]">Feature on homepage hero cards</span>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Short summary</span>
            <input
              type="text"
              maxLength={320}
              value={editing.shortSummary}
              onChange={(e) => setEditing({ ...editing, shortSummary: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Full description</span>
            <textarea
              rows={3}
              maxLength={1600}
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">
                Deliverables (one per line, max 10)
              </span>
              <textarea
                rows={4}
                value={deliverablesText}
                onChange={(e) => setDeliverablesText(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#F4F7FA]">Scope note</span>
                <input
                  type="text"
                  maxLength={320}
                  value={editing.scopeNote}
                  onChange={(e) => setEditing({ ...editing, scopeNote: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#F4F7FA]">Process note</span>
                <input
                  type="text"
                  maxLength={500}
                  value={editing.processNote}
                  onChange={(e) => setEditing({ ...editing, processNote: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Service'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-sm font-medium text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-[#0F2532] border border-[#16404A] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Starting KES</th>
                <th className="py-3 px-4">Visibility</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16404A]">
              {services.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-[#AABBC7]">
                    No services saved in database yet. Publish starter content from Overview or click Add Service.
                  </td>
                </tr>
              ) : (
                services.map((svc) => (
                  <tr key={svc.id} className="hover:bg-[#16404A]/60">
                    <td className="py-3 px-4 tabular-nums text-[#AABBC7]">{svc.sortOrder}</td>
                    <td className="py-3 px-4 font-medium text-[#F4F7FA]">{svc.title}</td>
                    <td className="py-3 px-4 text-[#AABBC7]">{svc.category}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium text-[#F4F7FA]">
                      {formatKes(svc.startingPriceKes)}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#AABBC7]">
                      {svc.active ? 'Published' : 'Hidden'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => openEdit(svc)}
                        className="text-xs font-medium text-[#00F6C5] hover:text-[#00F6C5] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(svc)}
                        className="text-xs font-medium text-red-300 hover:text-red-200 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function PortfolioAdminPanel({
  portfolio,
  onReload,
  onNotify,
}: {
  portfolio: PortfolioItem[];
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [editing, setEditing] = useState<PortfolioItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [galleryText, setGalleryText] = useState('');
  const [saving, setSaving] = useState(false);

  const openEdit = (item: PortfolioItem) => {
    setIsNew(false);
    setEditing({ ...item });
    setGalleryText((item.galleryUrls || []).join('\n'));
  };

  const openNew = () => {
    setIsNew(true);
    setEditing({
      id: `project-${Date.now()}`,
      title: '',
      category: 'Website Development',
      summary: '',
      description: '',
      coverImageUrl: '',
      galleryUrls: [],
      videoUrl: '',
      documentUrl: '',
      documentLabel: '',
      deliverablesLabel: '',
      isSample: false,
      sortOrder: portfolio.length + 1,
      active: true,
    });
    setGalleryText('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.title.trim()) return;
    setSaving(true);
    try {
      const id = isNew ? slugifyId(editing.title) : editing.id;
      const galleryUrls = galleryText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 8);
      if (galleryUrls.length === 0 && editing.coverImageUrl.trim()) {
        galleryUrls.push(editing.coverImageUrl.trim());
      }
      await savePortfolioItem({ ...editing, id, galleryUrls }, isNew);
      setEditing(null);
      await onReload();
      onNotify(`Saved portfolio entry "${editing.title}".`);
    } catch {
      onNotify('Could not save portfolio entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#F4F7FA]">Portfolio Projects</h2>
          <p className="text-xs text-[#AABBC7] mt-0.5">
            Add, edit, reorder, hide, or replace sample entries with owner-approved client imagery.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Project
        </button>
      </div>

      {editing && (
        <form
          onSubmit={handleSave}
          className="bg-[#0F2532] border border-[#00BFA5]/60 rounded-xl p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-[#F4F7FA]">
            {isNew ? 'New Portfolio Entry' : `Edit: ${editing.title}`}
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Title *</span>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Category</span>
              <select
                value={editing.category}
                onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              >
                {PORTFOLIO_CATEGORIES.filter((c) => c !== 'All').map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Display Order</span>
              <input
                type="number"
                min={0}
                value={editing.sortOrder}
                onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) || 0 })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Summary</span>
            <input
              type="text"
              maxLength={360}
              value={editing.summary}
              onChange={(e) => setEditing({ ...editing, summary: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Description</span>
            <textarea
              rows={3}
              maxLength={2000}
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Cover Image URL</span>
              <input
                type="text"
                value={editing.coverImageUrl}
                onChange={(e) => setEditing({ ...editing, coverImageUrl: e.target.value })}
                placeholder="/src/assets/... or https://..."
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Deliverables Label</span>
              <input
                type="text"
                value={editing.deliverablesLabel || ''}
                onChange={(e) => setEditing({ ...editing, deliverablesLabel: e.target.value })}
                placeholder="Logo · Stationery · Guidelines"
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">
                Gallery URLs (one per line, max 8)
              </span>
              <textarea
                rows={3}
                value={galleryText}
                onChange={(e) => setGalleryText(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#F4F7FA]">
                  Optional Document / PDF URL
                </span>
                <input
                  type="text"
                  value={editing.documentUrl || ''}
                  onChange={(e) => setEditing({ ...editing, documentUrl: e.target.value })}
                  placeholder="/assets/... or https://..."
                  className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#F4F7FA]">Document Button Label</span>
                <input
                  type="text"
                  value={editing.documentLabel || ''}
                  onChange={(e) => setEditing({ ...editing, documentLabel: e.target.value })}
                  placeholder="View Project Brief (PDF)"
                  className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#F4F7FA]">Optional Video URL (MP4 / HTTPS)</span>
                <input
                  type="text"
                  value={editing.videoUrl || ''}
                  onChange={(e) => setEditing({ ...editing, videoUrl: e.target.value })}
                  placeholder="https://...mp4"
                  className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#F4F7FA]">Visible on website</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.isSample}
                onChange={(e) => setEditing({ ...editing, isSample: e.target.checked })}
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#F4F7FA]">Mark as sample showcase</span>
            </label>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Project'}
            </button>
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="px-4 py-2 text-sm font-medium text-[#AABBC7] hover:text-[#00F6C5] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="bg-[#0F2532] border border-[#16404A] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="bg-[#091929]/75 border-b border-[#16404A] text-xs font-semibold text-[#F4F7FA]">
                <th className="py-3 px-4">Order</th>
                <th className="py-3 px-4">Project</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Visibility</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#16404A]">
              {portfolio.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-[#AABBC7]">
                    No portfolio items stored yet. Publish starter content or click Add Project.
                  </td>
                </tr>
              ) : (
                portfolio.map((item) => (
                  <tr key={item.id} className="hover:bg-[#16404A]/60">
                    <td className="py-3 px-4 tabular-nums text-[#AABBC7]">{item.sortOrder}</td>
                    <td className="py-3 px-4 font-medium text-[#F4F7FA]">{item.title}</td>
                    <td className="py-3 px-4 text-[#AABBC7]">{item.category}</td>
                    <td className="py-3 px-4 text-xs text-[#AABBC7]">
                      {item.isSample ? 'Sample' : 'Approved Client Work'}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#AABBC7]">
                      {item.active ? 'Published' : 'Hidden'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="text-xs font-medium text-[#00F6C5] hover:text-[#00F6C5] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deletePortfolioItem(item.id, item.title);
                          await onReload();
                          onNotify(`Deleted "${item.title}".`);
                        }}
                        className="text-xs font-medium text-red-300 hover:text-red-200 hover:underline cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function ChatbotAdminPanel({
  faqs,
  handoffs,
  onReload,
  onNotify,
}: {
  faqs: FaqItem[];
  handoffs: ChatHandoffRecord[];
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [editing, setEditing] = useState<FaqItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [keywordsText, setKeywordsText] = useState('');

  const handleSaveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const id = isNew ? slugifyId(editing.question.slice(0, 48)) : editing.id;
    await saveFaqItem(
      {
        ...editing,
        id,
        keywords: keywordsText
          .split(',')
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean)
          .slice(0, 8),
      },
      isNew,
    );
    setEditing(null);
    await onReload();
    onNotify('Saved FAQ entry.');
  };

  return (
    <div className="space-y-10">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[#F4F7FA]">Approved Chatbot FAQs</h2>
            <p className="text-xs text-[#AABBC7] mt-0.5">
              The assistant answers strictly using these entries and your active services catalog.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setIsNew(true);
              setEditing({
                id: `faq-${Date.now()}`,
                question: '',
                answer: '',
                category: 'General',
                keywords: [],
                sortOrder: faqs.length + 1,
                active: true,
              });
              setKeywordsText('');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add FAQ
          </button>
        </div>

        {editing && (
          <form
            onSubmit={handleSaveFaq}
            className="bg-[#0F2532] border border-[#00BFA5]/60 rounded-xl p-6 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#F4F7FA]">Category</span>
                <input
                  type="text"
                  value={editing.category}
                  onChange={(e) => setEditing({ ...editing, category: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#F4F7FA]">Keywords (comma separated)</span>
                <input
                  type="text"
                  value={keywordsText}
                  onChange={(e) => setKeywordsText(e.target.value)}
                  placeholder="quote, kes, whatsapp"
                  className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
                />
              </label>
            </div>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Question *</span>
              <input
                type="text"
                required
                minLength={4}
                maxLength={240}
                value={editing.question}
                onChange={(e) => setEditing({ ...editing, question: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Approved Answer *</span>
              <textarea
                rows={3}
                required
                minLength={4}
                maxLength={1400}
                value={editing.answer}
                onChange={(e) => setEditing({ ...editing, answer: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editing.active}
                onChange={(e) => setEditing({ ...editing, active: e.target.checked })}
                className="accent-[#00F6C5] w-4 h-4"
              />
              <span className="text-xs font-medium text-[#F4F7FA]">Active in assistant knowledge base</span>
            </label>
            <div className="flex items-center gap-3">
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
              >
                Save FAQ
              </button>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 text-sm text-[#AABBC7] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        <div className="bg-[#0F2532] border border-[#16404A] rounded-xl divide-y divide-[#16404A]">
          {faqs.length === 0 ? (
            <p className="py-8 px-5 text-center text-sm text-[#AABBC7]">
              No FAQs stored yet. Publish starter content or add an approved FAQ.
            </p>
          ) : (
            faqs.map((faq) => (
              <div key={faq.id} className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-[#00F6C5]">
                    {faq.category} · {faq.active ? 'Active' : 'Hidden'}
                  </p>
                  <p className="text-sm font-semibold text-[#F4F7FA]">{faq.question}</p>
                  <p className="text-xs text-[#AABBC7] leading-relaxed max-w-2xl">{faq.answer}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setIsNew(false);
                      setEditing({ ...faq });
                      setKeywordsText((faq.keywords || []).join(', '));
                    }}
                    className="text-xs font-medium text-[#00F6C5] hover:text-[#00F6C5] cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteFaqItem(faq.id, faq.question);
                      await onReload();
                      onNotify('Deleted FAQ.');
                    }}
                    className="text-xs font-medium text-red-300 hover:text-red-200 hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Handoffs */}
      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-[#F4F7FA]">
          Visitor Handoffs & Unresolved Questions
        </h3>
        <div className="bg-[#0F2532] border border-[#16404A] rounded-xl divide-y divide-[#16404A]">
          {handoffs.length === 0 ? (
            <p className="py-8 px-5 text-center text-sm text-[#AABBC7]">
              No voluntary chatbot follow-ups received yet.
            </p>
          ) : (
            handoffs.map((h) => (
              <div key={h.id} className="p-5 flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-[#AABBC7]">
                    <span>{h.kind === 'handoff' ? 'Follow-up request' : 'Unresolved question'}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{formatDateTime(h.createdAt)}</span>
                  </p>
                  <p className="text-sm font-medium text-[#F4F7FA]">{h.question}</p>
                  {(h.visitorName || h.visitorContact) && (
                    <p className="text-xs text-[#AABBC7]">
                      Visitor: {h.visitorName || 'Anonymous'} {h.visitorContact ? `· ${h.visitorContact}` : ''}
                    </p>
                  )}
                </div>
                <select
                  aria-label="Handoff status"
                  value={h.status}
                  onChange={async (e) => {
                    await updateHandoffStatus(h.id, e.target.value as HandoffStatus);
                    await onReload();
                    onNotify('Updated handoff status.');
                  }}
                  className="px-3 py-1.5 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg shrink-0"
                >
                  {HANDOFF_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function SettingsAdminPanel({
  settings,
  onReload,
  onNotify,
}: {
  settings: SiteSettings;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [form, setForm] = useState<SiteSettings>(settings);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveSiteSettings(form);
      await onReload();
      onNotify('Saved site settings and quotation defaults.');
    } catch {
      onNotify('Could not save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="bg-[#0F2532] border border-[#16404A] rounded-xl p-6 sm:p-8 space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-[#F4F7FA]">Website Content & Quotation Settings</h2>
        <p className="text-xs text-[#AABBC7] mt-0.5">
          Update approved business details, tax rate (defaults to 0% until confirmed), validity period, terms, and optional social links.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Business Name</span>
          <input
            type="text"
            required
            value={form.businessName}
            onChange={(e) => setForm({ ...form, businessName: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Location</span>
          <input
            type="text"
            required
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Contact Email</span>
          <input
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">WhatsApp Display Number</span>
          <input
            type="text"
            required
            value={form.whatsappDisplay}
            onChange={(e) => setForm({ ...form, whatsappDisplay: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">WhatsApp Digits Only (for wa.me)</span>
          <input
            type="text"
            required
            value={form.whatsappDigits}
            onChange={(e) => setForm({ ...form, whatsappDigits: e.target.value })}
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg font-mono"
          />
        </label>
        <div className="grid grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Tax %</span>
            <input
              type="number"
              min={0}
              max={35}
              step={0.5}
              value={form.taxRatePct}
              onChange={(e) => setForm({ ...form, taxRatePct: Number(e.target.value) || 0 })}
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Validity (days)</span>
            <input
              type="number"
              min={1}
              max={180}
              value={form.quoteValidityDays}
              onChange={(e) =>
                setForm({ ...form, quoteValidityDays: Number(e.target.value) || 30 })
              }
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#F4F7FA]">Retention (days)</span>
            <input
              type="number"
              min={7}
              max={3650}
              value={form.privacyRetentionDays}
              onChange={(e) =>
                setForm({ ...form, privacyRetentionDays: Number(e.target.value) || 365 })
              }
              className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg tabular-nums"
            />
          </label>
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-[#F4F7FA]">Tagline</span>
        <input
          type="text"
          maxLength={220}
          value={form.tagline}
          onChange={(e) => setForm({ ...form, tagline: e.target.value })}
          className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-[#F4F7FA]">About Overview</span>
        <textarea
          rows={3}
          maxLength={2000}
          value={form.aboutOverview}
          onChange={(e) => setForm({ ...form, aboutOverview: e.target.value })}
          className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-[#F4F7FA]">Mission Statement</span>
        <textarea
          rows={2}
          maxLength={800}
          value={form.missionStatement}
          onChange={(e) => setForm({ ...form, missionStatement: e.target.value })}
          className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-[#F4F7FA]">Quotation PDF Terms & Notes</span>
        <textarea
          rows={5}
          maxLength={2500}
          value={form.quoteTerms}
          onChange={(e) => setForm({ ...form, quoteTerms: e.target.value })}
          className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
        />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#16404A]">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Instagram URL (optional)</span>
          <input
            type="url"
            value={form.instagramUrl}
            onChange={(e) => setForm({ ...form, instagramUrl: e.target.value })}
            placeholder="https://instagram.com/..."
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">LinkedIn URL (optional)</span>
          <input
            type="url"
            value={form.linkedinUrl}
            onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })}
            placeholder="https://linkedin.com/..."
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-[#F4F7FA]">Facebook URL (optional)</span>
          <input
            type="url"
            value={form.facebookUrl}
            onChange={(e) => setForm({ ...form, facebookUrl: e.target.value })}
            placeholder="https://facebook.com/..."
            className="w-full px-3 py-2 text-sm bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
      >
        <Check className="w-4 h-4" />
        {saving ? 'Saving...' : 'Save Settings'}
      </button>
    </form>
  );
}

export function AuditAndAdminsPanel({
  auditLogs,
  admins,
  isOwner,
  onReload,
  onNotify,
}: {
  auditLogs: AuditLogRecord[];
  admins: AdminMemberRecord[];
  isOwner: boolean;
  onReload: () => Promise<void>;
  onNotify: (msg: string) => void;
}) {
  const [uid, setUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'owner' | 'editor'>('editor');

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid.trim() || !email.trim()) return;
    try {
      await addAdminMember({ uid, email, displayName: displayName || email, role });
      setUid('');
      setEmail('');
      setDisplayName('');
      await onReload();
      onNotify('Added staff admin member.');
    } catch {
      onNotify('Only the primary owner account can manage staff admins.');
    }
  };

  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <h2 className="text-xl font-semibold text-[#F4F7FA]">Admin Users & Roles</h2>
        {isOwner && (
          <form
            onSubmit={handleAddAdmin}
            className="bg-[#0F2532] border border-[#16404A] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Firebase User UID</span>
              <input
                type="text"
                required
                value={uid}
                onChange={(e) => setUid(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg font-mono"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Email</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Display Name</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F4F7FA]">Role</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'owner' | 'editor')}
                className="w-full px-3 py-2 text-xs bg-[#091929] border border-[#16404A] text-[#F4F7FA] rounded-lg"
              >
                <option value="editor">Editor</option>
                <option value="owner">Owner</option>
              </select>
            </label>
            <button
              type="submit"
              className="py-2 px-4 text-xs font-medium text-[#091929] font-semibold bg-[#00F6C5] hover:bg-[#00BFA5] rounded-lg cursor-pointer"
            >
              Add Staff
            </button>
          </form>
        )}

        <div className="bg-[#0F2532] border border-[#16404A] rounded-xl divide-y divide-[#16404A]">
          <div className="p-4 flex items-center justify-between text-sm">
            <div>
              <p className="font-medium text-[#F4F7FA]">Primary Owner Account</p>
              <p className="text-xs text-[#AABBC7]">bonfacenyakundi222@gmail.com</p>
            </div>
            <span className="text-xs font-medium text-[#00F6C5]">Owner</span>
          </div>
          {admins.map((m) => (
            <div key={m.id} className="p-4 flex items-center justify-between text-sm">
              <div>
                <p className="font-medium text-[#F4F7FA]">{m.displayName}</p>
                <p className="text-xs text-[#AABBC7]">
                  {m.email} · {m.role}
                </p>
              </div>
              {isOwner && (
                <button
                  type="button"
                  onClick={async () => {
                    await removeAdminMember(m.id, m.email);
                    await onReload();
                    onNotify(`Removed ${m.email}.`);
                  }}
                  className="text-red-300 hover:bg-red-950/60 p-1.5 rounded-md cursor-pointer"
                  aria-label={`Remove ${m.email}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-lg font-semibold text-[#F4F7FA]">Audit Trail</h3>
        <div className="bg-[#0F2532] border border-[#16404A] rounded-xl divide-y divide-[#16404A]">
          {auditLogs.length === 0 ? (
            <p className="py-8 px-5 text-center text-sm text-[#AABBC7]">No admin activity logged yet.</p>
          ) : (
            auditLogs.map((log) => (
              <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-medium text-[#F4F7FA]">{log.summary}</p>
                  <p className="text-[#AABBC7] mt-0.5">
                    {log.actorEmail} · {log.action}
                  </p>
                </div>
                <span className="text-[#AABBC7] tabular-nums shrink-0">
                  {formatDateTime(log.createdAt)}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
