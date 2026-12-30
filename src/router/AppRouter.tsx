import TechClaimCreatePage from '@/pages/technician/TechClaimCreatePage';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ROUTES } from '@/config/constants';
import ProtectedRoute from '@/components/auth/ProtectedRoute';

// Auth
import LoginPage from '@/pages/auth/LoginPage';
import RequiredPasswordChangePage from '@/pages/auth/RequiredPasswordChangePage';

// Public
import PublicElevatorView from '@/pages/public/PublicElevatorView';

// Admin
import AdminDashboard from '@/pages/admin/AdminDashboard';
import ClientsPage from '@/pages/admin/ClientsPage';
import BuildingsPage from '@/pages/admin/BuildingsPage';
import ElevatorsPage from '@/pages/admin/ElevatorsPage';
import AdminServiceReviewPage from '@/pages/admin/AdminServiceReviewPage';
import AdminServiceReviewDetailPage from '@/pages/admin/AdminServiceReviewDetailPage';
import ServiceCasesPage from '@/pages/admin/ServiceCasesPage';
import ServiceCaseDetailPage from '@/pages/admin/ServiceCaseDetailPage';
import ServiceCaseCreatePage from '@/pages/admin/ServiceCaseCreatePage';
import ServiceCaseEditPage from '@/pages/admin/ServiceCaseEditPage';
import NumberingConfigPage from '@/pages/admin/NumberingConfigPage';
import ElevatorVisitBookPage from '@/pages/admin/ElevatorVisitBookPage';
import VisitEntryDetailPage from '@/pages/admin/VisitEntryDetailPage';
import VisitEntryCreatePage from '@/pages/admin/VisitEntryCreatePage';
import UserSignaturePage from '@/pages/admin/UserSignaturePage';
import DocumentSettingsPage from '@/pages/admin/DocumentSettingsPage';
import BudgetsPage from '@/pages/admin/BudgetsPage';
import BudgetCreatePage from '@/pages/admin/BudgetCreatePage';
import BudgetDetailPage from '@/pages/admin/BudgetDetailPage';
import ClaimsPage from '@/pages/admin/ClaimsPage';
import ClaimCreatePage from '@/pages/admin/ClaimCreatePage';
import ClaimDetailPage from '@/pages/admin/ClaimDetailPage';
import ServiceOrdersPage from '@/pages/admin/ServiceOrdersPage';
import ServiceOrderCreatePage from '@/pages/admin/ServiceOrderCreatePage';
import ServiceOrderDetailPage from '@/pages/admin/ServiceOrderDetailPage';
import VisitBookListPage from '@/pages/admin/VisitBookListPage';
import UsersPage from '@/pages/admin/UsersPage';
import UserCreatePage from '@/pages/admin/UserCreatePage';
import ResponsibleCreatePage from '@/pages/admin/ResponsibleCreatePage';
import UserDetailPage from '@/pages/admin/UserDetailPage';
import ForgotPasswordPage from '@/pages/auth/ForgotPasswordPage';
import UpdatePasswordPage from '@/pages/auth/UpdatePasswordPage';

// Technician
import TechDashboard from '@/pages/technician/TechDashboard';
import MonthlyBuildingVisitsPage from '@/pages/technician/MonthlyBuildingVisitsPage';
import TechnicianElevatorSearch from '@/pages/technician/TechnicianElevatorSearch';
import ServiceRecordForm from '@/pages/technician/ServiceRecordForm';
import ServiceRecordDetail from '@/pages/technician/ServiceRecordDetail';
import TechClaimsPage from '@/pages/technician/TechClaimsPage';
import TechClaimDetailPage from '@/pages/technician/TechClaimDetailPage';
import TechServiceOrdersPage from '@/pages/technician/TechServiceOrdersPage';
import TechServiceOrderDetailPage from '@/pages/technician/TechServiceOrderDetailPage';
import TechVisitsPage from '@/pages/technician/TechVisitsPage';
import TechVisitDetailPage from '@/pages/technician/TechVisitDetailPage';

// Supervisor
import SupervisorDashboard from '@/pages/supervisor/SupervisorDashboard';
import PendingReviewsPage from '@/pages/supervisor/PendingReviewsPage';
import ServiceReviewPage from '@/pages/supervisor/ServiceReviewPage';
import MonthlyReportsPage from '@/pages/supervisor/MonthlyReportsPage';
import MonthlyReportDetailPage from '@/pages/supervisor/MonthlyReportDetailPage';

