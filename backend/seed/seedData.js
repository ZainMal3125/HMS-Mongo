const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { faker } = require('@faker-js/faker');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const connectDB = require('../config/db');
const {
  User,
  Department,
  Doctor,
  Patient,
  Appointment,
  MedicalRecord,
  Invoice,
  Medicine,
} = require('../models');

// Fixed Faker seed guarantees reproducible demo datasets across runs
const FAKER_SEED = 20260401;
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Password123!';
const BATCH_SIZE = 250;

const TARGET_PATIENTS = 300;
const TARGET_RECEPTIONISTS = 3;
const TARGET_MEDICINES = 80;
const TARGET_APPOINTMENTS = 600;

const DAY_INDEX_TO_NAME = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// 8 departments with 20 doctors total
const DEPARTMENTS_CATALOG = [
  {
    name: 'Cardiology',
    code: 'CARD',
    floor: 'Floor 2',
    description: 'Diagnosis and treatment of heart and cardiovascular disorders.',
    specializations: ['Interventional Cardiology', 'Clinical Cardiology', 'Electrophysiology'],
    doctorCount: 3,
  },
  {
    name: 'Neurology',
    code: 'NEUR',
    floor: 'Floor 3',
    description: 'Care for brain, spinal cord, and peripheral nervous system conditions.',
    specializations: ['Clinical Neurology', 'Stroke & Cerebrovascular', 'Neurophysiology'],
    doctorCount: 3,
  },
  {
    name: 'Orthopedics',
    code: 'ORTH',
    floor: 'Floor 2',
    description: 'Musculoskeletal surgery, trauma, joint replacement, and sports medicine.',
    specializations: ['Orthopedic Surgery', 'Joint Replacement', 'Sports Medicine'],
    doctorCount: 3,
  },
  {
    name: 'Pediatrics',
    code: 'PEDS',
    floor: 'Floor 1',
    description: 'Comprehensive medical care for infants, children, and adolescents.',
    specializations: ['General Pediatrics', 'Neonatology', 'Pediatric Pulmonology'],
    doctorCount: 3,
  },
  {
    name: 'Dermatology',
    code: 'DERM',
    floor: 'Floor 4',
    description: 'Treatment of skin, hair, nail, and allergic dermatological conditions.',
    specializations: ['Clinical Dermatology', 'Pediatric Dermatology'],
    doctorCount: 2,
  },
  {
    name: 'ENT',
    code: 'ENT',
    floor: 'Floor 4',
    description: 'Otolaryngology care for ear, nose, throat, head, and neck disorders.',
    specializations: ['Otolaryngology', 'Rhinology & Sinus Surgery'],
    doctorCount: 2,
  },
  {
    name: 'Gynecology',
    code: 'GYN',
    floor: 'Floor 3',
    description: 'Women’s reproductive health, obstetrics, and prenatal care.',
    specializations: ['Obstetrics & Gynecology', 'Maternal-Fetal Medicine'],
    doctorCount: 2,
  },
  {
    name: 'General Medicine',
    code: 'GENM',
    floor: 'Floor 1',
    description: 'Primary adult internal medicine, chronic disease care, and preventive health.',
    specializations: ['Internal Medicine', 'Family Medicine'],
    doctorCount: 2,
  },
];

// Weighted realistic diagnoses for top-diagnoses aggregation analytics
const DIAGNOSES_POOL = [
  { diagnosis: 'Essential Hypertension', code: 'I10', weight: 14, complaint: 'Elevated blood pressure and mild headache', dept: 'Cardiology' },
  { diagnosis: 'Upper Respiratory Tract Infection', code: 'J06.9', weight: 13, complaint: 'Sore throat, nasal congestion, and cough', dept: 'General Medicine' },
  { diagnosis: 'Type 2 Diabetes Mellitus', code: 'E11.9', weight: 11, complaint: 'Routine glycemic follow-up and fatigue', dept: 'General Medicine' },
  { diagnosis: 'Acute Gastritis', code: 'K29.1', weight: 10, complaint: 'Epigastric burning pain and nausea', dept: 'General Medicine' },
  { diagnosis: 'Migraine without Aura', code: 'G43.0', weight: 9, complaint: 'Throbbing unilateral headache with photophobia', dept: 'Neurology' },
  { diagnosis: 'Hyperlipidemia', code: 'E78.5', weight: 8, complaint: 'Elevated cholesterol on routine screening', dept: 'Cardiology' },
  { diagnosis: 'Lumbar Strain and Low Back Pain', code: 'M54.5', weight: 7, complaint: 'Lower back stiffness radiating to hip', dept: 'Orthopedics' },
  { diagnosis: 'Allergic Rhinitis', code: 'J30.9', weight: 7, complaint: 'Sneezing, watery eyes, and nasal itching', dept: 'ENT' },
  { diagnosis: 'Acute Otitis Media', code: 'H66.9', weight: 6, complaint: 'Earache and mild fever for two days', dept: 'ENT' },
  { diagnosis: 'Gastroesophageal Reflux Disease', code: 'K21.9', weight: 6, complaint: 'Heartburn and acid regurgitation after meals', dept: 'General Medicine' },
  { diagnosis: 'Bronchial Asthma', code: 'J45.9', weight: 5, complaint: 'Episodic wheezing and shortness of breath', dept: 'Pediatrics' },
  { diagnosis: 'Knee Osteoarthritis', code: 'M17.9', weight: 5, complaint: 'Chronic knee joint pain on walking', dept: 'Orthopedics' },
  { diagnosis: 'Atopic Dermatitis', code: 'L20.9', weight: 4, complaint: 'Pruritic erythematous skin rash', dept: 'Dermatology' },
  { diagnosis: 'Urinary Tract Infection', code: 'N39.0', weight: 4, complaint: 'Dysuria and increased urinary frequency', dept: 'General Medicine' },
  { diagnosis: 'Iron Deficiency Anemia', code: 'D50.9', weight: 4, complaint: 'Generalized weakness and dizziness', dept: 'Gynecology' },
  { diagnosis: 'Tension-Type Headache', code: 'G44.2', weight: 3, complaint: 'Bilateral band-like head pressure', dept: 'Neurology' },
  { diagnosis: 'Acne Vulgaris', code: 'L70.0', weight: 3, complaint: 'Facial inflammatory comedones and papules', dept: 'Dermatology' },
  { diagnosis: 'Acute Tonsillitis', code: 'J03.9', weight: 3, complaint: 'Painful swallowing and fever', dept: 'ENT' },
  { diagnosis: 'Polycystic Ovary Syndrome', code: 'E28.2', weight: 3, complaint: 'Irregular menstrual cycles', dept: 'Gynecology' },
  { diagnosis: 'Stable Angina Pectoris', code: 'I20.9', weight: 2, complaint: 'Exertional chest tightness relieved by rest', dept: 'Cardiology' },
  { diagnosis: 'Peripheral Neuropathy', code: 'G62.9', weight: 2, complaint: 'Tingling and numbness in lower extremities', dept: 'Neurology' },
  { diagnosis: 'Acute Pediatric Gastroenteritis', code: 'A09', weight: 2, complaint: 'Loose stools, mild dehydration, and abdominal cramps', dept: 'Pediatrics' },
  { diagnosis: 'Vitamin D Deficiency', code: 'E55.9', weight: 2, complaint: 'Diffuse bone ache and muscle fatigue', dept: 'Orthopedics' },
  { diagnosis: 'Fungal Skin Infection (Tinea Corporis)', code: 'B35.4', weight: 1, complaint: 'Annular scaly skin lesions', dept: 'Dermatology' },
  { diagnosis: 'Generalized Anxiety Disorder', code: 'F41.1', weight: 1, complaint: 'Persistent restlessness, palpitations, and insomnia', dept: 'Neurology' },
];

