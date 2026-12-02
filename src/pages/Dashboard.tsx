import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, Boxes, DollarSign, PackageMinus, PackagePlus, PackageX, Plus, Table2, Layers,
} from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { useProducts } from '../context/ProductsContext';
import { useAuth } from '../context/AuthContext';
import { usePrefs } from '../context/PrefsContext';
import { useActivity, useTransactions } from '../hooks/useTransactions';
import { daysAgoISO, fmtDateTime, fmtNum } from '../lib/format';
import { stockStatus, TX_LABEL } from '../lib/types';
import { EmptyState, ErrorBanner, PageTitle, StatCard, StatusBadge } from '../components/ui';

const GOLD = '#D4AF37', LIGHT = '#F5D77A', OK = '#3FB950', WARN = '#E3B341', BAD = '#F85149', GRID = '#2a2a2a', AXIS = '#A0A0A0';
const tooltipStyle = { background: '#141414', border: '1px solid #333', borderRadius: 8, color: '#fff', fontSize: 12 };

function Panel({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`card p-5 ${className}`}>
      <h3 className="panel-title mb-4">{title}</h3>
      {children}
    </div>
  );
}

const short = (s: string, n = 14) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export default function Dashboard() {
  const { products, loading, error, refresh } = useProducts();
  const { perms } = useAuth();
  const { money, moneyCompact } = usePrefs();
  const from = useMemo(() => daysAgoISO(13), []);
  const { tx } = useTransactions({ from });
  const { logs } = useActivity(8);

  const stats = useMemo(() => {
    let units = 0, value = 0, sales = 0, low = 0, out = 0;
    for (const p of products) {
      units += p.quantity; value += p.quantity * p.cost_price; sales += p.quantity * p.selling_price;
      const s = stockStatus(p);
      if (s === 'low') low++; else if (s === 'out') out++;
    }
    return { units, value, sales, low, out, normal: products.length - low - out };
  }, [products]);

  const week = useMemo(() => {
    const cutoff = daysAgoISO(6);
    let inn = 0, outt = 0;
    for (const t of tx) {
      if (t.transaction_date < cutoff) continue;
      if (t.transaction_type === 'stock_in') inn += t.quantity_changed;
      if (t.transaction_type === 'stock_out') outt += -t.quantity_changed;
    }
    return { inn, outt };
  }, [tx]);

  const flow = useMemo(() => {
    const days: { date: string; label: string; In: number; Out: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = daysAgoISO(i);
      days.push({ date: d, label: d.slice(5).replace('-', '/'), In: 0, Out: 0 });
    }
    const idx = new Map(days.map((d) => [d.date, d]));
    for (const t of tx) {
      const d = idx.get(t.transaction_date);
      if (!d) continue;
      if (t.transaction_type === 'stock_in') d.In += t.quantity_changed;
      else if (t.transaction_type === 'stock_out') d.Out += -t.quantity_changed;
    }
    return days;
  }, [tx]);

  const topQty = useMemo(() => [...products].sort((a, b) => b.quantity - a.quantity).slice(0, 5).map((p) => ({ name: short(p.product_name, 18), full: p.product_name, Quantity: p.quantity })), [products]);
  const topValue = useMemo(() => [...products].map((p) => ({ name: short(p.product_name), full: p.product_name, Value: Math.round(p.quantity * p.cost_price * 100) / 100 })).sort((a, b) => b.Value - a.Value).slice(0, 8), [products]);
  const dist = [
    { name: 'Normal', value: stats.normal, color: OK },
    { name: 'Low', value: stats.low, color: WARN },
    { name: 'Out of stock', value: stats.out, color: BAD },
  ].filter((d) => d.value > 0);
  const alerts = useMemo(
    () => products.filter((p) => stockStatus(p) !== 'normal').sort((a, b) => a.quantity - b.quantity).slice(0, 8),
    [products],
  );

  return (
    <div>
      <PageTitle title="Dashboard" subtitle="A live overview of King Safe inventory." />
      {error && <ErrorBanner text={error} onRetry={() => void refresh()} />}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard icon={Boxes} label="Total Products" value={fmtNum(products.length)} hint={loading ? 'Loading…' : `${fmtNum(stats.normal)} at normal stock`} />
        <StatCard icon={Layers} label="Total Stock Units" value={fmtNum(stats.units)} hint={`This week: +${fmtNum(week.inn)} in / −${fmtNum(week.outt)} out`} />
        <StatCard icon={AlertTriangle} label="Low Stock Items" value={fmtNum(stats.low)} tone={stats.low ? 'warn' : undefined} hint="At or below minimum" />
        <StatCard icon={PackageX} label="Out of Stock" value={fmtNum(stats.out)} tone={stats.out ? 'bad' : undefined} hint="Quantity is zero" />
        <StatCard icon={DollarSign} label="Inventory Value" value={moneyCompact(stats.value)} hint={`Potential sales ${moneyCompact(stats.sales)}`} />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {perms.canEditProducts && <Link to="/inventory?add=1" className="btn-gold"><Plus className="h-4 w-4" />Add Product</Link>}
        <Link to="/stock-in" className="btn"><PackagePlus className="h-4 w-4" />Stock In</Link>
        <Link to="/stock-out" className="btn"><PackageMinus className="h-4 w-4" />Stock Out</Link>
        <Link to="/inventory" className="btn"><Table2 className="h-4 w-4" />View Inventory</Link>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Panel title="Inventory Quantity Overview">
          {products.length === 0 ? <EmptyState icon={Boxes} title="No products yet" /> : (
            <div className="h-64">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={dist} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3} stroke="none">
                    {dist.map((d) => <Cell key={d.name} fill={d.color} />)}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 12, color: AXIS }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
        <Panel title="Stock In vs Stock Out (14 days)" className="lg:col-span-2">
          <div className="h-64">
            <ResponsiveContainer>
              <AreaChart data={flow} margin={{ left: -10, right: 8, top: 4 }}>
                <defs>
                  <linearGradient id="gIn" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={GOLD} stopOpacity={0.5} /><stop offset="100%" stopColor={GOLD} stopOpacity={0} /></linearGradient>
                  <linearGradient id="gOut" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={BAD} stopOpacity={0.4} /><stop offset="100%" stopColor={BAD} stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" stroke={AXIS} tick={{ fontSize: 11 }} tickLine={false} />
                <YAxis stroke={AXIS} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 12, color: AXIS }} />
                <Area type="monotone" dataKey="In" stroke={GOLD} fill="url(#gIn)" strokeWidth={2} />
                <Area type="monotone" dataKey="Out" stroke={BAD} fill="url(#gOut)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Inventory Valuation (top 8 by cost value)" className="lg:col-span-2">
          {topValue.length === 0 ? <EmptyState icon={DollarSign} title="No data yet" /> : (
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={topValue} margin={{ left: -4, right: 8, top: 4 }}>
                  <CartesianGrid stroke={GRID} vertical={false} />
                  <XAxis dataKey="name" stroke={AXIS} tick={{ fontSize: 11 }} tickLine={false} interval={0} />
                  <YAxis stroke={AXIS} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={(v) => moneyCompact(v as number)} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => money(v as number)} labelFormatter={(_, p) => (p?.[0]?.payload as { full?: string })?.full ?? ''} cursor={{ fill: 'rgba(212,175,55,0.08)' }} />
                  <Bar dataKey="Value" fill={GOLD} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
        <Panel title="Top 5 Products by Quantity">
          {topQty.length === 0 ? <EmptyState icon={Boxes} title="No data yet" /> : (
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={topQty} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid stroke={GRID} horizontal={false} />
                  <XAxis type="number" stroke={AXIS} tick={{ fontSize: 11 }} tickLine={false} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" stroke={AXIS} tick={{ fontSize: 11 }} tickLine={false} width={110} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'rgba(212,175,55,0.08)' }} labelFormatter={(_, p) => (p?.[0]?.payload as { full?: string })?.full ?? ''} />
                  <Bar dataKey="Quantity" fill={LIGHT} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Low Stock Alerts">
          {alerts.length === 0 ? <p className="py-6 text-center text-sm text-muted">No alerts — all stock levels are healthy.</p> : (
            <ul className="space-y-1">
              {alerts.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-panel">
                  <div className="min-w-0"><div className="truncate text-sm">{p.product_name}</div><div className="text-xs text-muted">{fmtNum(p.quantity)} {p.unit} · min {fmtNum(p.minimum_stock)}</div></div>
                  <StatusBadge status={stockStatus(p)} />
                </li>
              ))}
            </ul>
          )}
          {alerts.length > 0 && <Link to="/inventory?status=low" className="mt-3 inline-flex items-center gap-1 text-xs text-gold hover:underline">View in inventory <ArrowRight className="h-3 w-3" /></Link>}
        </Panel>

        <Panel title="Recent Transactions">
          {tx.length === 0 ? <p className="py-6 text-center text-sm text-muted">No transactions in the last 14 days.</p> : (
            <ul className="divide-y divide-line/60">
              {tx.slice(0, 7).map((t) => (
                <li key={t.id} className="py-2.5">
                  <div className="flex justify-between gap-3 text-sm"><span className="truncate">{t.product_name}</span>
                    <span className={`shrink-0 font-semibold tabular-nums ${t.quantity_changed >= 0 ? 'text-ok' : 'text-bad'}`}>{t.quantity_changed > 0 ? '+' : ''}{fmtNum(t.quantity_changed)}</span></div>
                  <div className="text-xs text-muted">{TX_LABEL[t.transaction_type]} · {fmtDateTime(t.created_at)}</div>
                </li>
              ))}
            </ul>
          )}
          <Link to="/history" className="mt-3 inline-flex items-center gap-1 text-xs text-gold hover:underline">Full history <ArrowRight className="h-3 w-3" /></Link>
        </Panel>

        <Panel title="Recent Activity">
          {logs.length === 0 ? <p className="py-6 text-center text-sm text-muted">No activity recorded yet.</p> : (
            <ul className="divide-y divide-line/60">
              {logs.map((l) => (
                <li key={l.id} className="py-2.5">
                  <div className="text-sm leading-snug">{l.description || l.action}</div>
                  <div className="text-xs text-muted">{l.user_name ?? 'System'} · {fmtDateTime(l.created_at)}</div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
