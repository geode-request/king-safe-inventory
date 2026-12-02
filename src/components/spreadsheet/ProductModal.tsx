import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { Field, Modal } from '../ui';
import { useProducts } from '../../context/ProductsContext';
import { useToast } from '../../context/ToastContext';
import { usePrefs } from '../../context/PrefsContext';

const UNITS = ['pcs', 'boxes', 'packs', 'sets', 'kg', 'liters', 'rolls', 'pairs', 'bags'];

interface Form { product_name: string; quantity: string; unit: string; cost_price: string; selling_price: string; minimum_stock: string }
const EMPTY: Form = { product_name: '', quantity: '0', unit: 'pcs', cost_price: '0', selling_price: '0', minimum_stock: '0' };

export default function ProductModal({ onClose, onCreated }: { onClose: () => void; onCreated?: (id: string) => void }) {
  const { products, addProduct } = useProducts();
  const { toast } = useToast();
  const { prefs } = usePrefs();
  const [f, setF] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState('');

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setF((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Partial<Record<keyof Form, string>> = {};
    const name = f.product_name.trim();
    if (!name) errs.product_name = 'Product name is required';
    else if (name.length > 200) errs.product_name = 'Max 200 characters';
    else if (products.some((p) => p.product_name.trim().toLowerCase() === name.toLowerCase())) errs.product_name = 'A product with this name already exists';
    const qty = Number(f.quantity);
    if (f.quantity.trim() === '' || !Number.isInteger(qty) || qty < 0) errs.quantity = 'Whole number, 0 or more';
    if (!f.unit.trim()) errs.unit = 'Unit is required';
    else if (f.unit.trim().length > 40) errs.unit = 'Max 40 characters';
    const cost = Number(f.cost_price);
    if (f.cost_price.trim() === '' || !Number.isFinite(cost) || cost < 0) errs.cost_price = 'Amount, 0 or more';
    const sell = Number(f.selling_price);
    if (f.selling_price.trim() === '' || !Number.isFinite(sell) || sell < 0) errs.selling_price = 'Amount, 0 or more';
    const min = Number(f.minimum_stock);
    if (f.minimum_stock.trim() === '' || !Number.isInteger(min) || min < 0) errs.minimum_stock = 'Whole number, 0 or more';
    setErrors(errs);
    if (Object.keys(errs).length) return;

    setBusy(true); setServerError('');
    try {
      const p = await addProduct({
        product_name: name, quantity: qty, unit: f.unit.trim(),
        cost_price: Math.round(cost * 100) / 100, selling_price: Math.round(sell * 100) / 100, minimum_stock: min,
      });
      toast('success', `"${p.product_name}" added to inventory.`);
      onCreated?.(p.id);
      onClose();
    } catch (err) {
      setServerError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Add Product" onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" form="add-product-form" className="btn-gold" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save Product
          </button>
        </>
      }
    >
      <form id="add-product-form" onSubmit={submit} className="grid grid-cols-2 gap-4" noValidate>
        <div className="col-span-2">
          <Field label="Product Name" error={errors.product_name}>
            <input autoFocus className="input" value={f.product_name} onChange={set('product_name')} placeholder="e.g. Steel Vault Door 36in" />
          </Field>
        </div>
        <Field label="Quantity" error={errors.quantity}>
          <input className="input" inputMode="numeric" value={f.quantity} onChange={set('quantity')} />
        </Field>
        <Field label="Unit" error={errors.unit}>
          <input className="input" list="unit-options" value={f.unit} onChange={set('unit')} />
          <datalist id="unit-options">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        </Field>
        <Field label={`Cost Price (${prefs.currency})`} error={errors.cost_price}>
          <input className="input" inputMode="decimal" value={f.cost_price} onChange={set('cost_price')} />
        </Field>
        <Field label={`Selling Price (${prefs.currency})`} error={errors.selling_price} hint={Number(f.selling_price) < Number(f.cost_price) ? 'Selling price is below cost.' : undefined}>
          <input className="input" inputMode="decimal" value={f.selling_price} onChange={set('selling_price')} />
        </Field>
        <div className="col-span-2">
          <Field label="Minimum Stock" error={errors.minimum_stock} hint="A low-stock alert triggers when quantity is at or below this number.">
            <input className="input" inputMode="numeric" value={f.minimum_stock} onChange={set('minimum_stock')} />
          </Field>
        </div>
        {serverError && <p role="alert" className="col-span-2 text-sm text-bad">{serverError}</p>}
      </form>
    </Modal>
  );
}