const LAB_TESTS_POOL = [
  { name: 'Complete Blood Count (CBC)', price: 900, summary: 'WBC, RBC, hemoglobin, and platelet indices within expected clinical range.' },
  { name: 'Lipid Profile', price: 1800, summary: 'Total cholesterol and LDL mildly elevated; lifestyle modification advised.' },
  { name: 'HbA1c (Glycated Hemoglobin)', price: 1600, summary: 'HbA1c measured at 6.8%; continue current glycemic plan.' },
  { name: 'Fasting Blood Glucose', price: 500, summary: 'Fasting glucose 104 mg/dL.' },
  { name: 'Liver Function Tests (LFTs)', price: 1700, summary: 'ALT, AST, and bilirubin within normal reference limits.' },
  { name: 'Renal Function Tests (RFTs)', price: 1500, summary: 'Serum creatinine and BUN normal; eGFR > 90 mL/min.' },
  { name: 'Thyroid Profile (TSH, Free T4)', price: 2200, summary: 'TSH 2.4 mIU/L; euthyroid status.' },
  { name: 'Urinalysis (Urine R/E)', price: 650, summary: 'Clear yellow sample; trace leukocytes noted.' },
  { name: '12-Lead Electrocardiogram (ECG)', price: 1200, summary: 'Normal sinus rhythm; no acute ST-T wave changes.' },
  { name: 'Chest X-Ray (PA View)', price: 1800, summary: 'Clear lung fields; normal cardiothoracic ratio.' },
  { name: 'Serum Vitamin D (25-OH)', price: 2800, summary: '25-OH Vitamin D level 21 ng/mL (insufficient).' },
  { name: 'Serum Ferritin & Iron Panel', price: 2100, summary: 'Mildly reduced ferritin consistent with iron depletion.' },
];

const ALLERGIES_POOL = [
  'Penicillin',
  'Sulfa Drugs',
  'Aspirin',
  'Ibuprofen',
  'Peanuts',
  'Latex',
  'Dust Mites',
  'Pollen',
  'Shellfish',
  'Cephalosporins',
  'Contrast Dye',
  'Egg Protein',
];

const PAKISTAN_LOCATIONS = [
  { city: 'Lahore', state: 'Punjab', postalPrefix: '54' },
  { city: 'Karachi', state: 'Sindh', postalPrefix: '75' },
  { city: 'Islamabad', state: 'ICT', postalPrefix: '44' },
  { city: 'Rawalpindi', state: 'Punjab', postalPrefix: '46' },
  { city: 'Faisalabad', state: 'Punjab', postalPrefix: '38' },
  { city: 'Multan', state: 'Punjab', postalPrefix: '60' },
  { city: 'Peshawar', state: 'KPK', postalPrefix: '25' },
  { city: 'Quetta', state: 'Balochistan', postalPrefix: '87' },
];

