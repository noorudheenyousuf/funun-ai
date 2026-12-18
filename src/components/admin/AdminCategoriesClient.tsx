'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Layers, Plus, Sparkles, Pencil, Trash2, Check, X, Loader2 } from 'lucide-react';
import type { CategoryRecord } from '@/types/database';
import {
  adminAutoOrganizeCategoriesAction,
  adminCreateCategoryAction,
  adminDeleteCategoryAction,
  adminUpdateCategoryAction,
} from '@/lib/library/actions';

export function AdminCategoriesClient({
  categories,
  bookCounts,
}: {
  categories: CategoryRecord[];
  bookCounts: Record<string, number>;
}) {
  const router = useRouter();
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [sortOrder, setSortOrder] = useState(50);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editAr, setEditAr] = useState('');
  const [editEn, setEditEn] = useState('');
  const [editSort, setEditSort] = useState(1);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim() || !nameEn.trim() || busy) return;
    setBusy(true);
    setStatusMsg(null);
    const res = await adminCreateCategoryAction({
      name_ar: nameAr,
      name_en: nameEn,
      sort_order: sortOrder,
    });
    setBusy(false);
    if (!res.ok) {
      setStatusMsg(res.error || 'Failed to create category.');
      return;
    }
    setNameAr('');
    setNameEn('');
    setStatusMsg('Category created.');
    router.refresh();
  };

  const handleAutoOrganize = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    const res = await adminAutoOrganizeCategoriesAction();
    setBusy(false);
    if (!res.ok) {
      setStatusMsg(res.error || 'Auto-organize failed.');
      return;
    }
    setStatusMsg(
      `Organized ${res.updatedCount || 0} book(s)${
        res.createdCategories ? ` and created ${res.createdCategories} new category(ies)` : ''
      }.`
    );
    router.refresh();
  };

  const startEdit = (c: CategoryRecord) => {
    setEditingId(c.id);
    setEditAr(c.name_ar);
    setEditEn(c.name_en);
    setEditSort(c.sort_order);
  };

  const saveEdit = async (id: string) => {
    if (busy) return;
    setBusy(true);
    const res = await adminUpdateCategoryAction({
      id,
      name_ar: editAr,
      name_en: editEn,
      sort_order: editSort,
    });
    setBusy(false);
    if (!res.ok) {
      setStatusMsg(res.error || 'Update failed.');
      return;
    }
    setEditingId(null);
    router.refresh();
  };

  const handleDelete = async (c: CategoryRecord) => {
    if (busy) return;
    if (!window.confirm(`Delete category "${c.name_en}"? Books inside will become uncategorized.`)) {
      return;
    }
    setBusy(true);
    const res = await adminDeleteCategoryAction(c.id);
    setBusy(false);
    if (!res.ok) {
      setStatusMsg(res.error || 'Delete failed.');
      return;
    }
    router.refresh();
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Auto-Organize & Add New Category */}
      <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#292929] dark:text-foreground">
              Add or Auto-Organize Categories
            </h2>
            <p className="text-xs text-[#777777] dark:text-muted-foreground">
              Create new categories anytime or auto-assign all books by Madhhab &amp; discipline.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAutoOrganize}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#A67C2E] text-white text-xs font-semibold hover:bg-[#8E6822] disabled:opacity-50 transition-colors"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Auto-Organize All Books</span>
          </button>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <input
            type="text"
            dir="rtl"
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            placeholder="Arabic Name (e.g. الفقه الشافعي)"
            className="rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background px-3 py-2 text-xs text-[#292929] dark:text-foreground font-arabic"
            required
          />
          <input
            type="text"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder="English Name (e.g. Shafi'i Fiqh)"
            className="rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background px-3 py-2 text-xs text-[#292929] dark:text-foreground"
            required
          />
          <input
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(Number(e.target.value) || 1)}
            placeholder="Sort Order"
            className="rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background px-3 py-2 text-xs text-[#292929] dark:text-foreground"
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-[#C29D3D] bg-[#FAF3E0] text-[#7A5917] text-xs font-semibold hover:bg-[#F3E5C2] disabled:opacity-50 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Category</span>
          </button>
        </form>

        {statusMsg && (
          <p className="text-xs font-medium text-[#8E6822] bg-[#FAF3E0] px-3 py-2 rounded-lg">
            {statusMsg}
          </p>
        )}
      </div>

      {/* Categories Table */}
      <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface overflow-x-auto shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FCFBF7] dark:bg-muted/60 border-b border-[#E8E3D6] dark:border-border text-[#777777] dark:text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">#</th>
              <th className="px-4 py-3 font-semibold">English Name</th>
              <th className="px-4 py-3 font-semibold">Arabic Name</th>
              <th className="px-4 py-3 font-semibold">Slug</th>
              <th className="px-4 py-3 font-semibold text-right">Books</th>
              <th className="px-4 py-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E3D6] dark:divide-border">
            {categories.map((c) => {
              const isEditing = editingId === c.id;
              return (
                <tr key={c.id} className="hover:bg-[#FCFBF7] dark:hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-[#777777]">
                    {isEditing ? (
                      <input
                        type="number"
                        value={editSort}
                        onChange={(e) => setEditSort(Number(e.target.value) || 1)}
                        className="w-14 rounded border border-[#C29D3D] px-1.5 py-0.5 text-xs"
                      />
                    ) : (
                      c.sort_order
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#292929] dark:text-foreground">
                    {isEditing ? (
                      <input
                        type="text"
                        value={editEn}
                        onChange={(e) => setEditEn(e.target.value)}
                        className="w-full rounded border border-[#C29D3D] px-2 py-1 text-xs"
                      />
                    ) : (
                      c.name_en
                    )}
                  </td>
                  <td
                    className="px-4 py-3 font-classical text-base text-[#967323] dark:text-primary"
                    dir="rtl"
                  >
                    {isEditing ? (
                      <input
                        type="text"
                        dir="rtl"
                        value={editAr}
                        onChange={(e) => setEditAr(e.target.value)}
                        className="w-full rounded border border-[#C29D3D] px-2 py-1 text-xs font-arabic"
                      />
                    ) : (
                      c.name_ar
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[#777777]">{c.slug}</td>
                  <td className="px-4 py-3 text-right font-mono font-bold text-[#292929] dark:text-foreground">
                    {bookCounts[c.id] || 0}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void saveEdit(c.id)}
                            className="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-50"
                            title="Save"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 rounded-lg text-[#777777] hover:bg-muted"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(c)}
                            className="p-1.5 rounded-lg text-[#777777] hover:text-[#292929] hover:bg-[#F5F1E6]"
                            title="Edit"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(c)}
                            className="p-1.5 rounded-lg text-[#777777] hover:text-red-600 hover:bg-red-50"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {categories.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-[#777777]">
                  <Layers className="w-5 h-5 mx-auto mb-1 opacity-50" />
                  No categories yet. Add one above or click Auto-Organize All Books.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
