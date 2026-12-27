import React, { lazy, Suspense, useEffect } from 'react';
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation
} from 'react-router-dom';

import toast, { Toaster } from 'react-hot-toast';
import ToastLayer from './components/ToastLayer';

import { AuthProvider, useAuth } from './context/AuthContext';
import { SettingsProvider } from './context/SettingsContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Layout } from './components/Layout';

// =====================================================
// LAZY LOADED PAGES
// =====================================================

const Login = lazy(() => import('./pages/Login'));
const Downloads = lazy(() => import('./pages/Downloads'));
const ChangePassword = lazy(() => import('./pages/ChangePassword'));

const SuperAdminLogin = lazy(
  () => import('./pages/SuperAdminLogin')
);

const SuperAdminDashboard = lazy(
  () => import('./pages/SuperAdminDashboard')
);

const Dashboard = lazy(
  () => import('./pages/Dashboard')
);

const AiAssistant = lazy(
  () => import('./pages/AiAssistant')
);

const SettingsPage = lazy(
  () => import('./pages/Settings')
);

const BackupPage = lazy(
  () => import('./pages/BackupPage')
);

const Inventory = lazy(
  () => import('./pages/Inventory')
);

const AddEditProduct = lazy(
  () => import('./pages/AddEditProduct')
);

const Customers = lazy(
  () => import('./pages/Customers')
);

const AddEditCustomer = lazy(
  () => import('./pages/AddEditCustomer')
);

const CustomerProfile = lazy(
  () => import('./pages/CustomerProfile')
);

const CustomerDetails = lazy(
  () => import('./pages/CustomerDetails')
);

const CustomerLedger = lazy(
  () => import('./pages/CustomerLedger')
);

const Sales = lazy(
  () => import('./pages/Sales')
);

const RemainingCash = lazy(
  () => import('./pages/RemainingCash')
);

const NewSale = lazy(
  () => import('./pages/NewSale')
);

const EditSale = lazy(
  () => import('./pages/EditSale')
);

const Installments = lazy(
  () => import('./pages/Installments')
);

const InstallmentPlanDetails = lazy(
  () => import('./pages/InstallmentPlanDetails')
);

const PlaceholderPage = lazy(
  () => import('./pages/PlaceholderPage')
);

const Payments = lazy(
  () => import('./pages/Payments')
);

const Invoices = lazy(
  () => import('./pages/Invoices')
);

const InvoiceDetails = lazy(
  () => import('./pages/InvoiceDetails')
);

const BookWiseAudit = lazy(() => import('./pages/BookWiseAudit'));

const Expenses = lazy(
  () => import('./pages/Expenses')
);

const Notepad = lazy(() => import('./pages/Notepad'));

const Reports = lazy(
  () => import('./pages/Reports')
);

const DueDates = lazy(
  () => import('./pages/DueDates')
);

const AboutDeveloper = lazy(
  () => import('./pages/AboutDeveloper')
);

const DownloadsRoute = () => {
  const { admin, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-600 border-t-transparent" />
      </div>
    );
  }

  if (!admin) return <Downloads />;

  if (admin.mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  return (
    <Layout>
      <Downloads />
    </Layout>
  );
};


// =====================================================
// APP
// =====================================================

function AnalyticsPageTracker() {
  const { pathname } = useLocation();

  useEffect(() => {
    const isPublicDownloadsPage = pathname === '/downloads';
    const metadata = isPublicDownloadsPage
      ? {
          title: 'Download ArZaib POS for Android and Windows',
          description: 'Download the ArZaib POS shop management app for Android or Windows. Manage electronics inventory, sales, customer ledgers and installments in Pakistan.',
          robots: 'index, follow',
        }
      : {
          title: pathname.startsWith('/super-admin') ? 'ArZaib POS | Administration' : 'ArZaib POS | Shop Management',
          description: 'Secure ArZaib POS shop management application.',
          robots: 'noindex, nofollow',
        };

    document.title = metadata.title;
    let description = document.querySelector('meta[name="description"]');
    if (!description) {
      description = document.createElement('meta');
      description.name = 'description';
      document.head.appendChild(description);
    }
    description.content = metadata.description;

    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement('meta');
      robots.name = 'robots';
      document.head.appendChild(robots);
    }
    robots.content = metadata.robots;

    const socialMetadata = {
      'og:title': metadata.title,
      'og:description': metadata.description,
      'og:type': 'website',
      'twitter:card': 'summary',
      'twitter:title': metadata.title,
      'twitter:description': metadata.description,
    };
    Object.entries(socialMetadata).forEach(([property, content]) => {
      const selector = property.startsWith('og:')
        ? `meta[property="${property}"]`
        : `meta[name="${property}"]`;
      let tag = document.querySelector(selector);
      if (!tag) {
        tag = document.createElement('meta');
        if (property.startsWith('og:')) tag.setAttribute('property', property);
        else tag.name = property;
        document.head.appendChild(tag);
      }
      tag.content = content;
    });
  }, [pathname]);

  useEffect(() => {
    if (typeof window.gtag === 'function') {
      window.gtag('event', 'page_view', {
        page_path: pathname,
        page_location: `${window.location.origin}${pathname}`,
        page_title: document.title,
      });
    }
  }, [pathname]);

  return null;
}

function FormErrorToasts() {
  useEffect(() => {
    const showValidationError = (event) => {
      if (event.target?.validationMessage) {
        toast.error(event.target.validationMessage, { id: 'form-validation-error' });
      }
    };
    document.addEventListener('invalid', showValidationError, true);
    return () => document.removeEventListener('invalid', showValidationError, true);
  }, []);
  return null;
}

