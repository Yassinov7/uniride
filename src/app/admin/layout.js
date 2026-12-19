import SessionGate from '@/components/SessionGate';
import AppShell from '@/components/AppShell';
export default function AdminLayout({ children }) {
    return <SessionGate role="admin"><AppShell role="admin">{children}</AppShell></SessionGate>;
}
