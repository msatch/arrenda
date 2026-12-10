import { Navigate, createBrowserRouter, type RouteObject } from 'react-router-dom';
import { BrokerLayout } from '../shared/components/BrokerLayout';
import { PublicFlowLayout } from '../shared/components/PublicFlowLayout';
import { DashboardPage } from '../features/broker/DashboardPage';
import { CreatePropertyPage } from '../features/broker/CreatePropertyPage';
import { PropertyDetailPage } from '../features/broker/PropertyDetailPage';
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
    element: <BrokerLayout />,
    children: [
      { path: '/dashboard', element: <DashboardPage /> },
      { path: '/dashboard/properties/new', element: <CreatePropertyPage /> },
      { path: '/dashboard/properties/:id', element: <PropertyDetailPage /> },
    ],
  },
  {
    element: <PublicFlowLayout />,
    children: [
      { path: '/p/:slug', element: <PropertyIntakePage /> },
      { path: '/apply/:resumeToken', element: <ResumeApplicationPage /> },
      { path: '/delegate/:delegateToken', element: <DelegateUploadPage /> },
      { path: '/ficha/:shareToken', element: <FichaViewPage /> },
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
