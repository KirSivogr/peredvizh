import { Navigate, Route, Routes } from 'react-router';
import { useAuth } from './auth';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { ReportPage } from './pages/ReportPage';
import { TransferDetailsPage } from './pages/TransferDetailsPage';
import { TransferFormPage } from './pages/TransferFormPage';
import { TransferListPage } from './pages/TransferListPage';

export function App() {
    const { user } = useAuth();

    if (!user) {
        return <LoginPage />;
    }

    const home = user.role === 'admin' ? '/report' : '/transfers';

    return (
        <Layout>
            <Routes>
                <Route path="/" element={<Navigate to={home} replace />} />
                <Route path="/transfers" element={<TransferListPage />} />
                <Route path="/transfers/new" element={<TransferFormPage />} />
                <Route path="/transfers/:id" element={<TransferDetailsPage />} />
                <Route path="/transfers/:id/edit" element={<TransferFormPage />} />
                <Route path="/report" element={<ReportPage />} />
                <Route path="*" element={<Navigate to={home} replace />} />
            </Routes>
        </Layout>
    );
}
