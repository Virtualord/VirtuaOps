import type { SeedEmployee, SeedOrganization } from './types';

export const ORGANIZATIONS: SeedOrganization[] = [
  {
    slug: 'narmada-home-living',
    name: 'Narmada Home & Living',
    legalName: 'Narmada Home & Living (Demo)',
    plan: 'GROWTH',
    timezone: 'Asia/Kolkata',
    locale: 'en-IN',
    currency: 'INR',
    country: 'IN',
    gstin: 'DEMO-GSTIN-NARMADAHOME',
    billingState: 'Madhya Pradesh',
    city: 'Bhopal',
    supportEmail: 'care@narmadahome.example',
    businessHours: 'Mon–Sat, 10:00–19:00 IST',
    approvalThreshold: '5000.00',
    description:
      'Handloom textiles, terracotta and small-batch homeware from Bhopal, shipped across India.',
  },
  {
    slug: 'deccan-pantry',
    name: 'Deccan Pantry',
    legalName: 'Deccan Pantry Foods (Demo)',
    plan: 'SCALE',
    timezone: 'Asia/Kolkata',
    locale: 'en-IN',
    currency: 'INR',
    country: 'IN',
    gstin: 'DEMO-GSTIN-DECCANPANTRY',
    billingState: 'Telangana',
    city: 'Hyderabad',
    supportEmail: 'hello@deccanpantry.example',
    businessHours: 'Mon–Sat, 09:00–20:00 IST',
    approvalThreshold: '3000.00',
    description:
      'Small-batch filter coffee, millets, pickles and pantry staples roasted and packed in Hyderabad.',
  },
  {
    slug: 'kaveri-organics',
    name: 'Kaveri Organics',
    legalName: 'Kaveri Organics (Demo)',
    plan: 'STARTER',
    timezone: 'Asia/Kolkata',
    locale: 'en-IN',
    currency: 'INR',
    country: 'IN',
    gstin: 'DEMO-GSTIN-KAVERIORGANICS',
    billingState: 'Karnataka',
    city: 'Mysuru',
    supportEmail: 'care@kaveriorganics.example',
    businessHours: 'Tue–Sun, 10:00–18:00 IST',
    approvalThreshold: '2500.00',
    description:
      'Sandalwood, neem and cold-process personal care made in Mysuru with a short ingredient list.',
  },
];

/**
 * Eight named demo employees. The shared login keeps full visibility across all
 * three demonstration workspaces; every other person belongs to one workspace.
 */
export const EMPLOYEES: SeedEmployee[] = [
  {
    email: 'demo@virtuaops.ai',
    name: 'Aditya Patkar',
    title: 'Head of Operations',
    memberships: [
      { slug: 'narmada-home-living', role: 'OWNER' },
      { slug: 'deccan-pantry', role: 'OWNER' },
      { slug: 'kaveri-organics', role: 'OWNER' },
    ],
  },
  {
    email: 'aditi@narmadahome.example',
    name: 'Aditi Deshmukh',
    title: 'Support Lead',
    memberships: [{ slug: 'narmada-home-living', role: 'ADMIN' }],
  },
  {
    email: 'rohan@narmadahome.example',
    name: 'Rohan Verma',
    title: 'Fulfilment Manager',
    memberships: [{ slug: 'narmada-home-living', role: 'MANAGER' }],
  },
  {
    email: 'kavya@deccanpantry.example',
    name: 'Kavya Reddy',
    title: 'Customer Experience Lead',
    memberships: [{ slug: 'deccan-pantry', role: 'ADMIN' }],
  },
  {
    email: 'arjun@deccanpantry.example',
    name: 'Arjun Rao',
    title: 'Support Specialist',
    memberships: [{ slug: 'deccan-pantry', role: 'AGENT' }],
  },
  {
    email: 'meera@deccanpantry.example',
    name: 'Meera Krishnan',
    title: 'Finance Analyst',
    memberships: [{ slug: 'deccan-pantry', role: 'VIEWER' }],
  },
  {
    email: 'siddharth@kaveriorganics.example',
    name: 'Siddharth Gowda',
    title: 'Founder',
    memberships: [{ slug: 'kaveri-organics', role: 'ADMIN' }],
  },
  {
    email: 'lakshmi@kaveriorganics.example',
    name: 'Lakshmi Hegde',
    title: 'Customer Care',
    memberships: [{ slug: 'kaveri-organics', role: 'AGENT' }],
  },
];

export const DEMO_EMAIL = 'demo@virtuaops.ai';
export const DEMO_PASSWORD = 'VirtuaOps!2026';

export function employeeEmail(name: string): string {
  const employee = EMPLOYEES.find((candidate) => candidate.name === name);
  if (!employee) throw new Error(`Unknown demo employee ${name}`);
  return employee.email;
}
