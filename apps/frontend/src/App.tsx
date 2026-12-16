import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { CalendarPage } from '@/components/calendar/CalendarPage';
import { Toaster } from '@/components/ui/toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AuthGuard } from '@/features/auth/AuthGuard';
import { LoginPage } from '@/features/auth/LoginPage';
import { ProfilePage } from '@/features/auth/ProfilePage';
import { RequestPasswordResetPage } from '@/features/auth/RequestPasswordResetPage';
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage';
import { RolePromotionsInboxPage } from '@/features/auth/RolePromotionsInboxPage';
import { SignupPage } from '@/features/auth/SignupPage';
import { useAuth } from '@/features/auth/useAuth';
import { VerifyEmailPage } from '@/features/auth/VerifyEmailPage';
import { ApplicationsAdminPage } from '@/features/catalog/ApplicationsAdminPage';
import { VersionsAdminPage } from '@/features/catalog/VersionsAdminPage';
import { CsvImportPage } from '@/features/csv/CsvImportPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { EnvironmentDetailPage } from '@/features/environments/EnvironmentDetailPage';
import { EnvironmentsPage } from '@/features/environments/EnvironmentsPage';
import { HistoryPage } from '@/features/history/HistoryPage';
import { JasperProvider } from '@/features/jasper/jasperStore';
import { MyReservationsPage } from '@/features/reservations/MyReservationsPage';
import { ReservationDetailPage } from '@/features/reservations/ReservationDetailPage';
import { ReservationForm } from '@/features/reservations/ReservationForm';
import { ReservationsInboxPage } from '@/features/reservations/ReservationsInboxPage';
import { queryClient } from '@/lib/queryClient';

function AppRoutes() {
  // Hydrates the signed-in user on mount; this GET also hands out the CSRF cookie that the
  // login and sign-up forms need.
  useAuth();
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/auth/verify-email" element={<VerifyEmailPage />} />
      <Route path="/auth/forgot-password" element={<RequestPasswordResetPage />} />
      <Route path="/auth/reset" element={<ResetPasswordPage />} />
      <Route
        path="/profile"
        element={
          <AuthGuard>
            <ProfilePage />
          </AuthGuard>
        }
      />
      <Route
        path="/promotions"
        element={
          <AuthGuard requiredRole="valideur">
            <RolePromotionsInboxPage />
          </AuthGuard>
        }
      />
      <Route
        path="/reservations/new"
        element={
          <AuthGuard>
            <ReservationForm />
          </AuthGuard>
        }
      />
      <Route
        path="/reservations/mine"
        element={
          <AuthGuard>
            <MyReservationsPage />
          </AuthGuard>
        }
      />
      <Route
        path="/reservations/inbox"
        element={
          <AuthGuard requiredRole="valideur">
            <ReservationsInboxPage />
          </AuthGuard>
        }
      />
      <Route
        path="/reservations/:id"
        element={
          <AuthGuard>
            <ReservationDetailPage />
          </AuthGuard>
        }
      />
      <Route
        path="/catalog"
        element={
          <AuthGuard requiredRole="valideur">
            <ApplicationsAdminPage />
          </AuthGuard>
        }
      />
      <Route
        path="/catalog/:code"
        element={
          <AuthGuard requiredRole="valideur">
            <VersionsAdminPage />
          </AuthGuard>
        }
      />
      <Route
        path="/dashboard"
        element={
          <AuthGuard>
            <DashboardPage />
          </AuthGuard>
        }
      />
      <Route
        path="/environments"
        element={
          <AuthGuard>
            <EnvironmentsPage />
          </AuthGuard>
        }
      />
      <Route
        path="/environments/:code"
        element={
          <AuthGuard>
            <EnvironmentDetailPage />
          </AuthGuard>
        }
      />
      <Route
        path="/history"
        element={
          <AuthGuard requiredRole="valideur">
            <HistoryPage />
          </AuthGuard>
        }
      />
      <Route
        path="/admin/csv-import"
        element={
          <AuthGuard requiredRole="valideur">
            <CsvImportPage />
          </AuthGuard>
        }
      />
      <Route
        path="/"
        element={
          <AuthGuard>
            {/* Inside the guard: a Jasper conversation never outlives its user's session. */}
            <JasperProvider>
              <CalendarPage />
            </JasperProvider>
          </AuthGuard>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
