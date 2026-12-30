import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Sidebar } from './components/layout/Sidebar.tsx';
import { Topbar } from './components/layout/Topbar.tsx';
import { ActivityLogPage } from './components/pages/ActivityLogPage.tsx';
import { AssistantPage } from './components/pages/AssistantPage.tsx';
import { CalendarPage } from './components/pages/CalendarPage.tsx';
import { ClientsPage } from './components/pages/ClientsPage.tsx';
import { DashboardPage } from './components/pages/DashboardPage.tsx';
import { DocumentsPage } from './components/pages/DocumentsPage.tsx';
import { EmployeesPage } from './components/pages/EmployeesPage.tsx';
import { FinancePage } from './components/pages/FinancePage.tsx';
import { ImportExportPage } from './components/pages/ImportExportPage.tsx';
import { InvoicesPage } from './components/pages/InvoicesPage.tsx';
import { NotificationsPage } from './components/pages/NotificationsPage.tsx';
import { PacksPage } from './components/pages/PacksPage.tsx';
import { PaymentsPage } from './components/pages/PaymentsPage.tsx';
import { ProjectsPage } from './components/pages/ProjectsPage.tsx';
import { QuotesPage } from './components/pages/QuotesPage.tsx';
import { ReportsPage } from './components/pages/ReportsPage.tsx';
import { SettingsPage } from './components/pages/SettingsPage.tsx';
import { TasksPage } from './components/pages/TasksPage.tsx';
import { ConfirmModal } from './components/ui/ConfirmModal.tsx';
import { ToastContainer } from './components/ui/Toast.tsx';
import { StoreProvider, useStore } from './context/StoreContext.tsx';

const AppShell: React.FC = () => {
  const { activePage } = useStore();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const renderPage = () => {
    switch (activePage) {
      case 'employees':
        return <EmployeesPage />;
      case 'clients':
        return <ClientsPage />;
      case 'packs':
        return <PacksPage />;
      case 'projects':
        return <ProjectsPage />;
      case 'tasks':
        return <TasksPage />;
      case 'calendar':
        return <CalendarPage />;
      case 'quotes':
        return <QuotesPage />;
      case 'invoices':
        return <InvoicesPage />;
      case 'payments':
        return <PaymentsPage />;
      case 'finance':
        return <FinancePage />;
      case 'documents':
        return <DocumentsPage />;
      case 'assistant':
        return <AssistantPage />;
      case 'import_export':
        return <ImportExportPage />;
      case 'notifications':
        return <NotificationsPage />;
      case 'activity_log':
        return <ActivityLogPage />;
      case 'reports':
        return <ReportsPage />;
      case 'settings':
        return <SettingsPage />;
      case 'dashboard':
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F4F6] text-[#111827] transition-colors duration-200 dark:bg-[#0B1120] dark:text-slate-100">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div
        className={`flex min-h-screen flex-col transition-all duration-200 ease-out ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
        }`}
      >
        <Topbar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 py-6 sm:px-6 lg:px-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activePage}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {renderPage()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <ConfirmModal />
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <StoreProvider>
      <AppShell />
    </StoreProvider>
  );
}
