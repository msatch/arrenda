import { Navigate, createBrowserRouter, type RouteObject } from 'react-router-dom';
import { RequireBrokerAuth } from './auth';
import { BrokerLayout } from '../shared/components/BrokerLayout';
import { PublicFlowLayout } from '../shared/components/PublicFlowLayout';
import { AcceptInvitePage } from '../features/broker/AcceptInvitePage';
import { AuthPage } from '../features/broker/AuthPage';
import { GoogleCallbackPage } from '../features/broker/GoogleCallbackPage';
import { BillingPage } from '../features/broker/BillingPage';
import { BrokerProfilePage } from '../features/broker/BrokerProfilePage';
import { CheckoutStatusPage } from '../features/broker/CheckoutStatusPage';
import { DashboardPage } from '../features/broker/DashboardPage';
import { CreatePropertyPage } from '../features/broker/CreatePropertyPage';
import { PropertyDetailPage } from '../features/broker/PropertyDetailPage';
import { ApplicationReviewPage } from '../features/broker/ApplicationReviewPage';
import { CandidateComparisonPage } from '../features/broker/CandidateComparisonPage';
import { TeamPage } from '../features/broker/TeamPage';
import { RentCalculatorPage } from '../features/calculator/RentCalculatorPage';
import { PropertyIntakePage } from '../features/applicant/PropertyIntakePage';
import { ResumeApplicationPage } from '../features/applicant/ResumeApplicationPage';
import { DelegateUploadPage } from '../features/applicant/DelegateUploadPage';
import { FichaViewPage } from '../features/landlord/FichaViewPage';

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Navigate to="/dashboard" replace />,
  },
  {
    path: '/login',
    element: <AuthPage mode="login" />,
  },
  {
    path: '/register',
    element: <AuthPage mode="register" />,
  },
  {
    path: '/auth/google/callback',
    element: <GoogleCallbackPage />,
  },
  {
    element: <RequireBrokerAuth />,
    children: [
      {
        element: <BrokerLayout />,
        children: [
          { path: '/dashboard', element: <DashboardPage /> },
          { path: '/dashboard/equipo', element: <TeamPage /> },
          { path: '/dashboard/perfil', element: <BrokerProfilePage /> },
          { path: '/dashboard/planes', element: <BillingPage /> },
          { path: '/dashboard/properties/new', element: <CreatePropertyPage /> },
          { path: '/dashboard/properties/:id', element: <PropertyDetailPage /> },
          {
            path: '/dashboard/properties/:id/comparar',
            element: <CandidateComparisonPage />,
          },
          {
            path: '/dashboard/applications/:id',
            element: <ApplicationReviewPage />,
          },
        ],
      },
    ],
  },
  {
    element: <PublicFlowLayout />,
    children: [
      { path: '/p/:slug', element: <PropertyIntakePage /> },
      { path: '/apply/:resumeToken', element: <ResumeApplicationPage /> },
      { path: '/delegate/:delegateToken', element: <DelegateUploadPage /> },
      { path: '/ficha/:shareToken', element: <FichaViewPage /> },
      { path: '/calculadora', element: <RentCalculatorPage /> },
      { path: '/invitacion/:token', element: <AcceptInvitePage /> },
      { path: '/checkout/:provider/:checkoutId', element: <CheckoutStatusPage /> },
    ],
  },
  {
    path: '*',
    element: <Navigate to="/dashboard" replace />,
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}
