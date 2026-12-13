import { MedicinesCatalog } from '../../components';
import '../admin/AdminPages.css';

export default function ReceptionistMedicinesPage({
  showAlertTabs = true,
  title = 'Medicines',
  subtitle = 'Read-only pharmacy catalog, low-stock alerts, and medicines expiring within 30 days.',
}) {
  return (
    <div className="admin-page">
      <MedicinesCatalog
        readOnly
        showAlertTabs={showAlertTabs}
        title={title}
        subtitle={subtitle}
      />
    </div>
  );
}
