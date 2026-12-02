import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { ProductsProvider } from '../../context/ProductsContext';
import Sidebar from './Sidebar';
import Topbar from './Topbar';

export default function AppLayout() {
  const [drawer, setDrawer] = useState(false);
  return (
    <ProductsProvider>
      <div className="flex h-full">
        {/* Desktop sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-line bg-panel lg:block">
          <Sidebar />
        </aside>
        {/* Mobile drawer */}
        {drawer && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-black/70" onClick={() => setDrawer(false)} />
            <aside className="relative h-full w-64 border-r border-line bg-panel animate-fade-in">
              <Sidebar onNavigate={() => setDrawer(false)} />
            </aside>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onMenu={() => setDrawer(true)} />
          <main className="min-h-0 flex-1 overflow-y-auto bg-ink p-4 sm:p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </ProductsProvider>
  );
}