function App() {
  return (
    <AuthProvider>
      <SettingsProvider>

        <FormErrorToasts />

        <ToastLayer>
        <Toaster
          position="top-right"
          reverseOrder={false}
          gutter={10}
          containerStyle={{
            zIndex: 100000,
            top: 76,
            right: 20,
          }}
          toastOptions={{
            duration: 3500,
            style: {
              background: '#ffffff',
              color: '#0f172a',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              boxShadow:
                '0 10px 30px rgba(15, 23, 42, 0.12)',
              padding: '12px 16px',
              fontSize: '13.5px',
              fontWeight: 600,
              maxWidth: '380px',
            },
            success: {
              duration: 3500,
              iconTheme: {
                primary: '#16a34a',
                secondary: '#ffffff',
              },
            },
            error: {
              duration: 5000,
              iconTheme: {
                primary: '#dc2626',
                secondary: '#ffffff',
              },
            },
          }}
        />

        </ToastLayer>

        <Router>
          <AnalyticsPageTracker />

          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm font-semibold text-slate-500">
                Loading page...
              </div>
            }
          >

            <Routes>

              {/* =====================================================
                  NORMAL ADMIN LOGIN
                  ===================================================== */}

              <Route
                path="/login"
                element={<Login />}
              />

              <Route
                path="/downloads"
                element={<DownloadsRoute />}
              />


              {/* =====================================================
                  FORCE PASSWORD CHANGE
                  
                  This route is intentionally protected.

                  A logged-in admin with:
                  admin.mustChangePassword === true

                  can access this page.

                  ProtectedRoute will block all other protected
                  pages until the password is changed.
                  ===================================================== */}

              <Route
                path="/change-password"
                element={
                  <ProtectedRoute>
                    <ChangePassword />
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  SUPER ADMIN LOGIN
                  ===================================================== */}

              <Route
                path="/super-admin/login"
                element={<SuperAdminLogin />}
              />


              {/* =====================================================
                  SUPER ADMIN DASHBOARD
                  ===================================================== */}

              <Route
                path="/super-admin/dashboard"
                element={<SuperAdminDashboard />}
              />


              {/* =====================================================
                  DASHBOARD ROUTING
                  ===================================================== */}

              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Dashboard />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  SHOP ASSISTANT ROUTING
                  ===================================================== */}

              <Route
                path="/assistant"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <AiAssistant />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  DUE DATES ROUTING
                  ===================================================== */}

              <Route
                path="/due-dates"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <DueDates />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  INVENTORY ROUTING
                  ===================================================== */}

              <Route
                path="/inventory"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Inventory />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/inventory/add"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <AddEditProduct />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/inventory/edit/:id"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <AddEditProduct />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  CUSTOMERS ROUTING
                  ===================================================== */}

              <Route
                path="/customers"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Customers />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/customers/add"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <AddEditCustomer />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/customers/edit/:id"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <AddEditCustomer />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  CUSTOMER DETAILS
                  ===================================================== */}

              <Route
                path="/customers/details"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <CustomerDetails />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  COMPLETE CUSTOMER LEDGER
                  ===================================================== */}

              <Route
                path="/customers/ledger"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <CustomerLedger />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  CUSTOMER PROFILE
                  ===================================================== */}

              <Route
                path="/customers/:id"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <CustomerProfile />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  SALES ROUTING
                  ===================================================== */}

              <Route
                path="/sales"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Sales />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/sales/remaining-cash"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <RemainingCash />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/sales/new"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <NewSale />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/sales/edit/:id"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <EditSale />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  SETTINGS ROUTING
                  ===================================================== */}

              <Route
                path="/settings"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <SettingsPage />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              {/* ABOUT THE DEVELOPER */}
              <Route
                path="/about-developer"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <AboutDeveloper />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  BACKUP ROUTING
                  ===================================================== */}

              <Route
                path="/backup"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <BackupPage />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  INSTALLMENTS ROUTING
                  ===================================================== */}

              <Route
                path="/installments"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Installments />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/installments/:id"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <InstallmentPlanDetails />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  PAYMENTS HISTORY ROUTING
                  ===================================================== */}

              <Route
                path="/payments"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Payments />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  INVOICES ROUTING
                  ===================================================== */}

              <Route
                path="/invoices"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Invoices />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/invoices/:id"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <InvoiceDetails />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  EXPENSES ROUTING
                  ===================================================== */}

              <Route
                path="/expenses"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Expenses />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route
                path="/notepad"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Notepad />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              {/* =====================================================
                  REPORTS ROUTING
                  ===================================================== */}

              <Route
                path="/reports"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <Reports />
                    </Layout>
                  </ProtectedRoute>
                }
              />


              <Route
                path="/book-audit"
                element={
                  <ProtectedRoute>
                    <Layout>
                      <BookWiseAudit />
                    </Layout>
                  </ProtectedRoute>
                }
              />

              <Route path="/audits" element={<Navigate to="/book-audit" replace />} />
              <Route path="/audits/:id" element={<Navigate to="/book-audit" replace />} />


              {/* =====================================================
                  DEFAULT ROUTE
                  ===================================================== */}

              <Route
                path="/"
                element={
                  <Navigate
                    to="/dashboard"
                    replace
                  />
                }
              />


              {/* =====================================================
                  404 / UNKNOWN ROUTES
                  ===================================================== */}

              <Route
                path="*"
                element={
                  <Navigate
                    to="/dashboard"
                    replace
                  />
                }
              />

            </Routes>

          </Suspense>

        </Router>

      </SettingsProvider>
    </AuthProvider>
  );
}

export default App;
