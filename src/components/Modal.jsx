'use client';
import ActionDialog from './ActionDialog';
export default function Modal({ title, children, onClose, busy=false }) {
 return <ActionDialog title={title} onClose={onClose} busy={busy}>{children}</ActionDialog>;
}