const MEDICINE_BASES = [
  { generic: 'Paracetamol', category: 'Analgesic', unit: 'tablet', strengths: ['500mg', '650mg'], basePrice: 25 },
  { generic: 'Ibuprofen', category: 'Analgesic', unit: 'tablet', strengths: ['200mg', '400mg'], basePrice: 40 },
  { generic: 'Diclofenac Sodium', category: 'Analgesic', unit: 'tablet', strengths: ['50mg', '100mg'], basePrice: 55 },
  { generic: 'Amoxicillin', category: 'Antibiotic', unit: 'capsule', strengths: ['250mg', '500mg'], basePrice: 95 },
  { generic: 'Amoxicillin-Clavulanate', category: 'Antibiotic', unit: 'tablet', strengths: ['625mg', '1000mg'], basePrice: 185 },
  { generic: 'Azithromycin', category: 'Antibiotic', unit: 'tablet', strengths: ['250mg', '500mg'], basePrice: 160 },
  { generic: 'Ciprofloxacin', category: 'Antibiotic', unit: 'tablet', strengths: ['250mg', '500mg'], basePrice: 120 },
  { generic: 'Cefixime', category: 'Antibiotic', unit: 'capsule', strengths: ['200mg', '400mg'], basePrice: 210 },
  { generic: 'Levofloxacin', category: 'Antibiotic', unit: 'tablet', strengths: ['500mg', '750mg'], basePrice: 175 },
  { generic: 'Metronidazole', category: 'Antibiotic', unit: 'tablet', strengths: ['400mg', '500mg'], basePrice: 45 },
  { generic: 'Amlodipine', category: 'Antihypertensive', unit: 'tablet', strengths: ['5mg', '10mg'], basePrice: 65 },
  { generic: 'Losartan Potassium', category: 'Antihypertensive', unit: 'tablet', strengths: ['25mg', '50mg'], basePrice: 85 },
  { generic: 'Valsartan', category: 'Antihypertensive', unit: 'tablet', strengths: ['80mg', '160mg'], basePrice: 140 },
  { generic: 'Bisoprolol', category: 'Cardiovascular', unit: 'tablet', strengths: ['2.5mg', '5mg'], basePrice: 95 },
  { generic: 'Atorvastatin', category: 'Cardiovascular', unit: 'tablet', strengths: ['10mg', '20mg'], basePrice: 130 },
  { generic: 'Rosuvastatin', category: 'Cardiovascular', unit: 'tablet', strengths: ['10mg', '20mg'], basePrice: 155 },
  { generic: 'Clopidogrel', category: 'Cardiovascular', unit: 'tablet', strengths: ['75mg'], basePrice: 145 },
  { generic: 'Aspirin Enteric', category: 'Cardiovascular', unit: 'tablet', strengths: ['75mg', '100mg'], basePrice: 20 },
  { generic: 'Metformin', category: 'Antidiabetic', unit: 'tablet', strengths: ['500mg', '850mg'], basePrice: 45 },
  { generic: 'Glimepiride', category: 'Antidiabetic', unit: 'tablet', strengths: ['1mg', '2mg'], basePrice: 75 },
  { generic: 'Sitagliptin', category: 'Antidiabetic', unit: 'tablet', strengths: ['50mg', '100mg'], basePrice: 260 },
  { generic: 'Empagliflozin', category: 'Antidiabetic', unit: 'tablet', strengths: ['10mg', '25mg'], basePrice: 390 },
  { generic: 'Insulin Glargine', category: 'Antidiabetic', unit: 'injection', strengths: ['100IU/mL Pen'], basePrice: 1850 },
  { generic: 'Omeprazole', category: 'Gastrointestinal', unit: 'capsule', strengths: ['20mg', '40mg'], basePrice: 65 },
  { generic: 'Esomeprazole', category: 'Gastrointestinal', unit: 'capsule', strengths: ['20mg', '40mg'], basePrice: 95 },
  { generic: 'Pantoprazole', category: 'Gastrointestinal', unit: 'tablet', strengths: ['40mg'], basePrice: 80 },
  { generic: 'Domperidone', category: 'Gastrointestinal', unit: 'tablet', strengths: ['10mg'], basePrice: 30 },
  { generic: 'Ondansetron', category: 'Gastrointestinal', unit: 'tablet', strengths: ['4mg', '8mg'], basePrice: 110 },
  { generic: 'Montelukast', category: 'Respiratory', unit: 'tablet', strengths: ['5mg', '10mg'], basePrice: 115 },
  { generic: 'Salbutamol', category: 'Respiratory', unit: 'inhaler', strengths: ['100mcg Inhaler'], basePrice: 420 },
  { generic: 'Budesonide-Formoterol', category: 'Respiratory', unit: 'inhaler', strengths: ['160/4.5mcg'], basePrice: 1250 },
  { generic: 'Cetirizine', category: 'Antihistamine', unit: 'tablet', strengths: ['10mg'], basePrice: 35 },
  { generic: 'Fexofenadine', category: 'Antihistamine', unit: 'tablet', strengths: ['120mg', '180mg'], basePrice: 90 },
  { generic: 'Loratadine', category: 'Antihistamine', unit: 'tablet', strengths: ['10mg'], basePrice: 40 },
  { generic: 'Sumatriptan', category: 'Neurological', unit: 'tablet', strengths: ['50mg', '100mg'], basePrice: 240 },
  { generic: 'Pregabalin', category: 'Neurological', unit: 'capsule', strengths: ['75mg', '150mg'], basePrice: 170 },
  { generic: 'Levetiracetam', category: 'Neurological', unit: 'tablet', strengths: ['250mg', '500mg'], basePrice: 220 },
  { generic: 'Gabapentin', category: 'Neurological', unit: 'capsule', strengths: ['100mg', '300mg'], basePrice: 135 },
  { generic: 'Escitalopram', category: 'Neurological', unit: 'tablet', strengths: ['10mg', '20mg'], basePrice: 120 },
  { generic: 'Hydrocortisone', category: 'Dermatological', unit: 'cream', strengths: ['1% 15g'], basePrice: 180 },
  { generic: 'Betamethasone', category: 'Dermatological', unit: 'cream', strengths: ['0.1% 15g'], basePrice: 210 },
  { generic: 'Clotrimazole', category: 'Dermatological', unit: 'cream', strengths: ['1% 20g'], basePrice: 165 },
  { generic: 'Adapalene', category: 'Dermatological', unit: 'cream', strengths: ['0.1% Gel 15g'], basePrice: 480 },
  { generic: 'Mometasone Nasal', category: 'Ophthalmic/ENT', unit: 'drops', strengths: ['50mcg Spray'], basePrice: 520 },
  { generic: 'Ciprofloxacin Ear/Eye', category: 'Ophthalmic/ENT', unit: 'drops', strengths: ['0.3% 5mL'], basePrice: 190 },
  { generic: 'Cholecalciferol (Vit D3)', category: 'Vitamin & Supplement', unit: 'capsule', strengths: ['5000IU', '200000IU'], basePrice: 140 },
  { generic: 'Ferrous Sulfate + Folic Acid', category: 'Vitamin & Supplement', unit: 'tablet', strengths: ['325mg/0.5mg'], basePrice: 35 },
  { generic: 'Calcium Carbonate + D3', category: 'Vitamin & Supplement', unit: 'tablet', strengths: ['500mg'], basePrice: 60 },
  { generic: 'Mecobalamin (Vit B12)', category: 'Vitamin & Supplement', unit: 'tablet', strengths: ['500mcg'], basePrice: 75 },
  { generic: 'ORS Zinc Sachets', category: 'Gastrointestinal', unit: 'sachet', strengths: ['20.5g Sachet'], basePrice: 30 },
  { generic: 'Amoxicillin Pediatric', category: 'Antibiotic', unit: 'syrup', strengths: ['125mg/5mL'], basePrice: 230 },
  { generic: 'Paracetamol Pediatric', category: 'Analgesic', unit: 'syrup', strengths: ['120mg/5mL'], basePrice: 150 },
  { generic: 'Ceftriaxone IV', category: 'Antibiotic', unit: 'injection', strengths: ['1g Vial'], basePrice: 340 },
  { generic: 'Prednisolone', category: 'Respiratory', unit: 'tablet', strengths: ['5mg'], basePrice: 40 },
  { generic: 'Furosemide', category: 'Cardiovascular', unit: 'tablet', strengths: ['40mg'], basePrice: 30 },
  { generic: 'Levothyroxine', category: 'General', unit: 'tablet', strengths: ['50mcg', '100mcg'], basePrice: 50 },
];

