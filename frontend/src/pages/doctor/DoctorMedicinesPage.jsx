import ReceptionistMedicinesPage from '../receptionist/ReceptionistMedicinesPage';

export default function DoctorMedicinesPage() {
  return (
    <ReceptionistMedicinesPage
      showAlertTabs={false}
      title="Medicines"
      subtitle="Read-only pharmacy catalog for prescribing reference."
    />
  );
}
