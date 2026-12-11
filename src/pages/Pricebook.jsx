import { useState, useMemo } from 'react';
import { BookOpen, Upload, Search, Edit2, Trash2, X } from 'lucide-react';
import { UpPlus } from '../components/ui/icons';
import { useNavigate } from 'react-router-dom';
import { useGet, useMutation } from '../hooks/useApi';
import { Card, LoadingSpinner, EmptyState, Modal, Input, Button, Select, Toggle } from '../components/ui';
import { useSnackbar } from '../components/ui/Snackbar';
import { useAuth } from '../hooks/useAuth';
import { uploadsApi, pricebookApi } from '../lib/api';

// P2.14 GAP 3: a pricebook item is either LABOR (work you perform) or a MATERIAL
// (a part/product). Legacy service/part rows are normalized below; the estimate-line
// 'discount'/'service' handling is separate (not a pricebook item type).
const ITEM_TYPE_OPTIONS = [
  { value: 'labor', label: 'Labor' },
  { value: 'material', label: 'Material' },
];

// Map any legacy item_type to the reduced set so the Select always shows a valid option.
function normalizeItemType(t) {
  return (t === 'material' || t === 'part') ? 'material' : 'labor';
}

function formatCurrency(v) {
  return '$' + Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const emptyItemForm = () => ({
  name: '', sku: '', description: '', unit_price: '', cost_price: '',
  item_type: 'labor', is_active: true, category_id: '', image_url: '',
  taxable: false, // QA#57: same default as Android's item form
});

export default function Pricebook() {
  const navigate = useNavigate();
  const { showSnack } = useSnackbar();
  const { can } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState(null);
  const [categorySearch, setCategorySearch] = useState('');
  // QA#93: edit / delete a category on web, same as Android (name + taxable; delete asks first).
  const [catEdit, setCatEdit] = useState(null);          // { name, taxable }
  const [catDelete, setCatDelete] = useState(false);
  const [catBusy, setCatBusy] = useState(false);
  const [itemSearch, setItemSearch] = useState('');

  // Modals
  const [addCatModal, setAddCatModal] = useState(false);
  const [catName, setCatName] = useState('');
  const [itemModal, setItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null); // null = add, item = edit
  const [itemForm, setItemForm] = useState(emptyItemForm());
  const [deleteModal, setDeleteModal] = useState(null); // item to delete
  const [uploadingImg, setUploadingImg] = useState(false); // P2.14 GAP 1

  const { mutate, loading: saving } = useMutation();

  const { data: catData, loading: catLoading, refetch: refetchCats } = useGet('/pricebook/categories');
  const { data: itemsData, loading: itemsLoading, refetch: refetchItems } = useGet(
    selectedCategory ? `/pricebook/items?category_id=${selectedCategory.id || selectedCategory._id}` : null,
    [selectedCategory?.id]
  );

  const categories = catData?.categories || catData || [];
  const items = itemsData?.items || itemsData || [];

  const filteredCategories = useMemo(() => {
    if (!categorySearch.trim()) return categories;
    return categories.filter(c => c.name?.toLowerCase().includes(categorySearch.toLowerCase()));
  }, [categories, categorySearch]);

  const filteredItems = useMemo(() => {
    if (!itemSearch.trim()) return items;
    const q = itemSearch.toLowerCase();
    return items.filter(i => i.name?.toLowerCase().includes(q) || i.sku?.toLowerCase().includes(q));
  }, [items, itemSearch]);

  async function handleAddCategory() {
    if (!catName.trim()) { showSnack('Name required', 'error'); return; }
    try {
      await mutate('post', '/pricebook/categories', { name: catName.trim() });
      showSnack('Category added', 'success');
      setCatName('');
      setAddCatModal(false);
      refetchCats();
    } catch {
      showSnack('Failed to add category', 'error');
    }
  }

  function openAddItem() {
    setEditingItem(null);
    setItemForm({ ...emptyItemForm(), category_id: selectedCategory?.id || selectedCategory?._id || '' });
    setItemModal(true);
  }

  function openEditItem(item) {
    setEditingItem(item);
    setItemForm({
      name: item.name || '',
      sku: item.sku || '',
      description: item.description || '',
      unit_price: item.unit_price?.toString() || item.price?.toString() || '',
      cost_price: item.cost_price?.toString() || '',
      item_type: normalizeItemType(item.item_type),
      is_active: item.is_active !== false,
      taxable: item.taxable === true, // QA#57
      category_id: item.category_id || selectedCategory?.id || selectedCategory?._id || '',
      image_url: item.image_url || '',
    });
    setItemModal(true);
  }

  async function handleSaveItem() {
    if (!itemForm.name.trim()) { showSnack('Item name required', 'error'); return; }
    try {
      const payload = {
        ...itemForm,
        unit_price: Number(itemForm.unit_price) || 0,
        cost_price: Number(itemForm.cost_price) || 0,
        category_id: itemForm.category_id || selectedCategory?.id || selectedCategory?._id,
      };
      if (editingItem) {
        await mutate('put', `/pricebook/items/${editingItem.id || editingItem._id}`, payload);
        showSnack('Item updated', 'success');
      } else {
        await mutate('post', '/pricebook/items', payload);
        showSnack('Item added', 'success');
      }
      setItemModal(false);
      setEditingItem(null);
      setItemForm(emptyItemForm());
      refetchItems();
      refetchCats();
    } catch {
      showSnack('Failed to save item', 'error');
    }
  }

  async function handleDeleteItem(item) {
    try {
      await mutate('delete', `/pricebook/items/${item.id || item._id}`);
      showSnack('Item deleted', 'success');
      setDeleteModal(null);
      refetchItems();
      refetchCats();
    } catch {
      showSnack('Failed to delete item', 'error');
    }
  }

  function handleItemFormChange(e) {
    const { name, value, type, checked } = e.target;
    setItemForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
  }

  // P2.14 GAP 1: upload an image (mirrors Android's uploadPricebookImage + the estimate
  // attach-photo 2-step) → POST /uploads multipart → { url } → store in image_url.
  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const res = await uploadsApi.upload(file, 'pricebook_item', '', 'pricebook');
      const url = res.data?.url || res.data?.secure_url;
      if (url) setItemForm(prev => ({ ...prev, image_url: url }));
      else showSnack('Upload failed', 'error');
    } catch {
      showSnack('Image upload failed', 'error');
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  }

  return (
    <div className="p-4 max-w-3xl mx-auto pb-8">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-xl font-bold text-ink">Pricebook</h1>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            onClick={() => navigate('/import?type=pricebook')}
          >
            <Upload size={14} /> Import
          </Button>
          {!selectedCategory && (
            <Button onClick={() => { setCatName(''); setAddCatModal(true); }}>
              <UpPlus size={14} /> Category
            </Button>
          )}
        </div>
      </div>

      {!selectedCategory ? (
        <>
          {/* Category search */}
          <div className="relative mb-4">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Search categories..."
              value={categorySearch}
              onChange={e => setCategorySearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-hairline bg-card focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px] text-sm"
            />
          </div>

          {catLoading ? (
            <LoadingSpinner />
          ) : filteredCategories.length === 0 ? (
            <EmptyState icon={BookOpen} title="No categories" description="Add categories to your pricebook." />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {filteredCategories.map((cat) => (
                <Card key={cat.id || cat._id} onClick={() => { setSelectedCategory(cat); setItemSearch(''); }}>
                  <div className="text-center py-2">
                    <div className="w-12 h-12 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-2">
                      <BookOpen size={22} className="text-blue" />
                    </div>
                    <p className="font-semibold text-ink">{cat.name}</p>
                    {cat.item_count != null && (
                      <p className="text-xs text-muted mt-0.5">{cat.item_count} items</p>
                    )}
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {/* Category items view */}
          <div className="flex items-center gap-3 mb-4">
            <button
              onClick={() => { setSelectedCategory(null); setCategorySearch(''); }}
              className="text-sm text-blue font-medium min-h-[44px] flex items-center"
            >
              ← All Categories
            </button>
            <h2 className="font-semibold text-ink flex-1">{selectedCategory.name}</h2>
            {can('pricebook','edit_self') && (<>
              <Button variant="outlined" onClick={() => setCatEdit({ name: selectedCategory.name || '', taxable: !!selectedCategory.taxable })}>Edit</Button>
              <Button variant="danger" onClick={() => setCatDelete(true)}>Delete</Button>
            </>)}
            {can('pricebook','edit_self') && (
            <Button
              variant="ghost"
              onClick={openAddItem}
            >
              <UpPlus size={16} /> Add Item
            </Button>
            )}
          </div>

          {/* QA#93 category edit / delete */}
          <Modal isOpen={!!catEdit} onClose={() => setCatEdit(null)} title="Edit Category">
            {catEdit && (<div className="space-y-3">
              <Input label="Category name" value={catEdit.name} onChange={e => setCatEdit(c => ({ ...c, name: e.target.value }))} />
              <div className="flex items-center justify-between min-h-[44px]"><span className="text-ink">Taxable</span><Toggle checked={catEdit.taxable} onChange={() => setCatEdit(c => ({ ...c, taxable: !c.taxable }))} /></div>
              <div className="flex gap-2 justify-end">
                <Button variant="outlined" onClick={() => setCatEdit(null)}>Cancel</Button>
                <Button loading={catBusy} disabled={!catEdit.name.trim()} onClick={async () => {
                  setCatBusy(true);
                  try {
                    const id = selectedCategory.id || selectedCategory._id;
                    await pricebookApi.updateCategory(id, { name: catEdit.name.trim(), taxable: catEdit.taxable });
                    setSelectedCategory(sc => ({ ...sc, name: catEdit.name.trim(), taxable: catEdit.taxable }));
                    setCatEdit(null); refetchCats(); showSnack('Category saved', 'success');
                  } catch (err) { showSnack(err?.response?.data?.error || 'Could not save the category', 'error'); }
                  finally { setCatBusy(false); }
                }}>Save</Button>
              </div>
            </div>)}
          </Modal>
          <Modal isOpen={catDelete} onClose={() => setCatDelete(false)} title="Delete Category?">
            <p className="text-sm text-ink mb-4">"{selectedCategory?.name}" and all its items will be removed.</p>
            <div className="flex gap-2 justify-end">
              <Button variant="outlined" onClick={() => setCatDelete(false)}>Cancel</Button>
              <Button variant="danger" loading={catBusy} onClick={async () => {
                setCatBusy(true);
                try {
                  await pricebookApi.deleteCategory(selectedCategory.id || selectedCategory._id);
                  setCatDelete(false); setSelectedCategory(null); refetchCats(); showSnack('Category deleted', 'success');
                } catch (err) { showSnack(err?.response?.data?.error || 'Could not delete the category', 'error'); }
                finally { setCatBusy(false); }
              }}>Delete</Button>
            </div>
          </Modal>
          {/* Item search within category */}
          <div className="relative mb-4">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="text"
              placeholder="Search items by name or SKU..."
              value={itemSearch}
              onChange={e => setItemSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-hairline bg-card focus:outline-none focus:ring-2 focus:ring-blue min-h-[44px] text-sm"
            />
            {itemSearch && (
              <button onClick={() => setItemSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted">
                <X size={16} />
              </button>
            )}
          </div>

          {itemsLoading ? (
            <LoadingSpinner />
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No items"
              description="Add items to this category."
              action={can('pricebook','edit_self') ? <Button onClick={openAddItem} size="sm">Add Item</Button> : null}
            />
          ) : (
            <div className="space-y-2">
              {filteredItems.map((item) => (
                <Card key={item.id || item._id}>
                  <div className="flex items-center justify-between gap-3">
                    {item.image_url && (
                      <img src={item.image_url} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0 border border-hairline" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-medium text-ink">{item.name}</p>
                        {item.is_active === false && (
                          <span className="text-xs bg-background text-muted px-1.5 py-0.5 rounded-full">Inactive</span>
                        )}
                      </div>
                      {item.sku && <p className="text-xs text-muted">SKU: {item.sku}</p>}
                      {item.description && <p className="text-xs text-muted truncate">{item.description}</p>}
                      {item.item_type && (
                        <span className="text-xs text-muted capitalize">{item.item_type}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <p className="font-bold text-blue">{formatCurrency(item.unit_price || item.price)}</p>
                      {can('pricebook','full') && (<>
                      <button
                        onClick={(e) => { e.stopPropagation(); openEditItem(item); }}
                        className="p-2 text-muted hover:text-blue min-h-[44px] min-w-[44px] flex items-center justify-center"
                      >
                        <Edit2 size={16} />
                      </button>
                      <button
                        onClick={(e) => { e.stopPropagation(); setDeleteModal(item); }}
                        className="p-2 text-muted hover:text-red-500 min-h-[44px] min-w-[44px] flex items-center justify-center"
                      >
                        <Trash2 size={16} />
                      </button>
                      </>)}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}

      {/* Add Category Modal */}
      <Modal
        isOpen={addCatModal}
        onClose={() => setAddCatModal(false)}
        title="Add Category"
        footer={
          <>
            <Button variant="outlined" onClick={() => setAddCatModal(false)}>Cancel</Button>
            <Button loading={saving} onClick={handleAddCategory}>Save Category</Button>
          </>
        }
      >
        <Input
          label="Category Name"
          value={catName}
          onChange={e => setCatName(e.target.value)}
          placeholder="e.g. HVAC Services"
          autoFocus
        />
      </Modal>

      {/* Add/Edit Item Modal */}
      <Modal
        isOpen={itemModal}
        onClose={() => { setItemModal(false); setEditingItem(null); }}
        title={editingItem ? 'Edit Item' : 'Add Item'}
        footer={
          <>
            <Button variant="outlined" onClick={() => { setItemModal(false); setEditingItem(null); }}>Cancel</Button>
            <Button loading={saving} onClick={handleSaveItem}>{editingItem ? 'Save' : 'Add Item'}</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Item Name *"
            name="name"
            value={itemForm.name}
            onChange={handleItemFormChange}
            placeholder="e.g. AC Filter Replacement"
          />
          <Input
            label="SKU"
            name="sku"
            value={itemForm.sku}
            onChange={handleItemFormChange}
            placeholder="e.g. AC-FILTER-001"
          />
          <Input
            label="Description"
            name="description"
            value={itemForm.description}
            onChange={handleItemFormChange}
            placeholder="Short description..."
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Unit Price ($) *"
              type="number"
              name="unit_price"
              value={itemForm.unit_price}
              onChange={handleItemFormChange}
              placeholder="0.00"
            />
            <Input
              label="Cost Price ($)"
              type="number"
              name="cost_price"
              value={itemForm.cost_price}
              onChange={handleItemFormChange}
              placeholder="0.00"
            />
          </div>
          <Select
            label="Category"
            name="category_id"
            value={itemForm.category_id}
            onChange={handleItemFormChange}
            options={[
              { value: '', label: 'Select category...' },
              ...categories.map(c => ({ value: c.id || c._id, label: c.name })),
            ]}
          />
          <Select
            label="Item Type"
            name="item_type"
            value={itemForm.item_type}
            onChange={handleItemFormChange}
            options={ITEM_TYPE_OPTIONS}
          />
          {/* P2.14 GAP 1: image upload (primary) + URL field (secondary), mirrors Android */}
          <div>
            <label className="block text-sm font-medium text-ink mb-1">Image</label>
            <div className="flex items-center gap-3">
              {itemForm.image_url && (
                <img src={itemForm.image_url} alt="Preview" className="w-16 h-16 rounded-xl object-cover border border-hairline flex-shrink-0" />
              )}
              <label className="flex items-center gap-1.5 text-sm text-blue font-medium px-3 py-2 rounded-xl border border-blue min-h-[44px] cursor-pointer hover:bg-blue-50 transition-colors">
                <Upload size={14} /> {uploadingImg ? 'Uploading…' : (itemForm.image_url ? 'Replace' : 'Upload')}
                <input type="file" accept="image/*" className="hidden" disabled={uploadingImg} onChange={handleImageUpload} />
              </label>
              {itemForm.image_url && (
                <Button type="button" variant="ghost-danger" onClick={() => setItemForm(prev => ({ ...prev, image_url: '' }))}>Remove</Button>
              )}
            </div>
          </div>
          <Input
            label="Or image URL"
            name="image_url"
            value={itemForm.image_url}
            onChange={handleItemFormChange}
            placeholder="https://..."
          />
          {/* QA#57: Taxable switch (Android's item form has one; without it web-made items
              were never taxed). Sent as pricebook_items.taxable. */}
          <div className="flex items-center justify-between py-1">
            <span className="text-sm font-medium text-ink">Taxable</span>
            <Toggle
              checked={itemForm.taxable}
              onChange={e => setItemForm(prev => ({ ...prev, taxable: e.target.checked }))}
            />
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-sm font-medium text-ink">Active</span>
            <Toggle
              checked={itemForm.is_active}
              onChange={e => setItemForm(prev => ({ ...prev, is_active: e.target.checked }))}
            />
          </div>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteModal)}
        onClose={() => setDeleteModal(null)}
        title="Delete Item"
        footer={
          <>
            <Button variant="outlined" onClick={() => setDeleteModal(null)}>Cancel</Button>
            <Button variant="danger" loading={saving} onClick={() => handleDeleteItem(deleteModal)}>Delete</Button>
          </>
        }
      >
        <p className="text-ink">
          Delete <strong>{deleteModal?.name}</strong>? This action cannot be undone.
        </p>
      </Modal>
    </div>
  );
}