const BRAND_PREFIXES = [
  'MedCore',
  'Apex',
  'Zentrix',
  'HealWell',
  'NovaCare',
  'BioPharm',
  'Safa',
  'Crescent',
  'OptiMed',
  'PrimeHealth',
];

const SCHEDULE_TEMPLATES = [
  [
    { day: 'Mon', start: '09:00', end: '13:00', slotMinutes: 30 },
    { day: 'Tue', start: '09:00', end: '13:00', slotMinutes: 30 },
    { day: 'Wed', start: '14:00', end: '18:00', slotMinutes: 30 },
    { day: 'Thu', start: '09:00', end: '13:00', slotMinutes: 30 },
    { day: 'Fri', start: '09:00', end: '13:00', slotMinutes: 30 },
  ],
  [
    { day: 'Mon', start: '14:00', end: '18:00', slotMinutes: 20 },
    { day: 'Tue', start: '14:00', end: '18:00', slotMinutes: 20 },
    { day: 'Thu', start: '14:00', end: '18:00', slotMinutes: 20 },
    { day: 'Fri', start: '14:00', end: '18:00', slotMinutes: 20 },
    { day: 'Sat', start: '10:00', end: '14:00', slotMinutes: 20 },
  ],
  [
    { day: 'Mon', start: '09:00', end: '15:00', slotMinutes: 30 },
    { day: 'Wed', start: '09:00', end: '15:00', slotMinutes: 30 },
    { day: 'Fri', start: '09:00', end: '15:00', slotMinutes: 30 },
    { day: 'Sat', start: '09:00', end: '13:00', slotMinutes: 30 },
  ],
  [
    { day: 'Tue', start: '10:00', end: '16:00', slotMinutes: 30 },
    { day: 'Wed', start: '10:00', end: '16:00', slotMinutes: 30 },
    { day: 'Thu', start: '10:00', end: '16:00', slotMinutes: 30 },
    { day: 'Sat', start: '10:00', end: '14:00', slotMinutes: 30 },
    { day: 'Sun', start: '10:00', end: '13:00', slotMinutes: 30 },
  ],
];

const pickWeighted = (items, weightKey = 'weight') => {
  const total = items.reduce((acc, item) => acc + item[weightKey], 0);
  let r = faker.number.float({ min: 0, max: total });
  for (const item of items) {
    r -= item[weightKey];
    if (r <= 0) return item;
  }
  return items[items.length - 1];
};

const toUtcMidnight = (date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

const formatPhone = () =>
  `+92-3${faker.string.numeric(2)}-${faker.string.numeric(7)}`;

const sanitizeEmailPart = (value) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 18) || 'user';

const expandScheduleSlots = (weeklySchedule) => {
  const map = new Map();
  for (const shift of weeklySchedule) {
    const [sh, sm] = shift.start.split(':').map(Number);
    const [eh, em] = shift.end.split(':').map(Number);
    let cur = sh * 60 + sm;
    const endMins = eh * 60 + em;
    const slots = map.get(shift.day) || [];
    while (cur + shift.slotMinutes <= endMins) {
      const hh = String(Math.floor(cur / 60)).padStart(2, '0');
      const mm = String(cur % 60).padStart(2, '0');
      slots.push(`${hh}:${mm}`);
      cur += shift.slotMinutes;
    }
    map.set(shift.day, slots);
  }
  return map;
};

const insertInBatches = async (Model, docs, label) => {
  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    const chunk = docs.slice(i, i + BATCH_SIZE);
    await Model.insertMany(chunk, { ordered: true });
  }
  console.log(`[Seed] Inserted ${docs.length} ${label}`);
};

