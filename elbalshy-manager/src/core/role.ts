import 'expo-sqlite/localStorage/install';

export type Role = 'owner' | 'department' | 'cashier' | 'support';

// قبل ربط الموبايل بالمحل، صاحب الجهاز هو المدير
export const getRole = (): Role => (localStorage.getItem('role') as Role | null) ?? 'owner';
export const setRole = (role: Role) => localStorage.setItem('role', role);
export const isOwner = () => getRole() === 'owner';