// Responsible
import ResponsibleDashboard from '@/pages/responsible/ResponsibleDashboard';
import ResponsibleBuildingsPage from '@/pages/responsible/ResponsibleBuildingsPage';
import ResponsibleBuildingDetailPage from '@/pages/responsible/ResponsibleBuildingDetailPage';
import ResponsibleElevatorsPage from '@/pages/responsible/ResponsibleElevatorsPage';
import ResponsibleElevatorDetailPage from '@/pages/responsible/ResponsibleElevatorDetailPage';
import ResponsibleVisitBookPage from '@/pages/responsible/ResponsibleVisitBookPage';
import ResponsibleReportsPage from '@/pages/responsible/ResponsibleReportsPage';

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public routes */}
        <Route path={ROUTES.LOGIN} element={<LoginPage />} />
        <Route path={ROUTES.REQUIRED_PASSWORD_CHANGE} element={<ProtectedRoute allowPasswordChangeRequired><RequiredPasswordChangePage /></ProtectedRoute>} />
        <Route path={ROUTES.PUBLIC_ELEVATOR} element={<PublicElevatorView />} />

        {/* Admin routes */}
        <Route
          path={ROUTES.ADMIN_DASHBOARD}
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <AdminDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_CLIENTS}
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <ClientsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_BUILDINGS}
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <BuildingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_ELEVATORS}
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <ElevatorsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/mantenimientos"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <AdminServiceReviewPage />
            </ProtectedRoute>
          }
        />
        <Route path="/admin/revision-servicios" element={<Navigate to="/admin/mantenimientos" replace />} />
        <Route
          path="/admin/mantenimientos/:id"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <AdminServiceReviewDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_SERVICE_CASES}
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <ServiceCasesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_SERVICE_CASE_NEW}
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <ServiceCaseCreatePage />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_SERVICE_CASE_DETAIL}
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <ServiceCaseDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/expedientes/:id/editar"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <ServiceCaseEditPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_NUMBERING_CONFIG}
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <NumberingConfigPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/ascensores/:elevatorId/libro"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <ElevatorVisitBookPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/ascensores/:elevatorId/libro/nuevo"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <VisitEntryCreatePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/ascensores/:elevatorId/libro/:entryId"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <VisitEntryDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_DOCUMENT_SETTINGS}
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <DocumentSettingsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={ROUTES.ADMIN_USER_SIGNATURE}
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor', 'technician']}>
              <UserSignaturePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/presupuestos"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <BudgetsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/presupuestos/nuevo"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <BudgetCreatePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/presupuestos/:id"
          element={
            <ProtectedRoute allowedRoles={['admin', 'supervisor']}>
              <BudgetDetailPage />
            </ProtectedRoute>
          }
        />
        <Route path="/admin/reclamos" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><ClaimsPage /></ProtectedRoute>} />
        <Route path="/admin/reclamos/nuevo" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><ClaimCreatePage /></ProtectedRoute>} />
        <Route path="/admin/reclamos/:id" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><ClaimDetailPage /></ProtectedRoute>} />
        <Route path="/admin/ordenes-servicio" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><ServiceOrdersPage /></ProtectedRoute>} />
        <Route path="/admin/ordenes-servicio/nueva" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><ServiceOrderCreatePage /></ProtectedRoute>} />
        <Route path="/admin/ordenes-servicio/:id" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><ServiceOrderDetailPage /></ProtectedRoute>} />
        <Route path="/admin/libro-visitas" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><VisitBookListPage /></ProtectedRoute>} />
        <Route path="/admin/informes-mensuales" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><MonthlyReportsPage /></ProtectedRoute>} />
        <Route path="/admin/informes-mensuales/:id" element={<ProtectedRoute allowedRoles={['admin', 'supervisor']}><MonthlyReportDetailPage /></ProtectedRoute>} />
        <Route path="/admin/usuarios" element={<ProtectedRoute allowedRoles={['admin']}><UsersPage /></ProtectedRoute>} />
        <Route path="/admin/usuarios/nuevo" element={<ProtectedRoute allowedRoles={['admin']}><UserCreatePage /></ProtectedRoute>} />
        <Route path="/admin/usuarios/responsables/nuevo" element={<ProtectedRoute allowedRoles={['admin']}><ResponsibleCreatePage /></ProtectedRoute>} />
        <Route path="/admin/usuarios/:id" element={<ProtectedRoute allowedRoles={['admin']}><UserDetailPage /></ProtectedRoute>} />
        <Route path="/recuperar-contrasena" element={<ForgotPasswordPage />} />
        <Route path="/actualizar-contrasena" element={<UpdatePasswordPage />} />

        {/* Technician routes */}
        <Route path="/tecnico/control-mensual" element={<ProtectedRoute allowedRoles={['technician', 'admin']}><MonthlyBuildingVisitsPage /></ProtectedRoute>} />
        <Route
          path={ROUTES.TECH_DASHBOARD}
          element={
            <ProtectedRoute allowedRoles={['technician', 'admin']}>
              <TechDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tecnico/ascensores"
          element={
            <ProtectedRoute allowedRoles={['technician', 'admin']}>
              <TechnicianElevatorSearch />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tecnico/ascensores/:elevatorId/mantenimiento/nuevo"
          element={
            <ProtectedRoute allowedRoles={['technician', 'admin']}>
              <ServiceRecordForm />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tecnico/mantenimientos"
          element={
            <ProtectedRoute allowedRoles={['technician', 'admin']}>
              <TechDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tecnico/mantenimientos/:id"
          element={
            <ProtectedRoute allowedRoles={['technician', 'admin']}>
              <ServiceRecordDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tecnico/mantenimientos/:id/editar"
          element={
            <ProtectedRoute allowedRoles={['technician', 'admin']}>
              <ServiceRecordForm />
            </ProtectedRoute>
          }
        />
        <Route path="/tecnico/reclamos" element={<ProtectedRoute allowedRoles={['technician', 'admin']}><TechClaimsPage /></ProtectedRoute>} />
        <Route path="/tecnico/reclamos/nuevo" element={<ProtectedRoute allowedRoles={['technician', 'admin']}><TechClaimCreatePage /></ProtectedRoute>} />
        <Route path="/tecnico/reclamos/:id" element={<ProtectedRoute allowedRoles={['technician', 'admin']}><TechClaimDetailPage /></ProtectedRoute>} />
        <Route path="/tecnico/ordenes" element={<ProtectedRoute allowedRoles={['technician', 'admin']}><TechServiceOrdersPage /></ProtectedRoute>} />
        <Route path="/tecnico/ordenes/:id" element={<ProtectedRoute allowedRoles={['technician', 'admin']}><TechServiceOrderDetailPage /></ProtectedRoute>} />
        <Route path="/tecnico/visitas" element={<ProtectedRoute allowedRoles={['technician', 'admin']}><TechVisitsPage /></ProtectedRoute>} />
        <Route path="/tecnico/visitas/:entryId" element={<ProtectedRoute allowedRoles={['technician', 'admin']}><TechVisitDetailPage /></ProtectedRoute>} />

        {/* Supervisor routes */}
        <Route
          path={ROUTES.SUPERVISOR_DASHBOARD}
          element={
            <ProtectedRoute allowedRoles={['supervisor', 'admin']}>
              <SupervisorDashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/supervisor/revisiones"
          element={
            <ProtectedRoute allowedRoles={['supervisor', 'admin']}>
              <PendingReviewsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/supervisor/revisiones/:id"
          element={
            <ProtectedRoute allowedRoles={['supervisor', 'admin']}>
              <ServiceReviewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/supervisor/informes"
          element={
            <ProtectedRoute allowedRoles={['supervisor', 'admin']}>
              <MonthlyReportsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/supervisor/informes/:id"
          element={
            <ProtectedRoute allowedRoles={['supervisor', 'admin']}>
              <MonthlyReportDetailPage />
            </ProtectedRoute>
          }
        />

        {/* Responsible routes */}
        <Route path={ROUTES.RESPONSIBLE_DASHBOARD} element={<ProtectedRoute allowedRoles={['responsible']}><ResponsibleDashboard /></ProtectedRoute>} />
        <Route path={ROUTES.RESPONSIBLE_BUILDINGS} element={<ProtectedRoute allowedRoles={['responsible']}><ResponsibleBuildingsPage /></ProtectedRoute>} />
        <Route path={ROUTES.RESPONSIBLE_BUILDING_DETAIL} element={<ProtectedRoute allowedRoles={['responsible']}><ResponsibleBuildingDetailPage /></ProtectedRoute>} />
        <Route path={ROUTES.RESPONSIBLE_ELEVATORS} element={<ProtectedRoute allowedRoles={['responsible']}><ResponsibleElevatorsPage /></ProtectedRoute>} />
        <Route path={ROUTES.RESPONSIBLE_ELEVATOR_DETAIL} element={<ProtectedRoute allowedRoles={['responsible']}><ResponsibleElevatorDetailPage /></ProtectedRoute>} />
        <Route path={ROUTES.RESPONSIBLE_VISIT_BOOK} element={<ProtectedRoute allowedRoles={['responsible']}><ResponsibleVisitBookPage /></ProtectedRoute>} />
        <Route path={ROUTES.RESPONSIBLE_REPORTS} element={<ProtectedRoute allowedRoles={['responsible']}><ResponsibleReportsPage /></ProtectedRoute>} />

        {/* Default redirect */}
        <Route path="/" element={<Navigate to={ROUTES.LOGIN} replace />} />
        <Route path="*" element={<Navigate to={ROUTES.LOGIN} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