const clearNonAdminData = async () => {
  console.log('\n[Clear] Clearing existing non-admin data (preserving admin account)...');
  const [
    delUsers,
    delDepts,
    delDocs,
    delPatients,
    delAppts,
    delRecords,
    delInvoices,
    delMeds,
  ] = await Promise.all([
    User.deleteMany({ role: { $ne: 'admin' } }),
    Department.deleteMany({}),
    Doctor.deleteMany({}),
    Patient.deleteMany({}),
    Appointment.deleteMany({}),
    MedicalRecord.deleteMany({}),
    Invoice.deleteMany({}),
    Medicine.deleteMany({}),
  ]);

  console.log(
    `[Clear] Deleted: users(non-admin)=${delUsers.deletedCount}, departments=${delDepts.deletedCount}, ` +
      `doctors=${delDocs.deletedCount}, patients=${delPatients.deletedCount}, appointments=${delAppts.deletedCount}, ` +
      `medicalRecords=${delRecords.deletedCount}, invoices=${delInvoices.deletedCount}, medicines=${delMeds.deletedCount}`
  );
};

const buildMedicineCatalog = (now) => {
  const candidates = [];
  for (const base of MEDICINE_BASES) {
    for (const strength of base.strengths) {
      candidates.push({ ...base, strength });
    }
  }

  const medicines = [];
  const usedNames = new Set();
  let idx = 0;

  while (medicines.length < TARGET_MEDICINES) {
    const item = candidates[idx % candidates.length];
    const brand = BRAND_PREFIXES[(idx + Math.floor(idx / candidates.length)) % BRAND_PREFIXES.length];
    let name = `${brand} ${item.generic} ${item.strength}`;
    if (usedNames.has(name)) {
      name = `${name} #${idx + 1}`;
    }
    usedNames.add(name);

    const reorderLevel = faker.number.int({ min: 15, max: 50 });

    // Seed 14 low-stock items (3 out of stock, 11 below reorderLevel) for pharmacy alert queries
    let stock;
    if (medicines.length < 3) {
      stock = 0;
    } else if (medicines.length < 14) {
      stock = faker.number.int({ min: 1, max: reorderLevel - 1 });
    } else {
      stock = faker.number.int({ min: reorderLevel + 20, max: 500 });
    }

    // Include a mix of near-expiry and long-dated stock
    let expiryDate;
    if (medicines.length >= 14 && medicines.length < 16) {
      const daysAgo = faker.number.int({ min: 2, max: 20 });
      expiryDate = new Date(now.getTime() - daysAgo * 86400000);
    } else if (medicines.length >= 16 && medicines.length < 24) {
      const daysAhead = faker.number.int({ min: 5, max: 58 });
      expiryDate = new Date(now.getTime() + daysAhead * 86400000);
    } else {
      const daysAhead = faker.number.int({ min: 180, max: 1080 });
      expiryDate = new Date(now.getTime() + daysAhead * 86400000);
    }

    const price = Number(
      (item.basePrice * faker.number.float({ min: 0.85, max: 1.25 })).toFixed(2)
    );

    medicines.push({
      _id: new mongoose.Types.ObjectId(),
      name: name.slice(0, 120),
      genericName: item.generic,
      category: item.category,
      unit: item.unit,
      stock,
      price,
      expiryDate,
      reorderLevel,
      isActive: true,
    });
    idx += 1;
  }

  return medicines;
};

const printSummaryAndSamples = async () => {
  const [
    adminCount,
    usersCount,
    departmentsCount,
    doctorsCount,
    patientsCount,
    appointmentsCount,
    medicalRecordsCount,
    invoicesCount,
    medicinesCount,
    lowStockCount,
    statusBreakdown,
    sampleDoctor,
    sampleReceptionist,
    samplePatient,
  ] = await Promise.all([
    User.countDocuments({ role: 'admin' }),
    User.countDocuments(),
    Department.countDocuments(),
    Doctor.countDocuments(),
    Patient.countDocuments(),
    Appointment.countDocuments(),
    MedicalRecord.countDocuments(),
    Invoice.countDocuments(),
    Medicine.countDocuments(),
    Medicine.countDocuments({ $expr: { $lte: ['$stock', '$reorderLevel'] } }),
    Appointment.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    User.findOne({ role: 'doctor' }).select('email fullName').lean(),
    User.findOne({ role: 'receptionist' }).select('email fullName').lean(),
    User.findOne({ role: 'patient' }).select('email fullName').lean(),
  ]);

  const totalDocs =
    usersCount +
    departmentsCount +
    doctorsCount +
    patientsCount +
    appointmentsCount +
    medicalRecordsCount +
    invoicesCount +
    medicinesCount;

  const statusSummary = statusBreakdown
    .map((s) => `${s._id}=${s.count}`)
    .sort()
    .join(', ');

  console.log('\n=== Collection Counts ===');
  console.log(`users:          ${usersCount} (admin preserved: ${adminCount})`);
  console.log(`departments:    ${departmentsCount}`);
  console.log(`doctors:        ${doctorsCount}`);
  console.log(`patients:       ${patientsCount}`);
  console.log(`appointments:   ${appointmentsCount} (${statusSummary})`);
  console.log(`medicalRecords: ${medicalRecordsCount}`);
  console.log(`invoices:       ${invoicesCount}`);
  console.log(`medicines:      ${medicinesCount} (low-stock: ${lowStockCount})`);
  console.log(`TOTAL DOCS:     ${totalDocs}`);

  console.log('\n=== Sample Demo Logins (one per role) ===');
  console.log(`Password for all demo accounts: ${DEMO_PASSWORD}`);
  if (sampleDoctor) {
    console.log(`Doctor:       email=${sampleDoctor.email} | password=${DEMO_PASSWORD} (${sampleDoctor.fullName})`);
  }
  if (sampleReceptionist) {
    console.log(`Receptionist: email=${sampleReceptionist.email} | password=${DEMO_PASSWORD} (${sampleReceptionist.fullName})`);
  }
  if (samplePatient) {
    console.log(`Patient:      email=${samplePatient.email} | password=${DEMO_PASSWORD} (${samplePatient.fullName})`);
  }
};

