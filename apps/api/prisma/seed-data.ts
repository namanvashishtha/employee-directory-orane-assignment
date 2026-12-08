import type { EmployeeStatus } from '@ed/shared';

export const SEED_DEPARTMENTS = [
  'Engineering',
  'Product',
  'Human Resources',
  'Finance',
  'Sales',
] as const;

export interface SeedEmployee {
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  department: (typeof SEED_DEPARTMENTS)[number];
  dateOfJoining: string;
  status: EmployeeStatus;
}

/** 12 employees across 5 departments; 3 are INACTIVE. */
export const SEED_EMPLOYEES: SeedEmployee[] = [
  {
    employeeId: 'EMP001',
    firstName: 'Aarav',
    lastName: 'Sharma',
    email: 'aarav.sharma@example.com',
    department: 'Engineering',
    dateOfJoining: '2025-04-15',
    status: 'ACTIVE',
  },
  {
    employeeId: 'EMP002',
    firstName: 'Priya',
    lastName: 'Patel',
    email: 'priya.patel@example.com',
    department: 'Engineering',
    dateOfJoining: '2023-08-01',
    status: 'ACTIVE',
  },
  {
    employeeId: 'EMP003',
    firstName: 'Rohan',
    lastName: 'Mehta',
    email: 'rohan.mehta@example.com',
    department: 'Engineering',
    dateOfJoining: '2022-01-10',
    status: 'INACTIVE',
  },
  {
    employeeId: 'EMP004',
    firstName: 'Ananya',
    lastName: 'Iyer',
    email: 'ananya.iyer@example.com',
    department: 'Product',
    dateOfJoining: '2024-02-19',
    status: 'ACTIVE',
  },
  {
    employeeId: 'EMP005',
    firstName: 'Vikram',
    lastName: 'Singh',
    email: 'vikram.singh@example.com',
    department: 'Product',
    dateOfJoining: '2021-11-03',
    status: 'ACTIVE',
  },
  {
    employeeId: 'EMP006',
    firstName: 'Kavya',
    lastName: 'Reddy',
    email: 'kavya.reddy@example.com',
    department: 'Human Resources',
    dateOfJoining: '2020-06-22',
    status: 'ACTIVE',
  },
  {
    employeeId: 'EMP007',
    firstName: 'Arjun',
    lastName: 'Nair',
    email: 'arjun.nair@example.com',
    department: 'Human Resources',
    dateOfJoining: '2019-09-30',
    status: 'INACTIVE',
  },
  {
    employeeId: 'EMP008',
    firstName: 'Meera',
    lastName: 'Joshi',
    email: 'meera.joshi@example.com',
    department: 'Finance',
    dateOfJoining: '2022-07-11',
    status: 'ACTIVE',
  },
  {
    employeeId: 'EMP009',
    firstName: 'Siddharth',
    lastName: 'Rao',
    email: 'siddharth.rao@example.com',
    department: 'Finance',
    dateOfJoining: '2023-03-27',
    status: 'ACTIVE',
  },
  {
    employeeId: 'EMP010',
    firstName: 'Ishita',
    lastName: 'Banerjee',
    email: 'ishita.banerjee@example.com',
    department: 'Sales',
    dateOfJoining: '2024-10-07',
    status: 'ACTIVE',
  },
  {
    employeeId: 'EMP011',
    firstName: 'Kabir',
    lastName: 'Malhotra',
    email: 'kabir.malhotra@example.com',
    department: 'Sales',
    dateOfJoining: '2021-05-17',
    status: 'INACTIVE',
  },
  {
    employeeId: 'EMP012',
    firstName: 'Neha',
    lastName: 'Gupta',
    email: 'neha.gupta@example.com',
    department: 'Engineering',
    dateOfJoining: '2025-01-06',
    status: 'ACTIVE',
  },
];