const seedData = async () => {
  faker.seed(FAKER_SEED);

  await connectDB();
  await clearNonAdminData();

  const now = new Date();
  const todayUtc = toUtcMidnight(now);

  console.log('\n[Seed] Hashing shared demo password once with bcrypt...');
  const demoPasswordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // 1. Departments (8)
  const departmentDocs = DEPARTMENTS_CATALOG.map((d) => ({
    _id: new mongoose.Types.ObjectId(),
    name: d.name,
    code: d.code,
    floor: d.floor,
    description: d.description,
    isActive: true,
  }));
  await insertInBatches(Department, departmentDocs, 'departments');

  // 2. Receptionists (3 user logins)
  const receptionistUsers = [];
  for (let i = 1; i <= TARGET_RECEPTIONISTS; i += 1) {
    const first = faker.person.firstName();
    const last = faker.person.lastName();
    receptionistUsers.push({
      _id: new mongoose.Types.ObjectId(),
      email: `receptionist${i}@hms.demo`,
      passwordHash: demoPasswordHash,
      role: 'receptionist',
      fullName: `${first} ${last}`.slice(0, 100),
      isActive: true,
      refId: null,
      refModel: null,
    });
  }

  // 3. Doctors (20 doctors + 20 user logins)
  const doctorUsers = [];
  const doctorDocs = [];
  let doctorSeq = 1;

  for (let dIdx = 0; dIdx < DEPARTMENTS_CATALOG.length; dIdx += 1) {
    const deptMeta = DEPARTMENTS_CATALOG[dIdx];
    const deptDoc = departmentDocs[dIdx];

    for (let k = 0; k < deptMeta.doctorCount; k += 1) {
      const firstName = faker.person.firstName().slice(0, 60);
      const lastName = faker.person.lastName().slice(0, 60);
      const userId = new mongoose.Types.ObjectId();
      const doctorId = new mongoose.Types.ObjectId();
      const email = `dr.${sanitizeEmailPart(firstName)}.${sanitizeEmailPart(lastName)}${doctorSeq}@hms.demo`;
      const specialization = deptMeta.specializations[k % deptMeta.specializations.length];
      const weeklySchedule = SCHEDULE_TEMPLATES[(doctorSeq - 1) % SCHEDULE_TEMPLATES.length];
      const fee = faker.helpers.arrayElement([1500, 2000, 2500, 3000, 3500, 4000, 5000]);

      doctorUsers.push({
        _id: userId,
        email,
        passwordHash: demoPasswordHash,
        role: 'doctor',
        fullName: `Dr. ${firstName} ${lastName}`.slice(0, 100),
        isActive: true,
        refId: doctorId,
        refModel: 'Doctor',
      });

      doctorDocs.push({
        _id: doctorId,
        userId,
        departmentId: deptDoc._id,
        firstName,
        lastName,
        specialization,
        licenseNumber: `PMC-${String(10000 + doctorSeq)}`,
        phone: formatPhone(),
        fee,
        weeklySchedule,
        isAvailable: doctorSeq <= 19,
        _departmentName: deptMeta.name,
        _slotsByDay: expandScheduleSlots(weeklySchedule),
      });

      doctorSeq += 1;
    }
  }

  const doctorDbDocs = doctorDocs.map(({ _departmentName, _slotsByDay, ...doc }) => doc);
  await insertInBatches(Doctor, doctorDbDocs, 'doctors');

  // 4. Patients (300 patients + 300 user logins, createdAt spread over last 12 months)
  const monthBuckets = [];
  for (let m = 11; m >= 0; m -= 1) {
    monthBuckets.push({ monthOffset: m, weight: 10 + (11 - m) * 1.8 });
  }

  const patientUsers = [];
  const patientDocs = [];

  for (let i = 1; i <= TARGET_PATIENTS; i += 1) {
    const firstName = faker.person.firstName().slice(0, 60);
    const lastName = faker.person.lastName().slice(0, 60);
    const userId = new mongoose.Types.ObjectId();
    const patientId = new mongoose.Types.ObjectId();
    const email = `${sanitizeEmailPart(firstName)}.${sanitizeEmailPart(lastName)}.p${i}@hms.demo`;

    const chosenBucket = pickWeighted(monthBuckets);
    const createdMonthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - chosenBucket.monthOffset, 1)
    );
    const nextMonthStart = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - chosenBucket.monthOffset + 1, 1)
    );
    const maxCreatedMs = Math.min(nextMonthStart.getTime() - 1, now.getTime() - 86400000);
    const createdAt = new Date(
      faker.number.int({
        min: createdMonthStart.getTime(),
        max: Math.max(createdMonthStart.getTime(), maxCreatedMs),
      })
    );

    const ageYears = faker.number.int({ min: 1, max: 82 });
    const dob = new Date(
      Date.UTC(
        now.getUTCFullYear() - ageYears,
        faker.number.int({ min: 0, max: 11 }),
        faker.number.int({ min: 1, max: 28 })
      )
    );

    const gender = pickWeighted([
      { value: 'Female', weight: 49 },
      { value: 'Male', weight: 48 },
      { value: 'Other', weight: 3 },
    ]).value;

    const bloodGroup = faker.helpers.arrayElement([
      'O+', 'B+', 'A+', 'AB+', 'O-', 'B-', 'A-', 'AB-', 'Unknown',
    ]);

    const allergies =
      faker.number.float({ min: 0, max: 1 }) < 0.35
        ? faker.helpers.arrayElements(ALLERGIES_POOL, { min: 1, max: 3 })
        : [];

    const loc = faker.helpers.arrayElement(PAKISTAN_LOCATIONS);
    const mrnYear = createdAt.getUTCFullYear();

    patientUsers.push({
      _id: userId,
      email,
      passwordHash: demoPasswordHash,
      role: 'patient',
      fullName: `${firstName} ${lastName}`.slice(0, 100),
      isActive: true,
      refId: patientId,
      refModel: 'Patient',
      createdAt,
      updatedAt: createdAt,
    });

    patientDocs.push({
      _id: patientId,
      userId,
      mrn: `MRN-${mrnYear}-${String(i).padStart(4, '0')}`,
      firstName,
      lastName,
      dob,
      gender,
      bloodGroup,
      phone: formatPhone(),
      allergies,
      emergencyContact: {
        name: `${faker.person.firstName()} ${lastName}`.slice(0, 100),
        relationship: faker.helpers.arrayElement(['Spouse', 'Parent', 'Sibling', 'Child', 'Relative']),
        phone: formatPhone(),
      },
      address: {
        street: faker.location.streetAddress().slice(0, 150),
        city: loc.city,
        state: loc.state,
        postalCode: `${loc.postalPrefix}${faker.string.numeric(3)}`,
        country: 'Pakistan',
      },
      createdAt,
      updatedAt: createdAt,
    });
  }

  // Insert all non-admin users (3 receptionists + 20 doctors + 300 patients = 323)
  const allSeedUsers = [...receptionistUsers, ...doctorUsers, ...patientUsers];
  await insertInBatches(User, allSeedUsers, 'users (receptionists, doctors, patients)');
  await insertInBatches(Patient, patientDocs, 'patients');

  // 5. Medicines (80, with low-stock subset)
  const medicineDocs = buildMedicineCatalog(now);
  await insertInBatches(Medicine, medicineDocs, 'medicines');

  // 6. Appointments (600 over the last 12 months, zero double bookings, mixed statuses)
  const appointments = [];
  const medicalRecords = [];
  const invoices = [];

  const usedSlots = new Set();
  const diagnosesByDept = new Map();
  for (const diag of DIAGNOSES_POOL) {
    const arr = diagnosesByDept.get(diag.dept) || [];
    arr.push(diag);
    diagnosesByDept.set(diag.dept, arr);
  }

  let invoiceSeq = 1;

  for (let i = 0; i < TARGET_APPOINTMENTS; i += 1) {
    let chosenDoctor = null;
    let chosenDate = null;
    let chosenSlot = null;
    let chosenDayOffset = 0;

    // Allocate unique (doctorId, date, timeSlot) matching doctor's weeklySchedule
    for (let attempt = 0; attempt < 150; attempt += 1) {
      const doctor = faker.helpers.arrayElement(doctorDocs);
      const dayOffset = -faker.number.int({ min: 0, max: 364 });

      const candidateDate = new Date(todayUtc.getTime() + dayOffset * 86400000);
      const dayName = DAY_INDEX_TO_NAME[candidateDate.getUTCDay()];
      const validSlots = doctor._slotsByDay.get(dayName);
      if (!validSlots || validSlots.length === 0) continue;

      const slot = faker.helpers.arrayElement(validSlots);
      const dateKey = candidateDate.toISOString().slice(0, 10);
      const slotKey = `${doctor._id.toString()}_${dateKey}_${slot}`;
      if (usedSlots.has(slotKey)) continue;

      usedSlots.add(slotKey);
      chosenDoctor = doctor;
      chosenDate = candidateDate;
      chosenSlot = slot;
      chosenDayOffset = dayOffset;
      break;
    }

    if (!chosenDoctor) {
      throw new Error(`Unable to allocate non-overlapping appointment slot at index ${i}`);
    }

    // Prefer a patient registered on or before the appointment date
    let patient = faker.helpers.arrayElement(patientDocs);
    for (let pTry = 0; pTry < 15; pTry += 1) {
      if (patient.createdAt <= chosenDate) break;
      patient = faker.helpers.arrayElement(patientDocs);
    }

    // Mixed statuses across all 4 valid states (recent dates have more requested/confirmed)
    const status =
      chosenDayOffset >= -14
        ? pickWeighted([
            { value: 'confirmed', weight: 38 },
            { value: 'requested', weight: 32 },
            { value: 'completed', weight: 20 },
            { value: 'cancelled', weight: 10 },
          ]).value
        : pickWeighted([
            { value: 'completed', weight: 78 },
            { value: 'cancelled', weight: 12 },
            { value: 'confirmed', weight: 6 },
            { value: 'requested', weight: 4 },
          ]).value;

    const deptDiagnoses = diagnosesByDept.get(chosenDoctor._departmentName);
    const diagEntry =
      deptDiagnoses && faker.number.float({ min: 0, max: 1 }) < 0.65
        ? pickWeighted(deptDiagnoses)
        : pickWeighted(DIAGNOSES_POOL);

    const appointmentId = new mongoose.Types.ObjectId();
    const isCancelled = status === 'cancelled';

    const apptDoc = {
      _id: appointmentId,
      patientId: patient._id,
      doctorId: chosenDoctor._id,
      date: chosenDate,
      timeSlot: chosenSlot,
      reason: diagEntry.complaint,
      status,
      notes: status === 'confirmed' || status === 'requested' ? 'Booked via HMS portal' : null,
      cancelledBy: isCancelled
        ? faker.helpers.arrayElement([
            patient.userId,
            faker.helpers.arrayElement(receptionistUsers)._id,
          ])
        : null,
      cancelReason: isCancelled
        ? faker.helpers.arrayElement([
            'Patient requested reschedule',
            'Unable to attend due to travel',
            'Symptoms resolved prior to visit',
            'Doctor emergency leave',
          ])
        : null,
      createdAt: new Date(
        Math.max(
          patient.createdAt.getTime(),
          chosenDate.getTime() - faker.number.int({ min: 1, max: 14 }) * 86400000
        )
      ),
      updatedAt: chosenDate,
    };

    appointments.push(apptDoc);

    // 7. MedicalRecord & 8. Invoice for EVERY completed appointment
    if (status === 'completed') {
      const [slotH, slotM] = chosenSlot.split(':').map(Number);
      const visitDate = new Date(chosenDate.getTime() + (slotH * 60 + slotM) * 60000);

      const rxCount = faker.number.int({ min: 1, max: 3 });
      const rxMeds = faker.helpers.arrayElements(medicineDocs, rxCount);
      const prescriptions = rxMeds.map((med) => ({
        medicineId: med._id,
        medicineName: med.name,
        dosage: faker.helpers.arrayElement(['1 tablet', '1 capsule', '5 ml', '2 puffs', 'Apply thinly']),
        frequency: faker.helpers.arrayElement(['Once daily', 'Twice daily', 'Three times daily', 'At bedtime']),
        durationDays: faker.helpers.arrayElement([5, 7, 10, 14, 30]),
        instructions: faker.helpers.arrayElement([
          'Take after meals',
          'Take before breakfast',
          'Take with plenty of water',
          'Use as directed if symptoms persist',
        ]),
      }));

      const hasLabs = faker.number.float({ min: 0, max: 1 }) < 0.45;
      const selectedLabs = hasLabs
        ? faker.helpers.arrayElements(LAB_TESTS_POOL, { min: 1, max: 2 })
        : [];
      const labOrders = selectedLabs.map((lab) => ({
        testName: lab.name,
        priority: pickWeighted([
          { value: 'routine', weight: 80 },
          { value: 'urgent', weight: 16 },
          { value: 'stat', weight: 4 },
        ]).value,
        status: 'completed',
        resultSummary: lab.summary,
        orderedAt: visitDate,
      }));

      const systolic = faker.number.int({ min: 105, max: 155 });
      const diastolic = faker.number.int({ min: 65, max: 98 });

      medicalRecords.push({
        _id: new mongoose.Types.ObjectId(),
        patientId: patient._id,
        doctorId: chosenDoctor._id,
        appointmentId,
        visitDate,
        chiefComplaint: diagEntry.complaint,
        diagnosis: diagEntry.diagnosis,
        diagnosisCode: diagEntry.code,
        vitals: {
          bloodPressure: `${systolic}/${diastolic}`,
          heartRate: faker.number.int({ min: 62, max: 108 }),
          temperatureC: Number(faker.number.float({ min: 36.4, max: 38.6 }).toFixed(1)),
          weightKg: Number(faker.number.float({ min: 18, max: 105 }).toFixed(1)),
        },
        prescriptions,
        labOrders,
        followUpDate:
          faker.number.float({ min: 0, max: 1 }) < 0.35
            ? new Date(visitDate.getTime() + faker.number.int({ min: 7, max: 30 }) * 86400000)
            : null,
        notes: 'Patient evaluated, vitals recorded, and treatment plan explained.',
        createdAt: visitDate,
        updatedAt: visitDate,
      });

      // Embedded lineItems (price snapshot pattern) with exact subtotals and total
      const lineItems = [
        {
          itemType: 'consultation',
          referenceId: chosenDoctor._id,
          description: `Consultation - Dr. ${chosenDoctor.firstName} ${chosenDoctor.lastName}`,
          quantity: 1,
          unitPrice: chosenDoctor.fee,
          subtotal: Number(chosenDoctor.fee.toFixed(2)),
        },
      ];

      for (const lab of selectedLabs) {
        lineItems.push({
          itemType: 'lab',
          referenceId: null,
          description: lab.name,
          quantity: 1,
          unitPrice: lab.price,
          subtotal: Number(lab.price.toFixed(2)),
        });
      }

      for (const med of rxMeds) {
        if (faker.number.float({ min: 0, max: 1 }) < 0.65) {
          const qty = faker.number.int({ min: 1, max: 3 });
          const unitPrice = Number(med.price.toFixed(2));
          lineItems.push({
            itemType: 'medicine',
            referenceId: med._id,
            description: med.name,
            quantity: qty,
            unitPrice,
            subtotal: Number((qty * unitPrice).toFixed(2)),
          });
        }
      }

      const total = Number(
        lineItems.reduce((sum, item) => sum + item.subtotal, 0).toFixed(2)
      );

      const invStatus = pickWeighted([
        { value: 'paid', weight: 72 },
        { value: 'partial', weight: 14 },
        { value: 'unpaid', weight: 14 },
      ]).value;

      let amountPaid = 0;
      let paymentMethod = null;
      let paidAt = null;

      if (invStatus === 'paid') {
        amountPaid = total;
        paymentMethod = faker.helpers.arrayElement(['cash', 'card', 'bank_transfer', 'insurance']);
        paidAt = new Date(visitDate.getTime() + faker.number.int({ min: 10, max: 90 }) * 60000);
      } else if (invStatus === 'partial') {
        const ratio = faker.number.float({ min: 0.25, max: 0.75 });
        amountPaid = Number((total * ratio).toFixed(2));
        paymentMethod = faker.helpers.arrayElement(['cash', 'card', 'bank_transfer']);
        paidAt = new Date(visitDate.getTime() + faker.number.int({ min: 10, max: 90 }) * 60000);
      }

      invoices.push({
        _id: new mongoose.Types.ObjectId(),
        invoiceNumber: `INV-${visitDate.getUTCFullYear()}-${String(invoiceSeq).padStart(5, '0')}`,
        patientId: patient._id,
        appointmentId,
        lineItems,
        total,
        amountPaid,
        status: invStatus,
        paymentMethod,
        paidAt,
        createdBy: faker.helpers.arrayElement(receptionistUsers)._id,
        createdAt: visitDate,
        updatedAt: paidAt || visitDate,
      });

      invoiceSeq += 1;
    }
  }

  await insertInBatches(Appointment, appointments, 'appointments');
  await insertInBatches(MedicalRecord, medicalRecords, 'medicalRecords');
  await insertInBatches(Invoice, invoices, 'invoices');

  await printSummaryAndSamples();
};

if (require.main === module) {
  seedData()
    .then(async () => {
      console.log('\n[Done] Seed completed successfully.');
      await mongoose.connection.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('[Seed Data Error]', err);
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
      }
      process.exit(1);
    });
}

module.exports = seedData;
